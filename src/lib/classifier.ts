import { ErrorLogEntry } from './csv-reader';
import { ClassificationResult } from './prompts';
import { LLMClient, createLLMClient, generateMockResults } from './llm-client';

/**
 * 分类引擎配置选项
 */
export interface ClassifyOptions {
  /** OpenAI API Key（不设置则使用 mock 模式） */
  apiKey?: string;
  /** API 基础 URL（可选，默认使用 OpenAI 官方地址） */
  baseUrl?: string;
  /** 模型名称（默认 gpt-4o-mini） */
  model?: string;
  /** 批量大小（默认 20 条/批） */
  batchSize?: number;
  /** 最大重试次数（默认 3） */
  maxRetries?: number;
  /** 进度回调函数 */
  onProgress?: (current: number, total: number, results: ClassificationResult[]) => void;
}

/**
 * 分类引擎默认配置
 */
const DEFAULT_OPTIONS: Required<ClassifyOptions> = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  batchSize: 20,
  maxRetries: 3,
  onProgress: () => {},
};

/**
 * 分类结果（含原始日志引用）
 */
export interface ClassificationResultWithEntry extends ClassificationResult {
  /** 对应的原始日志条目 */
  entry: ErrorLogEntry;
}

/**
 * 验证分类结果字段完整性
 */
function validateAndNormalizeResult(
  result: ClassificationResult,
  index: number
): ClassificationResult {
  const validated: ClassificationResult = {
    impact_level: 'medium',
    responsible_party: '待确认',
    urgency_level: 'P2',
    workorder_description: result.workorder_description || '【字段缺失】自动分类结果，字段不完整',
    reasoning: result.reasoning || '验证层：字段缺失，使用默认值填充',
  };

  // 验证 impact_level
  if (result.impact_level && ['high', 'medium', 'low'].includes(result.impact_level)) {
    validated.impact_level = result.impact_level;
  }

  // 验证 responsible_party
  if (result.responsible_party && result.responsible_party.trim() !== '') {
    validated.responsible_party = result.responsible_party.trim();
  }

  // 验证 urgency_level
  if (result.urgency_level && ['P0', 'P1', 'P2', 'P3'].includes(result.urgency_level)) {
    validated.urgency_level = result.urgency_level;
  }

  // 验证 workorder_description
  if (result.workorder_description && result.workorder_description.trim() !== '') {
    validated.workorder_description = result.workorder_description.trim();
  }

  // 验证 reasoning
  if (result.reasoning && result.reasoning.trim() !== '') {
    validated.reasoning = result.reasoning.trim();
  }

  return validated;
}

/**
 * 验证整个结果数组的完整性
 */
function validateResults(results: ClassificationResult[], entries: ErrorLogEntry[]): ClassificationResult[] {
  if (results.length !== entries.length) {
    console.warn(
      `⚠️ 分类结果数量（${results.length}）与输入条目数量（${entries.length}）不匹配，将用默认值填充`
    );
  }

  const validatedResults: ClassificationResult[] = [];

  for (let i = 0; i < entries.length; i++) {
    if (i < results.length) {
      validatedResults.push(validateAndNormalizeResult(results[i], i));
    } else {
      // 数量不足时用默认值填充
      validatedResults.push({
        impact_level: 'medium',
        responsible_party: '待确认',
        urgency_level: 'P2',
        workorder_description: `【自动填充】无法获取 ${entries[i].error_code} 的分类结果，请人工确认`,
        reasoning: '验证层：结果数量不足，使用默认值填充',
      });
    }
  }

  return validatedResults;
}

/**
 * 分类引擎主函数
 * 串联 CSV 读取 → 批量分块 → LLM 分类 → 结果聚合 → 验证层
 *
 * @param entries 错误日志条目数组
 * @param options 分类配置选项
 * @returns 分类结果数组
 */
