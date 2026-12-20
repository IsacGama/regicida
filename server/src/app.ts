import express from 'express';
import cors from 'cors';
import path from 'path';
import crypto from 'crypto';
import { existsSync } from 'fs';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ game: 'regicida', status: 'ok', timestamp: new Date().toISOString() });
  });

  // Ephemeral TURN credentials (coturn REST API auth: username = expiry
  // timestamp, credential = HMAC-SHA1(secret, username), base64).
  // Returns an empty list when TURN isn't configured — the client then
  // falls back to STUN-only, exactly the previous behavior.
  app.get('/api/turn-credentials', (_req, res) => {
    const secret = process.env.TURN_SECRET;
    const urls = (process.env.TURN_URLS ?? '')
      .split(',')
      .map(u => u.trim())
      .filter(Boolean);

    if (!secret || urls.length === 0) {
      res.json({ iceServers: [] });
      return;
    }

    const ttl = Number.parseInt(process.env.TURN_TTL ?? '3600', 10);
    const username = String(Math.floor(Date.now() / 1000) + ttl);
    const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');

    res.json({ iceServers: [{ urls, username, credential }] });
  });

  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  if (existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));

    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/health') ||
        req.path.startsWith('/socket.io') ||
        req.path.startsWith('/api/')
      ) {
        return next();
      }

      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  return app;
}
