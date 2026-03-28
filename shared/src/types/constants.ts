export const BOARD_SIZE = 6;
export const HOUSES = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const MAX_PLAYERS = 6;
export const TILES_PER_HOUSE = 6;
export const TOTAL_TILES = 36;
export const PILE_COUNT = 3;
export const INTRIGUE_ACTIONS_PER_TURN = 3;

/** Maps house ID → asset name used in /public/assets/houses/{name}_house.png */
export const HOUSE_ASSET_NAMES: Record<string, string> = {
  A: 'avondale',
  B: 'bearh',
  C: 'drave',
  D: 'gantis',
  E: 'halvern',
  F: 'naghar',
};

/** Maps house ID → proper display name */
export const HOUSE_NAMES: Record<string, string> = {
  A: 'Avondale',
  B: 'Bearh',
  C: 'Drave',
  D: 'Gantis',
  E: 'Halvern',
  F: 'Naghar',
};
