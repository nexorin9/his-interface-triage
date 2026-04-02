import express, { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';
import { readErrorLogCSV } from './lib/csv-reader';
import { classifyErrors } from './lib/classifier';
import { sortAndFilterResults } from './lib/priority-sorter';
import { ErrorLogEntry } from './lib/csv-reader';
import { ClassificationResult } from './lib/prompts';
import { attachEntriesToResults } from './lib/classifier';

// Load .env file
dotenv.config();

// Create Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Configure multer for file uploads (memory storage for processing)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max file size
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are accepted'));
    }
  },
});

// Middleware
app.use(express.json());

// Types for API requests/responses
interface ClassifyRequest extends Request {
  file?: Express.Multer.File;
}

interface ApiResponse {
  success: boolean;
  data?: unknown;
  error?: string;
  meta?: {
    total: number;
    processedAt: string;
    model?: string;
    isMockMode?: boolean;
    tokenUsage?: {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    };
  };
}

// Validation function
function validateCSVContent(content: string): { valid: boolean; error?: string } {
  if (!content || content.trim() === '') {
    return { valid: false, error: 'CSV file is empty' };
  }
  if (!content.includes('error_code') && !content.includes('message')) {
    return { valid: false, error: 'CSV file does not contain required headers (error_code, message)' };
  }
  return { valid: true };
}

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'HIS Interface Triage API',
    version: '1.0.0',
  });
});

// Main classification endpoint
app.post('/classify', upload.single('file'), async (req: ClassifyRequest, res: Response) => {
  const startTime = Date.now();
  const apiResponse: ApiResponse = {
    success: false,
  };

  try {
    // Validate file upload
    if (!req.file) {
      apiResponse.error = 'No CSV file uploaded. Please send a CSV file with field name "file"';
      res.status(400).json(apiResponse);
      return;
    }

    // Get options from query/body
    const model = (req.body.model as string) || process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const minUrgency = (req.body.minUrgency as 'P0' | 'P1' | 'P2' | 'P3') || 'P3';
    const apiKey = process.env.OPENAI_API_KEY;
    const baseUrl = process.env.OPENAI_BASE_URL;

    // Validate CSV content
    const validation = validateCSVContent(req.file.buffer.toString('utf-8'));
    if (!validation.valid) {
      apiResponse.error = validation.error;
      res.status(400).json(apiResponse);
      return;
    }

    // Save uploaded file temporarily
    const tempDir = path.join(__dirname, '..', 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    const tempFilePath = path.join(tempDir, `upload-${Date.now()}.csv`);
    fs.writeFileSync(tempFilePath, req.file.buffer);

    console.log(`[API] Received CSV file: ${req.file.originalname} (${req.file.size} bytes)`);
    console.log(`[API] Using model: ${model}, minUrgency: ${minUrgency}`);

    // Parse CSV
    const parseResult = await readErrorLogCSV(tempFilePath);

    if (parseResult.errors.length > 0) {
      apiResponse.error = `CSV parsing errors: ${parseResult.errors.join(', ')}`;
      res.status(400).json(apiResponse);
      return;
    }

    if (parseResult.entries.length === 0) {
      apiResponse.error = 'No valid error log entries found in CSV';
      res.status(400).json(apiResponse);
      return;
    }

    console.log(`[API] Parsed ${parseResult.entries.length} entries`);

    // Classify errors
    const results = await classifyErrors(parseResult.entries, {
      apiKey,
      baseUrl,
      model,
      onProgress: (current, total) => {
        console.log(`[API] Classification progress: ${current}/${total}`);
      },
    });

    // Sort and filter
    const { sortedResults, summary } = sortAndFilterResults(results, parseResult.entries, {
      minUrgency,
    });

    console.log(`[API] Classified and sorted ${sortedResults.length} results`);

    // Attach original entries to results
    const resultsWithEntries = attachEntriesToResults(parseResult.entries, sortedResults);

    // Calculate token usage (estimate if mock mode)
    const isMockMode = !apiKey || apiKey.trim() === '';
    const estimatedTokens = isMockMode ? 0 : results.length * 100; // Rough estimate

    // Cleanup temp file
    try {
      fs.unlinkSync(tempFilePath);
    } catch {
      console.warn(`[API] Failed to cleanup temp file: ${tempFilePath}`);
    }

    // Send response
    const elapsedTime = Date.now() - startTime;

    apiResponse.success = true;
    apiResponse.data = {
      results: resultsWithEntries,
      summary: {
        total: summary.total,
        urgencyDistribution: summary.urgencyCounts,
        impactDistribution: summary.impactCounts,
      },
    };
    apiResponse.meta = {
      total: sortedResults.length,
      processedAt: new Date().toISOString(),
      model: isMockMode ? 'mock' : model,
      isMockMode,
      tokenUsage: isMockMode
        ? undefined
        : {
            inputTokens: estimatedTokens,
            outputTokens: estimatedTokens,
            totalTokens: estimatedTokens * 2,
          },
    };

    console.log(`[API] Request completed in ${elapsedTime}ms`);

    res.json(apiResponse);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[API] Error: ${errorMessage}`);

    apiResponse.error = errorMessage;
    res.status(500).json(apiResponse);
  }
});

// Error handling middleware
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error(`[API] Unhandled error: ${err.message}`);
  res.status(500).json({
    success: false,
    error: err.message || 'Internal server error',
  });
});

// Start server
if (require.main === module) {
  app.listen(PORT, () => {
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║          HIS接口告警智能分诊台 - Web API 模式                ║');
    console.log('╚══════════════════════════════════════════════════════════════╝');
    console.log(`\n🌐 API Server running at http://localhost:${PORT}`);
    console.log(`\n📡 Available endpoints:`);
    console.log(`   GET  /health    - Health check`);
    console.log(`   POST /classify   - Upload CSV file to classify errors`);
    console.log(`\n📋 Usage example:`);
    console.log(`   curl -X POST http://localhost:${PORT}/classify \\`);
    console.log(`     -F "file=@errors.csv" \\`);
    console.log(`     -F "model=gpt-4o-mini" \\`);
    console.log(`     -F "minUrgency=P2"`);
    console.log(`\n🔑 Environment variables:`);
    console.log(`   OPENAI_API_KEY  - OpenAI API key (optional, mock mode if not set)`);
    console.log(`   OPENAI_BASE_URL - API base URL (optional)`);
    console.log(`   PORT            - Server port (default: 3000)`);
    console.log('');
  });
}

export { app, PORT };
export default app;