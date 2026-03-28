import React, { useState } from 'react';
import { HouseId, HOUSE_ASSET_NAMES, HOUSE_NAMES } from '@regicida/shared';
import '../../styles/hud.css';

export function IdentityCard({ house }: { house: HouseId }) {
  const [revealed, setRevealed] = useState(false);

  const houseName  = HOUSE_NAMES[house]       ?? `Casa ${house}`;
  const assetName  = HOUSE_ASSET_NAMES[house] ?? house.toLowerCase();
  const crestSrc   = `/assets/houses/${assetName}_house.png`;
  const frontSrc   = '/assets/tiles/front_tile.png';

  return (
    <div
      className={`identity-card${revealed ? ' revealed' : ''}`}
      onClick={() => setRevealed(r => !r)}
      title={revealed ? 'Clique para ocultar' : 'Clique para revelar sua casa'}
    >
      <span className="identity-label">Sua Casa</span>

      {revealed ? (
        <div className="identity-tile-wrap" style={{ '--house-color': `var(--house-${house.toLowerCase()})` } as React.CSSProperties}>
          <img className="identity-tile-bg"    src={frontSrc}  alt="" draggable={false} />
          <img className="identity-tile-crest" src={crestSrc} alt={houseName} draggable={false} />
          <span className="identity-house-name">{houseName}</span>
        </div>
      ) : (
        <div className="identity-tile-wrap identity-tile-hidden">
          <img className="identity-tile-bg" src="/assets/tiles/back_tile.png" alt="" draggable={false} />
          <span className="identity-hidden">Clique para revelar</span>
        </div>
      )}
    </div>
  );
}
