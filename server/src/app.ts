import express from 'express';
import cors from 'cors';
import path from 'path';
import { existsSync } from 'fs';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  if (existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/health') || req.path.startsWith('/socket.io')) {
        return next();
      }

      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  return app;
}
