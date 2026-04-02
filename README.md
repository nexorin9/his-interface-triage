# HIS接口告警智能分诊台

## 项目概述

输入 HIS 接口错误日志（CSV），LLM 按「业务影响面 × 责任方 × 紧急度」三维自动分类，生成可直接粘贴进工单的自然语言描述，输出结构化分诊报告。支持 CLI、HTML 和 Web API 三种模式输出。

## 背景与问题

医院信息科日常需要处理大量 HIS 接口告警，传统的处理方式存在以下痛点：

- **分类不统一**：不同工程师对同一告警的分类标准不一致
- **描述不规范**：工单描述千人千面，难以统计和分析
- **定位困难**：告警与责任方的对应关系不清晰，经常出现"踢皮球"现象
- **优先级模糊**：紧急度判断主观性强，容易遗漏重要告警

## 解决方案

本工具通过 LLM 智能分类，实现：

- **三维分类**：业务影响面（高/中/低）× 责任方 × 紧急度（P0/P1/P2/P3）
- **自动生成工单描述**：自然语言描述，可直接粘贴进工单系统
- **多模式输出**：CLI 实时查看 + HTML 可视化报告 + CSV/JSON 导出
- **规则引擎兜底**：已知错误码自动归因，无需 LLM 调用

## 技术特性

- **Node.js/TypeScript**：现代化的 JavaScript 生态
- **支持批量处理**：单次最多处理 20 条，减少 API 调用
- **Mock 模式**：无 API Key 时可使用模拟数据演示
- **零依赖报告**：HTML 报告内嵌 CSS/JS，无需网络
- **Web API 模式**：支持 HTTP 接口调用，便于集成到现有系统

## 快速开始

### 安装依赖

```bash
npm install
```

### 配置 API Key

```bash
cp .env.example .env
# 编辑 .env，填入您的 OPENAI_API_KEY
```

### 运行示例

```bash
# CLI 模式
npm start -- --input data/sample-interface-errors.csv --format cli

# HTML 报告模式
npm start -- --input data/sample-interface-errors.csv --format html --output ./output
```

### Web API 模式

启动 API 服务器：

```bash
npm run api
```

服务器启动后运行在 `http://localhost:3000`

**接口列表：**

| 接口 | 方法 | 说明 |
|------|------|------|
| `/health` | GET | 健康检查 |
| `/classify` | POST | 上传 CSV 文件进行分类 |

**请求示例：**

```bash
# 健康检查
curl http://localhost:3000/health

# 分类接口（curl 方式）
curl -X POST http://localhost:3000/classify \
  -F "file=@data/sample-interface-errors.csv" \
  -F "model=gpt-4o-mini" \
  -F "minUrgency=P2"

# 使用 Python requests
import requests

url = "http://localhost:3000/classify"
files = {"file": open("errors.csv", "rb")}
data = {"model": "gpt-4o-mini", "minUrgency": "P2"}
response = requests.post(url, files=files, data=data)
print(response.json())
```

**响应示例：**

```json
{
  "success": true,
  "data": {
    "results": [
      {
        "impact_level": "high",
        "responsible_party": "信息科",
        "urgency_level": "P0",
        "workorder_description": "...",
        "reasoning": "...",
        "entry": {
          "error_code": "HL7_TIMEOUT_001",
          "message": "LIS接口连接超时",
          "interface_name": "HL7_LIS_001",
          "timestamp": "2024-01-15T10:30:00Z",
          "source_system": "LIS"
        }
      }
    ],
    "summary": {
      "total": 25,
      "urgencyDistribution": {"P0": 3, "P1": 7, "P2": 10, "P3": 5},
      "impactDistribution": {"high": 5, "medium": 12, "low": 8}
    }
  },
  "meta": {
    "total": 25,
    "processedAt": "2024-01-15T10:30:05Z",
    "model": "gpt-4o-mini",
    "isMockMode": false,
    "tokenUsage": {
      "inputTokens": 2500,
      "outputTokens": 500,
      "totalTokens": 3000
    }
  }
}
```

**环境变量（API 模式）：**

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `OPENAI_API_KEY` | OpenAI API Key（不设置则使用 mock 模式） | - |
| `OPENAI_BASE_URL` | API 基础 URL | `https://api.openai.com/v1` |
| `PORT` | 服务器端口 | `3000` |

## 输入数据格式

CSV 文件需包含以下字段：

| 字段名 | 必填 | 说明 |
|--------|------|------|
| error_code | 是 | 错误码，如 AUTH_001 |
| message | 是 | 错误信息 |
| interface_name | 是 | 接口名称，如 HL7_LIS_001 |
| timestamp | 是 | 发生时间，ISO 8601 格式 |
| source_system | 是 | 来源系统，如 HIS/LIS/PACS |
| http_status | 否 | HTTP 状态码 |

## 输出示例

CLI 输出示例：

