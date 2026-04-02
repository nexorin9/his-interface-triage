import { SortedClassificationResult, PrioritySummary, generateSummary } from '../priority-sorter';
import { ClassifiedResultWithCustomDesc } from '../../index';

/**
 * 彩色输出配置
 */
const Colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  dim: '\x1b[2m',
  white: '\x1b[37m',
};

/**
 * 获取紧急度对应的颜色
 */
function getUrgencyColor(urgency: string): string {
  switch (urgency) {
    case 'P0': return Colors.red;
    case 'P1': return Colors.yellow;
    case 'P2': return Colors.cyan;
    case 'P3': return Colors.green;
    default: return Colors.white;
  }
}

/**
 * 获取紧急度对应的标签
 */
function getUrgencyLabel(urgency: string): string {
  switch (urgency) {
    case 'P0': return '紧急';
    case 'P1': return '高优';
    case 'P2': return '中优';
    case 'P3': return '低优';
    default: return '未知';
  }
}

/**
 * 获取影响面对应的标签
 */
function getImpactLabel(impact: string): string {
  switch (impact) {
    case 'high': return '高';
    case 'medium': return '中';
    case 'low': return '低';
    default: return '未知';
  }
}

/**
 * CLI 报告生成器选项
 */
export interface CLIReporterOptions {
  /** 是否显示详细推理过程 */
  showReasoning?: boolean;
  /** 是否显示原始错误信息 */
  showRawError?: boolean;
  /** 每页显示条数（0表示不分页） */
  pageSize?: number;
  /** 是否为 MOCK 模式 */
  isMockMode?: boolean;
  /** 自定义工单描述（当应用模板时） */
  customDescriptions?: Array<{ entry: any; result: any; customDescription?: string }>;
}

/**
 * 打印统计概览
 */
function printOverview(summary: PrioritySummary, options?: CLIReporterOptions): void {
  if (options?.isMockMode) {
    console.log(`\n${Colors.dim}[MOCK MODE] 使用模拟数据，仅供演示${Colors.reset}\n`);
  }

  console.log(`${Colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}`);
  console.log(`${Colors.bright}                         📊 分 诊 报 告${Colors.reset}`);
  console.log(`${Colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}`);

  // 总体统计
  console.log(`\n${Colors.bright}【总体统计】${Colors.reset}`);
  console.log(`   总计: ${Colors.bright}${summary.total}${Colors.reset} 条错误日志`);

  // 紧急度分布
  console.log(`\n${Colors.bright}【紧急度分布】${Colors.reset}`);
  const urgencyBars: Record<string, string> = {
    P0: Colors.red,
    P1: Colors.yellow,
    P2: Colors.cyan,
    P3: Colors.green,
  };

  for (const level of summary.urgencyLevels) {
    const count = summary.urgencyCounts[level];
    const color = urgencyBars[level] || Colors.white;
    const label = getUrgencyLabel(level);
    const bar = '█'.repeat(Math.min(count, 20)) + '░'.repeat(Math.max(0, 20 - count));
    console.log(`   ${color}${level}${Colors.reset}（${label}）: ${ColorizeCount(count, color)} ${bar}`);
  }

  // 影响面分布
  console.log(`\n${Colors.bright}【影响面分布】${Colors.reset}`);
  for (const level of summary.impactLevels) {
    const count = summary.impactCounts[level];
    const label = getImpactLabel(level);
    console.log(`   ${level}（${label}）: ${ColorizeCount(count)}`);
  }

  // 责任方分布
  console.log(`\n${Colors.bright}【责任方分布】${Colors.reset}`);
  const parties = Object.entries(summary.responsiblePartyCounts)
    .sort((a, b) => b[1] - a[1]);

  if (parties.length === 0) {
    console.log(`   ${Colors.dim}暂无数据${Colors.reset}`);
  } else {
    for (const [party, count] of parties) {
      const percentage = ((count / summary.total) * 100).toFixed(1);
      console.log(`   ${party}: ${ColorizeCount(count)} (${percentage}%)`);
    }
  }

  console.log(`\n${Colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}\n`);
}

/**
 * 根据数量设置颜色
 */
function ColorizeCount(count: number, color?: string): string {
  const c = color || Colors.white;
  if (count === 0) return `${Colors.dim}0${Colors.reset}`;
  return `${c}${Colors.bright}${count}${Colors.reset}`;
}

/**
 * 打印详细的工单列表
 */
