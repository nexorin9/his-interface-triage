# HIS Interface Alert Intelligent Triage Console

## Project Overview

Input HIS interface error logs (CSV), and the LLM automatically classifies them across three dimensions: Business Impact × Responsible Party × Urgency, generating natural language descriptions that can be directly pasted into work orders, and outputting structured triage reports. Supports three output modes: CLI, HTML, and Web API.

## Background & Problem

Hospital IT departments daily need to handle large volumes of HIS interface alerts. Traditional processing methods have the following pain points:

- **Inconsistent Classification**: Different engineers have different classification standards for the same alert
- **Non-standard Descriptions**: Work order descriptions vary wildly, making statistics and analysis difficult
- **Difficult to Locate**: The correspondence between alerts and responsible parties is unclear, often resulting in "passing the buck"
- **Fuzzy Priority**: Urgency assessment is highly subjective, easily leading to missing important alerts

## Solution

This tool uses LLM intelligent classification to achieve:

- **Three-dimensional Classification**: Business Impact (high/medium/low) × Responsible Party × Urgency (P0/P1/P2/P3)
- **Auto-generated Work Order Descriptions**: Natural language descriptions that can be directly pasted into work order systems
- **Multi-mode Output**: CLI real-time viewing + HTML visual reports + CSV/JSON export
- **Rule Engine Fallback**: Known error codes are automatically attributed without LLM calls

## Technical Features

- **Node.js/TypeScript**: Modern JavaScript ecosystem
- **Batch Processing Support**: Up to 20 items per batch, reducing API calls
- **Mock Mode**: Can use simulated data for demonstration without an API Key
- **Zero-dependency Reports**: HTML reports embed CSS/JS, no network required
- **Web API Mode**: Supports HTTP interface calls, easy to integrate with existing systems

## Quick Start

### Install Dependencies

```bash
npm install
```

### Configure API Key

```bash
cp .env.example .env
# Edit .env and fill in your OPENAI_API_KEY
```

### Run Examples

```bash
# CLI mode
npm start -- --input data/sample-interface-errors.csv --format cli

# HTML report mode
npm start -- --input data/sample-interface-errors.csv --format html --output ./output
```

### Web API Mode

Start the API server:

```bash
npm run api
```

The server runs at `http://localhost:3000` after startup.

**Endpoints:**

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/classify` | POST | Upload CSV file for classification |

**Request Examples:**

```bash
# Health check
curl http://localhost:3000/health

# Classify endpoint (curl style)
curl -X POST http://localhost:3000/classify \
  -F "file=@data/sample-interface-errors.csv" \
  -F "model=gpt-4o-mini" \
  -F "minUrgency=P2"

# Using Python requests
import requests

url = "http://localhost:3000/classify"
files = {"file": open("errors.csv", "rb")}
data = {"model": "gpt-4o-mini", "minUrgency": "P2"}
response = requests.post(url, files=files, data=data)
print(response.json())
```

**Response Example:**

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

**Environment Variables (API mode):**

| Variable | Description | Default |
|----------|-------------|---------|
| `OPENAI_API_KEY` | OpenAI API Key (uses mock mode if not set) | - |
| `OPENAI_BASE_URL` | API base URL | `https://api.openai.com/v1` |
| `PORT` | Server port | `3000` |

## Input Data Format

CSV file must contain the following fields:

| Field | Required | Description |
|-------|----------|-------------|
| error_code | Yes | Error code, e.g., AUTH_001 |
| message | Yes | Error message |
| interface_name | Yes | Interface name, e.g., HL7_LIS_001 |
| timestamp | Yes | Occurrence time, ISO 8601 format |
| source_system | Yes | Source system, e.g., HIS/LIS/PACS |
| http_status | No | HTTP status code |

## Output Examples

CLI Output Example:

```
=== HIS Interface Alert Triage Report ===
Total Alerts: 25
API Calls: 2 | Duration: 12.3s | Tokens: 3,456

【P0 - Immediate Action】
  🔴 [HL7_TIMEOUT_001] LIS Interface Timeout
     Responsible Party: LIS Vendor | Impact: High
     Work Order: LIS inspection system connection timeout, affecting inspection order reception and result callback, recommend immediately contacting vendor to troubleshoot network and interface service status

【P1 - Handle Today】
  🟡 [AUTH_003] Auth Token Expired
     Responsible Party: IT Dept | Impact: Medium
     Work Order: Medical insurance identity authentication token expired, IT dept needs to update authentication configuration
```