export async function classifyErrors(
  entries: ErrorLogEntry[],
  options: ClassifyOptions = {}
): Promise<ClassificationResult[]> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const total = entries.length;

  if (total === 0) {
    console.log('⚠️ 没有需要分类的错误日志条目');
    return [];
  }

  console.log(`\n📊 开始分类引擎处理（${total} 条错误日志）`);

  // 检查是否使用 mock 模式
  const isMockMode = !opts.apiKey || opts.apiKey.trim() === '';

  let allResults: ClassificationResult[] = [];

  if (isMockMode) {
    console.log('🔧 [MOCK MODE] 未检测到 API Key，使用模拟分类结果');
    console.log('   （生产环境请设置 OPENAI_API_KEY 环境变量）\n');

    // 使用 mock 模式生成结果
    const mockResult = generateMockResults(entries);
    allResults = mockResult.results;

    // 模拟进度回调
    for (let i = 0; i < total; i += opts.batchSize) {
      const current = Math.min(i + opts.batchSize, total);
      const progressResults = allResults.slice(0, current);
      opts.onProgress(current, total, progressResults);
      // mock 模式下快速模拟进度
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } else {
    // 使用真实的 LLM 分类
    const llmClient = createLLMClient({
      apiKey: opts.apiKey,
      baseUrl: opts.baseUrl,
      model: opts.model,
      batchSize: opts.batchSize,
      maxRetries: opts.maxRetries,
    });

    console.log(`🤖 使用模型: ${opts.model}`);
    console.log(`📦 批量大小: ${opts.batchSize}\n`);

    try {
      const llmResult = await llmClient.classifyBatch(entries);

      allResults = llmResult.results;

      // 显示 token 使用统计
      console.log(`\n📈 Token 使用统计:`);
      console.log(`   输入: ${llmResult.tokenUsage.inputTokens} tokens`);
      console.log(`   输出: ${llmResult.tokenUsage.outputTokens} tokens`);
      console.log(`   总计: ${llmResult.tokenUsage.totalTokens} tokens`);
      console.log(`   API 调用次数: ${llmResult.apiCalls}`);

      // 显示错误（如有）
      if (llmResult.errors.length > 0) {
        console.warn(`\n⚠️ 部分批次处理失败:`);
        for (const err of llmResult.errors) {
          console.warn(`   - ${err}`);
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(`\n❌ LLM 分类失败: ${errorMessage}`);
      console.warn('⚠️  回退到模拟分类结果...');

      // 降级到 mock 模式
      const mockResult = generateMockResults(entries);
      allResults = mockResult.results;
    }
  }

  // 验证结果完整性
  console.log('\n🔍 验证分类结果...');
  const validatedResults = validateResults(allResults, entries);

  // 最终进度回调
  opts.onProgress(total, total, validatedResults);

  // 统计各紧急度分布
  const urgencyStats = {
    P0: validatedResults.filter(r => r.urgency_level === 'P0').length,
    P1: validatedResults.filter(r => r.urgency_level === 'P1').length,
    P2: validatedResults.filter(r => r.urgency_level === 'P2').length,
    P3: validatedResults.filter(r => r.urgency_level === 'P3').length,
  };

  console.log(`\n✅ 分类完成！结果统计:`);
  console.log(`   P0（紧急）: ${urgencyStats.P0} 条`);
  console.log(`   P1（高优）: ${urgencyStats.P1} 条`);
  console.log(`   P2（中优）: ${urgencyStats.P2} 条`);
  console.log(`   P3（低优）: ${urgencyStats.P3} 条`);

  return validatedResults;
}

/**
 * 创建带原始条目的分类结果（便于后续处理）
 */
export function attachEntriesToResults(
  entries: ErrorLogEntry[],
  results: ClassificationResult[]
): ClassificationResultWithEntry[] {
  return results.map((result, index) => ({
    ...result,
    entry: entries[index] || {
      error_code: 'UNKNOWN',
      message: '原始条目缺失',
      interface_name: 'UNKNOWN',
      timestamp: new Date().toISOString(),
      source_system: 'UNKNOWN',
      raw: {},
    },
  }));
}

export default { classifyErrors, attachEntriesToResults };