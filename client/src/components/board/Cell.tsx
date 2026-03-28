import React from 'react';
import { AllyTile } from '@regicida/shared';
import { AllyTileView, TileAnimType } from './AllyTileView';
import '../../styles/board.css';

export type CellAnimData =
  | 'entering'
  | 'flipping'
  | { dx: number; dy: number; flipToo: boolean };

interface CellProps {
  tile: AllyTile | null;
  row: number;
  col: number;
  isHighlighted: boolean;
  isSelected: boolean;
  onClick: () => void;
  interactive: boolean;
  animData?: CellAnimData;
}

export function Cell({ tile, isHighlighted, isSelected, onClick, interactive, animData }: CellProps) {
  // Derive tile animation type from cell animation data
  let animType: TileAnimType | undefined;
  let swapOffset: { x: number; y: number } | undefined;

  if (animData === 'entering') {
    animType = 'entering';
  } else if (animData === 'flipping') {
    animType = 'flipping';
  } else if (typeof animData === 'object') {
    animType = animData.flipToo ? 'swapping-flipping' : 'swapping';
    swapOffset = { x: animData.dx, y: animData.dy };
  }

  const isSwapping = typeof animData === 'object';

  const classes = [
    'board-cell',
    tile ? 'has-tile' : 'empty',
    isHighlighted ? 'highlighted' : '',
    isSelected ? 'selected' : '',
    interactive ? 'interactive' : '',
    isSwapping ? 'cell-swapping' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} onClick={onClick}>
      {tile ? (
        <AllyTileView tile={tile} animType={animType} swapOffset={swapOffset} />
      ) : null}
    </div>
  );
}
