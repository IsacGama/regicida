const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  HOUSES, AI_PERSONALITIES, getOccupiedBounds, getLegalPlacementCells, createEmptyBoard,
} = require('@regicida/shared');
const { GameInstance } = require('../dist/game/GameInstance');
const { playAutomatedAction } = require('../dist/ai/AIManager');
const { computeScores } = require('../dist/game/phases/coronation');
const { projectState } = require('../dist/socket/emitters');

const objectives = ['center_control', 'outer_border', 'largest_group', 'most_dispersion'];
for (const objective of objectives) {
  for (let size = 2; size <= 6; ++size) {
    test(`Complete game with ${size} seats, ${objective}`, () => {
      const game = new GameInstance('TABLE', { objective });
      for (let i = 0; i < size; ++i) {
        const bot = game.addBot();
        bot.botPersonality = AI_PERSONALITIES[i % AI_PERSONALITIES.length];
      }
      const { state } = game;
      assert.equal(game.startGame(), null);
      assert.equal(state.objective, objective);
      assert.equal(new Set(state.players.map(p => p.house)).size, size);
      assert.deepEqual(state.piles.map(p => p.faceDownTiles.length), [11, 11, 11]);
      assert.equal(new Set(state.successionLine.map(e => e.house)).size, 6);
      for (let count = 0; count < 36; ++count) {
        assert.equal(state.phase, 'EXPANSION');
        const visible = state.piles.filter(p => p.visibleTile).map(p => p.visibleTile.id);
        const legal = getLegalPlacementCells(state.board);
        const player = game.getPlayer(state.currentTurnPlayerId);
        assert.equal(playAutomatedAction(game, player), null);
        assert.equal(state.board.flat().filter(Boolean).length, count + 1);
        assert.equal(legal.filter(([r,c]) => visible.includes(state.board[r][c]?.id)).length, 1);
      }
      assert.equal(new Set(state.board.flat().filter(Boolean).map(t => t.id)).size, 36);
      const { minRow, maxRow, minCol, maxCol } = getOccupiedBounds(state.board);
      assert.equal(maxRow - minRow, 5);
      assert.equal(maxCol - minCol, 5);
      assert.ok(state.piles.every(p => !p.visibleTile && !p.faceDownTiles.length));

      for (let count = 0; count < size * 3; ++count) {
        assert.equal(state.phase, 'INTRIGUE');
        assert.equal(state.intrigueRound, Math.floor(count / size) + 1);
        const player = game.getPlayer(state.currentTurnPlayerId);
        const before = state.board.flat().map(t => t?.id);
        assert.equal(playAutomatedAction(game, player), null);
        const after = state.board.flat();
        const moved = after.filter((t, idx) => t?.id !== before[idx]);
        assert.equal(moved.length, 2);
        assert.equal(moved.filter(t => t.darkSideUsed).length, 1);
        assert.equal(after.filter(t => t?.face === 'dark').length, count + 1);
      }

      assert.equal(state.phase, 'ASSASSINATION');
      assert.ok(state.coronationResult.rulingHouse);
      assert.equal(state.currentTurnPlayerId, null);
      for (const player of state.players) {
        const view = projectState(game, player);
        assert.equal(view.coronationResult.rulingPlayerId, null);
        assert.equal(view.regentPlayerId, null);
        assert.equal(view.assassinationResult, null);
        assert.ok(view.players.every(p => !p.house));
        assert.equal(playAutomatedAction(game, player), null);
      }
      assert.equal(state.phase, 'FINISHED');
      assert.equal(state.assassinationResult.votes.length, size);
      assert.ok(state.assassinationResult.votes.every(v => v.voterId !== v.targetPlayerId));
      if (size === 6) assert.ok(state.votes.every(v => v.targetPlayerId !== 'neutral'));
      assert.ok(projectState(game, state.players[0]).players.every(p => p.house));
    });
  }
}

