import { ErrorLogEntry } from './csv-reader';
import { ClassificationResult } from './prompts';

/**
 * 责任方类型
 */
export type ResponsibleParty =
  | '信息科'
  | '网络中心'
  | '业务科室'
  | 'LIS供应商'
  | 'HIS厂商'
  | '医保平台'
  | 'EMR厂商'
  | 'PACS供应商'
  | '其他'
  | '待确认';

/**
 * 归因结果
 */
export interface AttributionResult {
  /** 责任方 */
  party: ResponsibleParty;
  /** 归因理由 */
  reason: string;
  /** 置信度：0.0 ~ 1.0 */
  confidence: number;
  /** 是否通过规则匹配 */
  matched: boolean;
  /** 匹配的错误码前缀（如果有） */
  matchedPrefix?: string;
}

/**
 * 错误码前缀 → 责任方 映射规则
 * 每个规则包含：前缀、正则表达式、对应责任方、归因理由模板、置信度
 */
interface AttributionRule {
  /** 错误码前缀（用于快速匹配） */
  prefix: string;
  /** 完整匹配正则（用于精确匹配） */
  pattern: RegExp;
  /** 对应责任方 */
  party: ResponsibleParty;
  /** 归因理由模板 */
  reasonTemplate: string;
  /** 置信度 */
  confidence: number;
}

/**
 * 错误信息关键词 → 责任方 映射（用于补充匹配）
 */
interface KeywordRule {
  keywords: string[];
  party: ResponsibleParty;
  reasonTemplate: string;
  confidence: number;
}

// ============================================================
// 错误码前缀映射规则
// ============================================================
const ATTRIBUTION_RULES: AttributionRule[] = [
  // 认证相关
  {
    prefix: 'AUTH',
    pattern: /^AUTH/i,
    party: '信息科',
    reasonTemplate: 'AUTH_前缀，认证/授权相关错误',
    confidence: 0.95
  },
  // 网络相关
  {
    prefix: 'NET',
    pattern: /^NET/i,
    party: '网络中心',
    reasonTemplate: 'NET_前缀，网络连接/传输相关错误',
    confidence: 0.95
  },
  // LIS供应商相关
  {
    prefix: 'HL7',
    pattern: /^HL7/i,
    party: 'LIS供应商',
    reasonTemplate: 'HL7_前缀，LIS接口通信相关错误',
    confidence: 0.90
  },
  // HIS厂商相关
  {
    prefix: 'HIS',
    pattern: /^HIS/i,
    party: 'HIS厂商',
    reasonTemplate: 'HIS_前缀，HIS系统内部错误',
    confidence: 0.85
  },
  // 医嘱/诊疗相关
  {
    prefix: 'MED',
    pattern: /^MED/i,
    party: '业务科室',
    reasonTemplate: 'MED_前缀，医嘱/诊疗数据相关错误',
    confidence: 0.85
  },
  // 数据格式相关
  {
    prefix: 'DATA',
    pattern: /^DATA/i,
    party: '业务科室',
    reasonTemplate: 'DATA_前缀，数据格式/校验相关错误',
    confidence: 0.85
  },
  // 医保平台相关
  {
    prefix: 'INS',
    pattern: /^INS/i,
    party: '医保平台',
    reasonTemplate: 'INS_前缀，医保结算/接口相关错误',
    confidence: 0.90
  },
  // EMR厂商相关
  {
    prefix: 'EMR',
    pattern: /^EMR/i,
    party: 'EMR厂商',
    reasonTemplate: 'EMR_前缀，电子病历系统相关错误',
    confidence: 0.85
  },
  // PACS供应商相关
  {
    prefix: 'PACS',
    pattern: /^PACS/i,
    party: 'PACS供应商',
    reasonTemplate: 'PACS_前缀，影像系统接口相关错误',
    confidence: 0.85
  },
  // SQL/数据库相关（通常为信息科）
  {
    prefix: 'SQL',
    pattern: /^SQL/i,
    party: '信息科',
    reasonTemplate: 'SQL_前缀，数据库操作相关错误',
    confidence: 0.90
  },
  // TIMEOUT超时相关（可能是网络或对方系统）
  {
    prefix: 'TIMEOUT',
    pattern: /^TIMEOUT/i,
    party: '其他',
    reasonTemplate: 'TIMEOUT_前缀，接口超时，需结合 message 判断具体责任方',
    confidence: 0.50
  },
  // HTTP状态码相关
  {
    prefix: 'HTTP',
    pattern: /^HTTP/i,
    party: '其他',
    reasonTemplate: 'HTTP_前缀，HTTP协议层错误，需结合 message 判断具体责任方',
    confidence: 0.40
  },
  // SSL/TLS相关
  {
    prefix: 'SSL',
    pattern: /^SSL/i,
    party: '信息科',
    reasonTemplate: 'SSL/TLS_前缀，安全连接相关错误',
    confidence: 0.90
  }
];

