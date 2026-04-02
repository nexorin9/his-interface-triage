import * as fs from 'fs';
import * as path from 'path';
import { SortedClassificationResult, PrioritySummary, generateSummary } from '../priority-sorter';

/**
 * HTML 报告生成器选项
 */
export interface HTMLReporterOptions {
  /** 输出目录 */
  outputDir?: string;
  /** 每页显示条数 */
  pageSize?: number;
  /** 是否为 MOCK 模式 */
  isMockMode?: boolean;
  /** 标题 */
  title?: string;
  /** 自定义工单描述（当应用模板时） */
  customDescriptions?: Array<{ entry: any; result: any; customDescription?: string }>;
}

/**
 * 图表数据结构（用于 ECharts 渲染）
 */
export interface ChartData {
  urgencyCounts: Record<string, number>;
  impactCounts: Record<string, number>;
  responsiblePartyCounts: Record<string, number>;
  interfaceCounts: Record<string, number>;
  timeDistribution: Record<string, number>;
}

/**
 * 紧急度颜色映射
 */
const URGENCY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  P0: { bg: '#fee2e2', text: '#dc2626', border: '#fecaca' },
  P1: { bg: '#fef3c7', text: '#d97706', border: '#fde68a' },
  P2: { bg: '#dbeafe', text: '#2563eb', border: '#bfdbfe' },
  P3: { bg: '#d1fae5', text: '#059669', border: '#a7f3d0' },
};

/**
 * 影响面颜色映射
 */
const IMPACT_COLORS: Record<string, { bg: string; text: string }> = {
  high: { bg: '#fee2e2', text: '#dc2626' },
  medium: { bg: '#fef3c7', text: '#d97706' },
  low: { bg: '#d1fae5', text: '#059669' },
};

/**
 * 生成 HTML 报告
 */