```
=== HIS接口告警分诊报告 ===
总告警数: 25
API调用: 2 次 | 耗时: 12.3s | Token: 3,456

【P0 - 立即处理】
  🔴 [HL7_TIMEOUT_001] LIS接口超时
     责任方: LIS供应商 | 影响面: 高
     工单描述: LIS检验系统连接超时，涉及检验申请接收和结果回传，建议立即联系供应商排查网络和接口服务状态

【P1 - 今日处理】
  🟡 [AUTH_003] 认证令牌过期
     责任方: 信息科 | 影响面: 中
     工单描述: 医保身份认证令牌过期，需信息科更新认证配置
```

## 项目结构

```
his-interface-triage/
├── data/                  # 示例数据和测试数据
├── src/
│   ├── api.ts            # Web API 入口
│   ├── cli.ts            # CLI 入口
│   ├── index.ts          # 主程序
│   └── lib/
│       ├── csv-reader.ts       # CSV 读取
│       ├── classifier.ts       # 分类引擎
│       ├── attribution-rules.ts # 归因规则
│       ├── priority-sorter.ts   # 优先级排序
│       ├── llm-client.ts       # LLM API 调用
│       ├── prompts.ts          # 提示词模板
│       ├── reporters/           # 报告生成器
│       └── exporters/          # 导出功能
├── .env.example
├── .gitignore
├── package.json
└── tsconfig.json
```

## 适用场景

- 信息科日常告警分诊
- 接口故障应急响应
- 告警数据统计和分析
- 工单系统批量导入

## 常见问题