// ============================================================
// 错误信息关键词映射规则（用于补充匹配）
// ============================================================
const KEYWORD_RULES: KeywordRule[] = [
  // 网络相关关键词
  {
    keywords: ['connection refused', 'connection timeout', 'network unreachable', 'connect failed', '网络不可达', '连接超时', '连接被拒绝', '网络错误'],
    party: '网络中心',
    reasonTemplate: '错误信息含网络相关关键词',
    confidence: 0.70
  },
  // 认证相关关键词
  {
    keywords: ['unauthorized', 'authentication', 'token expired', 'invalid token', 'credential', '认证失败', '令牌过期', '未授权', '权限不足'],
    party: '信息科',
    reasonTemplate: '错误信息含认证相关关键词',
    confidence: 0.75
  },
  // LIS/检验系统相关
  {
    keywords: ['lis', 'laboratory', 'lab result', '检验', '检验系统', '标本'],
    party: 'LIS供应商',
    reasonTemplate: '错误信息含LIS/检验相关关键词',
    confidence: 0.70
  },
  // PACS/影像相关
  {
    keywords: ['pacs', 'imaging', 'dicom', 'radiology', '影像', 'PACS', '图像传输'],
    party: 'PACS供应商',
    reasonTemplate: '错误信息含影像/PACS相关关键词',
    confidence: 0.70
  },
  // 医保相关
  {
    keywords: ['医保', 'insurance', 'insur', 'drg', 'dip', '结算', '计费'],
    party: '医保平台',
    reasonTemplate: '错误信息含医保相关关键词',
    confidence: 0.75
  },
  // 数据库相关
  {
    keywords: ['database', 'db error', 'sql error', 'deadlock', '数据库', '死锁', '主键冲突'],
    party: '信息科',
    reasonTemplate: '错误信息含数据库相关关键词',
    confidence: 0.75
  },
  // 格式/解析相关
  {
    keywords: ['parse error', 'invalid json', 'format error', 'schema', 'malformed', '格式错误', '解析失败', 'JSON错误'],
    party: '业务科室',
    reasonTemplate: '错误信息含数据格式相关关键词',
    confidence: 0.65
  },
  // 接口不存在
  {
    keywords: ['not found', '404', 'endpoint not found', '接口不存在', '路径不存在'],
    party: '信息科',
    reasonTemplate: '错误信息含接口不存在相关关键词',
    confidence: 0.70
  }
];

/**
 * 通过错误码前缀匹配责任方
 */
export function matchByErrorCode(errorCode: string): AttributionResult | null {
  if (!errorCode || errorCode.trim() === '') {
    return null;
  }

  const upperCode = errorCode.toUpperCase();

  for (const rule of ATTRIBUTION_RULES) {
    if (upperCode.startsWith(rule.prefix) || rule.pattern.test(errorCode)) {
      return {
        party: rule.party,
        reason: rule.reasonTemplate,
        confidence: rule.confidence,
        matched: true,
        matchedPrefix: rule.prefix
      };
    }
  }

  return null;
}

/**
 * 通过错误信息关键词匹配责任方
 */
export function matchByMessageKeywords(message: string): AttributionResult | null {
  if (!message || message.trim() === '') {
    return null;
  }

  const lowerMessage = message.toLowerCase();

  for (const rule of KEYWORD_RULES) {
    for (const keyword of rule.keywords) {
      if (lowerMessage.includes(keyword.toLowerCase())) {
        return {
          party: rule.party,
          reason: rule.reasonTemplate,
          confidence: rule.confidence,
          matched: false // 关键词匹配置信度较低
        };
      }
    }
  }

  return null;
}

/**
 * 核心归因函数：对单条错误日志进行规则归因
 * 返回归因结果（不修改原始条目）
 */
