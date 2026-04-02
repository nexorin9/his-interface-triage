import {
  buildSingleClassificationSystemPrompt,
  buildSingleClassificationUserPrompt,
  buildBatchClassificationSystemPrompt,
  buildBatchClassificationUserPrompt,
  parseSingleClassificationResult,
  parseBatchClassificationResult,
} from '../src/lib/prompts';
import { ErrorLogEntry } from '../src/lib/csv-reader';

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

describe('prompts', () => {
  describe('buildSingleClassificationSystemPrompt', () => {
    it('返回非空字符串', () => {
      const prompt = buildSingleClassificationSystemPrompt();
      expect(typeof prompt).toBe('string');
      expect(prompt.length).toBeGreaterThan(0);
    });

    it('包含关键分类维度说明', () => {
      const prompt = buildSingleClassificationSystemPrompt();
      expect(prompt).toContain('impact_level');
      expect(prompt).toContain('responsible_party');
      expect(prompt).toContain('urgency_level');
    });

    it('包含紧急度定义', () => {
      const prompt = buildSingleClassificationSystemPrompt();
      expect(prompt).toContain('P0');
      expect(prompt).toContain('P1');
      expect(prompt).toContain('P2');
      expect(prompt).toContain('P3');
    });

    it('包含责任方类型', () => {
      const prompt = buildSingleClassificationSystemPrompt();
      expect(prompt).toContain('信息科');
      expect(prompt).toContain('网络中心');
      expect(prompt).toContain('业务科室');
    });

    it('说明输出格式为 JSON', () => {
      const prompt = buildSingleClassificationSystemPrompt();
      expect(prompt).toContain('JSON');
    });
  });

  describe('buildSingleClassificationUserPrompt', () => {
    it('包含错误码', () => {
      const entry = createEntry({ error_code: 'NET_TIMEOUT' });
      const prompt = buildSingleClassificationUserPrompt(entry);
      expect(prompt).toContain('NET_TIMEOUT');
    });

    it('包含接口名称', () => {
      const entry = createEntry({ interface_name: 'ORM_O01接口' });
      const prompt = buildSingleClassificationUserPrompt(entry);
      expect(prompt).toContain('ORM_O01接口');
    });

    it('包含来源系统', () => {
      const entry = createEntry({ source_system: 'LIS系统' });
      const prompt = buildSingleClassificationUserPrompt(entry);
      expect(prompt).toContain('LIS系统');
    });

    it('包含错误信息', () => {
      const entry = createEntry({ message: '连接超时' });
      const prompt = buildSingleClassificationUserPrompt(entry);
      expect(prompt).toContain('连接超时');
    });

    it('包含时间戳', () => {
      const entry = createEntry({ timestamp: '2024-01-15T10:30:00Z' });
      const prompt = buildSingleClassificationUserPrompt(entry);
      expect(prompt).toContain('2024-01-15T10:30:00Z');
    });

    it('包含 HTTP 状态码（当存在时）', () => {
      const entryWithStatus = createEntry({ http_status: '504' });
      const promptWithStatus = buildSingleClassificationUserPrompt(entryWithStatus);
      expect(promptWithStatus).toContain('504');

      const entryWithoutStatus = createEntry({ http_status: undefined });
      const promptWithoutStatus = buildSingleClassificationUserPrompt(entryWithoutStatus);
      expect(promptWithoutStatus).not.toContain('HTTP状态码');
    });
  });

  describe('buildBatchClassificationSystemPrompt', () => {
    it('包含批量数量说明', () => {
      const prompt = buildBatchClassificationSystemPrompt(20);
      expect(prompt).toContain('20');
      expect(prompt).toContain('批量');
    });

    it('包含与单条相同的关键说明', () => {
      const singlePrompt = buildSingleClassificationSystemPrompt();
      const batchPrompt = buildBatchClassificationSystemPrompt(10);

      expect(batchPrompt).toContain('impact_level');
      expect(batchPrompt).toContain('responsible_party');
      expect(batchPrompt).toContain('urgency_level');
    });

    it('说明输出为 JSON 数组', () => {
      const prompt = buildBatchClassificationSystemPrompt(5);
      expect(prompt).toContain('JSON 数组');
    });
  });

  describe('buildBatchClassificationUserPrompt', () => {
    it('包含日志数量', () => {
      const entries = [createEntry(), createEntry(), createEntry()];
      const prompt = buildBatchClassificationUserPrompt(entries);
      expect(prompt).toContain('3条');
    });

    it('正确格式化多条日志', () => {
      const entries = [
        createEntry({ error_code: 'AUTH_001' }),
        createEntry({ error_code: 'NET_TIMEOUT' }),
      ];
      const prompt = buildBatchClassificationUserPrompt(entries);

      expect(prompt).toContain('AUTH_001');
      expect(prompt).toContain('NET_TIMEOUT');
      expect(prompt).toContain('【日志1】');
      expect(prompt).toContain('【日志2】');
    });
  });

  describe('parseSingleClassificationResult', () => {
    it('成功解析有效 JSON', () => {
      const rawOutput = JSON.stringify({
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '认证失败工单',
        reasoning: 'AUTH_前缀且影响全院',
      });

      const result = parseSingleClassificationResult(rawOutput);

      expect(result.impact_level).toBe('high');
      expect(result.responsible_party).toBe('信息科');
      expect(result.urgency_level).toBe('P0');
      expect(result.workorder_description).toBe('认证失败工单');
      expect(result.reasoning).toBe('AUTH_前缀且影响全院');
    });

    it('解析带前后缀的 JSON', () => {
      const rawOutput = `以下是分类结果：
{
  "impact_level": "medium",
  "responsible_party": "网络中心",
  "urgency_level": "P1",
  "workorder_description": "网络超时工单",
  "reasoning": "网络连接问题"
}
请确认。`;

      const result = parseSingleClassificationResult(rawOutput);

      expect(result.impact_level).toBe('medium');
      expect(result.responsible_party).toBe('网络中心');
      expect(result.urgency_level).toBe('P1');
    });

    it('impact_level 小写变体解析正确', () => {
      const rawOutput = JSON.stringify({
        impact_level: 'HIGH',
        responsible_party: '信息科',
        urgency_level: 'P2',
        workorder_description: '测试',
        reasoning: '测试',
      });

      const result = parseSingleClassificationResult(rawOutput);
      expect(result.impact_level).toBe('high');
    });

    it('impact_level 中文变体解析正确', () => {
      const rawOutput = JSON.stringify({
        impact_level: '高',
        responsible_party: '信息科',
        urgency_level: 'P2',
        workorder_description: '测试',
        reasoning: '测试',
      });

      const result = parseSingleClassificationResult(rawOutput);
      expect(result.impact_level).toBe('high');
    });

    it('urgency_level 变体解析正确', () => {
      const rawOutput = JSON.stringify({
        impact_level: 'medium',
        responsible_party: '信息科',
        urgency_level: 'P0：紧急',
        workorder_description: '测试',
        reasoning: '测试',
      });

      const result = parseSingleClassificationResult(rawOutput);
      expect(result.urgency_level).toBe('P0');
    });

    it('缺失字段使用默认值', () => {
      const rawOutput = JSON.stringify({
        impact_level: 'high',
      });

      const result = parseSingleClassificationResult(rawOutput);

      // JSON 解析成功但字段缺失时，使用各字段默认值
      expect(result.responsible_party).toBe('未知');
      expect(result.urgency_level).toBe('P2');
      expect(result.workorder_description).toBe('无描述');
    });

    it('无效 JSON 返回默认值（不抛出异常）', () => {
      const rawOutput = '这不是有效的 JSON 输出';
      const result = parseSingleClassificationResult(rawOutput);

      expect(result.impact_level).toBe('medium');
      expect(result.responsible_party).toBe('待确认');
      expect(result.urgency_level).toBe('P2');
    });

    it('JSON 解析错误返回默认值（不抛出异常）', () => {
      const rawOutput = '{"invalid": json}';
      const result = parseSingleClassificationResult(rawOutput);

      expect(result.impact_level).toBe('medium');
      expect(result.responsible_party).toBe('待确认');
    });
  });

  describe('parseBatchClassificationResult', () => {
    it('成功解析 JSON 数组', () => {
      const rawOutput = JSON.stringify([
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P0',
          workorder_description: '工单1',
          reasoning: '推理1',
        },
        {
          impact_level: 'medium',
          responsible_party: '网络中心',
          urgency_level: 'P1',
          workorder_description: '工单2',
          reasoning: '推理2',
        },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 2);

      expect(results).toHaveLength(2);
      expect(results[0].impact_level).toBe('high');
      expect(results[1].impact_level).toBe('medium');
    });

    it('结果数量不足时用默认值填充', () => {
      const rawOutput = JSON.stringify([
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P0',
          workorder_description: '工单1',
          reasoning: '推理1',
        },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 3);

      expect(results).toHaveLength(3);
      expect(results[0].impact_level).toBe('high');
      expect(results[1].impact_level).toBe('medium'); // 默认值
      expect(results[2].impact_level).toBe('medium'); // 默认值
    });

    it('结果数量超出时截断', () => {
      const rawOutput = JSON.stringify([
        { impact_level: 'high', responsible_party: 'A', urgency_level: 'P0', workorder_description: 'W1', reasoning: 'R1' },
        { impact_level: 'medium', responsible_party: 'B', urgency_level: 'P1', workorder_description: 'W2', reasoning: 'R2' },
        { impact_level: 'low', responsible_party: 'C', urgency_level: 'P2', workorder_description: 'W3', reasoning: 'R3' },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 2);

      expect(results).toHaveLength(2);
      expect(results[0].impact_level).toBe('high');
      expect(results[1].impact_level).toBe('medium');
    });

    it('数组内单条解析失败不影响其他条', () => {
      const rawOutput = JSON.stringify([
        { impact_level: 'high', responsible_party: 'A', urgency_level: 'P0', workorder_description: 'W1', reasoning: 'R1' },
        'invalid item',
        { impact_level: 'low', responsible_party: 'C', urgency_level: 'P2', workorder_description: 'W3', reasoning: 'R3' },
      ]);

      const results = parseBatchClassificationResult(rawOutput, 3);

      expect(results).toHaveLength(3);
      expect(results[0].impact_level).toBe('high');
      expect(results[1].impact_level).toBe('medium'); // fallback
      expect(results[2].impact_level).toBe('low');
    });

    it('整体解析失败返回默认值数组', () => {
      const rawOutput = '这不是 JSON 数组';
      const results = parseBatchClassificationResult(rawOutput, 3);

      expect(results).toHaveLength(3);
      expect(results.every(r => r.impact_level === 'medium')).toBe(true);
      expect(results.every(r => r.responsible_party === '待确认')).toBe(true);
    });

    it('解析带前后缀的 JSON 数组', () => {
      const rawOutput = `分类结果如下：
[
  {
    "impact_level": "high",
    "responsible_party": "信息科",
    "urgency_level": "P0",
    "workorder_description": "工单1",
    "reasoning": "推理1"
  }
]
仅供参考。`;

      const results = parseBatchClassificationResult(rawOutput, 1);

      expect(results).toHaveLength(1);
      expect(results[0].impact_level).toBe('high');
    });

    it('处理非数组 JSON', () => {
      const rawOutput = JSON.stringify({
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '工单1',
        reasoning: '推理1',
      });

      const results = parseBatchClassificationResult(rawOutput, 1);

      expect(results).toHaveLength(1);
      // 非数组会被解析但结果校验会失败走fallback
    });
  });
});
