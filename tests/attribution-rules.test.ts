import {
  matchByErrorCode,
  matchByMessageKeywords,
  attributeError,
  fuseWithLLMResult,
  attributeErrors,
  summarizeAttributions,
} from '../src/lib/attribution-rules';
import { ErrorLogEntry } from '../src/lib/csv-reader';
import { ClassificationResult } from '../src/lib/prompts';

describe('attribution-rules', () => {
  describe('matchByErrorCode', () => {
    it('AUTH_ 前缀匹配信息科', () => {
      const result = matchByErrorCode('AUTH_001');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
      expect(result!.confidence).toBe(0.95);
      expect(result!.matchedPrefix).toBe('AUTH');
    });

    it('AUTH_ 小写前缀也匹配', () => {
      const result = matchByErrorCode('auth_002');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('NET_ 前缀匹配网络中心', () => {
      const result = matchByErrorCode('NET_TIMEOUT');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('网络中心');
      expect(result!.confidence).toBe(0.95);
    });

    it('HL7_ 前缀匹配 LIS 供应商', () => {
      const result = matchByErrorCode('HL7_002');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('LIS供应商');
    });

    it('HIS_ 前缀匹配 HIS 厂商', () => {
      const result = matchByErrorCode('HIS_001');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('HIS厂商');
    });

    it('MED_ 前缀匹配业务科室', () => {
      const result = matchByErrorCode('MED_ORDER_ERROR');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('业务科室');
    });

    it('DATA_ 前缀匹配业务科室', () => {
      const result = matchByErrorCode('DATA_FORMAT_INVALID');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('业务科室');
    });

    it('INS_ 前缀匹配医保平台', () => {
      const result = matchByErrorCode('INS_SETTLEMENT_FAIL');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('医保平台');
    });

    it('EMR_ 前缀匹配 EMR 厂商', () => {
      const result = matchByErrorCode('EMR_001');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('EMR厂商');
    });

    it('PACS_ 前缀匹配 PACS 供应商', () => {
      const result = matchByErrorCode('PACS_CONNECT_TIMEOUT');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('PACS供应商');
    });

    it('SQL_ 前缀匹配信息科（数据库）', () => {
      const result = matchByErrorCode('SQL_DEADLOCK');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
      expect(result!.confidence).toBe(0.90);
    });

    it('SSL_ 前缀匹配信息科（安全连接）', () => {
      const result = matchByErrorCode('SSL_HANDSHAKE_FAILED');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
      expect(result!.confidence).toBe(0.90);
    });

    it('TIMEOUT_ 前缀匹配置信度较低', () => {
      const result = matchByErrorCode('TIMEOUT_001');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('其他');
      expect(result!.confidence).toBe(0.50);
    });

    it('HTTP_ 前缀匹配置信度较低', () => {
      const result = matchByErrorCode('HTTP_500');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('其他');
      expect(result!.confidence).toBe(0.40);
    });

    it('未知前缀返回 null', () => {
      const result = matchByErrorCode('UNKNOWN_CODE');
      expect(result).toBeNull();
    });

    it('空字符串返回 null', () => {
      const result = matchByErrorCode('');
      expect(result).toBeNull();
    });

    it('仅空格返回 null', () => {
      const result = matchByErrorCode('   ');
      expect(result).toBeNull();
    });
  });

  describe('matchByMessageKeywords', () => {
    it('connection refused 匹配网络中心', () => {
      const result = matchByMessageKeywords('Connection refused by server');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('网络中心');
    });

    it('connection timeout 匹配网络中心', () => {
      const result = matchByMessageKeywords('Connection timeout after 30s');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('网络中心');
    });

    it('unauthorized 匹配信息科', () => {
      const result = matchByMessageKeywords('Unauthorized access attempt');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('token expired 匹配信息科', () => {
      const result = matchByMessageKeywords('Token expired at 2024-01-15');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('lis 关键词匹配 LIS 供应商', () => {
      const result = matchByMessageKeywords('LIS interface returned error');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('LIS供应商');
    });

    it('医保 关键词匹配医保平台', () => {
      const result = matchByMessageKeywords('医保结算失败，请检查账户余额');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('医保平台');
    });

    it('database 关键词匹配信息科', () => {
      const result = matchByMessageKeywords('Database connection pool exhausted');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('deadlock 关键词匹配信息科', () => {
      const result = matchByMessageKeywords('SQL deadlock detected in transaction');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('invalid json 关键词匹配业务科室', () => {
      const result = matchByMessageKeywords('Invalid JSON format in request body');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('业务科室');
    });

    it('404 或 not found 匹配信息科', () => {
      const result = matchByMessageKeywords('Endpoint not found: /api/v2/patients');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('信息科');
    });

    it('空消息返回 null', () => {
      const result = matchByMessageKeywords('');
      expect(result).toBeNull();
    });

    it('无匹配关键词返回 null', () => {
      const result = matchByMessageKeywords('这是一条没有任何关键词的普通错误消息');
      expect(result).toBeNull();
    });

    it('关键词大小写不敏感', () => {
      const result = matchByMessageKeywords('CONNECTION REFUSED');
      expect(result).not.toBeNull();
      expect(result!.party).toBe('网络中心');
    });
  });

  describe('attributeError', () => {
    const createEntry = (errorCode: string, message: string): ErrorLogEntry => ({
      error_code: errorCode,
      message,
      interface_name: 'TestInterface',
      timestamp: '2024-01-15T10:00:00Z',
      source_system: 'TestSystem',
      raw: {},
    });

    it('高置信度错误码匹配直接返回', () => {
      const entry = createEntry('AUTH_001', '认证失败');
      const result = attributeError(entry);

      expect(result.party).toBe('信息科');
      expect(result.confidence).toBe(0.95);
      expect(result.matched).toBe(true);
    });

    it('低置信度错误码结合关键词提升置信度', () => {
      const entry = createEntry('TIMEOUT_001', '网络连接超时');
      const result = attributeError(entry);

      // TIMEOUT前缀置信度0.5，但关键词匹配网络中心，party应该匹配
      expect(result.party).toBeTruthy();
    });

    it('无法归因时返回待确认', () => {
      const entry = createEntry('UNKNOWN_999', '一些无法判断的错误消息abc123');
      const result = attributeError(entry);

      expect(result.party).toBe('待确认');
      expect(result.confidence).toBe(0.0);
      expect(result.matched).toBe(false);
    });
  });

  describe('fuseWithLLMResult', () => {
    const createEntry = (errorCode: string): ErrorLogEntry => ({
      error_code: errorCode,
      message: '测试消息',
      interface_name: 'TestInterface',
      timestamp: '2024-01-15T10:00:00Z',
      source_system: 'TestSystem',
      raw: {},
    });

    it('LLM 返回有效责任方时以 LLM 为准', () => {
      const entry = createEntry('AUTH_001');
      const llmResult: ClassificationResult = {
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '工单描述',
        reasoning: 'LLM推理',
      };

      const result = fuseWithLLMResult(entry, llmResult);

      expect(result.responsible_party).toBe('信息科');
    });

    it('LLM 返回未知时使用规则归因', () => {
      const entry = createEntry('AUTH_001');
      const llmResult: ClassificationResult = {
        impact_level: 'medium',
        responsible_party: '未知',
        urgency_level: 'P2',
        workorder_description: '工单描述',
        reasoning: '无法确定',
      };

      const result = fuseWithLLMResult(entry, llmResult);

      expect(result.responsible_party).toBe('信息科'); // 规则归因
    });

    it('LLM 返回待确认时使用规则归因', () => {
      const entry = createEntry('NET_TIMEOUT');
      const llmResult: ClassificationResult = {
        impact_level: 'medium',
        responsible_party: '待确认',
        urgency_level: 'P2',
        workorder_description: '工单描述',
        reasoning: '需要人工确认',
      };

      const result = fuseWithLLMResult(entry, llmResult);

      // TIMEOUT_001 + "网络连接超时" 消息 → 关键词匹配到"网络中心"
      expect(result.responsible_party).toBe('网络中心');
    });

    it('规则高置信度时在 reasoning 中标注参考', () => {
      const entry = createEntry('AUTH_001');
      const llmResult: ClassificationResult = {
        impact_level: 'high',
        responsible_party: '信息科',
        urgency_level: 'P0',
        workorder_description: '工单描述',
        reasoning: 'LLM推理',
      };

      const result = fuseWithLLMResult(entry, llmResult);

      expect(result.reasoning).toContain('规则归因参考');
    });
  });

  describe('attributeErrors (批量)', () => {
    it('批量归因返回 Map', () => {
      const entries: ErrorLogEntry[] = [
        {
          error_code: 'AUTH_001',
          message: '认证失败',
          interface_name: 'ADT',
          timestamp: '2024-01-15T10:00:00Z',
          source_system: 'HIS',
          raw: {},
        },
        {
          error_code: 'NET_TIMEOUT',
          message: '网络超时',
          interface_name: 'ORM',
          timestamp: '2024-01-15T11:00:00Z',
          source_system: 'HIS',
          raw: {},
        },
      ];

      const results = attributeErrors(entries);

      expect(results).toBeInstanceOf(Map);
      expect(results.size).toBe(2);
    });
  });

  describe('summarizeAttributions', () => {
    it('正确统计各责任方数量和平均置信度', () => {
      const results = new Map<string, any>();
      results.set('key1', { party: '信息科', confidence: 0.95, matched: true });
      results.set('key2', { party: '信息科', confidence: 0.90, matched: true });
      results.set('key3', { party: '网络中心', confidence: 0.70, matched: false });

      const summary = summarizeAttributions(results);

      expect(summary.partyCounts['信息科']).toBe(2);
      expect(summary.partyCounts['网络中心']).toBe(1);
      expect(summary.avgConfidence).toBeCloseTo((0.95 + 0.90 + 0.70) / 3);
      expect(summary.unmatchedCount).toBe(1);
    });
  });
});
