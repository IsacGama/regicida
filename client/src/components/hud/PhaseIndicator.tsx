import React from 'react';
import { GamePhase } from '@regicida/shared';
import '../../styles/hud.css';

const PHASES: { key: GamePhase; label: string }[] = [
  { key: 'SETUP', label: 'Setup' },
  { key: 'EXPANSION', label: 'Expansão' },
  { key: 'INTRIGUE', label: 'Intriga' },
  { key: 'CORONATION', label: 'Coroação' },
  { key: 'ASSASSINATION', label: 'Assassinato' },
];

const PHASE_ORDER: GamePhase[] = [
  'LOBBY',
  'SETUP',
  'EXPANSION',
  'INTRIGUE',
  'CORONATION',
  'ASSASSINATION',
  'FINISHED',
];

export function PhaseIndicator({ phase }: { phase: GamePhase }) {
  const currentIndex = PHASE_ORDER.indexOf(phase);
  return (
    <div className="phase-indicator">
      {PHASES.map(({ key, label }, i) => {
        const stepIndex = PHASE_ORDER.indexOf(key);
        const isDone = stepIndex < currentIndex;
        const isActive = key === phase;
        return (
          <React.Fragment key={key}>
            <div
              className={`phase-step ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}
            >
              <span className="step-dot" />
              <span className="step-label">{label}</span>
            </div>
            {i < PHASES.length - 1 && <div className="phase-connector" />}
          </React.Fragment>
        );
      })}
    </div>
  );
}
