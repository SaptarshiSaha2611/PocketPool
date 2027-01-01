import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMarketQuote,
  sanitizeMarketSymbol,
  sanitizeSearchQuery,
  searchMarketInstruments,
  validateMarketAssetType,
} from './server/marketData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=60');
    next();
  });

  app.get('/api/market/search', async (req: Request, res: Response) => {
    const type = validateMarketAssetType(req.query.type);
    if (!type) {
      res.status(400).json({ error: 'Invalid type. Expected "sip" or "stock".' });
      return;
    }
    const query = sanitizeSearchQuery(req.query.q);
    if (query.length < 2) {
      res.status(200).json({ results: [] });
      return;
    }
    try {
      const results = await searchMarketInstruments(type, query);
      res.status(200).json({ results });
    } catch (err) {
      console.error('[market/search] lookup failed:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not reach market data service right now.' });
    }
  });

  app.get('/api/market/quote', async (req: Request, res: Response) => {
    const type = validateMarketAssetType(req.query.type);
    if (!type) {
      res.status(400).json({ error: 'Invalid type. Expected "sip" or "stock".' });
      return;
    }
    const symbol = sanitizeMarketSymbol(type, req.query.symbol);
    if (!symbol) {
      res.status(400).json({
        error:
          type === 'sip'
            ? 'Invalid AMFI scheme code. Enter 4 to 10 digits (e.g., 122639).'
            : 'Invalid ticker symbol (e.g., TCS.NS, RELIANCE.NS, AAPL).',
      });
      return;
    }
    try {
      const quote = await fetchMarketQuote(type, symbol);
      res.status(200).json({ quote });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Quote lookup failed.';
      console.error('[market/quote] lookup failed:', message);
      const isNotFound = /no (?:latest nav|quote|valid price)/i.test(message);
      res.status(isNotFound ? 404 : 502).json({
        error: isNotFound ? message : 'Could not fetch live market price right now.',
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PocketPool server listening on http://localhost:${PORT}`);
  });
}

void startServer();
