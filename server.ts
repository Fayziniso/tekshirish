import 'dotenv/config';
import express from 'express';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import path from 'node:path';
import { handleApiRequest } from './server/apiCore.ts';
import { telegramBot } from './server/telegramBot.ts';

const app = express();
const PORT = 3000;

app.use('/api', express.raw({ type: '*/*', limit: '256kb' }));

app.all('/api/*', async (req: ExpressRequest, res: ExpressResponse) => {
  const host = req.get('host') || `localhost:${PORT}`;
  const protocol = req.protocol || 'http';
  const fullUrl = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    }
  }

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const rawBody =
    hasBody && Buffer.isBuffer(req.body) && req.body.length > 0
      ? new Uint8Array(req.body)
      : undefined;

  const webReq = new Request(fullUrl, {
    method: req.method,
    headers,
    body: rawBody,
  });

  const siteUrl = (process.env.APP_URL || `${protocol}://${host}`).replace(/\/+$/, '');
  const webRes = await handleApiRequest(webReq, {
    isNetlify: false,
    siteUrl,
    clientIp: req.ip || req.socket.remoteAddress || 'unknown',
  });

  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  const arrayBuffer = await webRes.arrayBuffer();
  res.send(Buffer.from(arrayBuffer));
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meta IT School server running on http://0.0.0.0:${PORT}`);
    void telegramBot.start();
  });
}

void startServer();