export function generateHTMLReport(
  results: SortedClassificationResult[],
  inputFile: string,
  options?: HTMLReporterOptions
): string {
  const summary = generateSummary(results);
  const chartData = generateChartData(results);
  const pageSize = options?.pageSize || 20;
  const totalPages = Math.ceil(results.length / pageSize);
  const title = options?.title || 'HIS接口告警智能分诊报告';

  // 构建 customDescription 查找映射
  const customDescMap = new Map<string, string>();
  if (options?.customDescriptions) {
    for (const item of options.customDescriptions) {
      const key = `${item.entry.error_code}-${item.entry.interface_name}-${item.entry.timestamp}`;
      customDescMap.set(key, item.customDescription || '');
    }
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: #f5f5f5;
      color: #333;
      line-height: 1.6;
    }

    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 20px;
    }

    /* 头部 */
    .header {
      background: linear-gradient(135deg, #1e3a5f 0%, #2d5a87 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }

    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }

    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }

    .mock-badge {
      display: inline-block;
      background: #fbbf24;
      color: #000;
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
      margin-top: 12px;
    }

    /* 统计卡片 */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }

    .stat-card {
      background: white;
      padding: 20px;
      border-radius: 12px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .stat-card .label {
      font-size: 13px;
      color: #666;
      margin-bottom: 8px;
    }

    .stat-card .value {
      font-size: 32px;
      font-weight: 700;
      color: #1e3a5f;
    }

    .stat-card .sub {
      font-size: 12px;
      color: #888;
      margin-top: 4px;
    }

    /* 紧急度分布 */
    .urgency-section {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .section-title {
      font-size: 18px;
      font-weight: 600;
      margin-bottom: 20px;
      color: #1e3a5f;
    }

    .urgency-bars {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .urgency-bar-item {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .urgency-bar-item .level {
      width: 50px;
      font-weight: 600;
      font-size: 14px;
    }

    .urgency-bar-item .bar-container {
      flex: 1;
      height: 28px;
      background: #f0f0f0;
      border-radius: 14px;
      overflow: hidden;
      position: relative;
    }

    .urgency-bar-item .bar {
      height: 100%;
      border-radius: 14px;
      display: flex;
      align-items: center;
      padding-left: 12px;
      color: white;
      font-size: 13px;
      font-weight: 600;
      min-width: 40px;
    }

    .urgency-bar-item .count {
      width: 60px;
      text-align: right;
      font-weight: 600;
      color: #333;
    }

    /* 责任方分布 */
    .party-section {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }

    @media (max-width: 768px) {
      .party-section {
        grid-template-columns: 1fr;
      }
    }

    .party-card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .party-list {
      list-style: none;
    }

    .party-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 0;
      border-bottom: 1px solid #f0f0f0;
    }

    .party-item:last-child {
      border-bottom: none;
    }

    .party-item .name {
      font-weight: 500;
    }

    .party-item .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
    }

    /* 影响面分布 */
    .impact-distribution {
      display: flex;
      gap: 12px;
      margin-top: 16px;
    }

    .impact-item {
      flex: 1;
      text-align: center;
      padding: 16px;
      border-radius: 8px;
    }

    .impact-item .num {
      font-size: 24px;
      font-weight: 700;
    }

    .impact-item .desc {
      font-size: 12px;
      margin-top: 4px;
    }

    /* 筛选器 */
    .filters {
      background: white;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 24px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: center;
    }

    .filter-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .filter-group label {
      font-size: 14px;
      color: #666;
    }

    .filter-group select {
      padding: 8px 16px;
      border: 1px solid #ddd;
      border-radius: 8px;
      font-size: 14px;
      background: white;
      cursor: pointer;
    }

    .filter-group select:focus {
      outline: none;
      border-color: #2d5a87;
    }

    .filter-btn {
      padding: 8px 16px;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s;
    }

    .filter-btn.primary {
      background: #2d5a87;
      color: white;
    }

    .filter-btn.primary:hover {
      background: #1e3a5f;
    }

    .filter-btn.secondary {
      background: #f0f0f0;
      color: #333;
    }

    .filter-btn.secondary:hover {
      background: #e0e0e0;
    }

    /* 错误列表 */
    .error-list {
      background: white;
      border-radius: 12px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
      overflow: hidden;
    }

    .error-item {
      padding: 20px;
      border-bottom: 1px solid #f0f0f0;
      transition: background 0.2s;
    }

    .error-item:hover {
      background: #fafafa;
    }

    .error-item:last-child {
      border-bottom: none;
    }

    .error-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }

    .urgency-badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
    }

    .impact-badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 12px;
    }

    .error-title {
      font-weight: 600;
      color: #1e3a5f;
      font-size: 15px;
    }

    .error-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      font-size: 13px;
      color: #666;
      margin-bottom: 12px;
    }

    .error-meta span {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .workorder-desc {
      background: #f8f9fa;
      border-left: 3px solid #2d5a87;
      padding: 12px 16px;
      border-radius: 0 8px 8px 0;
      margin-bottom: 12px;
      font-size: 14px;
      position: relative;
    }

    .copy-btn {
      position: absolute;
      top: 8px;
      right: 8px;
      padding: 4px 10px;
      background: #2d5a87;
      color: white;
      border: none;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      transition: background 0.2s;
    }

    .copy-btn:hover {
      background: #1e3a5f;
    }

    .copy-btn.copied {
      background: #059669;
    }

    .error-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      color: #888;
    }

    .reasoning {
      font-size: 12px;
      color: #888;
      font-style: italic;
      margin-top: 8px;
    }

    /* 分页 */
    .pagination {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      padding: 20px;
      background: #fafafa;
    }

    .page-btn {
      padding: 8px 14px;
      border: 1px solid #ddd;
      background: white;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.2s;
    }

    .page-btn:hover:not(:disabled) {
      background: #f0f0f0;
    }

    .page-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .page-btn.active {
      background: #2d5a87;
      color: white;
      border-color: #2d5a87;
    }

    .page-info {
      font-size: 14px;
      color: #666;
      margin: 0 12px;
    }

    /* 页脚 */
    .footer {
      text-align: center;
      padding: 24px;
      color: #888;
      font-size: 13px;
    }

    /* Toast 通知 */
    .toast {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%) translateY(100px);
      background: #333;
      color: white;
      padding: 12px 24px;
      border-radius: 8px;
      font-size: 14px;
      opacity: 0;
      transition: all 0.3s;
      z-index: 1000;
    }

    .toast.show {
      transform: translateX(-50%) translateY(0);
      opacity: 1;
    }

    /* 隐藏类 */
    .hidden {
      display: none !important;
    }

    /* 打印样式 */
    @media print {
      body {
        background: white;
      }
      .container {
        max-width: 100%;
        padding: 0;
      }
      .filters, .pagination, .copy-btn, .toast, .charts-section {
        display: none !important;
      }
      .error-list {
        box-shadow: none;
      }
    }

    /* 图表区域 */
    .charts-section {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 24px;
      margin-bottom: 24px;
    }

    @media (max-width: 1024px) {
      .charts-section {
        grid-template-columns: 1fr;
      }
    }

    .chart-card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .chart-card .chart-title {
      font-size: 16px;
      font-weight: 600;
      color: #1e3a5f;
      margin-bottom: 16px;
    }

    .chart-container {
      width: 100%;
      min-height: 280px;
    }

    .chart-container.timeline {
      min-height: 200px;
    }
  </style>
  <!-- ECharts CDN -->
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
</head>
<body>
  <div class="container">
    <!-- 头部 -->
    <div class="header">
      <h1>🏥 ${escapeHtml(title)}</h1>
      <div class="subtitle">输入文件: ${escapeHtml(inputFile)} | 生成时间: ${new Date().toLocaleString('zh-CN')}</div>
      ${options?.isMockMode ? '<div class="mock-badge">⚠️ MOCK MODE - 使用模拟数据</div>' : ''}
    </div>

    <!-- 统计卡片 -->
    <div class="stats-grid">
      <div class="stat-card">
        <div class="label">总错误数</div>
        <div class="value">${summary.total}</div>
        <div class="sub">条错误日志</div>
      </div>
      <div class="stat-card">
        <div class="label">紧急待处理</div>
        <div class="value" style="color: #dc2626;">${summary.urgencyCounts.P0}</div>
        <div class="sub">P0 级别</div>
      </div>
      <div class="stat-card">
        <div class="label">高优待处理</div>
        <div class="value" style="color: #d97706;">${summary.urgencyCounts.P1}</div>
        <div class="sub">P1 级别</div>
      </div>
      <div class="stat-card">
        <div class="label">责任方数量</div>
        <div class="value">${Object.keys(summary.responsiblePartyCounts).length}</div>
        <div class="sub">个部门/系统</div>
      </div>
    </div>

    <!-- 紧急度分布 -->
    <div class="urgency-section">
      <div class="section-title">📊 紧急度分布</div>
      <div class="urgency-bars">
        ${generateUrgencyBars(summary.urgencyCounts, summary.total)}
      </div>
      <div class="impact-distribution">
        ${generateImpactDistribution(summary.impactCounts)}
      </div>
    </div>

    <!-- ECharts 可视化区域 -->
    <div class="charts-section">
      <div class="chart-card">
        <div class="chart-title">🎯 紧急度分布饼图</div>
        <div class="chart-container" id="urgencyPieChart"></div>
      </div>
      <div class="chart-card">
        <div class="chart-title">👥 责任方分布柱状图</div>
        <div class="chart-container" id="partyBarChart"></div>
      </div>
      <div class="chart-card">
        <div class="chart-title">🔗 接口类型分布环形图</div>
        <div class="chart-container" id="interfaceDonutChart"></div>
      </div>
      <div class="chart-card">
        <div class="chart-title">⏰ 错误时序分布</div>
        <div class="chart-container timeline" id="timelineChart"></div>
      </div>
    </div>

    <!-- 责任方分布 -->
    <div class="party-section">
      <div class="party-card">
        <div class="section-title">👥 责任方分布</div>
        <ul class="party-list">
          ${generatePartyList(summary.responsiblePartyCounts, summary.total)}
        </ul>
      </div>
      <div class="party-card">
        <div class="section-title">📈 影响面概览</div>
        <div style="display: flex; flex-direction: column; gap: 16px; margin-top: 16px;">
          ${generateImpactOverview(summary)}
        </div>
      </div>
    </div>

    <!-- 筛选器 -->
    <div class="filters">
      <div class="filter-group">
        <label>紧急度:</label>
        <select id="urgencyFilter">
          <option value="">全部</option>
          <option value="P0">P0 - 紧急</option>
          <option value="P1">P1 - 高优</option>
          <option value="P2">P2 - 中优</option>
          <option value="P3">P3 - 低优</option>
        </select>
      </div>
      <div class="filter-group">
        <label>责任方:</label>
        <select id="partyFilter">
          <option value="">全部</option>
          ${generatePartyOptions(summary.responsiblePartyCounts)}
        </select>
      </div>
      <div class="filter-group">
        <label>影响面:</label>
        <select id="impactFilter">
          <option value="">全部</option>
          <option value="high">高</option>
          <option value="medium">中</option>
          <option value="low">低</option>
        </select>
      </div>
      <button class="filter-btn primary" onclick="applyFilters()">应用筛选</button>
      <button class="filter-btn secondary" onclick="resetFilters()">重置</button>
      <button class="filter-btn secondary" onclick="window.print()">🖨️ 打印</button>
    </div>

    <!-- 错误列表 -->
    <div class="error-list" id="errorList">
      ${generateErrorList(results, 0, pageSize)}
    </div>

    <!-- 分页 -->
    <div class="pagination">
      <button class="page-btn" id="prevBtn" onclick="prevPage()" ${totalPages <= 1 ? 'disabled' : ''}>上一页</button>
      <span class="page-info" id="pageInfo">第 1 / ${totalPages} 页</span>
      <button class="page-btn" id="nextBtn" onclick="nextPage()" ${totalPages <= 1 ? 'disabled' : ''}>下一页</button>
    </div>

    <!-- 页脚 -->
    <div class="footer">
      <p>HIS接口告警智能分诊台 | 自动分类生成</p>
      <p>建议：P0/P1级别错误应立即处理，其他级别可按计划跟进</p>
    </div>
  </div>

  <!-- Toast -->
  <div class="toast" id="toast"></div>

  <script>
    // 全局状态
    let currentPage = 1;
    let totalPages = ${totalPages};
    let pageSize = ${pageSize};
    // 构建 customDescription 查找映射（与 TypeScript 端同步）
    const customDescMap = ${JSON.stringify(Object.fromEntries(customDescMap))};
    let filteredResults = ${JSON.stringify(results.map(r => {
      const key = `${r.entry.error_code}-${r.entry.interface_name}-${r.entry.timestamp}`;
      const customDesc = customDescMap[key];
      return {
        urgency_level: r.urgency_level,
        impact_level: r.impact_level,
        responsible_party: r.responsible_party,
        entry: {
          error_code: r.entry.error_code,
          interface_name: r.entry.interface_name,
          source_system: r.entry.source_system,
          message: r.entry.message,
          timestamp: r.entry.timestamp,
          http_status: r.entry.http_status
        },
        workorder_description: customDesc || r.workorder_description,
        reasoning: r.reasoning
      };
    }))};

    // 图表数据
    const chartData = ${JSON.stringify(chartData)};

    // ECharts 颜色主题
    const urgencyColors = {
      P0: '#dc2626',
      P1: '#d97706',
      P2: '#2563eb',
      P3: '#059669'
    };

    const partyColors = [
      '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
      '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'
    ];

    // 初始化紧急度饼图
    function initUrgencyPieChart() {
      const chartDom = document.getElementById('urgencyPieChart');
      if (!chartDom) return;
      const myChart = echarts.init(chartDom);
      const urgencyData = [
        { name: 'P0-紧急', value: chartData.urgencyCounts.P0 || 0 },
        { name: 'P1-高优', value: chartData.urgencyCounts.P1 || 0 },
        { name: 'P2-中优', value: chartData.urgencyCounts.P2 || 0 },
        { name: 'P3-低优', value: chartData.urgencyCounts.P3 || 0 }
      ];
      const option = {
        tooltip: {
          trigger: 'item',
          formatter: '{b}: {c} ({d}%)'
        },
        legend: {
          orient: 'vertical',
          left: 'left',
          top: 'middle'
        },
        series: [{
          type: 'pie',
          radius: ['40%', '70%'],
          center: ['60%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 6,
            borderColor: '#fff',
            borderWidth: 2
          },
          label: {
            show: true,
            formatter: '{b}\\n{c}条'
          },
          emphasis: {
            label: {
              show: true,
              fontSize: 14,
              fontWeight: 'bold'
            }
          },
          data: urgencyData.filter(d => d.value > 0)
        }]
      };
      myChart.setOption(option);
    }

    // 初始化责任方柱状图
    function initPartyBarChart() {
      const chartDom = document.getElementById('partyBarChart');
      if (!chartDom) return;
      const myChart = echarts.init(chartDom);
      const partyEntries = Object.entries(chartData.responsiblePartyCounts).sort((a, b) => b[1] - a[1]);
      const option = {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' }
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: partyEntries.map(([name]) => name),
          axisLabel: {
            interval: 0,
            rotate: 30,
            fontSize: 10
          }
        },
        yAxis: {
          type: 'value',
          name: '数量'
        },
        series: [{
          type: 'bar',
          data: partyEntries.map(([, value], index) => ({
            value,
            itemStyle: {
              color: partyColors[index % partyColors.length],
              borderRadius: [4, 4, 0, 0]
            }
          })),
          barWidth: '60%',
          label: {
            show: true,
            position: 'top',
            fontSize: 10
          }
        }]
      };
      myChart.setOption(option);
    }

    // 初始化接口类型环形图
    function initInterfaceDonutChart() {
      const chartDom = document.getElementById('interfaceDonutChart');
      if (!chartDom) return;
      const myChart = echarts.init(chartDom);
      const interfaceEntries = Object.entries(chartData.interfaceCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const option = {
        tooltip: {
          trigger: 'item',
          formatter: '{b}: {c} ({d}%)'
        },
        legend: {
          orient: 'vertical',
          right: '5%',
          top: 'center',
          textStyle: { fontSize: 10 }
        },
        series: [{
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['40%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 6,
            borderColor: '#fff',
            borderWidth: 2
          },
          label: {
            show: true,
            formatter: '{b}',
            fontSize: 10
          },
          emphasis: {
            label: {
              show: true,
              fontSize: 12,
              fontWeight: 'bold'
            }
          },
          data: interfaceEntries.map(([name, value], index) => ({
            name,
            value,
            itemStyle: { color: partyColors[index % partyColors.length] }
          }))
        }]
      };
      myChart.setOption(option);
    }

    // 初始化时序分布图
    function initTimelineChart() {
      const chartDom = document.getElementById('timelineChart');
      if (!chartDom) return;
      const myChart = echarts.init(chartDom);
      const timeEntries = Object.entries(chartData.timeDistribution).sort((a, b) => a[0].localeCompare(b[0]));
      const option = {
        tooltip: {
          trigger: 'axis',
          formatter: '{b}: {c}条'
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: timeEntries.map(([time]) => time),
          axisLabel: {
            interval: Math.floor(timeEntries.length / 6),
            rotate: 45,
            fontSize: 10
          }
        },
        yAxis: {
          type: 'value',
          name: '错误数'
        },
        series: [{
          type: 'line',
          data: timeEntries.map(([, value]) => value),
          smooth: true,
          areaStyle: {
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(59, 130, 246, 0.5)' },
                { offset: 1, color: 'rgba(59, 130, 246, 0.1)' }
              ]
            }
          },
          lineStyle: { color: '#3b82f6', width: 2 },
          itemStyle: { color: '#3b82f6' },
          label: {
            show: true,
            position: 'top',
            fontSize: 9
          }
        }]
      };
      myChart.setOption(option);
    }

    // 页面加载完成后初始化
    document.addEventListener('DOMContentLoaded', function() {
      updatePagination();
      // 初始化所有图表
      setTimeout(() => {
        initUrgencyPieChart();
        initPartyBarChart();
        initInterfaceDonutChart();
        initTimelineChart();
      }, 100);
    });

    // 窗口大小变化时重绘图表
    window.addEventListener('resize', function() {
      const charts = ['urgencyPieChart', 'partyBarChart', 'interfaceDonutChart', 'timelineChart'];
      charts.forEach(id => {
        const chartDom = document.getElementById(id);
        if (chartDom) {
          const chart = echarts.getInstanceByDom(chartDom);
          if (chart) chart.resize();
        }
      });
    });

    // 显示 Toast
    function showToast(message) {
      const toast = document.getElementById('toast');
      toast.textContent = message;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2000);
    }

    // 复制到剪贴板
    function copyToClipboard(text, btn) {
      navigator.clipboard.writeText(text).then(() => {
        btn.textContent = '已复制!';
        btn.classList.add('copied');
        showToast('工单描述已复制到剪贴板');
        setTimeout(() => {
          btn.textContent = '复制';
          btn.classList.remove('copied');
        }, 2000);
      }).catch(() => {
        showToast('复制失败，请手动复制');
      });
    }

    // 应用筛选
    function applyFilters() {
      const urgency = document.getElementById('urgencyFilter').value;
      const party = document.getElementById('partyFilter').value.toLowerCase();
      const impact = document.getElementById('impactFilter').value;

      let filtered = filteredResults;
      if (urgency) {
        filtered = filtered.filter(r => r.urgency_level === urgency);
      }
      if (party) {
        filtered = filtered.filter(r => r.responsible_party.toLowerCase().includes(party));
      }
      if (impact) {
        filtered = filtered.filter(r => r.impact_level === impact);
      }

      currentPage = 1;
      totalPages = Math.ceil(filtered.length / pageSize) || 1;
      renderErrorList(filtered);
      updatePagination();
    }

    // 重置筛选
    function resetFilters() {
      document.getElementById('urgencyFilter').value = '';
      document.getElementById('partyFilter').value = '';
      document.getElementById('impactFilter').value = '';
      currentPage = 1;
      totalPages = Math.ceil(filteredResults.length / pageSize) || 1;
      renderErrorList(filteredResults);
      updatePagination();
    }

    // 渲染错误列表
    function renderErrorList(results) {
      const start = (currentPage - 1) * pageSize;
      const end = start + pageSize;
      const pageResults = results.slice(start, end);
      const container = document.getElementById('errorList');
      container.innerHTML = generateErrorListHTML(pageResults, start);
    }

    // 更新分页状态
    function updatePagination() {
      document.getElementById('pageInfo').textContent = \`第 \${currentPage} / \${totalPages} 页\`;
      document.getElementById('prevBtn').disabled = currentPage <= 1;
      document.getElementById('nextBtn').disabled = currentPage >= totalPages;
    }

    // 上一页
    function prevPage() {
      if (currentPage > 1) {
        currentPage--;
        applyFilters();
      }
    }

    // 下一页
    function nextPage() {
      if (currentPage < totalPages) {
        currentPage++;
        applyFilters();
      }
    }

    </script>
</body>
</html>`;

  return html;
}

