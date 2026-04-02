import { ErrorLogEntry } from './csv-reader';

/**
 * 分类结果接口
 */
export interface ClassificationResult {
  /** 业务影响面 */
  impact_level: 'high' | 'medium' | 'low';
  /** 责任方 */
  responsible_party: string;
  /** 紧急度级别 */
  urgency_level: 'P0' | 'P1' | 'P2' | 'P3';
  /** 可直接粘贴进工单的描述 */
  workorder_description: string;
  /** 分类推理过程 */
  reasoning: string;
}

/**
 * 紧急度级别说明
 */
export const URGENCY_LEVELS = {
  P0: '紧急（系统级故障，影响全院业务，需立即处理）',
  P1: '高优（核心接口故障，影响科室业务，需当天处理）',
  P2: '中优（辅助接口故障，影响部分功能，需尽快处理）',
  P3: '低优（边缘接口故障，影响有限，可定期处理）'
} as const;

/**
 * 影响面级别说明
 */
export const IMPACT_LEVELS = {
  high: '影响全院或多个科室的核心业务',
  medium: '影响单个科室或特定业务线',
  low: '影响有限，局部或少量用户'
} as const;

/**
 * 生成单条分类的系统提示词
 */
export function buildSingleClassificationSystemPrompt(): string {
  return `你是一个 HIS 接口告警分诊专家，负责将接口错误日志分类到合适的工单类别。

## 你的任务
分析每条错误日志，按三个维度进行分类：
1. **业务影响面**（impact_level）：high / medium / low
2. **责任方**（responsible_party）：信息科 / 网络中心 / 业务科室 / LIS供应商 / HIS厂商 / 医保平台 / 其他
3. **紧急度**（urgency_level）：P0 / P1 / P2 / P3

## 紧急度定义
- P0：紧急，系统级故障，影响全院业务，需立即处理
- P1：高优，核心接口故障，影响科室业务，需当天处理
- P2：中优，辅助接口故障，影响部分功能，需尽快处理
- P3：低优，边缘接口故障，影响有限，可定期处理

## 影响面定义
- high：影响全院或多个科室的核心业务
- medium：影响单个科室或特定业务线
- low：影响有限，局部或少量用户

## 责任方判断规则
根据错误码前缀和错误信息判断：
- AUTH_*：信息科（认证相关）
- NET_*：网络中心（网络连接相关）
- HL7_*：LIS供应商（LIS接口相关）
- HIS_*：HIS厂商（HIS系统相关）
- MED_*：业务科室（医嘱/诊疗相关）
- DATA_*：业务科室（数据格式相关）
- INS_*：医保平台（医保结算相关）
- 未知前缀：根据 message 内容推断

## 输出格式
必须输出合法的 JSON 对象，不要包含任何其他文字：
{
  "impact_level": "high|medium|low",
  "responsible_party": "责任方名称",
  "urgency_level": "P0|P1|P2|P3",
  "workorder_description": "可直接粘贴进工单的描述，包含：错误现象、影响范围、建议排查步骤",
  "reasoning": "分类推理过程简要说明"
}

## 注意事项
- workorder_description 应该简洁专业，便于工单处理人员快速理解和处理
- 避免使用"可能""也许"等模糊词汇
- 如果信息不足，根据最坏情况假设定级`;
}

/**
 * 生成单条分类的用户提示词
 */
export function buildSingleClassificationUserPrompt(entry: ErrorLogEntry): string {
  const httpStatusInfo = entry.http_status ? `，HTTP状态码: ${entry.http_status}` : '';
  return `错误日志：
- 错误码：${entry.error_code}
- 接口名称：${entry.interface_name}
- 来源系统：${entry.source_system}
- 错误信息：${entry.message}
- 时间戳：${entry.timestamp}${httpStatusInfo}`;
}

/**
 * 生成批量分类的系统提示词
 */
export function buildBatchClassificationSystemPrompt(batchSize: number): string {
  return `你是一个 HIS 接口告警分诊专家，负责将多条接口错误日志批量分类。

## 你的任务
对以下 ${batchSize} 条错误日志进行分类，每条日志按三个维度分类：
1. **业务影响面**（impact_level）：high / medium / low
2. **责任方**（responsible_party）：信息科 / 网络中心 / 业务科室 / LIS供应商 / HIS厂商 / 医保平台 / 其他
3. **紧急度**（urgency_level）：P0 / P1 / P2 / P3

## 紧急度定义
- P0：紧急，系统级故障，影响全院业务，需立即处理
- P1：高优，核心接口故障，影响科室业务，需当天处理
- P2：中优，辅助接口故障，影响部分功能，需尽快处理
- P3：低优，边缘接口故障，影响有限，可定期处理

## 影响面定义
- high：影响全院或多个科室的核心业务
- medium：影响单个科室或特定业务线
- low：影响有限，局部或少量用户

## 责任方判断规则
根据错误码前缀和错误信息判断：
- AUTH_*：信息科（认证相关）
- NET_*：网络中心（网络连接相关）
- HL7_*：LIS供应商（LIS接口相关）
- HIS_*：HIS厂商（HIS系统相关）
- MED_*：业务科室（医嘱/诊疗相关）
- DATA_*：业务科室（数据格式相关）
- INS_*：医保平台（医保结算相关）
- 未知前缀：根据 message 内容推断

## 输出格式
必须输出合法的 JSON 数组，不要包含任何其他文字。数组中每个对象对应一条错误日志的分类结果：
[
  {
    "impact_level": "high|medium|low",
    "responsible_party": "责任方名称",
    "urgency_level": "P0|P1|P2|P3",
    "workorder_description": "可直接粘贴进工单的描述",
    "reasoning": "分类推理过程简要说明"
  },
  ...
]

## 注意事项
- 数组长度必须等于输入的错误日志条数（${batchSize}条）
- workorder_description 应该简洁专业，便于工单处理人员快速理解
- 避免使用"可能""也许"等模糊词汇
- 如果信息不足，根据最坏情况假设定级`;
}

