import Papa from 'papaparse';
import * as fs from 'fs';
import * as path from 'path';

/**
 * HIS 接口错误日志条目
 */
export interface ErrorLogEntry {
  error_code: string;
  message: string;
  interface_name: string;
  timestamp: string;
  source_system: string;
  http_status?: string;
  raw: Record<string, string>;
}

/**
 * CSV 解析结果
 */
export interface ParseResult {
  entries: ErrorLogEntry[];
  warnings: string[];
  errors: string[];
}

/**
 * 必填字段列表
 */
const REQUIRED_FIELDS: (keyof ErrorLogEntry)[] = [
  'error_code',
  'message',
  'interface_name',
  'timestamp',
  'source_system'
];

/**
 * 解析时间戳，支持多种格式
 */
function normalizeTimestamp(value: string): string {
  if (!value) return new Date().toISOString();

  // 尝试解析常见格式
  const formats = [
    // ISO 格式
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
    // 日期时间格式 YYYY-MM-DD HH:mm:ss
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/,
    // 日期格式 YYYY-MM-DD
    /^\d{4}-\d{2}-\d{2}$/,
    // Unix 时间戳（毫秒）
    /^\d{13}$/,
    // Unix 时间戳（秒）
    /^\d{10}$/
  ];

  for (const format of formats) {
    if (format.test(value)) {
      // 如果是 Unix 时间戳
      if (/^\d{10}$/.test(value)) {
        return new Date(parseInt(value) * 1000).toISOString();
      }
      if (/^\d{13}$/.test(value)) {
        return new Date(parseInt(value)).toISOString();
      }
      // 已经是可解析格式，直接返回
      try {
        new Date(value).toISOString();
        return value;
      } catch {
        // 继续尝试其他格式
      }
    }
  }

  // 尝试作为普通日期字符串解析
  try {
    const date = new Date(value);
    if (!isNaN(date.getTime())) {
      return date.toISOString();
    }
  } catch {
    // ignore
  }

  // 无法解析时返回当前时间
  console.warn(`无法解析时间戳: ${value}，使用当前时间`);
  return new Date().toISOString();
}

/**
 * 验证单条记录的必填字段
 */
function validateEntry(entry: Record<string, string>, index: number): { valid: boolean; missingFields: string[] } {
  const missingFields: string[] = [];

  for (const field of REQUIRED_FIELDS) {
    if (!entry[field] || entry[field].trim() === '') {
      missingFields.push(field);
    }
  }

  return {
    valid: missingFields.length === 0,
    missingFields
  };
}

/**
 * 读取并解析 HIS 接口错误日志 CSV 文件
 */
export function readErrorLogCSV(filePath: string): Promise<ParseResult> {
  return new Promise((resolve, reject) => {
    const warnings: string[] = [];
    const errors: string[] = [];
    const entries: ErrorLogEntry[] = [];

    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      reject(new Error(`CSV 文件不存在: ${filePath}`));
      return;
    }

    const fileContent = fs.readFileSync(filePath, 'utf-8');

    // 检查空文件
    if (!fileContent.trim()) {
      reject(new Error('CSV 文件为空'));
      return;
    }

    Papa.parse(fileContent, {
      header: true,
      skipEmptyLines: true,
      trimHeaders: true,
      complete: (results: Papa.ParseResult<Record<string, string>>) => {
        if (results.errors.length > 0) {
          for (const err of results.errors) {
            errors.push(`CSV 解析错误 (行 ${err.row}): ${err.message}`);
          }
        }

        const data = results.data as Record<string, string>[];

        if (data.length === 0) {
          errors.push('CSV 文件中没有数据行');
          resolve({ entries, warnings, errors });
          return;
        }

        // 检查表头
        const headers = results.meta.fields || [];
        const missingHeaders = REQUIRED_FIELDS.filter(f => !headers.includes(f));
        if (missingHeaders.length > 0) {
          warnings.push(`CSV 缺少必填列: ${missingHeaders.join(', ')}，将跳过缺失字段的记录`);
        }

        // 处理每一行数据
        for (let i = 0; i < data.length; i++) {
          const row = data[i];
          const validation = validateEntry(row, i + 2); // +2 因为CSV有表头且从0开始

          if (!validation.valid) {
            warnings.push(
              `行 ${i + 2}: 缺少必填字段 [${validation.missingFields.join(', ')}]，跳过此记录`
            );
            continue;
          }

          const entry: ErrorLogEntry = {
            error_code: row.error_code?.trim() || '',
            message: row.message?.trim() || '',
            interface_name: row.interface_name?.trim() || '',
            timestamp: normalizeTimestamp(row.timestamp?.trim() || ''),
            source_system: row.source_system?.trim() || '',
            http_status: row.http_status?.trim() || undefined,
            raw: row
          };

          entries.push(entry);
        }

        if (entries.length === 0) {
          errors.push('没有有效的错误日志记录（所有记录都缺少必填字段）');
        } else {
          warnings.push(`成功解析 ${entries.length} 条错误日志记录`);
        }

        resolve({ entries, warnings, errors });
      },
      error: (err: Error) => {
        errors.push(`CSV 解析失败: ${err.message}`);
        reject(new Error(errors.join('\n')));
      }
    });
  });
}

/**
 * 同步版本的 CSV 读取（用于小文件）
 */
export function readErrorLogCSVSync(filePath: string): ParseResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const entries: ErrorLogEntry[] = [];

  if (!fs.existsSync(filePath)) {
    throw new Error(`CSV 文件不存在: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');

  if (!fileContent.trim()) {
    throw new Error('CSV 文件为空');
  }

  const results = Papa.parse(fileContent, {
    header: true,
    skipEmptyLines: true,
    trimHeaders: true
  });

  if (results.errors.length > 0) {
    for (const err of results.errors) {
      errors.push(`CSV 解析错误 (行 ${err.row}): ${err.message}`);
    }
  }

  const data = results.data as Record<string, string>[];

  if (data.length === 0) {
    errors.push('CSV 文件中没有数据行');
    return { entries, warnings, errors };
  }

  const headers = results.meta.fields || [];
  const missingHeaders = REQUIRED_FIELDS.filter(f => !headers.includes(f));
  if (missingHeaders.length > 0) {
    warnings.push(`CSV 缺少必填列: ${missingHeaders.join(', ')}，将跳过缺失字段的记录`);
  }

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const validation = validateEntry(row, i + 2);

    if (!validation.valid) {
      warnings.push(
        `行 ${i + 2}: 缺少必填字段 [${validation.missingFields.join(', ')}]，跳过此记录`
      );
      continue;
    }

    const entry: ErrorLogEntry = {
      error_code: row.error_code?.trim() || '',
      message: row.message?.trim() || '',
      interface_name: row.interface_name?.trim() || '',
      timestamp: normalizeTimestamp(row.timestamp?.trim() || ''),
      source_system: row.source_system?.trim() || '',
      http_status: row.http_status?.trim() || undefined,
      raw: row
    };

    entries.push(entry);
  }

  if (entries.length === 0) {
    errors.push('没有有效的错误日志记录（所有记录都缺少必填字段）');
  } else {
    warnings.push(`成功解析 ${entries.length} 条错误日志记录`);
  }

  return { entries, warnings, errors };
}

export default { readErrorLogCSV, readErrorLogCSVSync };