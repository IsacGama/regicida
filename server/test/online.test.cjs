const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { io } = require('socket.io-client');
const { getLegalPlacementCells } = require('@regicida/shared');
const { initSocketServer } = require('../dist/socket');
const { gameManager } = require('../dist/game/GameManager');
const { getValidIntrigueActions } = require('../dist/ai/scoring');

function next(socket, event = 'game_state', accept = () => true) {
  return new Promise((resolve, reject) => {
    function receive(value) {
      if (!accept(value)) return;
      clearTimeout(timer);
      socket.off(event, receive);
      resolve(value);
    }
    const timer = setTimeout(() => {
      socket.off(event, receive);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 10000);
    socket.on(event, receive);
  });
}

async function table(t, graceMs) {
  const http = createServer();
  const server = initSocketServer(http, graceMs);
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const sockets = [];
  t.after(async () => {
    sockets.forEach(s => s.disconnect());
    await new Promise(resolve => server.close(resolve));
    for (const id of gameManager.rooms.keys()) gameManager.delete(id);
  });
  async function connect() {
    const socket = io(`http://127.0.0.1:${http.address().port}`, {
      forceNew: true, reconnection: false, transports: ['websocket'],
    });
    sockets.push(socket);
    await next(socket, 'connect');
    return socket;
  }
  const host = await connect();
  const guest = await connect();
  const created = next(host);
  host.emit('create_room', {
    displayName: 'Host', password: 'test-room', isPublic: false, objective: 'outer_border',
  });
  const { roomId } = await created;
  const joined = Promise.all([next(host), next(guest)]);
  guest.emit('join_room', { roomId, displayName: 'Guest', password: 'test-room' });
  const views = await joined;
  return { host, guest, roomId, connect, views };
}

test('Two Socket.IO clients finish a full private game, resume their turn and recover a secret vote', async t => {
  const { host, guest, roomId, connect, views } = await table(t);
  const seats = [host, guest];
  const tokens = views.map(v => v.reconnectToken);
  assert.ok(tokens.every(Boolean));
  assert.notEqual(tokens[0], tokens[1]);
  for (const [index, view] of views.entries()) {
    assert.equal(JSON.stringify(view).includes(tokens[1 - index]), false);
  }

  let games = views;
  async function act(index, event, payload) {
    const waiting = Promise.all(seats.map(s => next(s)));
    seats[index].emit(event, { roomId, ...payload });
    games = await waiting;
    assert.deepEqual(games[0].board, games[1].board);
    assert.deepEqual(games[0].turnOrder, games[1].turnOrder);
    assert.equal(games[0].phase, games[1].phase);
    assert.equal(games[0].currentTurnPlayerId, games[1].currentTurnPlayerId);
    assert.equal(games[0].reconnectToken, tokens[0]);
    assert.equal(games[1].reconnectToken, tokens[1]);
  }

  async function resume(index) {
    const other = seats[1 - index];
    const oldId = seats[index].id;
    const oldHouse = games[index].myHouse;
    const lost = next(other);
    seats[index].disconnect();
    assert.equal((await lost).players.find(p => p.id === oldId).isConnected, false);
    seats[index] = await connect();
    const failed = next(seats[index], 'error');
    seats[index].emit('join_room', { roomId, reconnectToken: 'expired', displayName: 'Guest' });
    assert.equal((await failed).code, 'RECONNECT_FAILED');
    await act(index, 'join_room', { reconnectToken: tokens[index], displayName: 'Guest' });
    assert.equal(games[index].myHouse, oldHouse);
    assert.notEqual(games[index].myId, oldId);
    assert.equal(games[index].players.length, 2);
    assert.ok(!games[index].turnOrder.includes(oldId));
    assert.ok(games[index].turnOrder.includes(seats[index].id));
  }

  const denied = next(guest, 'error');
  guest.emit('start_game', { roomId });
  assert.equal((await denied).code, 'NOT_HOST');
  await act(0, 'start_game');
  assert.notEqual(games[0].myHouse, games[1].myHouse);
  const indexOfTurn = () => seats.findIndex(s => s.id === games[0].currentTurnPlayerId);
  for (let n = 0; n < 36; n++) {
    const current = indexOfTurn();
    if (n === 4) {
      await resume(current);
      assert.equal(current, indexOfTurn());
    }
    const [boardRow, boardCol] = getLegalPlacementCells(games[0].board)[0];
    const pileIndex = games[0].visibleTiles.findIndex(Boolean);
    await act(current, 'play_expansion', { boardRow, boardCol, pileIndex });
    assert.equal(games[0].board.flat().filter(Boolean).length, n + 1);
  }
  assert.equal(games[0].phase, 'INTRIGUE');
  const coronation = next(seats[0], 'coronation_result');
  for (let n = 0; n < 6; n++) {
    const action = getValidIntrigueActions(games[0].board)[0];
    await act(indexOfTurn(), 'play_intrigue', { action });
  }
  assert.equal((await coronation).rulingPlayerId, null);
  assert.equal(games[0].phase, 'ASSASSINATION');
  for (const game of games) {
    assert.equal(game.coronationResult.rulingPlayerId, null);
    assert.equal(game.regentPlayerId, null);
    assert.equal(game.assassinationResult, null);
    assert.ok(game.players.every(p => !p.house));
  }

  await act(0, 'vote_assassination', { targetPlayerId: seats[1].id });
  assert.ok(!games[1].hasVoted);
  await resume(0);
  assert.ok(games[0].hasVoted);
  await resume(1);
  const results = Promise.all(seats.map(s => next(s, 'game_finished')));
  await act(1, 'vote_assassination', { targetPlayerId: seats[0].id });
  assert.equal(games[0].phase, 'FINISHED');
  assert.deepEqual(games[0].assassinationResult.votes, [
    { voterId: seats[0].id, targetPlayerId: seats[1].id },
    { voterId: seats[1].id, targetPlayerId: seats[0].id },
  ]);
  const final = await results;
  for (let i = 0; i < seats.length; ++i) {
    assert.deepEqual(final[i].finalState, games[i]);
    assert.ok(!JSON.stringify(final[i]).includes(tokens[1 - i]));
    assert.ok(games[i].players.every(p => !!p.house));
  }
});

test('A disconnected seat is automated after grace, then returns to human control', async t => {
  const { host, guest, roomId, connect, views } = await table(t, 50);
  const started = Promise.all([next(host), next(guest)]);
  host.emit('start_game', { roomId });
  const [game] = await started;
  const i = game.currentTurnPlayerId === host.id ? 0 : 1;
  const [active, observer] = i === 0 ? [host, guest] : [guest, host];

  const automated = next(observer, 'game_state', v => v.players[i].isAutoPlaying);
  const played = next(observer, 'game_state', v => v.currentTurnPlayerId === observer.id);
  active.disconnect();
  assert.equal((await automated).players[i].isConnected, false);
  assert.equal((await played).board.flat().filter(Boolean).length, 1);
  const returning = await connect();
  const resumed = next(returning);
  returning.emit('join_room', { roomId, displayName: 'Guest', reconnectToken: views[i].reconnectToken });
  const view = await resumed;
  assert.equal(view.players[i].id, returning.id);
  assert.equal(view.players[i].isAutoPlaying, false);
  assert.equal(view.players[i].isBot, false);
});

test('Explicit exit transfers lobby host and allows immediate reuse of the connection', async t => {
  const { host, guest, roomId } = await table(t);
  const handoff = next(guest);
  host.emit('leave_room', { roomId });
  const remaining = await handoff;
  assert.equal(remaining.isHost, true);
  assert.equal(remaining.players.length, 1);
  const created = next(host);
  host.emit('create_room', { displayName: 'Other', isPublic: false });
  const newRoom = await created;
  assert.notEqual(newRoom.roomId, roomId);

  const solo = next(host);
  host.emit('add_bot', { roomId: newRoom.roomId });
  assert.equal((await solo).players.length, 2);
  host.emit('leave_room', { roomId: newRoom.roomId });
  const listed = next(host, 'room_list');
  host.emit('list_rooms');
  await listed;
  assert.equal(gameManager.get(newRoom.roomId), undefined);
});

test('When the last voter is a bot the room still gets personal results, then expires', async t => {
  const { host, guest, roomId } = await table(t);
  const added = Promise.all([next(host), next(guest)]);
  host.emit('add_bot', { roomId });
  await added;

  // Start at the final ballot to exercise the real delayed bot scheduler
  // without having to wait for another 36 turns in this focused test.
  const game = gameManager.get(roomId);
  game.startGame();
  const bot = game.state.players.find(p => p.isBot);
  game.state.phase = 'ASSASSINATION';
  game.state.currentTurnPlayerId = null;
  game.state.regentPlayerId = bot.id;
  game.state.coronationResult = {
    rulingHouse: bot.house, rulingPlayerId: bot.id,
    scores: { A: 2, B: 2, C: 2, D: 2, E: 2, F: 2 },
  };

  const received = Promise.all([next(host, 'game_finished'), next(guest, 'game_finished')]);
  host.emit('vote_assassination', { roomId, targetPlayerId: bot.id });
  guest.emit('vote_assassination', { roomId, targetPlayerId: bot.id });
  const [a, b] = await received;
  assert.equal(a.finalState.myId, host.id);
  assert.equal(b.finalState.myId, guest.id);
  assert.equal(a.finalState.phase, 'FINISHED');
  assert.equal(a.finalState.assassinationResult.votes.length, 3);
  assert.equal(a.finalState.assassinationResult.regentSurvived, false);
  assert.notEqual(a.finalState.reconnectToken, b.finalState.reconnectToken);

  gameManager.scheduleCleanup(roomId, 1);
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(gameManager.get(roomId), undefined);
  const recreated = next(host);
  host.emit('create_room', { roomId, displayName: 'New host', isPublic: false });
  assert.equal((await recreated).players.length, 1);
});
