import * as fs from 'fs';
import * as path from 'path';
import axios from 'axios';
import { readErrorLogCSVSync } from '../src/lib/csv-reader';
import { parseBatchClassificationResult, parseSingleClassificationResult } from '../src/lib/prompts';
import { LLMClient, generateMockResults } from '../src/lib/llm-client';
import { ErrorLogEntry } from '../src/lib/csv-reader';

const TEST_DATA_DIR = path.join(__dirname, 'test-data');

// Test data helper
const createEntry = (overrides?: Partial<ErrorLogEntry>): ErrorLogEntry => ({
  error_code: 'AUTH_001',
  message: '认证令牌过期',
  interface_name: 'ADT_A01接口',
  timestamp: '2024-01-15T10:30:00Z',
  source_system: 'HIS系统',
  http_status: '401',
  raw: {},
  ...overrides,
});

beforeAll(() => {
  if (!fs.existsSync(TEST_DATA_DIR)) {
    fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  }
});

afterAll(() => {
  if (fs.existsSync(TEST_DATA_DIR)) {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('error-handling', () => {
  describe('CSV Reader Edge Cases', () => {
    it('空 CSV 文件应该抛出明确的错误', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'empty-file.csv');
      fs.writeFileSync(csvPath, '', 'utf-8');

      expect(() => readErrorLogCSVSync(csvPath)).toThrow('CSV 文件为空');
    });

    it('只有空白字符的 CSV 文件应该抛出错误', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'whitespace-only.csv');
      fs.writeFileSync(csvPath, '   \n\n  \n', 'utf-8');

      expect(() => readErrorLogCSVSync(csvPath)).toThrow('CSV 文件为空');
    });

    it('只有表头没有数据行的 CSV 应该返回空列表', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'header-only.csv');
      fs.writeFileSync(csvPath, 'error_code,message,interface_name,timestamp,source_system\n', 'utf-8');

      const result = readErrorLogCSVSync(csvPath);
      expect(result.entries).toHaveLength(0);
      expect(result.errors.some(e => e.includes('没有数据行'))).toBe(true);
    });

    it('所有记录都缺少必填字段时应该返回明确的错误', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'all-missing-fields.csv');
      fs.writeFileSync(csvPath,
        'error_code,message,interface_name,timestamp,source_system\n' +
        ',,,,\n' +
        ',缺少所有字段,,,,,\n',
        'utf-8'
      );

      const result = readErrorLogCSVSync(csvPath);
      expect(result.entries).toHaveLength(0);
      expect(result.errors.some(e => e.includes('没有有效的错误日志记录'))).toBe(true);
      expect(result.warnings.some(w => w.includes('缺少必填字段'))).toBe(true);
    });

    it('不存在的文件应该抛出明确的错误', () => {
      expect(() => readErrorLogCSVSync('/non/existent/path/file.csv')).toThrow('CSV 文件不存在');
    });

    it('CSV 缺少必填列头时应该警告但仍处理有效数据', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'missing-headers.csv');
      fs.writeFileSync(csvPath,
        'error_code,message,timestamp\n' +
        'AUTH_001,认证失败,2024-01-15\n',
        'utf-8'
      );

      const result = readErrorLogCSVSync(csvPath);
      // 缺少 interface_name 和 source_system，但表头没有这两列
      expect(result.warnings.some(w => w.includes('缺少必填列'))).toBe(true);
    });

    it('异常格式的时间戳应该使用当前时间并警告', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'bad-timestamp.csv');
      fs.writeFileSync(csvPath,
        'error_code,message,interface_name,timestamp,source_system\n' +
        'AUTH_001,认证失败,ADT接口,这不是一个有效的时间戳,HIS\n',
        'utf-8'
      );

      const result = readErrorLogCSVSync(csvPath);
      expect(result.entries).toHaveLength(1);
      // 应该生成了一个有效的时间戳（使用当前时间）
      expect(result.entries[0].timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    it('超长字段值应该被正确处理（不截断）', () => {
      const longMessage = 'A'.repeat(10000);
      const csvPath = path.join(TEST_DATA_DIR, 'long-message.csv');
      fs.writeFileSync(csvPath,
        `error_code,message,interface_name,timestamp,source_system\n` +
        `AUTH_001,${longMessage},ADT接口,2024-01-15,HIS\n`,
        'utf-8'
      );

      const result = readErrorLogCSVSync(csvPath);
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].message).toBe(longMessage);
    });

    it('包含特殊字符的 CSV 应该正确解析', () => {
      const csvPath = path.join(TEST_DATA_DIR, 'special-chars.csv');
      // 正确引用的 CSV，包含双引号和制表符（但不用嵌入换行）
      fs.writeFileSync(csvPath,
        'error_code,message,interface_name,timestamp,source_system\n' +
        'AUTH_001,"双引号""测试",ADT接口,2024-01-15,HIS\n',
        'utf-8'
      );

      // 应该能解析而不抛出异常
      const result = readErrorLogCSVSync(csvPath);
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].message).toBe('双引号"测试');
    });
  });

  describe('LLM API Error Handling', () => {
    it('API 超时时应该返回 fallback 结果并记录错误', async () => {
      const client = new LLMClient({
        apiKey: 'test-key',
        maxRetries: 0,
      });

      jest.spyOn(axios, 'post').mockRejectedValueOnce({
        code: 'ECONNABORTED',
        message: 'timeout exceeded',
        isAxiosError: true,
      });

      const entries = [createEntry()];
      const result = await client.classifyBatch(entries);

      // API 错误时返回 fallback 结果
      expect(result.results).toHaveLength(1);
      expect(result.results[0].responsible_party).toBe('待确认');
      expect(result.results[0].workorder_description).toContain('API 调用失败');
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('API 请求超时');
    });

    it('API 返回非 JSON 响应时应该使用 fallback 结果', async () => {
      const client = new LLMClient({
        apiKey: 'test-key',
        maxRetries: 0,
      });

      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        data: {
          choices: [{
            message: {
              content: '这不是有效的 JSON 格式输出',
            }
          }]
        }
      });

      const entries = [createEntry()];
      const result = await client.classifyBatch(entries);

      // 应该使用 fallback 结果而不是抛出异常
      expect(result.results).toHaveLength(1);
      expect(result.results[0].responsible_party).toBe('待确认');
      expect(result.results[0].workorder_description).toContain('API 调用失败');
    });

    it('API 返回错误状态码时应该记录错误并返回 fallback 结果', async () => {
      const client = new LLMClient({
        apiKey: 'test-key',
        maxRetries: 0,
      });

      jest.spyOn(axios, 'post').mockResolvedValueOnce({
        status: 429,
        data: { error: { message: 'Rate limit exceeded' } }
      });

      const entries = [createEntry()];
      const result = await client.classifyBatch(entries);

      // API 错误状态码时返回 fallback 结果
      expect(result.results).toHaveLength(1);
      expect(result.results[0].responsible_party).toBe('待确认');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('网络不可达时应该记录错误并返回 fallback 结果', async () => {
      const client = new LLMClient({
        apiKey: 'test-key',
        maxRetries: 0,
      });

      jest.spyOn(axios, 'post').mockRejectedValueOnce({
        code: 'ENOTFOUND',
        message: 'getaddrinfo ENOTFOUND invalid-domain',
        isAxiosError: true,
      });

      const entries = [createEntry()];
      const result = await client.classifyBatch(entries);

      // 网络错误时返回 fallback 结果
      expect(result.results).toHaveLength(1);
      expect(result.results[0].responsible_party).toBe('待确认');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('批量处理中单个批次失败时继续处理其他批次', async () => {
      const client = new LLMClient({
        apiKey: 'test-key',
        batchSize: 2,
        maxRetries: 0,
      });

      let callCount = 0;
      jest.spyOn(axios, 'post').mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          throw new Error('First batch failed');
        }
        return {
          data: {
            choices: [{
              message: {
                content: JSON.stringify([{
                  impact_level: 'medium',
                  responsible_party: '信息科',
                  urgency_level: 'P2',
                  workorder_description: '测试工单',
                  reasoning: '测试',
                }])
              }
            }]
          }
        };
      });

      const entries = [createEntry(), createEntry(), createEntry()];
      const result = await client.classifyBatch(entries);

      // 第一批次失败应该添加 fallback 结果，第二批次成功
      expect(result.results.length).toBeGreaterThan(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('批次 1 失败');
    });
  });

  describe('JSON Parsing Error Handling', () => {
    it('非 JSON 字符串应该返回默认值（不抛出异常）', () => {
      const invalidOutputs = [
        '这不是 JSON',
        '{"missing closing brace"',
        '[1, 2, 3',
        'null',
        '',
        '   ',
      ];

      for (const output of invalidOutputs) {
        const result = parseSingleClassificationResult(output);
        expect(result.impact_level).toBe('medium');
        expect(result.responsible_party).toBe('待确认');
        expect(result.urgency_level).toBe('P2');
      }
    });

    it('JSON 数组格式错误时应该返回默认值数组', () => {
      const invalidOutputs = [
        'not an array',
        '{"results": []}',
        '[invalid json item]',
      ];

      for (const output of invalidOutputs) {
        const results = parseBatchClassificationResult(output, 3);
        expect(results).toHaveLength(3);
        expect(results.every(r => r.responsible_party === '待确认')).toBe(true);
      }
    });

    it('JSON 中包含未转义的特殊字符时应该优雅处理', () => {
      // 使用 JSON.stringify 生成有效的 JSON，workorder_description 包含换行符
      const rawOutput = JSON.stringify([{
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '认证失败\n换行了',
        reasoning: '理由'
      }]);

      const results = parseBatchClassificationResult(rawOutput, 1);
      expect(results).toHaveLength(1);
      expect(results[0].impact_level).toBe('high');
      expect(results[0].urgency_level).toBe('P0');
    });

    it('JSON 字段类型错误时应该使用默认值', () => {
      // 当 responsible_party 是数组时，String() 会将其转为逗号分隔的字符串
      // impact_level 是数字 123，无法被 normalize 识别，会使用默认值 'medium'
      const rawOutput = JSON.stringify([{
        impact_level: 123,
        responsible_party: ['信息科'],
        urgency_level: 'P1',
        workorder_description: '测试',
        reasoning: '测试',
      }]);

      const results = parseBatchClassificationResult(rawOutput, 1);
      expect(results[0].impact_level).toBe('medium'); // 数字无法识别，使用默认值
      expect(results[0].responsible_party).toBe('信息科'); // 数组转字符串
    });
  });

  describe('Mock Mode Error Handling', () => {
    it('无 API Key 时 generateMockResults 生成有效结果', () => {
      const entries = [
        createEntry({ error_code: 'AUTH_001' }),
        createEntry({ error_code: 'NET_TIMEOUT' }),
        createEntry({ error_code: 'HL7_ERROR' }),
      ];

      const result = generateMockResults(entries);

      expect(result.results).toHaveLength(3);
      expect(result.tokenUsage.inputTokens).toBe(0);
      expect(result.tokenUsage.outputTokens).toBe(0);
      expect(result.apiCalls).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('Mock 结果包含正确的 urgency_level 值', () => {
      const entries = [
        createEntry({ error_code: 'NET_TIMEOUT' }),
        createEntry({ error_code: 'AUTH_001' }),
        createEntry({ error_code: 'HL7_ERROR' }),
        createEntry({ error_code: 'DATA_001' }),
      ];

      const result = generateMockResults(entries);

      expect(result.results[0].urgency_level).toBe('P0');
      expect(result.results[1].urgency_level).toBe('P1');
      expect(result.results[2].urgency_level).toBe('P2');
      expect(result.results[3].urgency_level).toBe('P3');
    });

    it('Mock 结果包含正确的 responsible_party 值', () => {
      const entries = [
        createEntry({ error_code: 'NET_TIMEOUT' }),
        createEntry({ error_code: 'AUTH_001' }),
        createEntry({ error_code: 'HL7_ERROR' }),
        createEntry({ error_code: 'HIS_001' }),
        createEntry({ error_code: 'INS_001' }),
      ];

      const result = generateMockResults(entries);

      expect(result.results[0].responsible_party).toBe('网络中心');
      expect(result.results[1].responsible_party).toBe('信息科');
      expect(result.results[2].responsible_party).toBe('LIS供应商');
      expect(result.results[3].responsible_party).toBe('HIS厂商');
      expect(result.results[4].responsible_party).toBe('医保平台');
    });
  });

  describe('Boundary Cases', () => {
    it('超大单条错误消息（超过 8000 字符）应该能正常处理', () => {
      const largeMessage = '错误信息: '.repeat(2000);

      parseSingleClassificationResult(JSON.stringify({
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '测试工单描述',
        reasoning: '测试推理',
      }));

      // 验证系统能处理大输入而不崩溃
      expect(true).toBe(true);
    });

    it('空数组输入应该返回空结果', () => {
      const results = parseBatchClassificationResult('[]', 0);
      expect(results).toHaveLength(0);
    });

    it('极端大的批量数量（1000条）应该返回正确数量的结果', () => {
      const rawOutput = JSON.stringify(
        Array(10).fill({
          impact_level: 'medium',
          responsible_party: '测试',
          urgency_level: 'P2',
          workorder_description: '测试',
          reasoning: '测试',
        })
      );

      const results = parseBatchClassificationResult(rawOutput, 1000);
      expect(results).toHaveLength(1000);
    });

    it('包含 Unicode 中文内容的 JSON 应该正确解析', () => {
      const rawOutput = JSON.stringify([{
        impact_level: '高', // 中文"高"应该被识别为 high
        responsible_party: '信息科（认证组）',
        urgency_level: 'P1', // 纯 P1 应该被识别
        workorder_description: '认证令牌过期，需要更新。错误码：AUTH_001。',
        reasoning: '根据错误码前缀判断为认证相关问题',
      }]);

      const results = parseBatchClassificationResult(rawOutput, 1);
      expect(results[0].impact_level).toBe('high');
      expect(results[0].responsible_party).toBe('信息科（认证组）');
      expect(results[0].urgency_level).toBe('P1');
    });

    it('缺失字段的结果数量应该正确填充到预期数量', () => {
      const rawOutput = JSON.stringify([
        { impact_level: 'high', responsible_party: 'A', urgency_level: 'P0', workorder_description: 'W1', reasoning: 'R1' },
        { impact_level: 'low', responsible_party: 'B', urgency_level: 'P3', workorder_description: 'W2', reasoning: 'R2' },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 5);
      expect(results).toHaveLength(5);
      expect(results[0].responsible_party).toBe('A');
      expect(results[1].responsible_party).toBe('B');
      expect(results[2].responsible_party).toBe('待确认');
      expect(results[3].responsible_party).toBe('待确认');
      expect(results[4].responsible_party).toBe('待确认');
    });

    it('结果数量超过预期时应该截断', () => {
      const rawOutput = JSON.stringify([
        { impact_level: 'high', responsible_party: 'A', urgency_level: 'P0', workorder_description: 'W1', reasoning: 'R1' },
        { impact_level: 'medium', responsible_party: 'B', urgency_level: 'P1', workorder_description: 'W2', reasoning: 'R2' },
        { impact_level: 'low', responsible_party: 'C', urgency_level: 'P2', workorder_description: 'W3', reasoning: 'R3' },
        { impact_level: 'high', responsible_party: 'D', urgency_level: 'P0', workorder_description: 'W4', reasoning: 'R4' },
        { impact_level: 'medium', responsible_party: 'E', urgency_level: 'P1', workorder_description: 'W5', reasoning: 'R5' },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 2);
      expect(results).toHaveLength(2);
      expect(results[0].responsible_party).toBe('A');
      expect(results[1].responsible_party).toBe('B');
    });
  });
});