export function attributeError(entry: ErrorLogEntry): AttributionResult {
  // Step 1: 先尝试错误码前缀匹配（高置信度）
  const codeResult = matchByErrorCode(entry.error_code);
  if (codeResult && codeResult.confidence >= 0.80) {
    return codeResult;
  }

  // Step 2: 尝试错误信息关键词匹配（较低置信度）
  const keywordResult = matchByMessageKeywords(entry.message);
  if (keywordResult) {
    return keywordResult;
  }

  // Step 3: 如果错误码有结果但置信度不够，结合关键词进一步判断
  if (codeResult && codeResult.confidence < 0.80) {
    const keywordFallback = matchByMessageKeywords(entry.message);
    if (keywordFallback) {
      // 如果两者一致，提升置信度
      if (keywordFallback.party === codeResult.party) {
        return {
          ...codeResult,
          confidence: Math.min(0.90, codeResult.confidence + 0.15),
          reason: `${codeResult.reason}；同时错误信息含相关关键词`
        };
      }
    }
    // 返回错误码匹配结果（即使置信度不高）
    return codeResult;
  }

  // Step 4: 无法归因，标记为待确认
  return {
    party: '待确认',
    reason: '无法通过规则归因，需人工确认',
    confidence: 0.0,
    matched: false
  };
}

/**
 * 融合 LLM 分类结果与规则归因
 * 策略：LLM 结果优先，规则作为补充和兜底
 */
export function fuseWithLLMResult(
  entry: ErrorLogEntry,
  llmResult: ClassificationResult
): ClassificationResult {
  // 通过规则获取归因
  const ruleAttribution = attributeError(entry);

  // 如果 LLM 返回了有效责任方，以 LLM 为准
  if (llmResult && llmResult.responsible_party && llmResult.responsible_party !== '未知' && llmResult.responsible_party !== '待确认') {
    // 规则归因结果作为补充说明（附加在 reasoning 中）
    if (ruleAttribution.matched && ruleAttribution.confidence >= 0.80) {
      // 规则高置信度匹配时，在 reasoning 中标注规则归因供参考
      const fusedReasoning = `[规则归因参考: ${ruleAttribution.party}（${ruleAttribution.reason}，置信度${Math.round(ruleAttribution.confidence * 100)}%）] ${llmResult.reasoning}`;
      return {
        ...llmResult,
        reasoning: fusedReasoning
      };
    }
    // 规则匹配度低或未匹配，直接使用 LLM 结果
    return llmResult;
  }

  // LLM 返回"未知"或"待确认"时，使用规则归因结果
  if (ruleAttribution.party !== '待确认') {
    return {
      ...llmResult,
      responsible_party: ruleAttribution.party,
      reasoning: `[规则归因补充: ${ruleAttribution.party} - ${ruleAttribution.reason}，置信度${Math.round(ruleAttribution.confidence * 100)}%] ${llmResult.reasoning}`
    };
  }

  // 两者都无法归因，返回 LLM 结果（带待确认标记）
  return {
    ...llmResult,
    responsible_party: '待确认',
    reasoning: `[警告] 规则归因失败，LLM归因不确定: ${llmResult.reasoning}`
  };
}

/**
 * 批量归因：对多条错误日志进行规则归因
 */
export function attributeErrors(entries: ErrorLogEntry[]): Map<string, AttributionResult> {
  const results = new Map<string, AttributionResult>();

  for (const entry of entries) {
    const key = `${entry.error_code}-${entry.timestamp}-${entry.interface_name}`;
    results.set(key, attributeError(entry));
  }

  return results;
}

/**
 * 统计归因结果分布
 */
export function summarizeAttributions(results: Map<string, AttributionResult>): {
  partyCounts: Record<ResponsibleParty, number>;
  avgConfidence: number;
  unmatchedCount: number;
} {
  const partyCounts: Record<ResponsibleParty, number> = {
    '信息科': 0,
    '网络中心': 0,
    '业务科室': 0,
    'LIS供应商': 0,
    'HIS厂商': 0,
    '医保平台': 0,
    'EMR厂商': 0,
    'PACS供应商': 0,
    '其他': 0,
    '待确认': 0
  };

  let totalConfidence = 0;
  let matchedCount = 0;

  for (const result of results.values()) {
    partyCounts[result.party]++;
    totalConfidence += result.confidence;
    if (result.matched) {
      matchedCount++;
    }
  }

  const count = results.size || 1;
  return {
    partyCounts,
    avgConfidence: totalConfidence / count,
    unmatchedCount: results.size - matchedCount
  };
}

export default {
  matchByErrorCode,
  matchByMessageKeywords,
  attributeError,
  fuseWithLLMResult,
  attributeErrors,
  summarizeAttributions
};
