import React, { useState } from 'react';
import {
  ClientGameState,
  HOUSES,
  HOUSE_ASSET_NAMES,
  HOUSE_NAMES,
  Objective,
} from '@regicida/shared';
import { socket } from '../../socket/socket';
import '../../styles/lobby_room.css';

const OBJECTIVES: { value: Objective | 'random'; label: string }[] = [
  { value: 'random',          label: 'Aleatório' },
  { value: 'center_control',  label: 'Centro' },
  { value: 'outer_border',    label: 'Bordas' },
  { value: 'largest_group',   label: 'Maior Grupo' },
  { value: 'most_dispersion', label: 'Dispersão' },
];

const OBJECTIVE_DESC: Record<Objective, string> = {
  center_control:  'Mais fichas no centro 4×4',
  outer_border:    'Maioria no perímetro do tabuleiro',
  largest_group:   'Maior grupo conectado ortogonalmente',
  most_dispersion: 'Mais grupos isolados no tabuleiro',
};

interface LobbyRoomProps {
  gameState: ClientGameState;
}

export function LobbyRoom({ gameState }: LobbyRoomProps) {
  const { roomId, players, isHost, selectedObjective } = gameState;
  const hostId = players.find(p => p.isConnected && !p.isBot)?.id;
  const [copied, setCopied] = useState(false);

  const copyCode = () => {
    // Clipboard access may be unavailable on plain HTTP LAN addresses.
    if (!navigator.clipboard) {
      window.prompt('Copie o código da sala', roomId);
      return;
    }
    navigator.clipboard.writeText(roomId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => window.prompt('Copie o código da sala', roomId));
  };

  const handleChangeObjective = (obj: Objective | 'random') => {
    if (!isHost) return;
    socket.emit('change_objective', { roomId, objective: obj });
  };

  return (
    <div className="lobby-room">
      {/* Room code */}
      <div className="lr-section">
        <div className="lr-label">Código da sala</div>
        <button className="lr-code-btn" onClick={copyCode} title="Clique para copiar">
          <span className="lr-code">{roomId}</span>
          <span className="lr-copy-hint">{copied ? '✓ Copiado!' : 'Copiar'}</span>
        </button>
      </div>

      {/* All houses preview */}
      <div className="lr-section">
        <div className="lr-label">Casas em jogo</div>
        <div className="lr-houses">
          {HOUSES.map(house => {
            const name = HOUSE_ASSET_NAMES[house] ?? house.toLowerCase();
            return (
              <div key={house} className="lr-house-tile" title={HOUSE_NAMES[house]}>
                <img
                  className="lr-house-tile-bg"
                  src="/assets/tiles/front_tile.png"
                  alt=""
                  draggable={false}
                />
                <img
                  className="lr-house-crest"
                  src={`/assets/houses/${name}_house.png`}
                  alt={HOUSE_NAMES[house]}
                  draggable={false}
                />
                <span className="lr-house-name">{HOUSE_NAMES[house]}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Objective selector */}
      <div className="lr-section">
        <div className="lr-label">
          Modo de jogo
          {!isHost && <span className="lr-host-only"> · só o anfitrião pode alterar</span>}
        </div>
        <div className="lr-obj-img-grid">
          {OBJECTIVES.map(opt => {
            const isActive = opt.value !== 'random' && selectedObjective === opt.value;
            return (
              <button
                key={opt.value}
                className={`lr-obj-img-btn${isActive ? ' active' : ''}${!isHost ? ' readonly' : ''}`}
                onClick={() => handleChangeObjective(opt.value)}
                disabled={!isHost}
                title={opt.label}
              >
                {opt.value === 'random' ? (
                  <div className="lr-obj-img-random">
                    {(['center_control','outer_border','largest_group','most_dispersion'] as const).map(v => (
                      <img key={v} src={`/assets/board/${v}.jpg`} alt="" draggable={false} />
                    ))}
                  </div>
                ) : (
                  <img src={`/assets/board/${opt.value}.jpg`} alt={opt.label} draggable={false} className="lr-obj-img-full" />
                )}
                <span className="lr-obj-img-label">{opt.label}</span>
              </button>
            );
          })}
        </div>
        <div className="lr-obj-desc">
          <span className="lr-obj-desc-icon">◈</span>
          {OBJECTIVE_DESC[selectedObjective]}
        </div>
      </div>

      {/* Players waiting */}
      <div className="lr-section">
        <div className="lr-label">{players.length}/6 jogadores</div>
        <div className="lr-players">
          {players.map(p => (
            <div key={p.id} className={`lr-player${!p.isConnected ? ' disconnected' : ''}${p.isBot ? ' lr-player-bot' : ''}`}>
              <span className="lr-player-dot" />
              <span className="lr-player-name">
                {p.isBot ? '🤖 ' : ''}{p.displayName}
              </span>
              {p.id === hostId && <span className="lr-host-badge">anfitrião</span>}
              {p.isBot && <span className="lr-bot-badge">bot</span>}
              {isHost && p.isBot && (
                <button
                  className="lr-remove-bot-btn"
                  onClick={() => socket.emit('remove_bot', { roomId, botPlayerId: p.id })}
                  title="Remover bot"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add bot (host only) */}
        {isHost && players.length < 6 && (
          <button
            className="lr-add-bot-btn"
            onClick={() => socket.emit('add_bot', { roomId })}
          >
            🤖 Adicionar Bot
          </button>
        )}
      </div>

      {isHost && (
        <div className="lr-start-hint">
          {players.length < 2
            ? 'Aguardando pelo menos 2 jogadores...'
            : 'Pronto para iniciar!'}
        </div>
      )}
    </div>
  );
}
