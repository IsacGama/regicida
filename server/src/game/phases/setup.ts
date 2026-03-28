import { v4 as uuidv4 } from 'uuid';
import {
  AllyTile,
  HouseId,
  HOUSES,
  TILES_PER_HOUSE,
  PILE_COUNT,
} from '@regicida/shared';
import { ServerGameState, Pile } from '@regicida/shared';
import { buildSuccessionLine } from '../succession';
import { createEmptyBoard } from '../board';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickObjective(): ServerGameState['objective'] {
  const objectives: ServerGameState['objective'][] = [
    'center_control',
    'outer_border',
    'largest_group',
    'most_dispersion',
  ];
  return objectives[Math.floor(Math.random() * objectives.length)];
}

export function runSetup(state: ServerGameState, useRandomObjective = true): void {
  const activePlayers = state.players.filter(p => !p.isNeutral);
  const playerCount = activePlayers.length;

  // Assign identities
  const availableHouses = shuffle([...HOUSES] as HouseId[]);
  activePlayers.forEach((player, i) => {
    player.house = availableHouses[i];
  });

  // Neutral houses: any house not assigned to a real player
  const assignedHouses = new Set(activePlayers.map(p => p.house));
  const allHousesInPlay = [...HOUSES] as HouseId[];
  // We use all 6 houses' tiles regardless; neutrals just have no player

  // Build succession line using only player-assigned houses + neutral ones up to 6
  state.successionLine = buildSuccessionLine(allHousesInPlay);

  // Assign reconnect tokens
  activePlayers.forEach(p => {
    if (!p.reconnectToken) p.reconnectToken = uuidv4();
  });

  // Create and shuffle all 36 tiles
  const allTiles: AllyTile[] = [];
  for (const house of allHousesInPlay) {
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
