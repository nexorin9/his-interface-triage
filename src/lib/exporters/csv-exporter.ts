import * as fs from 'fs';
import * as path from 'path';
import { ErrorLogEntry } from '../csv-reader';
import { ClassificationResult } from '../prompts';

/**
 * CSV 导出结果（含原始日志和分类结果）
 */
export interface ClassifiedErrorEntry {
  error_code: string;
  message: string;
  interface_name: string;
  timestamp: string;
  source_system: string;
  http_status?: string;
  impact_level: 'high' | 'medium' | 'low';
  responsible_party: string;
  urgency_level: 'P0' | 'P1' | 'P2' | 'P3';
  workorder_description: string;
  reasoning: string;
}

/**
 * CSV 导出配置选项
 */
export interface CSVExporterOptions {
  /** 输出文件路径（指定时自动写入文件） */
  outputPath?: string;
  /** CSV 分隔符（默认逗号） */
  delimiter?: string;
  /** 是否包含表头（默认 true） */
  includeHeader?: boolean;
  /** 文件编码（默认 utf-8） */
  encoding?: BufferEncoding;
}

/**
 * 将分类结果与原始日志条目合并
 */
function mergeEntriesWithResults(
  entries: ErrorLogEntry[],
  results: ClassificationResult[]
): ClassifiedErrorEntry[] {
  return entries.map((entry, index) => {
    const result = results[index] || {
      impact_level: 'medium' as const,
      responsible_party: '待确认',
      urgency_level: 'P2' as const,
      workorder_description: '无分类结果',
      reasoning: '无',
    };

    return {
      error_code: entry.error_code,
      message: entry.message,
      interface_name: entry.interface_name,
      timestamp: entry.timestamp,
      source_system: entry.source_system,
      http_status: entry.http_status,
      impact_level: result.impact_level,
      responsible_party: result.responsible_party,
      urgency_level: result.urgency_level,
      workorder_description: result.workorder_description,
      reasoning: result.reasoning,
    };
  });
}

/**
 * 转义 CSV 字段值
 * 处理包含逗号、引号、换行符的字段
 */
function escapeCSVField(value: string | undefined | null): string {
  if (value === undefined || value === null) {
    return '';
  }

  const str = String(value);

  // 如果字段包含逗号、引号或换行符，需要用双引号包裹
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    // 双引号转义为两个双引号
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * 将分类结果转换为 CSV 格式字符串
 */
export function toCSV(
  entries: ErrorLogEntry[],
  results: ClassificationResult[],
  options: CSVExporterOptions = {}
): string {
  const {
    delimiter = ',',
    includeHeader = true,
  } = options;

  // 合并数据
  const mergedData = mergeEntriesWithResults(entries, results);

  // CSV 表头
  const headers = [
    'error_code',
    'message',
    'interface_name',
    'timestamp',
    'source_system',
    'http_status',
    'impact_level',
    'responsible_party',
    'urgency_level',
    'workorder_description',
    'reasoning',
  ];

  const lines: string[] = [];

  // 添加表头
  if (includeHeader) {
    lines.push(headers.join(delimiter));
  }

  // 添加数据行
  for (const row of mergedData) {
    const fields = [
      row.error_code,
      row.message,
      row.interface_name,
      row.timestamp,
      row.source_system,
      row.http_status || '',
      row.impact_level,
      row.responsible_party,
      row.urgency_level,
      row.workorder_description,
      row.reasoning,
    ];

    lines.push(fields.map(escapeCSVField).join(delimiter));
  }

  return lines.join('\n');
}

/**
 * 将分类结果导出为 CSV 文件
 */
export function exportToCSVFile(
  entries: ErrorLogEntry[],
  results: ClassificationResult[],
  outputPath: string,
  options: CSVExporterOptions = {}
): { success: boolean; filePath: string; rowCount: number } {
  const csvContent = toCSV(entries, results, {
    ...options,
    includeHeader: true,
  });

  // 确保输出目录存在
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 写入文件
  fs.writeFileSync(outputPath, csvContent, {
    encoding: options.encoding || 'utf-8',
  });

  const rowCount = entries.length;

  console.log(`✅ CSV 导出成功: ${outputPath}`);
  console.log(`   导出记录数: ${rowCount} 条`);

  return {
    success: true,
    filePath: outputPath,
    rowCount,
  };
}

/**
 * 生成默认输出文件名
 */
export function generateCSVFileName(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `his-interface-classified-${timestamp}.csv`;
}

export default {
  toCSV,
  exportToCSVFile,
  generateCSVFileName,
};