/**
 * 生成紧急度条形图 HTML
 */
function generateUrgencyBars(urgencyCounts: Record<string, number>, total: number): string {
  const levels = ['P0', 'P1', 'P2', 'P3'];
  const labels = { P0: '紧急', P1: '高优', P2: '中优', P3: '低优' };

  return levels.map(level => {
    const count = urgencyCounts[level] || 0;
    const percentage = total > 0 ? (count / total * 100) : 0;
    const colors = URGENCY_COLORS[level];
    const barWidth = Math.max(percentage, count > 0 ? 5 : 0);

    return `
      <div class="urgency-bar-item">
        <div class="level" style="color: ${colors.text};">${level}</div>
        <div class="bar-container">
          <div class="bar" style="width: ${barWidth}%; background: ${colors.bg}; color: ${colors.text};">
            ${count > 0 ? count : ''}
          </div>
        </div>
        <div class="count">${count} 条 (${percentage.toFixed(1)}%)</div>
      </div>
    `;
  }).join('');
}

/**
 * 生成影响面分布 HTML
 */
function generateImpactDistribution(impactCounts: Record<string, number>): string {
  const levels = ['high', 'medium', 'low'];
  const labels = { high: '高影响面', medium: '中影响面', low: '低影响面' };

  return levels.map(level => {
    const count = impactCounts[level] || 0;
    const colors = IMPACT_COLORS[level];

    return `
      <div class="impact-item" style="background: ${colors.bg}; color: ${colors.text};">
        <div class="num">${count}</div>
        <div class="desc">${labels[level]}</div>
      </div>
    `;
  }).join('');
}

