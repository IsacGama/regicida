import http from 'http';
import { createApp } from './app';
import { initSocketServer } from './socket/index';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;

const bindAddress = process.env.REGICIDA_BIND || undefined;
const app = createApp();
const httpServer = http.createServer(app);
initSocketServer(httpServer);

httpServer.listen(PORT, bindAddress, () => {
  console.log(`Regicida server running on http://${bindAddress ?? 'localhost'}:${PORT}`);
});
