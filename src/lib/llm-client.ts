import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import { ErrorLogEntry } from './csv-reader';
import { ClassificationResult, buildBatchClassificationSystemPrompt, buildBatchClassificationUserPrompt, parseBatchClassificationResult } from './prompts';

/**
 * LLM API 调用配置
 */
export interface LLMClientConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  maxRetries?: number;
  batchSize?: number;
  timeout?: number;
}

/**
 * Token 使用统计
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * LLM 分类请求结果
 */
export interface LLMClassifyResult {
  results: ClassificationResult[];
  tokenUsage: TokenUsage;
  apiCalls: number;
  errors: string[];
}

/**
 * 默认配置
 */
const DEFAULT_CONFIG: Required<LLMClientConfig> = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  maxRetries: 3,
  batchSize: 20,
  timeout: 120000, // 2 minutes
};

/**
 * LLM API 客户端
 */
export class LLMClient {
  private config: Required<LLMClientConfig>;
  private totalInputTokens: number = 0;
  private totalOutputTokens: number = 0;
  private totalApiCalls: number = 0;

  constructor(config: LLMClientConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 批量分类错误日志
   */
  async classifyBatch(entries: ErrorLogEntry[]): Promise<LLMClassifyResult> {
    const results: ClassificationResult[] = [];
    const errors: string[] = [];
    let totalApiCallsForThisBatch = 0;

    // 分块处理
    const chunks = this.chunkArray(entries, this.config.batchSize);
    const totalChunks = chunks.length;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      try {
        console.log(`  处理批次 ${i + 1}/${totalChunks}（${chunk.length} 条）...`);

        const chunkResults = await this.callLLMWithRetry(chunk);
        results.push(...chunkResults);

        totalApiCallsForThisBatch++;
        this.totalApiCalls++;

        // 累加 token 使用量
        this.totalInputTokens += chunkResults.reduce((sum, r) => sum + this.estimateInputTokens(chunk), 0);
        this.totalOutputTokens += chunkResults.reduce((sum, r) => sum + this.estimateOutputTokens(r), 0);

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`批次 ${i + 1} 失败: ${errorMsg}`);
        console.error(`  ⚠️ 批次 ${i + 1} 失败: ${errorMsg}`);

        // 该批次失败时，添加占位结果
        results.push(...chunk.map(() => this.createFallbackResult()));
      }
    }

