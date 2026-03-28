import http from 'http';
import { createApp } from './app';
import { initSocketServer } from './socket/index';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;

const app = createApp();
const httpServer = http.createServer(app);
initSocketServer(httpServer);

httpServer.listen(PORT, () => {
  console.log(`Regicida server running on http://localhost:${PORT}`);
});
