export const BOARD_SIZE = 6;
// The board has no fixed frame: tiles form it dynamically, constrained to a
// BOARD_SIZE×BOARD_SIZE bounding box. Positions live on a virtual grid big
// enough to fit any 6×6 window around the first tile, which is anchored at
// the virtual center.
export const VIRTUAL_BOARD_SIZE = BOARD_SIZE * 2 - 1; // 11
export const VIRTUAL_CENTER = BOARD_SIZE - 1; // 5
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

/** AI bot personality identifiers */
export const AI_PERSONALITIES = ['maestro', 'novato', 'traiceiro', 'agressor', 'calculista'] as const;
export type AIPersonality = (typeof AI_PERSONALITIES)[number];

/** Pool of generic thematic names — picked randomly, never reveals personality */
export const BOT_NAME_POOL = [
  'Lorde Thalvyn',
  'Sombra de Erys',
  'Vizir Corath',
  'Arqueiro Kaell',
  'Dama Seraphine',
  'General Mordren',
  'Mestre Aldric',
  'Guardião Voss',
  'Duquesa Elara',
  'Cavaleiro Draven',
  'Oráculo Maelis',
  'Conde Vassar',
  'Sacerdote Nyx',
  'Barão Grimshaw',
  'Princesa Lysara',
  'Cruzado Fenrik',
  'Embaixador Caius',
  'Mercenário Rath',
  'Regente Alarys',
  'Sentinela Brynn',
] as const;
