import * as path from 'path';
import * as fs from 'fs';
import { CLIOptions } from './cli';
import { readErrorLogCSVSync } from './lib/csv-reader';
import { classifyErrors } from './lib/classifier';
import { sortAndFilterResults } from './lib/priority-sorter';
import { generateCLIReport } from './lib/reporters/cli-reporter';
import { exportHTMLReport } from './lib/reporters/html-reporter';
import { exportToCSVFile, generateCSVFileName } from './lib/exporters/csv-exporter';
import { exportToJSONLinesFile, generateJSONLinesFileName } from './lib/exporters/json-exporter';
import { ErrorLogEntry } from './lib/csv-reader';
import { ClassificationResult } from './lib/prompts';
import { applyTemplateToResults, listBuiltInTemplates } from './lib/template-engine';
import type { TemplateEngineOptions, BuiltInTemplateName } from './lib/template-engine';

/**
 * 带自定义描述的分类结果
 */
export interface ClassifiedResultWithCustomDesc {
  entry: ErrorLogEntry;
  result: ClassificationResult;
  customDescription?: string;
}

/**
 * 主程序入口函数
 * 串联所有模块：CLI 参数 → CSV 读取 → 分类引擎 → 排序过滤 → 报告生成/导出
 */
export async function run(cliOptions: CLIOptions): Promise<void> {
  const startTime = Date.now();
  let entries: ErrorLogEntry[] = [];
  let results: ClassificationResult[] = [];

  try {
    // ========== Step 1: 读取 CSV ==========
    console.log('\n📂 步骤 1/6: 读取错误日志 CSV...');
    const parseResult = readErrorLogCSVSync(cliOptions.input);

    // 处理解析警告和错误
    if (parseResult.warnings.length > 0) {
      console.warn('⚠️ 解析警告:');
      for (const warning of parseResult.warnings.slice(0, 5)) {
        console.warn(`   - ${warning}`);
      }
      if (parseResult.warnings.length > 5) {
        console.warn(`   ... 还有 ${parseResult.warnings.length - 5} 条警告`);
      }
    }

    if (parseResult.errors.length > 0) {
      console.error('❌ 解析错误:');
      for (const error of parseResult.errors) {
        console.error(`   - ${error}`);
      }
      throw new Error('CSV 解析失败，无法继续处理');
    }

    entries = parseResult.entries;
    console.log(`   ✅ 成功读取 ${entries.length} 条错误日志`);

    if (entries.length === 0) {
      console.log('⚠️ 没有错误日志需要处理，退出');
      return;
    }

    // ========== Step 2: LLM 分类 ==========
    console.log('\n🤖 步骤 2/6: 调用 LLM 分类...');

    // 进度回调
    const progressCallback = (current: number, total: number, partialResults: ClassificationResult[]) => {
      const progress = Math.round((current / total) * 100);
      process.stdout.write(`\r   分类进度: ${current}/${total} (${progress}%)`);
      if (current >= total) {
        console.log(); // 换行
      }
    };

    results = await classifyErrors(entries, {
      apiKey: cliOptions.apiKey,
      baseUrl: cliOptions.baseUrl,
      model: cliOptions.model,
      onProgress: progressCallback,
    });

    console.log(`   ✅ 分类完成，共 ${results.length} 条结果`);

    // ========== Step 3: 排序和过滤 ==========
    console.log('\n📊 步骤 3/6: 排序和过滤...');
    const { sortedResults, summary } = sortAndFilterResults(results, entries, {
      minUrgency: cliOptions.minUrgency,
    });
    console.log(`   ✅ 排序完成，${sortedResults.length} 条结果（已过滤 P3 以下）`);
    console.log(`   统计：P0=${summary.urgencyCounts.P0}, P1=${summary.urgencyCounts.P1}, P2=${summary.urgencyCounts.P2}, P3=${summary.urgencyCounts.P3}`);

    // ========== Step 3.5: 应用工单描述模板 ==========
    let templateApplied = false;
    const templateOptions: TemplateEngineOptions = {};
    if (cliOptions.template && cliOptions.template !== 'default') {
      templateOptions.template = cliOptions.template as BuiltInTemplateName;
      console.log(`\n📝 步骤 3.5: 应用工单描述模板: ${cliOptions.template}`);
      templateApplied = true;
    } else if (cliOptions.templateFile) {
      templateOptions.templateFile = cliOptions.templateFile;
      console.log(`\n📝 步骤 3.5: 应用自定义模板文件: ${cliOptions.templateFile}`);
      templateApplied = true;
    }

    // 应用模板到结果（如果指定了模板）
    let resultsWithCustomDesc: ClassifiedResultWithCustomDesc[] = sortedResults.map(r => ({
      entry: r.entry,
      result: r,
    }));

    if (templateApplied) {
      try {
        resultsWithCustomDesc = applyTemplateToResults(
          sortedResults.map(r => ({ entry: r.entry, result: r })),
          templateOptions
        );
        console.log('   ✅ 模板应用完成');
      } catch (error) {
        console.warn(`   ⚠️ 模板应用失败: ${error instanceof Error ? error.message : String(error)}，使用默认描述`);
      }
    }

    // ========== Step 4: 生成报告或导出 ==========
    const outputDir = cliOptions.output || './output';
    const inputBasename = path.basename(cliOptions.input, '.csv');

    console.log(`\n📤 步骤 4/6: 生成输出（格式: ${cliOptions.format}）...`);

    // 确保输出目录存在
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    switch (cliOptions.format) {
      case 'cli':
        // CLI 模式：输出到终端
        const isMockMode = !cliOptions.apiKey || cliOptions.apiKey.trim() === '';
        // 传入 resultsWithCustomDesc 以支持自定义模板描述
        generateCLIReport(sortedResults as any, cliOptions.input, outputDir, { isMockMode, customDescriptions: resultsWithCustomDesc });
        console.log(`   ✅ CLI 报告已输出到终端`);
        break;

      case 'html':
        // HTML 模式：生成可交互的报告
        const isMockForHtml = !cliOptions.apiKey || cliOptions.apiKey.trim() === '';
        const htmlPath = exportHTMLReport(sortedResults as any, cliOptions.input, {
          outputDir,
          isMockMode: isMockForHtml,
          title: `HIS接口告警分诊报告 - ${inputBasename}`,
          customDescriptions: resultsWithCustomDesc,
        });
        console.log(`   ✅ HTML 报告已生成: ${htmlPath}`);
        break;

      case 'csv':
        // CSV 模式：导出分类结果
        const csvFileName = `${inputBasename}-classified.csv`;
        const csvPath = path.join(outputDir, csvFileName);
        exportToCSVFile(entries, results, csvPath);
        console.log(`   ✅ CSV 已导出: ${csvPath}`);
        break;

      case 'json':
        // JSON 模式：导出 JSON Lines
        const jsonFileName = `${inputBasename}-classified.jsonl`;
        const jsonPath = path.join(outputDir, jsonFileName);
        exportToJSONLinesFile(entries, results, jsonPath, {
          includeOriginalEntry: true,
        });
        console.log(`   ✅ JSON Lines 已导出: ${jsonPath}`);
        break;

      default:
        console.warn(`   ⚠️ 未知格式: ${cliOptions.format}，跳过输出`);
    }

    // ========== Step 5: 额外导出（如果指定了输出目录）==========
    if (cliOptions.output) {
      console.log('\n📤 步骤 5/6: 生成额外格式文件...');

      // 额外导出 CSV（如果主格式不是 CSV）
      if (cliOptions.format !== 'csv') {
        const extraCsvPath = path.join(outputDir, `${inputBasename}-classified.csv`);
        exportToCSVFile(entries, results, extraCsvPath);
        console.log(`   ✅ 额外 CSV 已导出: ${extraCsvPath}`);
      }

      // 额外导出 JSON Lines（如果主格式不是 JSON）
      if (cliOptions.format !== 'json') {
        const extraJsonPath = path.join(outputDir, `${inputBasename}-classified.jsonl`);
        exportToJSONLinesFile(entries, results, extraJsonPath, {
          includeOriginalEntry: true,
        });
        console.log(`   ✅ 额外 JSON Lines 已导出: ${extraJsonPath}`);
      }
    }

    // ========== Step 6: 完成统计 ==========
    const elapsedTime = Date.now() - startTime;
    console.log('\n' + '═'.repeat(60));
    console.log('✅ 处理完成！');
    console.log('═'.repeat(60));
    console.log(`   输入文件: ${cliOptions.input}`);
    console.log(`   处理条数: ${entries.length} 条`);
    console.log(`   输出格式: ${cliOptions.format}`);
    if (cliOptions.output) {
      console.log(`   输出目录: ${cliOptions.output}`);
    }
    console.log(`   处理耗时: ${(elapsedTime / 1000).toFixed(2)} 秒`);
    console.log('═'.repeat(60));

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('\n❌ 处理失败:', errorMessage);

    // 详细错误堆栈（调试用）
    if (error instanceof Error && error.stack) {
      console.error('\n详细错误信息:');
      console.error(error.stack);
    }

    process.exit(1);
  }
}

/**
 * CLI 入口（当直接运行 tsx src/index.ts 时）
 */
export function runCLI(): void {
  // 检查是否有 CLI 选项
  const options = (global as any).cliOptions as CLIOptions | undefined;
  if (options) {
    // 如果已经通过 cli.ts 设置了选项，直接使用
    run(options).catch((error) => {
      console.error('执行失败:', error);
      process.exit(1);
    });
  } else {
    console.error('❌ 请通过 cli.ts 入口运行程序');
    console.error('   正确用法: npx tsx src/cli.ts -i <input.csv>');
    process.exit(1);
  }
}

// 如果直接运行此文件，则调用 CLI 入口
// runCLI();

export default { run, runCLI };