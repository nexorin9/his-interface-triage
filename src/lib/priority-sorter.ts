import { ClassificationResult } from './prompts';
import { ErrorLogEntry } from './csv-reader';

/**
 * 紧急度级别枚举
 */
export type UrgencyLevel = 'P0' | 'P1' | 'P2' | 'P3';

/**
 * 影响面级别枚举
 */
export type ImpactLevel = 'high' | 'medium' | 'low';

/**
 * 排序后的分类结果（含原始日志条目）
 */
export interface SortedClassificationResult extends ClassificationResult {
  /** 原始错误日志条目 */
  entry: ErrorLogEntry;
  /** 综合排序分数（用于调试） */
  sortScore: number;
}

/**
 * 统计摘要
 */
export interface PrioritySummary {
  /** 总条数 */
  total: number;
  /** 各紧急度级别数量 */
  urgencyCounts: Record<UrgencyLevel, number>;
  /** 各影响面级别数量 */
  impactCounts: Record<ImpactLevel, number>;
  /** 各责任方数量 */
  responsiblePartyCounts: Record<string, number>;
  /** 紧急度级别列表 */
  urgencyLevels: UrgencyLevel[];
  /** 影响面级别列表 */
  impactLevels: ImpactLevel[];
}

/**
 * 排序选项
 */
export interface SortOptions {
  /** 最小紧急度级别（只输出 >= 此级别的结果） */
  minUrgency?: UrgencyLevel;
  /** 最大紧急度级别（只输出 <= 此级别的结果） */
  maxUrgency?: UrgencyLevel;
  /** 只保留指定责任方 */
  filterByParty?: string;
  /** 只保留指定影响面 */
  filterByImpact?: ImpactLevel;
}

/**
 * 紧急度级别优先级映射
 */
const URGENCY_PRIORITY: Record<UrgencyLevel, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

/**
 * 影响面级别优先级映射
 */
const IMPACT_PRIORITY: Record<ImpactLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/**
 * 获取紧急度级别数组（用于统计）
 */
export function getUrgencyLevels(): UrgencyLevel[] {
  return ['P0', 'P1', 'P2', 'P3'];
}

/**
 * 获取影响面级别数组（用于统计）
 */
export function getImpactLevels(): ImpactLevel[] {
  return ['high', 'medium', 'low'];
}

/**
 * 计算综合排序分数
 * 分数越低越紧急：P0_high = 0, P0_medium = 1, P0_low = 2, P1_high = 3, ...
 */
export function calculateSortScore(urgencyLevel: UrgencyLevel, impactLevel: ImpactLevel): number {
  const urgencyScore = URGENCY_PRIORITY[urgencyLevel];
  const impactScore = IMPACT_PRIORITY[impactLevel];
  // 每个紧急度级别内，影响面占 3 个等级
  return urgencyScore * 3 + impactScore;
}

/**
 * 判断紧急度级别是否符合过滤条件
 */
export function isUrgencyInRange(
  urgency: UrgencyLevel,
  minUrgency?: UrgencyLevel,
  maxUrgency?: UrgencyLevel
): boolean {
  const urgencyValue = URGENCY_PRIORITY[urgency];

  if (minUrgency !== undefined) {
    const minValue = URGENCY_PRIORITY[minUrgency];
    // urgencyValue > minValue means less urgent (higher number), filter those out
    if (urgencyValue > minValue) return false;
  }

  if (maxUrgency !== undefined) {
    const maxValue = URGENCY_PRIORITY[maxUrgency];
    if (urgencyValue > maxValue) return false;
  }

  return true;
}

/**
 * 排序函数：按紧急度和影响面排序
 * 排序规则：P0 > P1 > P2 > P3，同级别内 high > medium > low
 */
export function sortByPriority(
  results: SortedClassificationResult[]
): SortedClassificationResult[] {
  return [...results].sort((a, b) => {
    // 首先按紧急度排序
    const urgencyDiff = URGENCY_PRIORITY[a.urgency_level] - URGENCY_PRIORITY[b.urgency_level];
    if (urgencyDiff !== 0) return urgencyDiff;

    // 同紧急度级别内，按影响面排序
    return IMPACT_PRIORITY[a.impact_level] - IMPACT_PRIORITY[b.impact_level];
  });
}

/**
 * 过滤分类结果
 */