/**
 * 生成责任方列表 HTML
 */
function generatePartyList(partyCounts: Record<string, number>, total: number): string {
  const sorted = Object.entries(partyCounts).sort((a, b) => b[1] - a[1]);

  if (sorted.length === 0) {
    return '<li class="party-item">暂无数据</li>';
  }

  return sorted.map(([party, count]) => {
    const percentage = total > 0 ? (count / total * 100).toFixed(1) : '0';
    const colors = getPartyColor(party);

    return `
      <li class="party-item">
        <span class="name">${escapeHtml(party)}</span>
        <span class="badge" style="background: ${colors.bg}; color: ${colors.text};">
          ${count} 条 (${percentage}%)
        </span>
      </li>
    `;
  }).join('');
}

/**
 * 生成影响面概览 HTML
 */
function generateImpactOverview(summary: PrioritySummary): string {
  const items = [
    { label: '全院/多科室影响', count: summary.impactCounts.high, color: '#dc2626' },
    { label: '单科室影响', count: summary.impactCounts.medium, color: '#d97706' },
    { label: '局部影响', count: summary.impactCounts.low, color: '#059669' },
  ];

  return items.map(item => `
    <div style="display: flex; align-items: center; gap: 12px;">
      <div style="width: 12px; height: 12px; border-radius: 50%; background: ${item.color};"></div>
      <span style="flex: 1;">${item.label}</span>
      <span style="font-weight: 600;">${item.count} 条</span>
    </div>
  `).join('');
}

