import { io, Socket } from 'socket.io-client';
import { ServerToClientEvents, ClientToServerEvents } from '@regicida/shared';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ?? 'http://localhost:3001';

export const socket: AppSocket = io(SERVER_URL, {
  autoConnect: false,
});