test('Objectives use the final bounds and face, even at the edge of the virtual grid', () => {
  const board = createEmptyBoard();
  // Six contiguous rows, one per house; only the second row contains a dark tile.
  HOUSES.forEach((house, r) => {
    for (let c = 0; c < 6; c++) {
      board[r + 5][c] = { house, face: r === 1 && c === 2 ? 'dark' : 'light' };
    }
  });
  assert.deepEqual(Object.values(computeScores(board, 'center_control', false)), [0,4,4,4,4,0]);
  assert.deepEqual(Object.values(computeScores(board, 'outer_border', false)), [6,2,2,2,2,6]);
  assert.equal(computeScores(board, 'center_control', true).B, 3);
  assert.equal(computeScores(board, 'largest_group', false).B, 6);
  assert.equal(computeScores(board, 'largest_group', true).B, 3);
  assert.equal(computeScores(board, 'most_dispersion', false).B, 1);
  assert.equal(computeScores(board, 'most_dispersion', true).B, 2);
});

function atVote(regentPlayerId, count) {
  const game = new GameInstance('VOTES');
  HOUSES.slice(0, count).forEach(house => { game.addPlayer(house, house).house = house; });
  const { state } = game;
  state.phase = 'ASSASSINATION';
  state.regentPlayerId = regentPlayerId;
  state.coronationResult = {
    rulingHouse: regentPlayerId ?? 'F', rulingPlayerId: regentPlayerId,
    scores: { A: 4, B: 3, C: 3, D: 1, E: 1, F: 6 },
  };
  return game;
}

test('A neutral regent can be assassinated. Highest-scoring correct guess wins', () => {
  const game = atVote(null, 4);
  assert.equal(game.voteAssassination('A', { targetPlayerId: 'A' }), 'INVALID_TARGET');
  assert.equal(game.voteAssassination('A', { targetPlayerId: 'neutral' }), null);
  assert.equal(game.voteAssassination('A', { targetPlayerId: 'B' }), 'ALREADY_VOTED');
  assert.equal(game.voteAssassination('B', { targetPlayerId: 'neutral' }), null);
  assert.equal(game.voteAssassination('C', { targetPlayerId: 'D' }), null);
  assert.equal(game.voteAssassination('D', { targetPlayerId: 'C' }), null);
  const result = game.state.assassinationResult;
  assert.equal(result.regentSurvived, false);
  assert.deepEqual(result.winnerIds, ['A']);
  assert.deepEqual(result.eliminatedPlayerIds, []);
});

test('Four players require two votes and a six-seat game has no neutral target', () => {
  const game = atVote('A', 4);
  for (const [voter, targetPlayerId] of [['A','B'], ['B','A'], ['C','D'], ['D','B']]) {
    assert.equal(game.voteAssassination(voter, { targetPlayerId }), null);
  }
  assert.equal(game.state.assassinationResult.regentSurvived, true);
  assert.deepEqual(game.state.assassinationResult.winnerIds, ['A']);
  assert.equal(atVote('A', 6).voteAssassination('B', { targetPlayerId: 'neutral' }), 'INVALID_TARGET');
});

test('A returned regent retains votes as voter and target, including the final results', () => {
  const game = atVote('A', 3);
  const token = game.getPlayer('A').reconnectToken;
  game.voteAssassination('A', { targetPlayerId: 'B' });
  game.voteAssassination('B', { targetPlayerId: 'A' });
  game.disconnectPlayer('A');
  assert.ok(game.reconnectPlayer('new', token));
  assert.equal(game.state.regentPlayerId, 'new');
  assert.equal(game.state.coronationResult.rulingPlayerId, 'new');
  assert.equal(game.voteAssassination('new', { targetPlayerId: 'B' }), 'ALREADY_VOTED');
  game.voteAssassination('C', { targetPlayerId: 'new' });
  assert.deepEqual(game.state.assassinationResult.winnerIds, ['B', 'C']);
  assert.ok(game.reconnectPlayer('final', token));
  assert.equal(game.state.assassinationResult.votes[0].voterId, 'final');
  assert.equal(game.state.assassinationResult.votes[1].targetPlayerId, 'final');
  assert.ok(game.state.assassinationResult.eliminatedPlayerIds.includes('final'));
});
