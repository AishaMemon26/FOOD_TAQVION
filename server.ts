import http from 'http';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { initRealtimeServer } from './src/server/realtime.ts';
import { publicRoutes } from './src/server/routes/publicRoutes.ts';
import { customerRoutes, webhookRoutes } from './src/server/routes/customerRoutes.ts';
import { restaurantRoutes } from './src/server/routes/restaurantRoutes.ts';
import { deliveryRoutes } from './src/server/routes/deliveryRoutes.ts';
import { adminRoutes } from './src/server/routes/adminRoutes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const PORT = Number(process.env['PORT'] || 3000);

  app.set('trust proxy', 1);

  // Capture raw body for Razorpay HMAC webhook verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  // Attach WebSocket realtime server on same HTTP port
  initRealtimeServer(server);

  // API Routes
  app.use('/api', publicRoutes);
  app.use('/api', webhookRoutes);
  app.use('/api', customerRoutes);
  app.use('/api/restaurant-portal', restaurantRoutes);
  app.use('/api/delivery-portal', deliveryRoutes);
  app.use('/api/admin', adminRoutes);

  if (process.env['NODE_ENV'] !== 'production') {
    const hmrDisabled = process.env['DISABLE_HMR'] === 'true';

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ...(hmrDisabled
          ? { hmr: false, ws: false }
          : { ws: { server, path: '/__vite_hmr' } }),
      },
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TAQVION FOOD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
