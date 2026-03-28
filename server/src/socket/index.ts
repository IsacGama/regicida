import { Server, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import {
  ServerToClientEvents,
  ClientToServerEvents,
  CreateRoomPayload,
  JoinRoomPayload,
  StartGamePayload,
  PlayExpansionPayload,
  PlayIntriguePayload,
  VoteAssassinationPayload,
  AddBotPayload,
  RemoveBotPayload,
} from '@regicida/shared';
import { gameManager } from '../game/GameManager';
import { emitAll, emitToPlayer } from './emitters';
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

export function initSocketServer(httpServer: HttpServer): TypedServer {
  const io: TypedServer = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  // voice room membership: roomId → Set of socketIds in voice
  const voiceRooms = new Map<string, Set<string>>();

  function voiceCleanup(socketId: string) {
    voiceRooms.forEach((peers, roomId) => {
      if (peers.has(socketId)) {
        peers.delete(socketId);
        io.to(roomId).emit('voice_peer_left', { peerId: socketId });
      }
    });
  }

  io.on('connection', (socket: TypedSocket) => {
    console.log(`[socket] connected: ${socket.id}`);

    // ── Create Room ──────────────────────────────────────────────────────────
    socket.on('create_room', (payload: CreateRoomPayload) => {
      try {
        const { displayName, roomName, isPublic, password, reconnectToken } = payload;
        const roomId = payload.roomId?.trim().toUpperCase() || generateRoomId();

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

        const player = game.addPlayer(socket.id, displayName?.trim() || 'Player');
        socket.join(roomId);
        console.log(`[socket] ${player.displayName} created room ${roomId} (public=${isPublic})`);

        socket.emit('room_created', { roomId });
        emitToPlayer(io, game, socket.id);
        emitAll(io, game);
      } catch (e) {
        console.error('[create_room]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Join Room ────────────────────────────────────────────────────────────
    socket.on('join_room', (payload: JoinRoomPayload) => {
      try {
        const { roomId, displayName, password, reconnectToken } = payload;

        const game = gameManager.get(roomId);
        if (!game) {
          socket.emit('error', { code: 'NO_ROOM', message: `Sala "${roomId}" não encontrada` });
          return;
        }

        // Reconnection attempt — bypass password check
        if (reconnectToken) {
          const existing = game.reconnectPlayer(socket.id, reconnectToken);
          if (existing) {
            gameManager.cancelCleanup(roomId); // player is back — cancel empty-room timer
            socket.join(roomId);
            console.log(`[socket] reconnected: ${existing.displayName} in ${roomId}`);
            emitToPlayer(io, game, socket.id);
            emitAll(io, game);
            return;
          }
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
        socket.join(roomId);
        gameManager.cancelCleanup(roomId); // room is no longer empty
        console.log(`[socket] ${player.displayName} joined ${roomId}`);

        emitToPlayer(io, game, socket.id);
        socket.to(roomId).emit('phase_change', {
          phase: game.state.phase,
          message: `${player.displayName} entrou na sala`,
        });
        emitAll(io, game);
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

    // ── Play Expansion ───────────────────────────────────────────────────────
    socket.on('play_expansion', (payload: PlayExpansionPayload) => {
      try {
        console.log(`[play_expansion] socket=${socket.id} room=${payload.roomId} pile=${payload.pileIndex} pos=${payload.boardRow},${payload.boardCol}`);
        const game = gameManager.get(payload.roomId);
        if (!game) {
          console.warn(`[play_expansion] room not found: ${payload.roomId}`);
          socket.emit('error', { code: 'NO_ROOM', message: `Sala não encontrada: ${payload.roomId}` });
          return;
        }

        console.log(`[play_expansion] currentTurn=${game.state.currentTurnPlayerId} phase=${game.state.phase}`);
        const phaseBefore = game.state.phase;
        const err = game.playExpansion(socket.id, payload);
        if (err) {
          console.warn(`[play_expansion] rejected: ${err}`);
          socket.emit('error', { code: 'EXPANSION_FAILED', message: err });
          return;
        }

        io.to(payload.roomId).emit('move_applied', {
          playerId: socket.id,
          actionType: 'expansion',
        });

        if (game.state.phase !== phaseBefore) {
          io.to(payload.roomId).emit('phase_change', {
            phase: game.state.phase,
            message: 'Fase de Intriga!',
          });
        }

        emitAll(io, game);
        // Check if a bot should play next
        checkAndPlayBotTurn(io, game);
      } catch (e) {
        console.error('[play_expansion]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Play Intrigue ────────────────────────────────────────────────────────
    socket.on('play_intrigue', (payload: PlayIntriguePayload) => {
      try {
        const game = gameManager.get(payload.roomId);
        if (!game) return;

        const phaseBefore = game.state.phase;
        const err = game.playIntrigue(socket.id, payload.action);
        if (err) {
          socket.emit('error', { code: 'INTRIGUE_FAILED', message: err });
          return;
        }

        io.to(payload.roomId).emit('move_applied', {
          playerId: socket.id,
          actionType: 'intrigue',
        });

        if (game.state.phase !== phaseBefore) {
          const msg =
            game.state.phase === 'CORONATION'
              ? 'Fase de Coroação!'
              : game.state.phase === 'ASSASSINATION'
              ? 'Fase de Assassinato! Vote com sabedoria.'
              : `Fase: ${game.state.phase}`;
          io.to(payload.roomId).emit('phase_change', { phase: game.state.phase, message: msg });
        }

        emitAll(io, game);

        if (game.state.phase === 'FINISHED') {
          const result = game.state.assassinationResult!;
          const winners = game.state.players.filter(p => result.winnerIds.includes(p.id));
          io.to(payload.roomId).emit('game_finished', {
            winnerIds: result.winnerIds,
            winnerNames: winners.map(w => w.displayName),
            regentSurvived: result.regentSurvived,
            finalState: {} as any,
          });
          gameManager.scheduleFinishedCleanup(payload.roomId);
        } else {
          // Check if a bot should play next
          checkAndPlayBotTurn(io, game);
        }
      } catch (e) {
        console.error('[play_intrigue]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Vote Assassination ───────────────────────────────────────────────────
    socket.on('vote_assassination', (payload: VoteAssassinationPayload) => {
      try {
        const game = gameManager.get(payload.roomId);
        if (!game) return;

        const err = game.voteAssassination(socket.id, payload);
        if (err) {
          socket.emit('error', { code: 'VOTE_FAILED', message: err });
          return;
        }

        emitAll(io, game);

        if (game.state.phase === 'FINISHED') {
          const result = game.state.assassinationResult!;
          const winners = game.state.players.filter(p => result.winnerIds.includes(p.id));
          io.to(payload.roomId).emit('assassination_result', result);
          io.to(payload.roomId).emit('game_finished', {
            winnerIds: result.winnerIds,
            winnerNames: winners.map(w => w.displayName),
            regentSurvived: result.regentSurvived,
            finalState: {} as any,
          });
          gameManager.scheduleFinishedCleanup(payload.roomId);
        } else {
          // Trigger any remaining bot votes
          checkAndPlayBotTurn(io, game);
        }
      } catch (e) {
        console.error('[vote_assassination]', e);
        socket.emit('error', { code: 'INTERNAL', message: 'Erro interno do servidor' });
      }
    });

    // ── Chat ─────────────────────────────────────────────────────────────────
    socket.on('send_chat', (payload) => {
      try {
        const { roomId, iv, ciphertext } = payload;
        const game = gameManager.get(roomId);
        if (!game) return;

        const player = game.getPlayer(socket.id);
        if (!player) return;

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
    socket.on('change_objective', ({ roomId, objective }) => {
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
        if (game.state.players[0]?.id !== socket.id) {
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
        if (game.state.players[0]?.id !== socket.id) {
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
    socket.on('voice_join', ({ roomId }) => {
      const game = gameManager.get(roomId);
      if (!game || !game.getPlayer(socket.id)) return;

      if (!voiceRooms.has(roomId)) voiceRooms.set(roomId, new Set());
      const peers = voiceRooms.get(roomId)!;
      const existing = [...peers].filter(id => id !== socket.id);
      peers.add(socket.id);

      socket.emit('voice_peers', { peers: existing });
      socket.to(roomId).emit('voice_peer_joined', { peerId: socket.id });
      console.log(`[voice] ${socket.id} joined voice in ${roomId} (${peers.size} total)`);
    });

    socket.on('voice_signal', ({ roomId, targetId, signal }) => {
      io.to(targetId).emit('voice_signal', { fromId: socket.id, signal });
    });

    socket.on('voice_leave', ({ roomId }) => {
      voiceRooms.get(roomId)?.delete(socket.id);
      socket.to(roomId).emit('voice_peer_left', { peerId: socket.id });
    });

    // ── Disconnect ───────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      voiceCleanup(socket.id);
      gameManager.forEachRoom((game, roomId) => {
        game.disconnectPlayer(socket.id);
        emitAll(io, game);

        // Schedule cleanup if the room is now completely empty
        if (game.connectedPlayerCount() === 0) {
          gameManager.scheduleCleanup(roomId);
          console.log(`[rooms] all players gone from ${roomId}, scheduled cleanup`);
        }
      });
      console.log(`[socket] disconnected: ${socket.id}`);
    });
  });

  return io;
}
