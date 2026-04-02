#!/usr/bin/env node

import { Command } from 'commander';
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import { run } from './index';

// Load .env file
const envPath = path.resolve(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config(); // Try default .env in current directory
}

// Get API key from environment
const apiKey = process.env.OPENAI_API_KEY;
const baseUrl = process.env.OPENAI_BASE_URL;

// Export options for use in other modules
export interface CLIOptions {
  input: string;
  output?: string;
  format: 'cli' | 'html' | 'json' | 'csv';
  model: string;
  minUrgency: 'P0' | 'P1' | 'P2' | 'P3';
  apiKey: string;
  baseUrl?: string;
  template?: string;
  templateFile?: string;
}

// CLI Program setup
const program = new Command();

program
  .name('triage')
  .description('HIS接口告警智能分诊台 - 输入HIS接口错误日志CSV，LLM按三维自动分类生成工单描述')
  .version('1.0.0')
  .requiredOption('-i, --input <path>', '输入CSV文件路径（必填）')
  .option('-o, --output <directory>', '输出目录（可选，CLI模式默认输出到终端）')
  .option('-f, --format <mode>', '输出格式：cli/html/json/csv（默认cli）', 'cli')
  .option('-m, --model <model>', 'LLM模型名称（默认gpt-4o-mini）', 'gpt-4o-mini')
  .option('-u, --min-urgency <level>', '最低紧急度过滤：P0/P1/P2/P3（默认P3显示所有）', 'P3')
  .option('-t, --template <name>', '工单描述模板名称：default/concise/detailed/jiaoban/report（默认default）', 'default')
  .option('--template-file <path>', '自定义模板文件路径（优先级高于--template）');

// Action handler with validation
program.action(async (options) => {
  // Check API key - if not set, will use mock mode
  if (!apiKey) {
    console.warn('\n⚠️  未设置 OPENAI_API_KEY 环境变量，将使用 MOCK 模式');
    console.warn('   （生产环境请设置 OPENAI_API_KEY 环境变量以获取真实分类结果）\n');
  }
  // Validate input file exists
  if (!fs.existsSync(options.input)) {
    console.error(`\n❌ 错误：输入文件不存在: ${options.input}`);
    process.exit(1);
  }

  // Export validated options
  const cliOptions: CLIOptions = {
    input: options.input,
    output: options.output,
    format: options.format as CLIOptions['format'],
    model: options.model,
    minUrgency: options.minUrgency as CLIOptions['minUrgency'],
    apiKey: apiKey || '', // Empty string if not set, classifier will use mock mode
    baseUrl: baseUrl,
    template: options.template,
    templateFile: options.templateFile,
  };

  // Show welcome message
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║          HIS接口告警智能分诊台 v1.0.0                          ║');
  console.log('║  输入HIS接口错误日志CSV，LLM按三维自动分类生成工单描述          ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`\n📂 输入文件: ${cliOptions.input}`);
  console.log(`📤 输出格式: ${cliOptions.format}`);
  console.log(`🤖 LLM模型: ${cliOptions.model}`);
  console.log(`🔑 API Key: ${cliOptions.apiKey ? '✓ 已设置' : '✗ 未设置'}`);
  if (cliOptions.baseUrl) {
    console.log(`🌐 Base URL: ${cliOptions.baseUrl}`);
  }
  console.log('');

  // Make cliOptions available globally for other modules
  (global as any).cliOptions = cliOptions;

  // Run the main processing pipeline
  try {
    await run(cliOptions);
  } catch (error) {
    console.error('\n❌ 执行失败:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
});

program.parse(process.argv);
