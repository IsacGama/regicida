import React from 'react';
import { Objective } from '@regicida/shared';
import '../../styles/hud.css';

const OBJECTIVE_INFO: Record<
  Objective,
  { label: string; description: string }
> = {
  center_control: {
    label: 'Controle do Centro',
    description: 'Mais fichas no centro do tabuleiro (4×4 interno, sem bordas)',
  },
  outer_border: {
    label: 'Controle da Borda',
    description: 'Mais fichas nas bordas do tabuleiro (20 células)',
  },
  largest_group: {
    label: 'Maior Grupo',
    description: 'Maior grupo de fichas ortogonalmente conectadas',
  },
  most_dispersion: {
    label: 'Maior Dispersão',
    description: 'Mais grupos separados no tabuleiro (3 isoladas + 1 grupo = 4 pts)',
  },
};

export function ObjectiveCard({ objective }: { objective: Objective }) {
  const info = OBJECTIVE_INFO[objective];
  return (
    <div className="objective-card">
      <span className="objective-label">{info.label}</span>
      <span className="objective-desc">{info.description}</span>
    </div>
  );
}
