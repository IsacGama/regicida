import {
  AllyTile,
  Objective,
  HOUSES,
  TILES_PER_HOUSE,
  PILE_COUNT,
} from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import { shuffle } from '../shuffle';
import { buildSuccessionLine } from '../succession';
import { createEmptyBoard } from '../board';

const objectives: Objective[] = ['center_control', 'outer_border', 'largest_group', 'most_dispersion'];

export function isObjective(value: unknown): value is Objective {
  return objectives.some(objective => value === objective);
}

export function pickObjective(): Objective {
  return objectives[Math.floor(Math.random() * objectives.length)];
}

export function runSetup(state: ServerGameState, useRandomObjective = true): void {
  const activePlayers = state.players.filter(p => !p.isNeutral);

  const availableHouses = shuffle([...HOUSES]);
  activePlayers.forEach((player, i) => {
    player.house = availableHouses[i];
  });

  // Unassigned houses are neutral, but still score and take part in succession.
  state.successionLine = buildSuccessionLine([...HOUSES]);

  // Create and shuffle all 36 tiles
  const allTiles: AllyTile[] = [];
  for (const house of HOUSES) {
    for (let i = 1; i <= TILES_PER_HOUSE; i++) {
      allTiles.push({
        id: `${house}-${i}`,
        house,
        face: 'light',
        darkSideUsed: false,
      });
    }
  }
  const shuffledTiles = shuffle(allTiles);

  // Split into 3 equal piles of 12
  const pileSize = shuffledTiles.length / PILE_COUNT;
  state.piles = [];
  for (let i = 0; i < PILE_COUNT; i++) {
    const tiles = shuffledTiles.slice(i * pileSize, (i + 1) * pileSize);
    const visible = tiles.pop()!; // reveal top tile
    state.piles.push({
      id: i as 0 | 1 | 2,
      faceDownTiles: tiles,
      visibleTile: visible,
    });
  }

  // Pick objective (only randomise if host didn't pre-select one)
  if (useRandomObjective) {
    state.objective = pickObjective();
  }

  // Reset board
  state.board = createEmptyBoard();

  // Turn order: shuffle player ids for expansion
  state.turnOrder = shuffle(activePlayers.map(p => p.id));
  state.turnIndex = 0;
  state.currentTurnPlayerId = state.turnOrder[0];

  // Reset per-player action counts
  activePlayers.forEach(p => {
    p.actionsRemaining = 0;
  });
}
