import React from 'react';
import { HouseId, SuccessionEntry, HOUSE_ASSET_NAMES, HOUSE_NAMES } from '@regicida/shared';
import { CoronationResult } from '@regicida/shared';

interface ScoreTrackProps {
  successionLine: SuccessionEntry[];
  coronationResult: CoronationResult | null;
  phase: string;
}

// Score positions 0-6 around the board.
// Physical layout (from spec):
//   0 = right-bottom   1 = right-top
//   2 = top-center
//   3 = left-top       4 = left-bottom
//   5 = bottom-left    6 = bottom-right
//
// Stack directions (tiles grow AWAY from board):
//   right (0,1)  → row, label first,  tiles extend rightward   (flex-direction: row)
//   top   (2)    → col, label at base, tiles extend upward      (flex-direction: column-reverse)
//   left  (3,4)  → row, tiles extend leftward, label last       (flex-direction: row-reverse)
//   bottom(5,6)  → col, label at top, tiles extend downward     (flex-direction: column)

type SlotDef = {
  pos: number;
  style: React.CSSProperties;
  flexDir: 'row' | 'row-reverse' | 'column' | 'column-reverse';
  // 'row' slots are vertical strips; 'column' slots are horizontal strips
  side: 'right' | 'top' | 'left' | 'bottom';
};

const SLOTS: SlotDef[] = [
  // Right side — positions 0 (lower) and 1 (upper)
  { pos: 0, side: 'right',  flexDir: 'row',
    style: { right: '-66px', bottom: '8%', top: '50%', width: '60px' } },
  { pos: 1, side: 'right',  flexDir: 'row',
    style: { right: '-66px', top:  '8%', bottom: '50%', width: '60px' } },
  // Top — position 2
  { pos: 2, side: 'top',    flexDir: 'column-reverse',
    style: { top: '-66px', left: 0, right: 0, height: '60px', justifyContent: 'center' } },
  // Left side — positions 3 (upper) and 4 (lower)
  { pos: 3, side: 'left',   flexDir: 'row-reverse',
    style: { left: '-66px', top:  '8%', bottom: '50%', width: '60px' } },
  { pos: 4, side: 'left',   flexDir: 'row-reverse',
    style: { left: '-66px', bottom: '8%', top: '50%', width: '60px' } },
  // Bottom — positions 5 (left half) and 6 (right half)
  { pos: 5, side: 'bottom', flexDir: 'column',
    style: { bottom: '-66px', left: 0, right: '50%', height: '60px', justifyContent: 'center' } },
  { pos: 6, side: 'bottom', flexDir: 'column',
    style: { bottom: '-66px', right: 0, left: '50%', height: '60px', justifyContent: 'center' } },
];

function MiniTile({ house, rank }: { house: HouseId; rank?: number }) {
  const assetName = HOUSE_ASSET_NAMES[house] ?? house.toLowerCase();
  const fullName  = HOUSE_NAMES[house] ?? house;
  return (
    <div
      className="st-tile"
      title={`${fullName}${rank !== undefined ? ` · ${rank}ª ordem de sucessão` : ''}`}
    >
      <img className="st-tile-bg"    src="/assets/tiles/front_tile.png" alt="" draggable={false} />
      <img className="st-tile-crest" src={`/assets/houses/${assetName}_house.png`} alt={fullName} draggable={false} />
    </div>
  );
}

export function ScoreTrack({ successionLine, coronationResult }: ScoreTrackProps) {
  const slotHouses = new Map<number, { house: HouseId; rank: number }[]>();
  for (let i = 0; i <= 6; i++) slotHouses.set(i, []);

  const sorted = [...successionLine].sort((a, b) => a.rank - b.rank);

  if (coronationResult) {
    sorted.forEach(({ house, rank }) => {
      const score = Math.min(6, Math.max(0, coronationResult.scores[house] ?? 0));
      slotHouses.get(score)!.push({ house, rank });
    });
  } else {
    // All houses queue at pos 0 before game starts scoring
    sorted.forEach(({ house, rank }) => {
      slotHouses.get(0)!.push({ house, rank });
    });
  }

  return (
    <>
      {SLOTS.map(({ pos, style, flexDir, side }) => {
        const houses = slotHouses.get(pos) ?? [];
        const isVert = side === 'right' || side === 'left';

        return (
          <div
            key={pos}
            className={`st-slot st-side-${side}`}
            style={{ ...style, flexDirection: flexDir }}
            aria-label={`Posição ${pos}`}
          >
            {/* Label nearest the board (first in row/col for row/column, last for row-reverse/column-reverse) */}
            <span className="st-pos-label">{pos}</span>

            {houses.length > 0 && (
              <div
                className={`st-stack`}
                style={{
                  flexDirection: isVert ? 'column' : 'row',
                  alignItems: 'center',
                  gap: '3px',
                  display: 'flex',
                }}
              >
                {houses.map(({ house, rank }, i) => (
                  <div
                    key={house}
                    className="st-tile-wrap"
                    style={{ '--stack-i': i } as React.CSSProperties}
                  >
                    <MiniTile house={house} rank={rank} />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