export function filterResults(
  results: SortedClassificationResult[],
  options: SortOptions
): SortedClassificationResult[] {
  let filtered = results;

  // 按紧急度范围过滤
  if (options.minUrgency !== undefined || options.maxUrgency !== undefined) {
    filtered = filtered.filter(r =>
      isUrgencyInRange(r.urgency_level, options.minUrgency, options.maxUrgency)
    );
  }

  // 按责任方过滤
  if (options.filterByParty !== undefined) {
    const party = options.filterByParty.toLowerCase();
    filtered = filtered.filter(r =>
      r.responsible_party.toLowerCase().includes(party)
    );
  }

  // 按影响面过滤
  if (options.filterByImpact !== undefined) {
    filtered = filtered.filter(r => r.impact_level === options.filterByImpact);
  }

  return filtered;
}

/**
 * 生成统计摘要
 */
export function generateSummary(results: SortedClassificationResult[]): PrioritySummary {
  const urgencyCounts: Record<UrgencyLevel, number> = {
    P0: 0,
    P1: 0,
    P2: 0,
    P3: 0,
  };

  const impactCounts: Record<ImpactLevel, number> = {
    high: 0,
    medium: 0,
    low: 0,
  };

  const responsiblePartyCounts: Record<string, number> = {};

  for (const result of results) {
    // 统计紧急度
    urgencyCounts[result.urgency_level]++;

    // 统计影响面
    impactCounts[result.impact_level]++;

    // 统计责任方
    const party = result.responsible_party;
    responsiblePartyCounts[party] = (responsiblePartyCounts[party] || 0) + 1;
  }

  return {
    total: results.length,
    urgencyCounts,
    impactCounts,
    responsiblePartyCounts,
    urgencyLevels: getUrgencyLevels(),
    impactLevels: getImpactLevels(),
  };
}

/**
 * 将分类结果转换为带排序分数的 SortedClassificationResult
 */
export function attachSortScore(
  results: ClassificationResult[],
  entries: ErrorLogEntry[]
): SortedClassificationResult[] {
  return results.map((result, index) => {
    const entry = entries[index] || {
      error_code: 'UNKNOWN',
      message: '原始条目缺失',
      interface_name: 'UNKNOWN',
      timestamp: new Date().toISOString(),
      source_system: 'UNKNOWN',
      raw: {},
    };

    return {
      ...result,
      entry,
      sortScore: calculateSortScore(result.urgency_level, result.impact_level),
    };
  });
}

/**
 * 主排序函数：排序 + 过滤 + 统计
 */
export function sortAndFilterResults(
  results: ClassificationResult[],
  entries: ErrorLogEntry[],
  options: SortOptions = {}
): {
  sortedResults: SortedClassificationResult[];
  summary: PrioritySummary;
} {
  // 附加排序分数
  let processed = attachSortScore(results, entries);

  // 过滤
  processed = filterResults(processed, options);

  // 排序
  const sortedResults = sortByPriority(processed);

  // 生成统计摘要
  const summary = generateSummary(sortedResults);

  return { sortedResults, summary };
}

/**
 * 打印统计摘要到控制台
 */
export function printSummary(summary: PrioritySummary): void {
  console.log('\n📊 分类结果统计:');
  console.log(`   总条数: ${summary.total}`);

  console.log('\n   紧急度分布:');
  for (const level of summary.urgencyLevels) {
    const count = summary.urgencyCounts[level];
    const bar = '█'.repeat(count) + '░'.repeat(Math.max(0, 10 - count));
    const label = level === 'P0' ? '紧急' : level === 'P1' ? '高优' : level === 'P2' ? '中优' : '低优';
    console.log(`   ${level}（${label}）: ${count} ${bar}`);
  }

  console.log('\n   影响面分布:');
  for (const level of summary.impactLevels) {
    const count = summary.impactCounts[level];
    const label = level === 'high' ? '高' : level === 'medium' ? '中' : '低';
    console.log(`   ${level}（${label}）: ${count}`);
  }

  console.log('\n   责任方分布:');
  const parties = Object.entries(summary.responsiblePartyCounts)
    .sort((a, b) => b[1] - a[1]);
  for (const [party, count] of parties) {
    console.log(`   ${party}: ${count}`);
  }
}

export default {
  sortAndFilterResults,
  attachSortScore,
  generateSummary,
  printSummary,
  sortByPriority,
  filterResults,
  calculateSortScore,
  getUrgencyLevels,
  getImpactLevels,
};