    return {
      results,
      tokenUsage: this.getTokenUsage(),
      apiCalls: totalApiCallsForThisBatch,
      errors,
    };
  }

  /**
   * 调用 LLM API（带重试）
   */
  private async callLLMWithRetry(entries: ErrorLogEntry[]): Promise<ClassificationResult[]> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await this.callLLM(entries);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        if (attempt < this.config.maxRetries) {
          // 指数退避
          const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
          console.log(`  重试中（${attempt + 1}/${this.config.maxRetries}），等待 ${delay}ms...`);
          await this.sleep(delay);
        }
      }
    }

    throw lastError || new Error('LLM API 调用失败');
  }

  /**
   * 调用 LLM API
   */
  private async callLLM(entries: ErrorLogEntry[]): Promise<ClassificationResult[]> {
    const systemPrompt = buildBatchClassificationSystemPrompt(entries.length);
    const userPrompt = buildBatchClassificationUserPrompt(entries);

    const requestBody = {
      model: this.config.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0,
      response_format: { type: 'json_object' },
    };

    const config: AxiosRequestConfig = {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
      timeout: this.config.timeout,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    };

    const url = `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`;

    try {
      const response = await axios.post(url, requestBody, config);

      if (response.status !== 200) {
        throw new Error(`API 返回错误状态码: ${response.status}`);
      }

      const data = response.data;

      // 提取 token 使用量（如果 API 返回了）
      if (data.usage) {
        this.totalInputTokens += data.usage.prompt_tokens || 0;
        this.totalOutputTokens += data.usage.completion_tokens || 0;
      }

      // 提取 LLM 输出
      const rawOutput = data.choices?.[0]?.message?.content;
      if (!rawOutput) {
        throw new Error('API 响应中缺少 content');
      }

      return parseBatchClassificationResult(rawOutput, entries.length);

    } catch (error) {
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError;
        if (axiosError.response) {
          const status = axiosError.response.status;
          const data = axiosError.response.data as any;
          throw new Error(`API 错误 (${status}): ${JSON.stringify(data)}`);
        } else if (axiosError.code === 'ECONNABORTED') {
          throw new Error('API 请求超时');
        } else if (axiosError.code === 'ENOTFOUND') {
          throw new Error('无法连接到 API 服务器，请检查网络和代理设置');
        }
      }
      throw error;
    }
  }

  /**
   * 估算输入 token 数（简单估算：按字符数 / 4）
   * 实际应使用 tokenizer，但为了简单起见使用估算
   */
  private estimateInputTokens(entries: ErrorLogEntry[]): number {
    const systemPrompt = buildBatchClassificationSystemPrompt(entries.length);
    const userPrompt = buildBatchClassificationUserPrompt(entries);
    return Math.ceil((systemPrompt + userPrompt).length / 4);
  }

  /**
   * 估算输出 token 数
   */
  private estimateOutputTokens(result: ClassificationResult): number {
    return Math.ceil(JSON.stringify(result).length / 4);
  }

  /**
   * 创建降级结果
   */
  private createFallbackResult(): ClassificationResult {
    return {
      impact_level: 'medium',
      responsible_party: '待确认',
      urgency_level: 'P2',
      workorder_description: '【API 调用失败，需人工确认】LLM 分类服务暂时不可用，请检查 API 配置和网络连接',
      reasoning: 'LLM API 调用失败，使用降级结果'
    };
  }

  /**
   * 获取 Token 使用统计
   */
  getTokenUsage(): TokenUsage {
    return {
      inputTokens: this.totalInputTokens,
      outputTokens: this.totalOutputTokens,
      totalTokens: this.totalInputTokens + this.totalOutputTokens,
    };
  }

  /**
   * 获取 API 调用次数
   */
  getApiCalls(): number {
    return this.totalApiCalls;
  }

  /**
   * 重置统计
   */
  resetStats(): void {
    this.totalInputTokens = 0;
    this.totalOutputTokens = 0;
    this.totalApiCalls = 0;
  }

  /**
   * 将数组分块
   */
  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }

  /**
   * 休眠
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * 创建 LLM 客户端实例
 */
export function createLLMClient(config: LLMClientConfig): LLMClient {
  return new LLMClient(config);
}

/**
 * Mock 模式：生成模拟分类结果（无 API Key 时使用）
 */
export function generateMockResults(entries: ErrorLogEntry[]): LLMClassifyResult {
  const results: ClassificationResult[] = entries.map((entry) => {
    // 基于错误码前缀生成合理的模拟结果
    let urgency: 'P0' | 'P1' | 'P2' | 'P3' = 'P2';
    let impact: 'high' | 'medium' | 'low' = 'medium';
    let responsibleParty = '待确认';

    const codePrefix = entry.error_code.split('_')[0];

    switch (codePrefix) {
      case 'AUTH':
        urgency = 'P1';
        responsibleParty = '信息科';
        break;
      case 'NET':
        urgency = 'P0';
        responsibleParty = '网络中心';
        impact = 'high';
        break;
      case 'HL7':
        urgency = 'P2';
        responsibleParty = 'LIS供应商';
        break;
      case 'HIS':
        urgency = 'P1';
        responsibleParty = 'HIS厂商';
        break;
      case 'MED':
        urgency = 'P2';
        responsibleParty = '业务科室';
        break;
      case 'DATA':
        urgency = 'P3';
        responsibleParty = '业务科室';
        impact = 'low';
        break;
      case 'INS':
        urgency = 'P1';
        responsibleParty = '医保平台';
        break;
      default:
        urgency = 'P2';
        responsibleParty = '待确认';
    }

    return {
      impact_level: impact,
      responsible_party: responsibleParty,
      urgency_level: urgency,
      workorder_description: `[MOCK] ${entry.interface_name} 接口发生错误（${entry.error_code}），建议联系 ${responsibleParty} 处理。错误信息：${entry.message.substring(0, 50)}...`,
      reasoning: 'Mock 模式生成：基于错误码前缀推断，仅供演示使用'
    };
  });

  return {
    results,
    tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    apiCalls: 0,
    errors: []
  };
}

export default { LLMClient, createLLMClient, generateMockResults };