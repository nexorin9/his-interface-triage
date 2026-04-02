import * as fs from 'fs';
import * as path from 'path';
import { ErrorLogEntry } from '../csv-reader';
import { ClassificationResult } from '../prompts';

/**
 * JSON Lines 导出配置选项
 */
export interface JSONLinesExporterOptions {
  /** 输出文件路径（指定时自动写入文件） */
  outputPath?: string;
  /** 是否包含原始错误日志（默认 false） */
  includeOriginalEntry?: boolean;
  /** JSON 缩进空格数（默认 0，即紧凑格式） */
  indent?: number;
  /** 文件编码（默认 utf-8） */
  encoding?: BufferEncoding;
}

/**
 * JSON Lines 单条导出记录（不含原始日志）
 */
export interface JSONLinesRecord {
  error_code: string;
  impact_level: 'high' | 'medium' | 'low';
  responsible_party: string;
  urgency_level: 'P0' | 'P1' | 'P2' | 'P3';
  workorder_description: string;
  reasoning: string;
}

/**
 * JSON Lines 单条导出记录（含原始日志）
 */
export interface JSONLinesRecordWithOriginal extends JSONLinesRecord {
  original_entry: {
    message: string;
    interface_name: string;
    timestamp: string;
    source_system: string;
    http_status?: string;
  };
}

/**
 * 将分类结果与原始日志合并后转换为 JSON Lines 格式字符串（不含原始日志详情）
 */
export function toJSONLines(
  entries: ErrorLogEntry[],
  results: ClassificationResult[]
): string {
  return entries
    .map((entry, index) => {
      const result = results[index] || {
        impact_level: 'medium' as const,
        responsible_party: '待确认',
        urgency_level: 'P2' as const,
        workorder_description: '无分类结果',
        reasoning: '无',
      };

      const record: JSONLinesRecord = {
        error_code: entry.error_code,
        impact_level: result.impact_level,
        responsible_party: result.responsible_party,
        urgency_level: result.urgency_level,
        workorder_description: result.workorder_description,
        reasoning: result.reasoning,
      };
      return JSON.stringify(record);
    })
    .join('\n');
}

/**
 * 将分类结果与原始日志合并后转换为 JSON Lines 格式字符串（含原始日志）
 */
export function toJSONLinesWithOriginal(
  entries: ErrorLogEntry[],
  results: ClassificationResult[],
  indent: number = 0
): string {
  return entries
    .map((entry, index) => {
      const result = results[index] || {
        impact_level: 'medium' as const,
        responsible_party: '待确认',
        urgency_level: 'P2' as const,
        workorder_description: '无分类结果',
        reasoning: '无',
      };

      const record: JSONLinesRecordWithOriginal = {
        error_code: entry.error_code,
        impact_level: result.impact_level,
        responsible_party: result.responsible_party,
        urgency_level: result.urgency_level,
        workorder_description: result.workorder_description,
        reasoning: result.reasoning,
        original_entry: {
          message: entry.message,
          interface_name: entry.interface_name,
          timestamp: entry.timestamp,
          source_system: entry.source_system,
          http_status: entry.http_status,
        },
      };

      return JSON.stringify(record, null, indent);
    })
    .join('\n');
}

/**
 * 将分类结果导出为 JSON Lines 文件
 */
export function exportToJSONLinesFile(
  entries: ErrorLogEntry[],
  results: ClassificationResult[],
  outputPath: string,
  options: JSONLinesExporterOptions = {}
): { success: boolean; filePath: string; rowCount: number } {
  const {
    includeOriginalEntry = false,
    indent = 0,
    encoding = 'utf-8',
  } = options;

  let content: string;
  if (includeOriginalEntry) {
    content = toJSONLinesWithOriginal(entries, results, indent);
  } else {
    content = toJSONLines(entries, results);
  }

  // 确保输出目录存在
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 写入文件
  fs.writeFileSync(outputPath, content, { encoding });

  const rowCount = entries.length;

  console.log(`✅ JSON Lines 导出成功: ${outputPath}`);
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
export function generateJSONLinesFileName(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `his-interface-classified-${timestamp}.jsonl`;
}

export default {
  toJSONLines,
  toJSONLinesWithOriginal,
  exportToJSONLinesFile,
  generateJSONLinesFileName,
};