## Project Structure

```
his-interface-triage/
├── data/                  # Sample data and test data
├── src/
│   ├── api.ts            # Web API entry
│   ├── cli.ts            # CLI entry
│   ├── index.ts          # Main program
│   └── lib/
│       ├── csv-reader.ts       # CSV reader
│       ├── classifier.ts       # Classification engine
│       ├── attribution-rules.ts # Attribution rules
│       ├── priority-sorter.ts   # Priority sorter
│       ├── llm-client.ts       # LLM API client
│       ├── prompts.ts          # Prompt templates
│       ├── reporters/           # Report generators
│       └── exporters/          # Export functionality
├── .env.example
├── .gitignore
├── package.json
└── tsconfig.json
```

## Applicable Scenarios

- IT department daily alert triage
- Interface fault emergency response
- Alert data statistics and analysis
- Work order system batch import

## FAQ

### Q1: How to get an OpenAI API Key?
Visit [OpenAI API Keys page](https://platform.openai.com/api-keys) to register and create an API Key. Note: Users in mainland China may need to use a proxy or use domestically compatible API services (e.g., OneAPI).

### Q2: What if my API Key is leaked?
Immediately delete the Key on the OpenAI platform and create a new one. Also check for abnormal usage records.

### Q3: Does it support domestic large models?
Supports any OpenAI-compatible API. Configure the `OPENAI_BASE_URL` environment variable to point to your API proxy service to use domestic models (e.g., Claude, Qwen, etc.).

### Q4: What if CSV file format is wrong?
Ensure the CSV file contains the following required fields: `error_code`, `message`, `interface_name`, `timestamp`, `source_system`. Field names are case-sensitive. Refer to `data/sample-interface-errors.csv` for format.

### Q5: Too many API calls when processing large amounts of data?
The system automatically chunks data (max 20 items per chunk) to reduce API calls. 500 records only need 25 calls.

### Q6: Can I use it without an API Key?
Yes. The system will automatically exit when `OPENAI_API_KEY` is not set. If you need a demo, you can configure a mock API proxy service.

### Q7: HTML report won't open?
HTML reports are pure static files requiring no network connection. Open with a modern browser (Chrome, Edge, Firefox, Safari). If double-clicking after download doesn't work, try right-clicking and selecting "Open with browser".

### Q8: How to integrate with existing work order systems?
Supports CSV and JSON Lines export formats:
- **CSV Export**: Directly batch import into work order system
- **JSON Lines Export**: API integration, refer to the following format:
```json
{"error_code":"AUTH_001","urgency_level":"P1","responsible_party":"信息科","workorder_description":"..."}
```

### Q9: Classification results are inaccurate?
1. Check CSV data quality, ensure `error_code` and `message` information is complete
2. Use a higher-tier model (e.g., `gpt-4o`) instead of the default `gpt-4o-mini`
3. Report to developers to help optimize prompt templates

### Q10: How to customize work order description templates?
Custom templates are supported! Use the `--template` parameter to specify a template string, or use `--template-file` to read an external template file.

Available variables:
- `{{error_code}}` - Error code
- `{{message}}` - Error message
- `{{interface_name}}` - Interface name
- `{{source_system}}` - Source system
- `{{responsible_party}}` - Responsible party
- `{{impact_level}}` - Impact level (high/medium/low)
- `{{urgency_level}}` - Urgency level (P0/P1/P2/P3)

Example:
```bash
# Use inline template
npm start -- --input data/sample-interface-errors.csv --template "【{{urgency_level}}] {{interface_name}}故障 - 请{{responsible_party}}处理"

# Use template file
npm start -- --input data/sample-interface-errors.csv --template-file ./templates/jiaoban.txt
```

Built-in templates:
- `default` - Default template (complete description)
- `concise` - Concise version (one sentence)
- `detailed` - Detailed version (with time and impact)
- `jiaoban` - Handoff version (suitable for forwarding to responsible party)

---

## Output Interpretation

### CLI Output Field Descriptions

| Field | Description | Example |
|-------|-------------|---------|
| `urgency_level` | Urgency level | P0 (immediate), P1 (today), P2 (this week), P3 (postponable) |
| `impact_level` | Business impact | high, medium, low |
| `responsible_party` | Responsible party | IT Dept, LIS Vendor, Network Center, Business Dept, etc. |
| `workorder_description` | Work order description | Natural language description ready to paste into work order system |
| `reasoning` | Attribution reasoning | LLM's analysis and reasoning process |

### Urgency Level Definitions

| Level | Meaning | SLA | Color |
|-------|---------|-----|-------|
| P0 | Core business interruption | Immediate | Red |
| P1 | Major fault affecting operations | Same day | Yellow |
| P2 | General fault | This week | Cyan |
| P3 | Minor anomaly | Postponable | Green |

### Responsible Party Classification

| Party | Common Error Code Prefix | Description |
|-------|---------------------------|-------------|
| IT Dept | AUTH_*, CONFIG_* | Authentication config, system parameters |
| Network Center | NET_*, CONN_* | Network connection, network config |
| LIS Vendor | HL7_*, LIS_* | LIS interface communication |
| PACS Vendor | DICOM_*, PACS_* | Imaging system interface |
| Business Dept | DATA_*, FMT_* | Data format, business data |
| TBD | [Unknown] | Cannot auto-attribute, requires manual confirmation |

---

## Work Order System Integration

### CSV Export Format

The exported CSV file contains the following fields and can be directly batch-imported into work order systems:

```csv
error_code,message,interface_name,timestamp,source_system,impact_level,responsible_party,urgency_level,workorder_description
AUTH_001,认证令牌失效,HL7_LIS_001,2024-01-15T10:30:00Z,HIS,high,信息科,P1,医保身份认证令牌失效，请信息科更新认证配置
```

### JSON Lines API Integration

For work order systems requiring API integration, use JSON Lines format:

```bash
# Export as JSON Lines
npm start -- --input data/sample-interface-errors.csv --format json --output ./export

# The generated export.jsonl has one JSON object per line
```

**Integration Example (Python):**

```python
import requests
import json

# Method 1: Call this tool's CLI directly for export
# npm start -- --input errors.csv --format json --output ./export

# Method 2: Call Web API
url = "http://localhost:3000/classify"
files = {"file": open("errors.csv", "rb")}
data = {"model": "gpt-4o-mini"}

response = requests.post(url, files=files, data=data)
result = response.json()

# Process results
if result["success"]:
    for item in result["data"]["results"]:
        print(f"[{item['urgency_level']}] {item['workorder_description']}")
```

**Webhook Push Example:**

```python
# Push classification results to work order system Webhook
import requests

webhook_url = "https://your-helpdesk-system.com/api/webhook"

with open("export.jsonl", "r") as f:
    for line in f:
        ticket = json.loads(line)
        # Set different handlers based on urgency
        if ticket["urgency_level"] == "P0":
            ticket["assignee"] = "oncall-engineer"
            ticket["sla"] = "immediate"
        requests.post(webhook_url, json=ticket)
```

---

## Performance Tuning

### Batch Size Configuration

The system processes 20 records per batch by default, adjustable by modifying the source code:

```typescript
// src/lib/classifier.ts
const BATCH_SIZE = 20; // Adjustable based on API limits
```

**Batch Size Recommendations:**
- Less than this value (<10): Lower concurrency pressure, but increased API calls
- Default (20): Balance processing speed and API limits
- Greater than this value (>20): Ensure API supports larger context window

### API Key Configuration Optimization

1. **Use faster models**: Default `gpt-4o-mini` has the best cost-performance ratio; use `gpt-4o` if you have higher speed requirements

2. **Configure API proxy**: Domestic users are advised to use proxy services
   ```bash
   # .env
   OPENAI_API_KEY=your-key
   OPENAI_BASE_URL=https://api.openai.com/v1  # Replace with your proxy address
   ```

3. **Use domestic compatible models**:
   ```bash
   # .env - Use domestic models compatible with OpenAI API format
   OPENAI_BASE_URL=https://your-local-model-api/v1
   OPENAI_API_KEY=any-placeholder
   ```

### Mock Mode

Without an API Key, the system will automatically exit. If you need to demonstrate functionality, you can set up a local mock service (e.g., OneAPI):

```bash
# Use OneAPI to set up local proxy
# .env
OPENAI_BASE_URL=http://localhost:3001/v1
OPENAI_API_KEY=mock-key
```

### Processing Speed Reference

| Data Volume | API Calls | Estimated Time (gpt-4o-mini) |
|-------------|-----------|------------------------------|
| 20 records | 1 call | ~3-5 seconds |
| 100 records | 5 calls | ~15-25 seconds |
| 500 records | 25 calls | ~1.5-3 minutes |

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
