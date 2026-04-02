import * as fs from 'fs';
import * as path from 'path';
import { ErrorLogEntry } from './csv-reader';
import { ClassificationResult } from './prompts';

/**
 * 模板数据接口
 */
export interface TemplateData {
  /** 错误码 */
  error_code: string;
  /** 错误信息 */
  message: string;
  /** 接口名称 */
  interface_name: string;
  /** 来源系统 */
  source_system: string;
  /** 时间戳 */
  timestamp: string;
  /** HTTP 状态码 */
  http_status?: string;
  /** 原始条目 */
  entry: ErrorLogEntry;
  /** 分类结果 */
  result: ClassificationResult;
}

/**
 * 内置模板定义
 */
export const BUILT_IN_TEMPLATES = {
  /**
   * 默认模板：标准工单格式
   * 格式：【紧急度|责任方】接口名称 - 错误码
   * 内容：错误信息摘要
   * 建议：排查方向
   */
  default: `【{{urgency_level}}|{{responsible_party}}】{{interface_name}} - {{error_code}}
错误信息：{{message}}
HTTP状态码：{{http_status}}
时间：{{timestamp}}
影响面：{{impact_level}}
建议：请{{responsible_party}}排查处理`,

  /**
   * 简洁模板：单行工单格式
   * 适用于工单系统标题或短消息推送
   */
  concise: `[{{urgency_level}}]{{interface_name}} {{error_code}} - {{responsible_party}}`,

  /**
   * 详细模板：完整技术报告格式
   * 适用于需要完整上下文的场景
   */
  detailed: `═══════════════════════════════════════════
HIS接口告警工单
═══════════════════════════════════════════
【基本信息】
  错误码：{{error_code}}
  接口名称：{{interface_name}}
  来源系统：{{source_system}}
  HTTP状态：{{http_status}}
  时间戳：{{timestamp}}

【分类结果】
  紧急度：{{urgency_level}}
  影响面：{{impact_level}}
  责任方：{{responsible_party}}

【错误详情】
  {{message}}

【处理建议】
  {{reasoning}}

【工单描述】
  {{workorder_description}}
═══════════════════════════════════════════`,

  /**
   * 交办模板：适合发给责任科室的简洁通知
   * 格式符合中式机关公文习惯
   */
  jiaoban: `【交办通知】
接口：{{interface_name}}
错误码：{{error_code}}
责任科室：{{responsible_party}}
紧急度：{{urgency_level}}（{{impact_level}}影响）
发生时间：{{timestamp}}

故障现象：
{{message}}

请{{responsible_party}}及时排查处理，处理结果请及时反馈。`,

  /**
   * 汇报模板：适合向上级汇报的格式
   */
  report: `【{{urgency_level}}级告警】{{interface_name}}接口故障
时间：{{timestamp}}
来源：{{source_system}}
影响：{{impact_level}}（{{responsible_party}}）
现象：{{message.substring(0, 100)}}
处理状态：待处理`
} as const;

/**
 * 内置模板名称类型
 */
export type BuiltInTemplateName = keyof typeof BUILT_IN_TEMPLATES;

/**
 * 模板引擎选项
 */
export interface TemplateEngineOptions {
  /** 内置模板名称 */
  template?: BuiltInTemplateName;
  /** 自定义模板文件路径 */
  templateFile?: string;
  /** 自定义模板字符串（优先级最高） */
  templateString?: string;
}

/**
 * 渲染模板
 * @param template 模板字符串
 * @param data 数据对象
 * @returns 渲染后的字符串
 */
