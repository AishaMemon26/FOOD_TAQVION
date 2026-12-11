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
      limit: '2mb',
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TAQVION FOOD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
