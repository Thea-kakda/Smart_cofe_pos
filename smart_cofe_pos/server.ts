import express from 'express';
import { createServer as createViteDevServer } from 'vite';
import { createServer } from 'node:http';
import { connect as netConnect } from 'node:net';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { calculateDeterministicInventoryPredictions } from './src/lib/api/inventory-prediction-engine';
import { PredictInventoryRequest } from './src/types/inventory-prediction';
import {
  ConfigError,
  parseDevConfig,
  parsePort,
  startupLines,
  targetHostPort,
  type DevConfig,
} from './src/lib/dev-config';

// Load .env, then state honestly what happened. "injected env (0)"-style
// success banners while no file exists were a source of confusion; the
// resolved defaults are logged once by the startup summary instead.
const envResult = dotenv.config({ quiet: true });
if (envResult.error && (envResult.error as NodeJS.ErrnoException).code === 'ENOENT') {
  console.log('[env] No .env file found — starting with safe local defaults (copy .env.example to .env to override).');
} else if (envResult.error) {
  console.warn(`[env] .env could not be read (${envResult.error.message}) — starting with safe local defaults.`);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ViteServer = Awaited<ReturnType<typeof createViteDevServer>>;

/** Env first, then an explicit --port CLI override; invalid values abort startup. */
function readConfig(): DevConfig {
  const cfg = parseDevConfig(process.env);
  const args = process.argv.slice(2);
  const portIdx = args.indexOf('--port');
  if (portIdx !== -1 && args[portIdx + 1]) {
    return { ...cfg, port: parsePort(args[portIdx + 1], cfg.port, '--port') };
  }
  return cfg;
}

/** Lightweight TCP probe of the proxy target — no credentials, no secrets logged. */
function probeBackend(proxyTarget: string): Promise<boolean> {
  return new Promise((resolve) => {
    const { host, port } = targetHostPort(proxyTarget);
    const sock = netConnect({ host, port, timeout: 750 });
    const done = (ok: boolean) => {
      sock.destroy();
      resolve(ok);
    };
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

/**
 * Graceful shutdown: release the HTTP port (and every connection), close the
 * embedded Vite instance (esbuild service included), then exit. A 5s watchdog
 * prevents wedged keep-alive sockets from surviving Ctrl+C and stealing the
 * port on the next start.
 */
function registerShutdown(httpServer: ReturnType<typeof createServer>, vite: ViteServer | null) {
  let shuttingDown = false;
  const shutdown = (code: number, reason?: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (reason) console.error(`[server] ${reason}`);
    const force = setTimeout(() => process.exit(code), 5_000);
    force.unref();
    httpServer.closeAllConnections();
    httpServer.close(() => {
      (vite?.close() ?? Promise.resolve())
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(force);
          process.exit(code);
        });
    });
  };
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  // Fatal in dev means "stop, don't pretend": log, release ports, exit non-zero.
  process.on('uncaughtException', (err) => shutdown(1, `uncaughtException: ${err?.stack || err}`));
  process.on('unhandledRejection', (reason) => shutdown(1, `unhandledRejection: ${String(reason)}`));
}

async function startServer() {
  let cfg: DevConfig;
  try {
    cfg = readConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`[config] ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  const app = express();
  // Only the Express-owned AI prediction route below reads a parsed JSON body.
  // Parsing globally would drain the request stream before Vite's `/api`
  // proxy can forward the POST, so backend mutations (login, cart, checkout,
  // payment) would arrive with an empty body. Mount body parsing on that one
  // path and leave /api/v1/* untouched for the proxy.
  app.use('/api/inventory', express.json({ limit: '10mb' }));

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      geminiConfigured: !!process.env.GEMINI_API_KEY,
    });
  });

  // POST /api/inventory/predict: AI-powered inventory reorder prediction
  app.post('/api/inventory/predict', async (req, res) => {
    const requestData: PredictInventoryRequest = req.body || {};
    const currencyCode = (req.query.currency as string) || 'USD';

    // Baseline deterministic prediction calculation
    const baselinePrediction = calculateDeterministicInventoryPredictions(requestData, currencyCode);

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        success: true,
        data: baselinePrediction,
        meta: { source: 'algorithmic-engine' },
      });
    }

    try {
      const ai = new GoogleGenAI();
      const prompt = `You are an expert supply chain and inventory optimization analyst for a busy specialty coffee and bakery store.
Analyze the following store telemetry, historical daily sales trends, and inventory levels to generate inventory reorder recommendations.

Store Context:
- Store ID: ${requestData.storeId || 'store-pp-central'}
- Forecast Horizon: ${requestData.forecastHorizonDays || 7} days
- Supplier Lead Time: ${requestData.leadTimeDays || 2} days
- Safety Buffer Multiplier: ${requestData.safetyBufferMultiplier || 1.25}x
- Recent Historical Sales Trends: ${JSON.stringify(requestData.dailySalesTrends || [])}
- Top Selling Products: ${JSON.stringify(requestData.topSellingProducts || [])}
- Current Inventory Balances: ${JSON.stringify(requestData.inventoryBalances || [])}

Baseline Statistical Computations:
${JSON.stringify(baselinePrediction.items.map(i => ({
  sku: i.sku,
  name: i.name,
  currentStock: i.currentStock,
  minThreshold: i.minThreshold,
  calcBurnRate: i.avgDailyBurnRate,
  calcROP: i.suggestedReorderPoint,
  calcROQ: i.suggestedReorderQuantity,
  calcUrgency: i.urgencyStatus
})))}

Generate an updated, context-aware reorder prediction.
Return ONLY valid JSON adhering strictly to this schema:
{
  "projectedPeakDemandDay": "string (e.g. Saturday)",
  "overallRiskLevel": "CRITICAL" | "ELEVATED" | "STABLE",
  "aiExecutiveInsight": "A sharp, 2-sentence executive summary for store managers explaining which items are critical, weekend demand surges, and reorder timing.",
  "items": [
    {
      "sku": "string",
      "suggestedReorderPoint": number,
      "suggestedReorderQuantity": number,
      "urgencyStatus": "URGENT_REORDER" | "REORDER_SOON" | "OPTIMAL" | "OVERSTOCKED",
      "aiReasoning": "1 concise sentence explaining the consumption trajectory, surge factors, and stockout risk.",
      "actionableAdvice": "1 concise sentence with concrete instructions for the kitchen/purchasing team."
    }
  ]
}`;

      const aiResponse = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });

      const responseText = aiResponse.text?.trim() || '';
      if (responseText) {
        const parsed = JSON.parse(responseText);
        // Merge AI qualitative reasoning and refined quantities into baseline structure
        if (parsed.items && Array.isArray(parsed.items)) {
          const aiItemsMap = new Map<string, any>();
          parsed.items.forEach((item: any) => {
            if (item.sku) aiItemsMap.set(item.sku, item);
          });

          baselinePrediction.items.forEach((item) => {
            const aiItem = aiItemsMap.get(item.sku);
            if (aiItem) {
              if (typeof aiItem.suggestedReorderPoint === 'number') {
                item.suggestedReorderPoint = aiItem.suggestedReorderPoint;
              }
              if (typeof aiItem.suggestedReorderQuantity === 'number') {
                item.suggestedReorderQuantity = aiItem.suggestedReorderQuantity;
                item.estimatedReorderCost = parseFloat((item.suggestedReorderQuantity * item.costPerUnit).toFixed(2));
              }
              if (['URGENT_REORDER', 'REORDER_SOON', 'OPTIMAL', 'OVERSTOCKED'].includes(aiItem.urgencyStatus)) {
                item.urgencyStatus = aiItem.urgencyStatus;
              }
              if (aiItem.aiReasoning) item.aiReasoning = aiItem.aiReasoning;
              if (aiItem.actionableAdvice) item.actionableAdvice = aiItem.actionableAdvice;
            }
          });
        }

        if (parsed.projectedPeakDemandDay) {
          baselinePrediction.projectedPeakDemandDay = parsed.projectedPeakDemandDay;
        }
        if (['CRITICAL', 'ELEVATED', 'STABLE'].includes(parsed.overallRiskLevel)) {
          baselinePrediction.overallRiskLevel = parsed.overallRiskLevel;
        }
        if (parsed.aiExecutiveInsight) {
          baselinePrediction.aiExecutiveInsight = parsed.aiExecutiveInsight;
        }
        baselinePrediction.modelUsed = 'gemini-3.8-flash';
      }

      return res.json({
        success: true,
        data: baselinePrediction,
        meta: { source: 'gemini-3.8-flash' },
      });
    } catch (err: any) {
      console.warn('Gemini API call failed, falling back to algorithmic prediction:', err?.message || err);
      return res.json({
        success: true,
        data: baselinePrediction,
        meta: { source: 'algorithmic-engine-fallback' },
      });
    }
  });

  const httpServer = createServer(app);

  let vite: ViteServer | null = null;
  if (!cfg.isProd) {
    // HMR rides on the POS HTTP server: no standalone Vite WebSocket port.
    // middlewareMode previously spawned its own WS server on the hard-coded
    // default 24678, which is what a second POS instance collided with.
    vite = await createViteDevServer({
      server: { middlewareMode: true, hmr: cfg.hmrEnabled ? { server: httpServer } : false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  // Deterministic bind: one actionable error, full cleanup, non-zero exit.
  // Never leave Express "running" while the real-time layer failed.
  try {
    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(cfg.port, cfg.host, () => {
        httpServer.removeListener('error', reject);
        resolve();
      });
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EADDRINUSE') {
      console.error(
        `[start] POS HTTP port ${cfg.port} is already in use — another POS dev server is likely still running. ` +
          'Stop it with Ctrl+C in its terminal, or set a different PORT in .env. Refusing to start partially.',
      );
    } else {
      console.error('[start] HTTP bind failed:', (err as Error)?.message ?? err);
    }
    await vite?.close().catch(() => undefined);
    process.exit(1);
  }

  registerShutdown(httpServer, vite);

  const backendReachable = await probeBackend(cfg.proxyTarget);
  console.log('Smart Coffee POS server ready');
  for (const line of startupLines(cfg, backendReachable)) console.log(line);
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