export function renderTemplate(template: string, data: TemplateData): string {
  let result = template;

  // 替换所有变量
  result = result.replace(/\{\{error_code\}\}/g, data.error_code || '');
  result = result.replace(/\{\{message\}\}/g, data.message || '');
  result = result.replace(/\{\{interface_name\}\}/g, data.interface_name || '');
  result = result.replace(/\{\{source_system\}\}/g, data.source_system || '');
  result = result.replace(/\{\{timestamp\}\}/g, data.timestamp || '');
  result = result.replace(/\{\{http_status\}\}/g, data.http_status || 'N/A');
  result = result.replace(/\{\{impact_level\}\}/g, data.result?.impact_level || '');
  result = result.replace(/\{\{responsible_party\}\}/g, data.result?.responsible_party || '');
  result = result.replace(/\{\{urgency_level\}\}/g, data.result?.urgency_level || '');
  result = result.replace(/\{\{reasoning\}\}/g, data.result?.reasoning || '');
  result = result.replace(/\{\{workorder_description\}\}/g, data.result?.workorder_description || '');

  // 处理条件格式：{{#if variable}}...{{/if}}
  result = result.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, varName, content) => {
    const value = (data as any)[varName] || (data.result as any)?.[varName];
    return value ? content : '';
  });

  return result;
}

/**
 * 获取模板字符串
 * @param options 模板选项
 * @returns 模板字符串
 */
export function getTemplate(options: TemplateEngineOptions): string {
  // 优先级：templateString > templateFile > template > default
  if (options.templateString) {
    return options.templateString;
  }

  if (options.templateFile) {
    if (!fs.existsSync(options.templateFile)) {
      throw new Error(`模板文件不存在: ${options.templateFile}`);
    }
    return fs.readFileSync(options.templateFile, 'utf-8');
  }

  if (options.template && BUILT_IN_TEMPLATES[options.template]) {
    return BUILT_IN_TEMPLATES[options.template];
  }

  // 默认使用 default 模板
  return BUILT_IN_TEMPLATES.default;
}

/**
 * 对分类结果应用模板
 * @param results 带条目的分类结果
 * @param options 模板选项
 * @returns 应用模板后的分类结果
 */
export function applyTemplateToResults(
  results: Array<{ entry: ErrorLogEntry; result: ClassificationResult }>,
  options: TemplateEngineOptions
): Array<{ entry: ErrorLogEntry; result: ClassificationResult; customDescription?: string }> {
  const template = getTemplate(options);

  return results.map(({ entry, result }) => {
    const templateData: TemplateData = {
      error_code: entry.error_code,
      message: entry.message,
      interface_name: entry.interface_name,
      source_system: entry.source_system,
      timestamp: entry.timestamp,
      http_status: entry.http_status,
      entry,
      result,
    };

    const customDescription = renderTemplate(template, templateData);

    return {
      entry,
      result,
      customDescription,
    };
  });
}

/**
 * 列出所有内置模板名称
 */
export function listBuiltInTemplates(): string[] {
  return Object.keys(BUILT_IN_TEMPLATES);
}

/**
 * 获取内置模板的预览
 */
export function getTemplatePreview(name: BuiltInTemplateName): string {
  const template = BUILT_IN_TEMPLATES[name];
  if (!template) {
    return `未知模板: ${name}`;
  }

  const sampleData: TemplateData = {
    error_code: 'AUTH_001',
    message: '用户认证失败：Token已过期',
    interface_name: '门诊挂号接口',
    source_system: 'HIS_主系统',
    timestamp: '2026-04-02T10:30:00',
    http_status: '401',
    entry: {
      error_code: 'AUTH_001',
      message: '用户认证失败：Token已过期',
      interface_name: '门诊挂号接口',
      source_system: 'HIS_主系统',
      timestamp: '2026-04-02T10:30:00',
      http_status: '401',
      raw: {},
    },
    result: {
      impact_level: 'high',
      responsible_party: '信息科',
      urgency_level: 'P1',
      workorder_description: '门诊挂号接口AUTH_001错误，请信息科排查',
      reasoning: '认证错误影响门诊业务，定为P1',
    },
  };

  return renderTemplate(template, sampleData);
}

export default {
  BUILT_IN_TEMPLATES,
  renderTemplate,
  getTemplate,
  applyTemplateToResults,
  listBuiltInTemplates,
  getTemplatePreview,
};