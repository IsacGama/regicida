import React from 'react';
import { AllyTile, HOUSE_ASSET_NAMES } from '@regicida/shared';
import '../../styles/tiles.css';

export type TileAnimType = 'entering' | 'flipping' | 'swapping' | 'swapping-flipping';

interface AllyTileProps {
  tile: AllyTile;
  small?: boolean;
  animType?: TileAnimType;
  swapOffset?: { x: number; y: number };
}

export function AllyTileView({ tile, small = false, animType, swapOffset }: AllyTileProps) {
  const animClasses: string[] = [];

  if (animType === 'entering') {
    animClasses.push('tile-entering');
  } else if (animType === 'flipping') {
    animClasses.push('tile-flipping');
  } else if (animType === 'swapping') {
    animClasses.push('tile-swapping');
  } else if (animType === 'swapping-flipping') {
    animClasses.push('tile-swapping', 'tile-flip-delayed');
  }

  const isDark = tile.face === 'dark';
  const houseName = HOUSE_ASSET_NAMES[tile.house] ?? tile.house.toLowerCase();

  const classes = [
    'ally-tile',
    `house-${tile.house.toLowerCase()}`,
    isDark ? 'dark' : 'light',
    small ? 'small' : '',
    ...animClasses,
  ]
    .filter(Boolean)
    .join(' ');

  // CSS custom properties drive the swap cross-slide distance
  const style =
    (animType === 'swapping' || animType === 'swapping-flipping') && swapOffset
      ? ({ '--sw-x': swapOffset.x, '--sw-y': swapOffset.y } as React.CSSProperties)
      : undefined;

  const tileImg = isDark
    ? '/assets/tiles/back_tile.png'
    : '/assets/tiles/front_tile.png';

  const crestImg = `/assets/houses/${houseName}_house.png`;

  return (
    <div className={classes} style={style}>
      <div className="tile-face">
        <img className="tile-bg-img" src={tileImg} alt="" draggable={false} />
        {!isDark && (
          <img className="tile-crest-img" src={crestImg} alt={houseName} draggable={false} />
        )}
      </div>
    </div>
  );
}