/**
 * 生成批量分类的用户提示词
 */
export function buildBatchClassificationUserPrompt(entries: ErrorLogEntry[]): string {
  const entriesText = entries
    .map((entry, index) => {
      const httpStatusInfo = entry.http_status ? `，HTTP状态码: ${entry.http_status}` : '';
      return `【日志${index + 1}】
- 错误码：${entry.error_code}
- 接口名称：${entry.interface_name}
- 来源系统：${entry.source_system}
- 错误信息：${entry.message}
- 时间戳：${entry.timestamp}${httpStatusInfo}`;
    })
    .join('\n\n');

  return `错误日志列表（共${entries.length}条）：\n\n${entriesText}`;
}

/**
 * 解析 LLM 返回的 JSON 结果（单条）
 */
export function parseSingleClassificationResult(rawOutput: string): ClassificationResult {
  try {
    // 尝试提取 JSON 对象
    const jsonMatch = rawOutput.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('未找到有效的 JSON 对象');
    }

    const result = JSON.parse(jsonMatch[0]);

    // 验证并规范化字段
    return {
      impact_level: normalizeImpactLevel(result.impact_level),
      responsible_party: String(result.responsible_party || '未知'),
      urgency_level: normalizeUrgencyLevel(result.urgency_level),
      workorder_description: String(result.workorder_description || '无描述'),
      reasoning: String(result.reasoning || '无推理说明')
    };
  } catch (error) {
    // 解析失败时返回默认值
    console.warn(`JSON 解析失败: ${error instanceof Error ? error.message : '未知错误'}，原始输出: ${rawOutput.substring(0, 200)}`);
    return createFallbackClassificationResult();
  }
}

/**
 * 解析 LLM 返回的 JSON 结果（批量）
 */
export function parseBatchClassificationResult(
  rawOutput: string,
  expectedCount: number
): ClassificationResult[] {
  try {
    // 尝试提取 JSON 数组
    const jsonMatch = rawOutput.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error('未找到有效的 JSON 数组');
    }

    const results = JSON.parse(jsonMatch[0]);

    if (!Array.isArray(results)) {
      throw new Error('JSON 不是数组格式');
    }

    // 验证每条结果
    const validatedResults: ClassificationResult[] = [];
    for (let i = 0; i < results.length; i++) {
      const item = results[i];
      try {
        validatedResults.push({
          impact_level: normalizeImpactLevel(item.impact_level),
          responsible_party: String(item.responsible_party || '未知'),
          urgency_level: normalizeUrgencyLevel(item.urgency_level),
          workorder_description: String(item.workorder_description || '无描述'),
          reasoning: String(item.reasoning || '无推理说明')
        });
      } catch {
        // 单条解析失败，使用默认值
        validatedResults.push(createFallbackClassificationResult());
      }
    }

    // 如果结果数量不足，用默认值填充
    while (validatedResults.length < expectedCount) {
      validatedResults.push(createFallbackClassificationResult());
    }

    // 如果结果数量超出，截断
    if (validatedResults.length > expectedCount) {
      validatedResults.length = expectedCount;
    }

    return validatedResults;
  } catch (error) {
    console.warn(`批量 JSON 解析失败: ${error instanceof Error ? error.message : '未知错误'}，生成默认值数组`);
    // 返回默认值数组
    return Array(expectedCount).fill(null).map(() => createFallbackClassificationResult());
  }
}

/**
 * 规范化影响面级别
 */
function normalizeImpactLevel(value: unknown): 'high' | 'medium' | 'low' {
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    if (lower === 'high' || lower === 'h' || lower === '高') return 'high';
    if (lower === 'medium' || lower === 'm' || lower === '中') return 'medium';
    if (lower === 'low' || lower === 'l' || lower === '低') return 'low';
  }
  console.warn(`无法解析 impact_level: ${value}，使用默认值 'medium'`);
  return 'medium';
}

/**
 * 规范化紧急度级别
 */
function normalizeUrgencyLevel(value: unknown): 'P0' | 'P1' | 'P2' | 'P3' {
  if (typeof value === 'string') {
    const upper = value.toUpperCase();
    if (upper === 'P0' || upper === 'P0：紧急') return 'P0';
    if (upper === 'P1' || upper === 'P1：高优') return 'P1';
    if (upper === 'P2' || upper === 'P2：中优') return 'P2';
    if (upper === 'P3' || upper === 'P3：低优') return 'P3';
  }
  console.warn(`无法解析 urgency_level: ${value}，使用默认值 'P2'`);
  return 'P2';
}

/**
 * 创建默认分类结果（用于解析失败时）
 */
function createFallbackClassificationResult(): ClassificationResult {
  return {
    impact_level: 'medium',
    responsible_party: '待确认',
    urgency_level: 'P2',
    workorder_description: '【自动分类失败，需人工确认】接口错误，详情请查看原始错误信息',
    reasoning: 'LLM 输出解析失败，使用默认值'
  };
}

export default {
  buildSingleClassificationSystemPrompt,
  buildSingleClassificationUserPrompt,
  buildBatchClassificationSystemPrompt,
  buildBatchClassificationUserPrompt,
  parseSingleClassificationResult,
  parseBatchClassificationResult
};
