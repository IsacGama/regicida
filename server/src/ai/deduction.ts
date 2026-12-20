import { AIPersonality, HouseId, HOUSES } from '@regicida/shared';

// Keys are the seats themselves, which survive socket changes but can be
// garbage-collected with their room. Only observable moves contribute clues.
type Seat = { id: string };
type Scores = Record<HouseId, number>;
const clues = new WeakMap<Seat, Partial<Scores>>();

function add(seat: Seat, house: HouseId, weight: number) {
  const tally = clues.get(seat) ?? {};
  tally[house] = (tally[house] ?? 0) + weight;
  clues.set(seat, tally);
}

export function noteChoice(seat: Seat, house: HouseId) {
  add(seat, house, 1);
}

export function noteSwap(seat: Seat, before: Scores, after: Scores) {
  for (const house of HOUSES) {
    add(seat, house, 2 * (after[house] - before[house]));
  }
}

const noise: Record<AIPersonality, number> = {
  maestro: 0.7, calculista: 1, agressor: 1.6, traiceiro: 3.5, novato: 7,
};

// No access to votes, actual regent id, opponents' houses or stack contents.
export function chooseVoteTarget(
  opponents: Seat[], rulingHouse: HouseId, myHouse: HouseId, personality: AIPersonality
): string {
  const targets = opponents.map(seat => {
    const tally = clues.get(seat) ?? {};
    const bestClue = Math.max(0, ...Object.values(tally));
    const voteWeight = (tally[rulingHouse] ?? 0) - bestClue * 0.5;
    return { id: seat.id, weight: myHouse === rulingHouse ? 0 : voteWeight };
  });
  const neutralCount = HOUSES.length - 1 - opponents.length;
  if (neutralCount > 0) {
    targets.push({ id: 'neutral', weight: neutralCount * 0.35 });
  }
  // Stronger players weigh evidence more; ties are random.
  for (const target of targets) target.weight += Math.random() * noise[personality];
  return targets.sort((a, b) => b.weight - a.weight)[0].id;
}
