import {
  sortByPriority,
  filterResults,
  generateSummary,
  attachSortScore,
  sortAndFilterResults,
  calculateSortScore,
  getUrgencyLevels,
  getImpactLevels,
  isUrgencyInRange,
  type SortedClassificationResult,
} from '../src/lib/priority-sorter';
import { ClassificationResult } from '../src/lib/prompts';
import { ErrorLogEntry } from '../src/lib/csv-reader';

const createEntry = (id: string): ErrorLogEntry => ({
  error_code: `CODE_${id}`,
  message: `Message ${id}`,
  interface_name: 'TestInterface',
  timestamp: '2024-01-15T10:00:00Z',
  source_system: 'TestSystem',
  raw: {},
});

const createResult = (
  id: string,
  urgencyLevel: 'P0' | 'P1' | 'P2' | 'P3',
  impactLevel: 'high' | 'medium' | 'low',
  party: string = '信息科'
): SortedClassificationResult => ({
  impact_level: impactLevel,
  responsible_party: party,
  urgency_level: urgencyLevel,
  workorder_description: `Workorder ${id}`,
  reasoning: `Reasoning ${id}`,
  entry: createEntry(id),
  sortScore: 0,
});

describe('priority-sorter', () => {
  describe('calculateSortScore', () => {
    it('P0_high 得分最低（最紧急）', () => {
      const score = calculateSortScore('P0', 'high');
      expect(score).toBe(0);
    });

    it('P0_medium 得分次低', () => {
      const score = calculateSortScore('P0', 'medium');
      expect(score).toBe(1);
    });

    it('P0_low 得分第三', () => {
      const score = calculateSortScore('P0', 'low');
      expect(score).toBe(2);
    });

    it('P1_high 得分高于 P0_low', () => {
      const p0Low = calculateSortScore('P0', 'low');
      const p1High = calculateSortScore('P1', 'high');
      expect(p1High).toBeGreaterThan(p0Low);
    });

    it('P3_low 得分最高', () => {
      const score = calculateSortScore('P3', 'low');
      expect(score).toBe(11); // 3*3 + 2 = 11
    });

    it('不同紧急度级别有正确的优先级', () => {
      const p0 = calculateSortScore('P0', 'low');
      const p1 = calculateSortScore('P1', 'high');
      const p2 = calculateSortScore('P2', 'high');
      const p3 = calculateSortScore('P3', 'high');

      expect(p0).toBeLessThan(p1);
      expect(p1).toBeLessThan(p2);
      expect(p2).toBeLessThan(p3);
    });
  });

  describe('sortByPriority', () => {
    it('按紧急度从高到低排序（P0 优先）', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P3', 'high'),
        createResult('2', 'P0', 'high'),
        createResult('3', 'P1', 'high'),
        createResult('4', 'P2', 'high'),
      ];

      const sorted = sortByPriority(results);

      expect(sorted[0].entry.error_code).toBe('CODE_2'); // P0
      expect(sorted[1].entry.error_code).toBe('CODE_3'); // P1
      expect(sorted[2].entry.error_code).toBe('CODE_4'); // P2
      expect(sorted[3].entry.error_code).toBe('CODE_1'); // P3
    });

    it('同紧急度时按影响面排序（high 优先）', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P1', 'low'),
        createResult('2', 'P1', 'high'),
        createResult('3', 'P1', 'medium'),
      ];

      const sorted = sortByPriority(results);

      expect(sorted[0].entry.error_code).toBe('CODE_2'); // high
      expect(sorted[1].entry.error_code).toBe('CODE_3'); // medium
      expect(sorted[2].entry.error_code).toBe('CODE_1'); // low
    });

    it('P0_high 排在最前面', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P3', 'low'),
        createResult('2', 'P0', 'medium'),
        createResult('3', 'P0', 'high'),
        createResult('4', 'P1', 'high'),
      ];

      const sorted = sortByPriority(results);

      expect(sorted[0].entry.error_code).toBe('CODE_3'); // P0 high
      expect(sorted[1].entry.error_code).toBe('CODE_2'); // P0 medium
      expect(sorted[2].entry.error_code).toBe('CODE_4'); // P1 high
      expect(sorted[3].entry.error_code).toBe('CODE_1'); // P3 low
    });

    it('不修改原数组', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P1', 'high'),
        createResult('2', 'P0', 'high'),
      ];

      const sorted = sortByPriority(results);

      expect(results[0].entry.error_code).toBe('CODE_1'); // 原数组不变
      expect(sorted[0].entry.error_code).toBe('CODE_2');
    });

    it('空数组返回空数组', () => {
      const sorted = sortByPriority([]);
      expect(sorted).toEqual([]);
    });
  });

  describe('isUrgencyInRange', () => {
    it('无范围限制时返回 true', () => {
      expect(isUrgencyInRange('P0')).toBe(true);
      expect(isUrgencyInRange('P3')).toBe(true);
    });

    it('minUrgency=P1 时，P0 不在范围内，P1/P2/P3 在范围内', () => {
      // Implementation: urgencyValue < minValue 时排除
      // P0(value=0) < P1(value=1) → 排除
      // P1(value=1) >= P1(value=1) → 包含
      // P2(value=2) >= P1(value=1) → 包含
      // P3(value=3) >= P1(value=1) → 包含
      expect(isUrgencyInRange('P0', 'P1')).toBe(false);
      expect(isUrgencyInRange('P1', 'P1')).toBe(true);
      expect(isUrgencyInRange('P2', 'P1')).toBe(true);
      expect(isUrgencyInRange('P3', 'P1')).toBe(true);
    });

    it('maxUrgency=P2 时，P0、P1、P2 在范围内', () => {
      expect(isUrgencyInRange('P0', undefined, 'P2')).toBe(true);
      expect(isUrgencyInRange('P1', undefined, 'P2')).toBe(true);
      expect(isUrgencyInRange('P2', undefined, 'P2')).toBe(true);
      expect(isUrgencyInRange('P3', undefined, 'P2')).toBe(false);
    });

    it('minUrgency=P1, maxUrgency=P2 时，只有 P1 和 P2 在范围内', () => {
      expect(isUrgencyInRange('P0', 'P1', 'P2')).toBe(false);
      expect(isUrgencyInRange('P1', 'P1', 'P2')).toBe(true);
      expect(isUrgencyInRange('P2', 'P1', 'P2')).toBe(true);
      expect(isUrgencyInRange('P3', 'P1', 'P2')).toBe(false);
    });
  });

  describe('filterResults', () => {
    const results: SortedClassificationResult[] = [
      createResult('1', 'P0', 'high', '信息科'),
      createResult('2', 'P1', 'high', '网络中心'),
      createResult('3', 'P2', 'medium', '信息科'),
      createResult('4', 'P3', 'low', '业务科室'),
    ];

    it('按紧急度范围过滤', () => {
      const filtered = filterResults(results, { minUrgency: 'P1' });

      expect(filtered).toHaveLength(3);
      expect(filtered.every(r => r.urgency_level >= 'P1')).toBe(true);
    });

    it('按责任方过滤（大小写不敏感）', () => {
      const filtered = filterResults(results, { filterByParty: '信息科' });

      expect(filtered).toHaveLength(2);
      expect(filtered.every(r => r.responsible_party === '信息科')).toBe(true);
    });

    it('按影响面过滤', () => {
      const filtered = filterResults(results, { filterByImpact: 'high' });

      expect(filtered).toHaveLength(2);
      expect(filtered.every(r => r.impact_level === 'high')).toBe(true);
    });

    it('组合过滤', () => {
      const filtered = filterResults(results, {
        minUrgency: 'P1',
        filterByImpact: 'high',
      });

      expect(filtered).toHaveLength(1);
      expect(filtered[0].entry.error_code).toBe('CODE_2');
    });

    it('无匹配时返回空数组', () => {
      const filtered = filterResults(results, { maxUrgency: 'P0', minUrgency: 'P3' });
      expect(filtered).toHaveLength(0);
    });
  });

  describe('generateSummary', () => {
    it('正确统计紧急度分布', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P0', 'high'),
        createResult('2', 'P0', 'medium'),
        createResult('3', 'P1', 'high'),
        createResult('4', 'P2', 'low'),
        createResult('5', 'P3', 'low'),
      ];

      const summary = generateSummary(results);

      expect(summary.total).toBe(5);
      expect(summary.urgencyCounts.P0).toBe(2);
      expect(summary.urgencyCounts.P1).toBe(1);
      expect(summary.urgencyCounts.P2).toBe(1);
      expect(summary.urgencyCounts.P3).toBe(1);
    });

    it('正确统计影响面分布', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P0', 'high'),
        createResult('2', 'P0', 'high'),
        createResult('3', 'P1', 'medium'),
        createResult('4', 'P2', 'low'),
      ];

      const summary = generateSummary(results);

      expect(summary.impactCounts.high).toBe(2);
      expect(summary.impactCounts.medium).toBe(1);
      expect(summary.impactCounts.low).toBe(1);
    });

    it('正确统计责任方分布', () => {
      const results: SortedClassificationResult[] = [
        createResult('1', 'P0', 'high', '信息科'),
        createResult('2', 'P1', 'high', '信息科'),
        createResult('3', 'P2', 'high', '网络中心'),
      ];

      const summary = generateSummary(results);

      expect(summary.responsiblePartyCounts['信息科']).toBe(2);
      expect(summary.responsiblePartyCounts['网络中心']).toBe(1);
    });

    it('返回正确的级别列表', () => {
      const results: SortedClassificationResult[] = [createResult('1', 'P0', 'high')];
      const summary = generateSummary(results);

      expect(summary.urgencyLevels).toEqual(['P0', 'P1', 'P2', 'P3']);
      expect(summary.impactLevels).toEqual(['high', 'medium', 'low']);
    });
  });

  describe('attachSortScore', () => {
    it('为每条结果附加排序分数', () => {
      const classificationResults: ClassificationResult[] = [
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P0',
          workorder_description: 'WD1',
          reasoning: 'R1',
        },
        {
          impact_level: 'low',
          responsible_party: '网络中心',
          urgency_level: 'P3',
          workorder_description: 'WD2',
          reasoning: 'R2',
        },
      ];

      const entries: ErrorLogEntry[] = [
        createEntry('1'),
        createEntry('2'),
      ];

      const results = attachSortScore(classificationResults, entries);

      expect(results).toHaveLength(2);
      expect(results[0].sortScore).toBe(0); // P0 high
      expect(results[1].sortScore).toBe(11); // P3 low
    });

    it('缺少条目时使用默认值', () => {
      const classificationResults: ClassificationResult[] = [
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P0',
          workorder_description: 'WD1',
          reasoning: 'R1',
        },
      ];

      const entries: ErrorLogEntry[] = [];

      const results = attachSortScore(classificationResults, entries);

      expect(results[0].entry.error_code).toBe('UNKNOWN');
      expect(results[0].entry.message).toBe('原始条目缺失');
    });
  });

  describe('sortAndFilterResults', () => {
    it('排序+过滤+统计综合功能', () => {
      const classificationResults: ClassificationResult[] = [
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P0',
          workorder_description: 'WD1',
          reasoning: 'R1',
        },
        {
          impact_level: 'low',
          responsible_party: '网络中心',
          urgency_level: 'P3',
          workorder_description: 'WD2',
          reasoning: 'R2',
        },
        {
          impact_level: 'high',
          responsible_party: '信息科',
          urgency_level: 'P1',
          workorder_description: 'WD3',
          reasoning: 'R3',
        },
      ];

      const entries: ErrorLogEntry[] = [
        createEntry('1'),
        createEntry('2'),
        createEntry('3'),
      ];

      const { sortedResults, summary } = sortAndFilterResults(
        classificationResults,
        entries,
        { minUrgency: 'P1' }
      );

      expect(sortedResults).toHaveLength(2); // P1 和 P3，过滤掉了 P0
      expect(sortedResults[0].urgency_level).toBe('P1');
      expect(sortedResults[1].urgency_level).toBe('P3');
      expect(summary.total).toBe(2);
    });
  });

  describe('getUrgencyLevels / getImpactLevels', () => {
    it('getUrgencyLevels 返回正确顺序', () => {
      const levels = getUrgencyLevels();
      expect(levels).toEqual(['P0', 'P1', 'P2', 'P3']);
    });

    it('getImpactLevels 返回正确顺序', () => {
      const levels = getImpactLevels();
      expect(levels).toEqual(['high', 'medium', 'low']);
    });
  });
});