function printWorkOrderList(
  results: SortedClassificationResult[],
  options?: CLIReporterOptions
): void {
  if (results.length === 0) {
    console.log(`${Colors.dim}  没有符合条件的结果${Colors.reset}\n`);
    return;
  }

  // 构建 customDescription 查找映射
  const customDescMap = new Map<string, string>();
  if (options?.customDescriptions) {
    for (const item of options.customDescriptions) {
      const key = `${item.entry.error_code}-${item.entry.interface_name}-${item.entry.timestamp}`;
      customDescMap.set(key, item.customDescription || '');
    }
  }

  console.log(`${Colors.bright}【工单列表】${Colors.reset}`);
  console.log(`${Colors.dim}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}\n`);

  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const color = getUrgencyColor(result.urgency_level);
    const urgencyLabel = getUrgencyLabel(result.urgency_level);
    const impactLabel = getImpactLabel(result.impact_level);

    // 序号和紧急度标签
    const index = (i + 1).toString().padStart(3, ' ');
    console.log(
      `${Colors.bright}${index}.${Colors.reset} ` +
      `${color}【${result.urgency_level} ${urgencyLabel}】${Colors.reset} ` +
      `${result.entry.interface_name}`
    );

    // 错误码和来源系统
    console.log(
      `    ${Colors.dim}错误码: ${result.entry.error_code} | ` +
      `来源: ${result.entry.source_system} | ` +
      `影响: ${impactLabel}${Colors.reset}`
    );

    // 工单描述（优先使用 customDescription，如果存在的话）
    const key = `${result.entry.error_code}-${result.entry.interface_name}-${result.entry.timestamp}`;
    const workorderDesc = customDescMap.get(key) || result.workorder_description;
    console.log(`    ${Colors.bright}工单描述:${Colors.reset} ${workorderDesc}`);

    // 责任方
    console.log(`    ${Colors.dim}责任方: ${result.responsible_party}${Colors.reset}`);

    // 推理过程（可选）
    if (options?.showReasoning) {
      console.log(`    ${Colors.dim}推理: ${result.reasoning}${Colors.reset}`);
    }

    // 原始错误信息（可选）
    if (options?.showRawError) {
      const rawMsg = result.entry.message.length > 100
        ? result.entry.message.substring(0, 100) + '...'
        : result.entry.message;
      console.log(`    ${Colors.dim}原始: ${rawMsg}${Colors.reset}`);
    }

    // 分隔线
    console.log('');
  }
}

/**
 * 打印导出提示
 */
function printExportHints(inputFile: string, outputDir?: string): void {
  console.log(`${Colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}`);
  console.log(`${Colors.bright}【导出提示】${Colors.reset}\n`);

  const inputBasename = inputFile.replace(/\\/g, '/').split('/').pop() || 'input.csv';
  const defaultCsvName = inputBasename.replace('.csv', '-classified.csv');
  const defaultJsonName = inputBasename.replace('.csv', '-classified.jsonl');

  console.log(`  ${Colors.cyan}CSV 导出示例:${Colors.reset}`);
  if (outputDir) {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -o ${outputDir} -f csv`);
  } else {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -f csv -o ./output`);
  }
  console.log(`    ${Colors.dim}→ 将输出到 ${outputDir || './output'}/${defaultCsvName}${Colors.reset}\n`);

  console.log(`  ${Colors.cyan}JSON Lines 导出示例:${Colors.reset}`);
  if (outputDir) {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -o ${outputDir} -f json`);
  } else {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -f json -o ./output`);
  }
  console.log(`    ${Colors.dim}→ 将输出到 ${outputDir || './output'}/${defaultJsonName}${Colors.reset}\n`);

  console.log(`  ${Colors.cyan}HTML 报告示例:${Colors.reset}`);
  if (outputDir) {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -o ${outputDir} -f html`);
  } else {
    console.log(`    npx tsx src/cli.ts -i ${inputFile} -f html -o ./output`);
  }
  console.log(`    ${Colors.dim}→ 将输出到 ${outputDir || './output'}/report.html${Colors.reset}\n`);

  console.log(`${Colors.bright}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${Colors.reset}\n`);
}

/**
 * 打印页脚
 */
function printFooter(): void {
  console.log(`${Colors.dim}处理完成。如需调整输出格式，请使用 -f 参数（cli/html/json/csv）${Colors.reset}\n`);
}

/**
 * 生成 CLI 格式的分诊报告
 */
export function generateCLIReport(
  results: SortedClassificationResult[],
  inputFile: string,
  outputDir?: string,
  options?: CLIReporterOptions
): void {
  // 生成统计摘要
  const summary = generateSummary(results);

  // 打印概览
  printOverview(summary, options);

  // 打印详细列表
  printWorkOrderList(results, options);

  // 打印导出提示
  printExportHints(inputFile, outputDir);

  // 打印页脚
  printFooter();
}

/**
 * 简单打印（用于快速预览）
 */
export function printSimpleReport(
  results: SortedClassificationResult[],
  summary: PrioritySummary
): void {
  console.log(`\n${Colors.bright}【快速预览】${Colors.reset}`);
  console.log(`总计: ${summary.total} 条 | ` +
    `P0: ${ColorizeCount(summary.urgencyCounts.P0, Colors.red)} | ` +
    `P1: ${ColorizeCount(summary.urgencyCounts.P1, Colors.yellow)} | ` +
    `P2: ${ColorizeCount(summary.urgencyCounts.P2, Colors.cyan)} | ` +
    `P3: ${ColorizeCount(summary.urgencyCounts.P3, Colors.green)}`
  );

  console.log(`\n${Colors.bright}Top 责任方:${Colors.reset}`);
  const parties = Object.entries(summary.responsiblePartyCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  console.log(parties.map(([p, c]) => `${p}: ${c}`).join(' | '));
}

export default {
  generateCLIReport,
  printSimpleReport,
};