import { Server, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import {
  ServerToClientEvents,
  ClientToServerEvents,
  CreateRoomPayload,
  JoinRoomPayload,
  StartGamePayload,
  Player,
  AddBotPayload,
  RemoveBotPayload,
} from '@regicida/shared';
import { gameManager } from '../game/GameManager';
import { GameInstance } from '../game/GameInstance';
import { emitAll, emitAction } from './emitters';
import { checkAndPlayBotTurn } from '../ai/AIManager';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;

// Generates a human-friendly 5-char room code (no ambiguous chars)
function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id: string;
  do {
    id = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (gameManager.get(id)); // retry on collision (extremely rare)
  return id;
}

export function initSocketServer(httpServer: HttpServer, reconnectGraceMs = 45_000): TypedServer {
  const io: TypedServer = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  // voice room membership: roomId → Set of socketIds in voice
  const voiceRooms = new Map<string, Set<string>>();

  function voiceCleanup(socketId: string) {
    voiceRooms.forEach((peers, roomId) => {
      if (peers.has(socketId)) {
        peers.delete(socketId);
        if (!peers.size) voiceRooms.delete(roomId);
        io.to(roomId).emit('voice_peer_left', { peerId: socketId });
      }
    });
  }

  // Lobby seats are reserved during a short outage. In a live match,
  // preserve the seat and temporarily automate it until its owner returns.
  const reservations = new WeakMap<Player, ReturnType<typeof setTimeout>>();
  function updateSeats(game: GameInstance) {
    if (gameManager.get(game.state.roomId) !== game || !game.connectedPlayerCount()) return;
    const state = game.state;
    if (state.phase !== 'FINISHED') {
      for (const seat of [...state.players]) {
        if (seat.isConnected || reservations.has(seat)) continue;
        if (state.phase === 'LOBBY') {
          state.players.splice(state.players.indexOf(seat), 1);
        } else {
          seat.isAutoPlaying = true;
        }
      }
    }
    emitAll(io, game);
    checkAndPlayBotTurn(io, game);
  }

  io.on('connection', (socket: TypedSocket) => {
    let activeRoom: string | undefined;

    function alreadySeated(): boolean {
      if (!activeRoom) return false;
      if (!gameManager.get(activeRoom)?.getPlayer(socket.id)?.isConnected) {
        socket.leave(activeRoom);
        activeRoom = undefined;
        return false;
      }
      socket.emit('error', { code: 'ALREADY_SEATED', message: 'Saia da mesa atual antes de entrar em outra.' });
      return true;
    }

    function enter(game: GameInstance) {
      activeRoom = game.state.roomId;
      socket.join(game.state.roomId);
      if (game.state.phase === 'FINISHED') {
        gameManager.scheduleFinishedCleanup(game.state.roomId);
      } else {
        gameManager.cancelCleanup(game.state.roomId);
      }
      updateSeats(game);
    }

    function leave(explicit: boolean) {
      const room = activeRoom;
      activeRoom = undefined;
      voiceCleanup(socket.id);
      if (!room) return;
      if (explicit) socket.leave(room);
      const game = gameManager.get(room);
      if (!game) return;
      const seat = game.getPlayer(socket.id);
      const { roomId, phase } = game.state;
      if (!seat) return;
      game.disconnectPlayer(socket.id);
      if (explicit) {
        // This browser can now play a different game on the same socket.
        seat.reconnectToken = '';
      } else if (phase !== 'FINISHED') {
        const timer = setTimeout(() => {
          reservations.delete(seat);
          if (!seat.isConnected) updateSeats(game);
        }, reconnectGraceMs);
        reservations.set(seat, timer.unref());
      }
      if (game.connectedPlayerCount() === 0) {
        if (explicit && game.state.players.every(p => !p.reconnectToken)) {
          gameManager.delete(roomId);
        } else {
          gameManager.scheduleCleanup(roomId);
        }
      } else {
        updateSeats(game);
      }
    }

    // ── Create Room ──────────────────────────────────────────────────────────
    socket.on('create_room', (payload: CreateRoomPayload) => {
      try {
        if (alreadySeated()) return;
        const { displayName, roomName, isPublic, password } = payload;
        const roomId = payload.roomId?.trim().toUpperCase() || generateRoomId();

        if (!/^[A-Z0-9]{1,8}$/.test(roomId)) {
          socket.emit('error', { code: 'BAD_ROOM_ID', message: 'Use até oito letras ou números no código da sala.' });
          return;
        }
        if (gameManager.get(roomId)) {
          socket.emit('error', { code: 'ROOM_EXISTS', message: `Código "${roomId}" já está em uso` });
          return;
        }

        const game = gameManager.create(roomId, {
          roomName: roomName?.trim() || roomId,
          isPublic,
          password: password?.trim() || undefined,
          objective: payload.objective ?? 'random',
        });

        if (typeof game === 'string') {
          socket.emit('error', { code: 'CREATE_FAILED', message: game });
          return;
        }

        // A completed game's code can be reused. Evict any still-open
        // transports from the old Socket.IO room before that happens.
        game.onClose = () => {
          io.in(roomId).socketsLeave(roomId);
          voiceRooms.delete(roomId);
        };
        const player = game.addPlayer(socket.id, displayName?.trim() || 'Player');
        console.log(`[socket] ${player.displayName} created room ${roomId} (public=${isPublic})`);

        socket.emit('room_created', { roomId });
        enter(game);
      } catch (e) {
        console.error('[create_room]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Join Room ────────────────────────────────────────────────────────────
    socket.on('join_room', (payload: JoinRoomPayload) => {
      try {
        if (alreadySeated()) return;
        const { roomId, displayName, password, reconnectToken } = payload;

        const game = gameManager.get(roomId);
        if (!game) {
          socket.emit('error', { code: 'NO_ROOM', message: `Sala "${roomId}" não encontrada` });
          return;
        }

        // A resume request must not silently create a second seat.
        if (reconnectToken) {
          const oldId = game.state.players.find(p => !p.isBot && p.reconnectToken === reconnectToken)?.id;
          const seat = game.reconnectPlayer(socket.id, reconnectToken);
          if (!seat) {
            socket.emit('error', { code: 'RECONNECT_FAILED', message: 'A reserva deste lugar expirou.' });
            return;
          }
          if (oldId && oldId !== socket.id) {
            const oldSocket = io.sockets.sockets.get(oldId);
            if (oldSocket?.rooms.has(roomId)) {
              oldSocket.leave(roomId);
              voiceCleanup(oldId);
              oldSocket.emit('error', { code: 'RECONNECT_FAILED', message: 'Lugar retomado em outra janela.' });
            }
          }
          clearTimeout(reservations.get(seat));
          reservations.delete(seat);
          enter(game);
          return;
        }

        // Password validation
        if (!gameManager.validatePassword(roomId, password)) {
          socket.emit('error', { code: 'WRONG_PASSWORD', message: 'Senha incorreta' });
          return;
        }

        // Only allow joining in LOBBY
        if (game.state.phase !== 'LOBBY') {
          socket.emit('error', { code: 'GAME_STARTED', message: 'Partida já em andamento' });
          return;
        }

        if (game.state.players.length >= 6) {
          socket.emit('error', { code: 'ROOM_FULL', message: 'Sala cheia (máx. 6 jogadores)' });
          return;
        }

        const player = game.addPlayer(socket.id, displayName?.trim() || 'Player');
        console.log(`[socket] ${player.displayName} joined ${roomId}`);

        enter(game);
        socket.to(roomId).emit('phase_change', {
          phase: game.state.phase,
          message: `${player.displayName} entrou na sala`,
        });
      } catch (e) {
        console.error('[join_room]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── List Rooms ───────────────────────────────────────────────────────────
    socket.on('list_rooms', () => {
      socket.emit('room_list', gameManager.listPublicRooms());
    });

    // ── Start Game ───────────────────────────────────────────────────────────
    socket.on('start_game', (payload: StartGamePayload) => {
      try {
        const game = gameManager.get(payload.roomId);
        if (!game) {
          socket.emit('error', { code: 'NO_ROOM', message: 'Sala não encontrada' });
          return;
        }

        if (game.hostId !== socket.id) {
          socket.emit('error', { code: 'NOT_HOST', message: 'Apenas o anfitrião pode iniciar a partida.' });
          return;
        }
        const err = game.startGame();
        if (err) {
          socket.emit('error', { code: 'START_FAILED', message: err });
          return;
        }

        io.to(payload.roomId).emit('phase_change', {
          phase: game.state.phase,
          message: 'A partida começou! Fase de Expansão.',
        });
        emitAll(io, game);
        // Kick off AI turns if the first turn is a bot
        checkAndPlayBotTurn(io, game);
      } catch (e) {
        console.error('[start_game]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    function play(roomId: string, code: string, apply: (game: GameInstance) => string | null) {
      const game = gameManager.get(roomId);
      if (!game || activeRoom !== roomId || !game.getPlayer(socket.id)?.isConnected) {
        socket.emit('error', { code: 'NO_ROOM', message: 'Sala não encontrada.' });
        return;
      }
      const before = game.state.phase;
      try {
        const message = apply(game);
        if (message) {
          socket.emit('error', { code, message });
          return;
        }
        emitAction(io, game, socket.id, before);
        checkAndPlayBotTurn(io, game);
      } catch (error) {
        console.error('[play]', error);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor.' });
      }
    }

    socket.on('play_expansion', payload =>
      play(payload?.roomId, 'EXPANSION_FAILED', game => game.playExpansion(socket.id, payload)));
    socket.on('play_intrigue', payload =>
      play(payload?.roomId, 'INTRIGUE_FAILED', game => game.playIntrigue(socket.id, payload.action)));
    socket.on('vote_assassination', payload =>
      play(payload?.roomId, 'VOTE_FAILED', game => game.voteAssassination(socket.id, payload)));

    // ── Chat ─────────────────────────────────────────────────────────────────
    socket.on('send_chat', (payload) => {
      try {
        const { roomId, iv, ciphertext } = payload;
        const game = gameManager.get(roomId);
        if (!game) return;

        const player = game.getPlayer(socket.id);
        if (!player?.isConnected) return;

        // Server only relays — never reads plaintext
        io.to(roomId).emit('chat_message', {
          senderId: socket.id,
          senderName: player.displayName,
          iv,
          ciphertext,
          timestamp: Date.now(),
        });
      } catch (e) {
        console.error('[send_chat]', e);
      }
    });

    // ── Change Objective (host only, LOBBY phase) ────────────────────────────
    socket.on('change_objective', payload => {
      if (!payload) return;
      const { roomId, objective } = payload;
      const game = gameManager.get(roomId);
      if (!game) return;
      const err = game.changeObjective(socket.id, objective);
      if (err) {
        socket.emit('error', { code: 'CHANGE_OBJ_FAILED', message: err });
        return;
      }
      emitAll(io, game);
    });

    // ── Add Bot (host only, LOBBY phase) ────────────────────────────────────
    socket.on('add_bot', (payload: AddBotPayload) => {
      try {
        const game = gameManager.get(payload.roomId);
        if (!game) {
          socket.emit('error', { code: 'NO_ROOM', message: 'Sala não encontrada' });
          return;
        }
        // Only host can add bots
        if (game.hostId !== socket.id) {
          socket.emit('error', { code: 'NOT_HOST', message: 'Apenas o anfitrião pode adicionar bots' });
          return;
        }
        const result = game.addBot();
        if (typeof result === 'string') {
          socket.emit('error', { code: 'ADD_BOT_FAILED', message: result });
          return;
        }
        console.log(`[socket] Bot ${result.displayName} added to ${payload.roomId}`);
        emitAll(io, game);
      } catch (e) {
        console.error('[add_bot]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Remove Bot (host only, LOBBY phase) ─────────────────────────────────
    socket.on('remove_bot', (payload: RemoveBotPayload) => {
      try {
        const game = gameManager.get(payload.roomId);
        if (!game) {
          socket.emit('error', { code: 'NO_ROOM', message: 'Sala não encontrada' });
          return;
        }
        if (game.hostId !== socket.id) {
          socket.emit('error', { code: 'NOT_HOST', message: 'Apenas o anfitrião pode remover bots' });
          return;
        }
        const err = game.removeBot(payload.botPlayerId);
        if (err) {
          socket.emit('error', { code: 'REMOVE_BOT_FAILED', message: err });
          return;
        }
        console.log(`[socket] Bot ${payload.botPlayerId} removed from ${payload.roomId}`);
        emitAll(io, game);
      } catch (e) {
        console.error('[remove_bot]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Voice ────────────────────────────────────────────────────────────────
    socket.on('voice_join', payload => {
      if (!payload) return;
      const { roomId } = payload;
      const game = gameManager.get(roomId);
      if (!game || !game.getPlayer(socket.id)?.isConnected) return;

      if (!voiceRooms.has(roomId)) voiceRooms.set(roomId, new Set());
      const peers = voiceRooms.get(roomId)!;
      const existing = [...peers].filter(id => id !== socket.id);
      peers.add(socket.id);

      socket.emit('voice_peers', { peers: existing });
      socket.to(roomId).emit('voice_peer_joined', { peerId: socket.id });
      console.log(`[voice] ${socket.id} joined voice in ${roomId} (${peers.size} total)`);
    });

    socket.on('voice_signal', payload => {
      if (!payload) return;
      const { roomId, targetId, signal } = payload;
      const peers = voiceRooms.get(roomId);
      if (!peers?.has(socket.id) || !peers.has(targetId)) return;
      io.to(targetId).emit('voice_signal', { fromId: socket.id, signal });
    });

    socket.on('voice_leave', payload => {
      if (!payload) return;
      const { roomId } = payload;
      if (voiceRooms.get(roomId)?.has(socket.id)) voiceCleanup(socket.id);
    });

    socket.on('leave_room', payload => {
      if (activeRoom === payload?.roomId) leave(true);
    });
    socket.on('disconnect', () => leave(false));
  });

  return io;
}