### Q1: 如何获取 OpenAI API Key？
访问 [OpenAI API Keys 页面](https://platform.openai.com/api-keys) 注册账号并创建 API Key。注意：中国大陆用户可能需要使用代理或使用国内兼容的 API 服务（如 OneAPI）。

### Q2: API Key 泄露了怎么办？
立即在 OpenAI 平台删除该 Key，并创建新的 Key。同时检查是否有异常调用记录。

### Q3: 支持国产大模型吗？
支持任意 OpenAI 兼容的 API。配置 `OPENAI_BASE_URL` 环境变量指向您的 API 代理服务，即可使用国产模型（如 Claude、千问、通义等）。

### Q4: CSV 文件格式错误怎么办？
确保 CSV 文件包含以下必填字段：`error_code`、`message`、`interface_name`、`timestamp`、`source_system`。字段名区分大小写。可参考 `data/sample-interface-errors.csv` 的格式。

### Q5: 处理大量数据时 API 调用次数太多？
系统会自动将数据分块（每块最多 20 条），减少 API 调用次数。500 条数据仅需 25 次调用。

### Q6: 没有 API Key 还能使用吗？
可以。系统会在检测到未设置 `OPENAI_API_KEY` 时自动退出。若需演示，可配置一个模拟 API 代理服务。

### Q7: HTML 报告打不开怎么办？
HTML 报告是纯静态文件，无需网络连接。使用现代浏览器（Chrome、Edge、Firefox、Safari）打开即可。若文件下载后双击无法打开，尝试右键选择"用浏览器打开"。

### Q8: 如何集成到现有工单系统？
支持 CSV 和 JSON Lines 两种导出格式：
- **CSV 导出**：直接批量导入工单系统
- **JSON Lines 导出**：通过 API 对接，参考以下格式：
```json
{"error_code":"AUTH_001","urgency_level":"P1","responsible_party":"信息科","workorder_description":"..."}
```

### Q9: 分类结果不准确怎么办？
1. 检查 CSV 数据质量，确保 `error_code` 和 `message` 信息完整
2. 使用更高配的模型（如 `gpt-4o`）替代默认的 `gpt-4o-mini`
3. 反馈给开发者，协助优化提示词模板

### Q10: 如何自定义工单描述模板？
支持自定义模板！使用 `--template` 参数指定模板字符串，或使用 `--template-file` 读取外部模板文件。

可用变量：
- `{{error_code}}` - 错误码
- `{{message}}` - 错误信息
- `{{interface_name}}` - 接口名称
- `{{source_system}}` - 来源系统
- `{{responsible_party}}` - 责任方
- `{{impact_level}}` - 影响面（high/medium/low）
- `{{urgency_level}}` - 紧急度（P0/P1/P2/P3）

示例：
```bash
# 使用内联模板
npm start -- --input data/sample-interface-errors.csv --template "【{{urgency_level}}] {{interface_name}}故障 - 请{{responsible_party}}处理"

# 使用模板文件
npm start -- --input data/sample-interface-errors.csv --template-file ./templates/jiaoban.txt
```

内置模板：
- `default` - 默认模板（完整描述）
- `concise` - 简洁版（一句话）
- `detailed` - 详细版（含时间和影响面）
- `jiaoban` - 交办版（适合转发给责任方）

---

## 输出解读

### CLI 输出字段说明

| 字段 | 说明 | 示例 |
|------|------|------|
| `urgency_level` | 紧急度等级 | P0（立即处理）、P1（今日处理）、P2（本周处理）、P3（可延后） |
| `impact_level` | 业务影响面 | high（高）、medium（中）、low（低） |
| `responsible_party` | 责任方归属 | 信息科、LIS供应商、网络中心、业务科室等 |
| `workorder_description` | 工单描述 | 可直接粘贴进工单系统的自然语言描述 |
| `reasoning` | 归因理由 | LLM 的分析推理过程 |

### 紧急度等级含义

| 等级 | 含义 | 处理时限 | 颜色标识 |
|------|------|----------|----------|
| P0 | 核心业务中断 | 立即处理 | 红色 |
| P1 | 影响较大的故障 | 当日处理 | 黄色 |
| P2 | 一般性故障 | 本周处理 | 青色 |
| P3 | 轻微异常 | 可延后处理 | 绿色 |

### 责任方分类

| 责任方 | 常见错误码前缀 | 说明 |
|--------|----------------|------|
| 信息科 | AUTH_*、CONFIG_* | 认证配置、系统参数 |
| 网络中心 | NET_*、CONN_* | 网络连接、网络配置 |
| LIS供应商 | HL7_*、LIS_* | LIS接口通讯 |
| PACS供应商 | DICOM_*、PACS_* | 影像系统接口 |
| 业务科室 | DATA_*、FMT_* | 数据格式、业务数据 |
| 待确认 | [未知] | 无法自动归因，需人工确认 |

---

## 集成工单系统

### CSV 导出格式

导出的 CSV 文件包含以下字段，可直接批量导入工单系统：

```csv
error_code,message,interface_name,timestamp,source_system,impact_level,responsible_party,urgency_level,workorder_description
AUTH_001,认证令牌失效,HL7_LIS_001,2024-01-15T10:30:00Z,HIS,high,信息科,P1,医保身份认证令牌失效，请信息科更新认证配置
```

### JSON Lines API 对接

对于需要 API 集成的工单系统，可以使用 JSON Lines 格式：

```bash
# 导出为 JSON Lines
npm start -- --input data/sample-interface-errors.csv --format json --output ./export

# 生成的 export.jsonl 每行是一个 JSON 对象
```

**对接示例（Python）：**

```python
import requests
import json

# 方式1：直接调用本工具 CLI 导出
# npm start -- --input errors.csv --format json --output ./export

# 方式2：调用 Web API
url = "http://localhost:3000/classify"
files = {"file": open("errors.csv", "rb")}
data = {"model": "gpt-4o-mini"}

response = requests.post(url, files=files, data=data)
result = response.json()

# 处理返回结果
if result["success"]:
    for item in result["data"]["results"]:
        print(f"[{item['urgency_level']}] {item['workorder_description']}")
```

**Webhook 推送示例：**

```python
# 将分类结果推送到工单系统 Webhook
import requests

webhook_url = "https://your-helpdesk-system.com/api/webhook"

with open("export.jsonl", "r") as f:
    for line in f:
        ticket = json.loads(line)
        # 根据紧急度设置不同的处理人
        if ticket["urgency_level"] == "P0":
            ticket["assignee"] = "oncall-engineer"
            ticket["sla"] = "immediate"
        requests.post(webhook_url, json=ticket)
```

---

## 性能调优

### 批量大小配置

系统默认每批处理 20 条记录，可通过修改源码调整：

```typescript
// src/lib/classifier.ts
const BATCH_SIZE = 20; // 可根据 API 限制调整
```

**批量大小建议：**
- 小于此值（<10条）：减少并发压力，但 API 调用次数增加
- 默认（20条）：平衡处理速度和 API 限制
- 大于此值（>20条）：需确保 API 支持更大的上下文窗口

### API Key 配置优化

1. **使用更快的模型**：默认 `gpt-4o-mini` 性价比最高，如果对速度有更高要求可使用 `gpt-4o`

2. **配置 API 代理**：国内用户建议使用代理服务
   ```bash
   # .env
   OPENAI_API_KEY=your-key
   OPENAI_BASE_URL=https://api.openai.com/v1  # 替换为您的代理地址
   ```

3. **使用国内兼容模型**：
   ```bash
   # .env - 使用兼容 OpenAI API 格式的国内模型
   OPENAI_BASE_URL=https://your-local-model-api/v1
   OPENAI_API_KEY=any-placeholder
   ```

### Mock 模式

无 API Key 时系统会自动退出。如果需要演示功能，可以搭建本地模拟服务（如 OneAPI）：

```bash
# 使用 OneAPI 搭建本地代理
# .env
OPENAI_BASE_URL=http://localhost:3001/v1
OPENAI_API_KEY=mock-key
```

### 处理速度参考

| 数据量 | API 调用次数 | 预计耗时（gpt-4o-mini） |
|--------|--------------|------------------------|
| 20 条 | 1 次 | ~3-5 秒 |
| 100 条 | 5 次 | ~15-25 秒 |
| 500 条 | 25 次 | ~1.5-3 分钟 |

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
