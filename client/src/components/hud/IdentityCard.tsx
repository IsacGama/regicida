import React, { useState } from 'react';
import { HouseId } from '@regicida/shared';
import '../../styles/hud.css';

export function IdentityCard({ house }: { house: HouseId }) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="identity-card" onClick={() => setRevealed(r => !r)}>
      <span className="identity-label">Sua Casa</span>
      {revealed ? (
        <span className={`identity-house house-${house.toLowerCase()}`}>
          Casa {house}
        </span>
      ) : (
        <span className="identity-hidden">Clique para revelar</span>
      )}
    </div>
  );
}
