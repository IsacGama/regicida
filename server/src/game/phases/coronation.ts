import { Board, HouseId, HOUSES, BOARD_SIZE, Objective } from '@regicida/shared';
import { ServerGameState, CoronationResult } from '@regicida/shared';
import { findConnectedGroups, countGroupsPerHouse, getCell } from '../board';
import { getSuccessionRank } from '../succession';

type Scores = Record<HouseId, number>;

function emptyScores(): Scores {
  return Object.fromEntries(HOUSES.map(h => [h, 0])) as Scores;
}

function scoreCenterControl(board: Board, lightOnly: boolean): Scores {
  const scores = emptyScores();
  // Inner 4x4 (excludes the outer border): rows 1-4, cols 1-4
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 4; c++) {
      const tile = getCell(board, r, c);
      if (!tile) continue;
      if (lightOnly && tile.face !== 'light') continue;
      scores[tile.house]++;
    }
  }
  return scores;
}

function scoreOuterBorder(board: Board, lightOnly: boolean): Scores {
  const scores = emptyScores();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (r !== 0 && r !== BOARD_SIZE - 1 && c !== 0 && c !== BOARD_SIZE - 1) continue;
      const tile = getCell(board, r, c);
      if (!tile) continue;
      if (lightOnly && tile.face !== 'light') continue;
      scores[tile.house]++;
    }
  }
  return scores;
}

function scoreLargestGroup(board: Board, lightOnly: boolean): Scores {
  const scores = emptyScores();
  if (lightOnly) {
    // Build a filtered board where dark tiles are treated as null
    const filteredBoard: Board = board.map(row =>
      row.map(cell => (cell && cell.face === 'light' ? cell : null))
    );
    const groups = findConnectedGroups(filteredBoard);
    groups.forEach((size, house) => { scores[house] = size; });
  } else {
    const groups = findConnectedGroups(board);
    groups.forEach((size, house) => { scores[house] = size; });
  }
  return scores;
}

function scoreMostDispersion(board: Board, lightOnly: boolean): Scores {
  const scores = emptyScores();
  // Score = number of distinct connected components (groups) per house.
  // A group of 3 touching tiles counts as 1; 3 isolated tiles count as 3.
  // Example: 3 isolated + 1 group of 3 = 4 points.
  const filteredBoard: Board = lightOnly
    ? board.map(row => row.map(cell => (cell && cell.face === 'light' ? cell : null)))
    : board;
  const groups = countGroupsPerHouse(filteredBoard);
  groups.forEach((count, house) => { scores[house] = count; });
  return scores;
}

function computeScores(board: Board, objective: Objective, lightOnly: boolean): Scores {
  switch (objective) {
    case 'center_control': return scoreCenterControl(board, lightOnly);
    case 'outer_border': return scoreOuterBorder(board, lightOnly);
    case 'largest_group': return scoreLargestGroup(board, lightOnly);
    case 'most_dispersion': return scoreMostDispersion(board, lightOnly);
  }
}

export function runCoronation(state: ServerGameState): CoronationResult {
  const scores = computeScores(state.board, state.objective, false);
  const lightOnlyScores = computeScores(state.board, state.objective, true);

  // All 6 houses compete, including neutral ones
  const activeHouses = [...HOUSES]; // use all houses

  // Sort houses by: 1) total score desc, 2) light-only score desc, 3) succession rank asc
  const sorted = activeHouses.sort((a, b) => {
    if (scores[b] !== scores[a]) return scores[b] - scores[a];
    if (lightOnlyScores[b] !== lightOnlyScores[a]) return lightOnlyScores[b] - lightOnlyScores[a];
    return getSuccessionRank(state.successionLine, a) - getSuccessionRank(state.successionLine, b);
  });

  const rulingHouse = sorted[0];
  // the ruling house might not belong to any player (neutral win)
  const rulingPlayer = state.players.find(p => p.house === rulingHouse);

  const result: CoronationResult = {
    scores: scores as Record<HouseId, number>,
    lightOnlyScores: lightOnlyScores as Record<HouseId, number>,
    rulingHouse,
    rulingPlayerId: rulingPlayer ? rulingPlayer.id : null,
    objective: state.objective,
  };

  state.coronationResult = result;
  state.regentPlayerId = rulingPlayer ? rulingPlayer.id : null;
  state.phase = 'ASSASSINATION';

  return result;
}