/**
 * 生成责任方下拉选项 HTML
 */
function generatePartyOptions(partyCounts: Record<string, number>): string {
  const sorted = Object.keys(partyCounts).sort();
  return sorted.map(party => `<option value="${escapeHtml(party)}">${escapeHtml(party)}</option>`).join('');
}

/**
 * 从结果中提取图表数据
 */
function generateChartData(results: SortedClassificationResult[]): ChartData {
  const urgencyCounts: Record<string, number> = { P0: 0, P1: 0, P2: 0, P3: 0 };
  const impactCounts: Record<string, number> = { high: 0, medium: 0, low: 0 };
  const responsiblePartyCounts: Record<string, number> = {};
  const interfaceCounts: Record<string, number> = {};
  const timeDistribution: Record<string, number> = {};

  for (const result of results) {
    // 紧急度统计
    if (urgencyCounts[result.urgency_level] !== undefined) {
      urgencyCounts[result.urgency_level]++;
    }

    // 影响面统计
    if (impactCounts[result.impact_level] !== undefined) {
      impactCounts[result.impact_level]++;
    }

    // 责任方统计
    const party = result.responsible_party;
    responsiblePartyCounts[party] = (responsiblePartyCounts[party] || 0) + 1;

    // 接口类型统计
    const iface = result.entry.interface_name;
    interfaceCounts[iface] = (interfaceCounts[iface] || 0) + 1;

    // 时序分布统计（按小时）
    const timestamp = result.entry.timestamp;
    if (timestamp) {
      // 尝试解析时间戳，取小时级别
      let hourKey = timestamp;
      try {
        const date = new Date(timestamp);
        if (!isNaN(date.getTime())) {
          hourKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:00`;
        }
      } catch {
        // 保持原样
      }
      timeDistribution[hourKey] = (timeDistribution[hourKey] || 0) + 1;
    }
  }

  return { urgencyCounts, impactCounts, responsiblePartyCounts, interfaceCounts, timeDistribution };
}

/**
 * 生成分页错误列表 HTML
 */
function generateErrorList(results: SortedClassificationResult[], startIndex: number, pageSize: number): string {
  if (results.length === 0) {
    return '<div style="padding: 40px; text-align: center; color: #888;">没有符合条件的结果</div>';
  }

  return results.map((result, index) => {
    const globalIndex = startIndex + index;
    const colors = URGENCY_COLORS[result.urgency_level] || { bg: '#f0f0f0', text: '#666', border: '#ddd' };
    const impactColors = IMPACT_COLORS[result.impact_level] || { bg: '#f0f0f0', text: '#666' };

    const urgencyLabels: Record<string, string> = { P0: '紧急', P1: '高优', P2: '中优', P3: '低优' };
    const impactLabels: Record<string, string> = { high: '高', medium: '中', low: '低' };

    return `
      <div class="error-item" data-urgency="${result.urgency_level}" data-party="${escapeHtml(result.responsible_party)}" data-impact="${result.impact_level}">
        <div class="error-header">
          <span class="urgency-badge" style="background: ${colors.bg}; color: ${colors.text}; border: 1px solid ${colors.border};">
            ${result.urgency_level} ${urgencyLabels[result.urgency_level]}
          </span>
          <span class="impact-badge" style="background: ${impactColors.bg}; color: ${impactColors.text};">
            影响: ${impactLabels[result.impact_level]}
          </span>
          <span class="error-title">${escapeHtml(result.entry.interface_name)}</span>
        </div>
        <div class="error-meta">
          <span>📋 错误码: ${escapeHtml(result.entry.error_code)}</span>
          <span>🏢 来源: ${escapeHtml(result.entry.source_system)}</span>
          <span>⏰ 时间: ${escapeHtml(result.entry.timestamp)}</span>
          ${result.entry.http_status ? `<span>🌐 HTTP: ${escapeHtml(result.entry.http_status)}</span>` : ''}
        </div>
        <div class="workorder-desc">
          ${escapeHtml((result as any).customDescription || result.workorder_description)}
          <button class="copy-btn" onclick="copyToClipboard(\`${escapeJsString((result as any).customDescription || result.workorder_description)}\`, this)">复制</button>
        </div>
        <div class="error-footer">
          <span>👤 责任方: <strong>${escapeHtml(result.responsible_party)}</strong></span>
          <span class="reasoning">💭 ${escapeHtml(result.reasoning)}</span>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * 获取责任方对应的颜色
 */
function getPartyColor(party: string): { bg: string; text: string } {
  const partyColors: Record<string, { bg: string; text: string }> = {
    '信息科': { bg: '#dbeafe', text: '#2563eb' },
    '网络中心': { bg: '#d1fae5', text: '#059669' },
    '业务科室': { bg: '#fef3c7', text: '#d97706' },
    'LIS供应商': { bg: '#f3e8ff', text: '#7c3aed' },
    'HIS厂商': { bg: '#fee2e2', text: '#dc2626' },
    '医保平台': { bg: '#ccfbf1', text: '#0d9488' },
    '其他': { bg: '#f0f0f0', text: '#666' },
  };

  // 精确匹配
  if (partyColors[party]) {
    return partyColors[party];
  }

  // 模糊匹配
  const lowerParty = party.toLowerCase();
  if (lowerParty.includes('信息') || lowerParty.includes('认证')) return partyColors['信息科'];
  if (lowerParty.includes('网络')) return partyColors['网络中心'];
  if (lowerParty.includes('lis')) return partyColors['LIS供应商'];
  if (lowerParty.includes('his')) return partyColors['HIS厂商'];
  if (lowerParty.includes('医保')) return partyColors['医保平台'];

  return partyColors['其他'];
}

/**
 * HTML 转义
 */
function escapeHtml(text: string): string {
  const div = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (div) {
    div.textContent = text;
    return div.innerHTML;
  }
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * JS 字符串转义（用于 onclick 属性）
 */
function escapeJsString(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

/**
 * 导出 HTML 报告到文件
 */
export function exportHTMLReport(
  results: SortedClassificationResult[],
  inputFile: string,
  options?: HTMLReporterOptions
): string {
  const html = generateHTMLReport(results, inputFile, options);

  if (options?.outputDir) {
    // 确保输出目录存在
    if (!fs.existsSync(options.outputDir)) {
      fs.mkdirSync(options.outputDir, { recursive: true });
    }

    const outputPath = path.join(options.outputDir, 'report.html');
    fs.writeFileSync(outputPath, html, 'utf-8');
    return outputPath;
  }

  return html;
}

export default {
  generateHTMLReport,
  exportHTMLReport
};
