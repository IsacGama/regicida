import React from 'react';
import { ClientGameState, HouseId, HOUSES } from '@regicida/shared';
import '../../styles/phases.css';

const OBJECTIVE_LABELS: Record<string, string> = {
  center_control: 'Controle do Centro',
  outer_border: 'Controle da Borda',
  largest_group: 'Maior Grupo Conectado',
  most_dispersion: 'Maior Dispersão',
};

export function CoronationView({ gameState }: { gameState: ClientGameState }) {
  const result = gameState.coronationResult;

  if (!result) {
    return (
      <div className="phase-panel coronation-panel">
        <h2 className="phase-title">Coroação</h2>
        <p className="phase-desc">Calculando pontuações...</p>
      </div>
    );
  }

  const sortedHouses = ([...HOUSES] as HouseId[]).sort(
    (a, b) => (result.scores[b] ?? 0) - (result.scores[a] ?? 0)
  );

  return (
    <div className="phase-panel coronation-panel">
      <h2 className="phase-title">Coroação</h2>
      <p className="phase-desc">
        Objetivo: <strong>{OBJECTIVE_LABELS[result.objective] ?? result.objective}</strong>
      </p>

      <div className="ruling-house-banner">
        <span className="crown-icon">♛</span>
        <span className={`ruling-house house-${result.rulingHouse.toLowerCase()}`}>
          Casa {result.rulingHouse} é a Casa Regente!
        </span>
      </div>

      <table className="score-table">
        <thead>
          <tr>
            <th>Casa</th>
            <th>Pontos</th>
            <th>Apenas claro</th>
          </tr>
        </thead>
        <tbody>
          {sortedHouses.map(house => (
            <tr
              key={house}
              className={`score-row house-row-${house.toLowerCase()} ${
                house === result.rulingHouse ? 'winner-row' : ''
              }`}
            >
              <td>
                <span className={`house-badge house-${house.toLowerCase()}`}>{house}</span>
              </td>
              <td>{result.scores[house] ?? 0}</td>
              <td>{result.lightOnlyScores[house] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="phase-hint">
        A fase de Assassinato começa em seguida. Vote com sabedoria.
      </p>
    </div>
  );
}
