import React, { useState, useEffect, useCallback } from 'react';
import { socket } from '../../socket/socket';
import { RoomInfo, Objective } from '@regicida/shared';
import '../../styles/global.css';

interface LobbyProps {
  connected: boolean;
  reconnectToken: string | null;
  onTokenReceived: (token: string) => void;
}

type Tab = 'create' | 'join' | 'browse';

function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

const PLAYER_NAME_POOL = [
  'Lorde Stark',
  'Dama Ravenna',
  'Cavaleiro Ash',
  'Duquesa Isolde',
  'Mestre Harkon',
  'Princesa Yara',
  'General Theron',
  'Visconde Orion',
  'Sacerdotisa Nyx',
  'Barão Kellan',
  'Arqueira Freya',
  'Guardião Dante',
  'Embaixador Vael',
  'Condessa Lyris',
  'Cruzado Aldren',
  'Oráculo Selene',
  'Mercenário Drake',
  'Sentinela Rowan',
  'Regente Cyrus',
  'Sombra de Kael',
  'Lorde Theron',
  'Marquês Vaelin',
  'Dama Aelara',
  'Cavaleiro Bram',
  'Mestre Corvyn',
  'Princesa Elira',
  'General Alaric',
  'Duquesa Miriel',
  'Barão Fenris',
  'Sentinela Riven',
];

function randomPlayerName(): string {
  return PLAYER_NAME_POOL[Math.floor(Math.random() * PLAYER_NAME_POOL.length)];
}

type ObjOption = { value: Objective | 'random'; icon: string; name: string; desc: string };

const OBJECTIVE_OPTIONS: ObjOption[] = [
  { value: 'random',          icon: '🎲', name: 'Aleatório',        desc: 'Sorteado ao iniciar' },
  { value: 'center_control',  icon: '◼',  name: 'Controle do Centro', desc: '4×4 central, sem bordas' },
  { value: 'outer_border',    icon: '□',  name: 'Domínio das Bordas', desc: 'Maioria no perímetro' },
  { value: 'largest_group',   icon: '⬛', name: 'Maior Grupo',       desc: 'Grupo conectado maior' },
  { value: 'most_dispersion', icon: '⁞',  name: 'Mais Dispersão',    desc: 'Mais grupos separados' },
];

const OBJ_NAMES: Record<string, string> = {
  random:          'Aleatório',
  center_control:  'Centro',
  outer_border:    'Bordas',
  largest_group:   'Maior Grupo',
  most_dispersion: 'Dispersão',
};

function phaseLabelPt(phase: string): string {
  const map: Record<string, string> = {
    LOBBY: 'Aguardando',
    EXPANSION: 'Expansão',
    INTRIGUE: 'Intriga',
    CORONATION: 'Coroação',
    ASSASSINATION: 'Assassinato',
    FINISHED: 'Finalizado',
  };
  return map[phase] ?? phase;
}

export function Lobby({ connected, reconnectToken, onTokenReceived }: LobbyProps) {
  const [tab, setTab] = useState<Tab>('create');

  // Shared across tabs
  const [displayName, setDisplayName] = useState(randomPlayerName);

  // Create tab
  const [createRoomName, setCreateRoomName] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [createPassword, setCreatePassword] = useState('');
  const [selectedObjective, setSelectedObjective] = useState<Objective | 'random'>('random');
  const [creating, setCreating] = useState(false);

  // Join tab
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joining, setJoining] = useState(false);

  // Browse tab
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [expandedRoom, setExpandedRoom] = useState<string | null>(null);
  const [browsePasswords, setBrowsePasswords] = useState<Record<string, string>>({});
  const [browseJoining, setBrowseJoining] = useState<string | null>(null);

  // Auto-connect on mount
  useEffect(() => {
    if (!socket.connected) socket.connect();
  }, []);

  // Listen to socket events relevant to the lobby
  useEffect(() => {
    const onRoomCreated = () => setCreating(false);
    const onRoomList = (list: RoomInfo[]) => {
      setRooms(list);
      setLoadingRooms(false);
    };
    const onError = () => {
      setCreating(false);
      setJoining(false);
      setBrowseJoining(null);
    };

    socket.on('room_created', onRoomCreated);
    socket.on('room_list', onRoomList);
    socket.on('error', onError);

    return () => {
      socket.off('room_created', onRoomCreated);
      socket.off('room_list', onRoomList);
      socket.off('error', onError);
    };
  }, []);

  // Auto-refresh room list while on browse tab
  const fetchRooms = useCallback(() => {
    if (!connected) return;
    setLoadingRooms(true);
    socket.emit('list_rooms');
  }, [connected]);

  useEffect(() => {
    if (tab === 'browse') {
      fetchRooms();
      const interval = setInterval(fetchRooms, 5000);
      return () => clearInterval(interval);
    }
  }, [tab, fetchRooms]);

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleCreate = () => {
    if (!displayName.trim() || creating) return;
    setCreating(true);
    socket.emit('create_room', {
      roomId: createCode.trim().toUpperCase() || undefined,
      displayName: displayName.trim(),
      roomName: createRoomName.trim() || undefined,
      isPublic,
      password: (showCreatePwd && createPassword.trim()) ? createPassword.trim() : undefined,
      objective: selectedObjective,
      reconnectToken: reconnectToken ?? undefined,
    });
  };

  const handleJoin = () => {
    if (!displayName.trim() || !joinCode.trim() || joining) return;
    setJoining(true);
    socket.emit('join_room', {
      roomId: joinCode.trim().toUpperCase(),
      displayName: displayName.trim(),
      password: joinPassword.trim() || undefined,
      reconnectToken: reconnectToken ?? undefined,
    });
  };

  const handleBrowseJoin = (roomId: string, hasPassword: boolean) => {
    if (!displayName.trim()) return;
    // If room has a password and we haven't expanded it yet, expand first
    if (hasPassword && expandedRoom !== roomId) {
      setExpandedRoom(roomId);
      return;
    }
    setBrowseJoining(roomId);
    socket.emit('join_room', {
      roomId,
      displayName: displayName.trim(),
      password: browsePasswords[roomId]?.trim() || undefined,
      reconnectToken: reconnectToken ?? undefined,
    });
  };

  // ── Tab: Criar ────────────────────────────────────────────────────────────

  const createTab = (
    <div>
      <div className="create-tab-grid">
        {/* Left column: room config */}
        <div className="create-col-left">
          <div className="form-group">
            <label>Nome da sala</label>
            <input
              type="text"
              className="input"
              placeholder="Ex: Sala dos Lordes"
              value={createRoomName}
              onChange={e => setCreateRoomName(e.target.value)}
              maxLength={32}
            />
          </div>

          <div className="form-group">
            <label>Código da sala</label>
            <div className="code-input-row">
              <input
                type="text"
                className="input"
                placeholder="Auto"
                value={createCode}
                onChange={e => setCreateCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
              />
              <button className="btn-ghost" type="button" onClick={() => setCreateCode(randomCode())}>
                Gerar
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>Visibilidade</label>
            <div className="type-toggle">
              <button
                type="button"
                className={`type-option${isPublic ? ' selected' : ''}`}
                onClick={() => setIsPublic(true)}
              >
                Pública
              </button>
              <button
                type="button"
                className={`type-option${!isPublic ? ' selected' : ''}`}
                onClick={() => setIsPublic(false)}
              >
                Privada
              </button>
            </div>
            <p className="lobby-hint" style={{ marginTop: 4, textAlign: 'left' }}>
              {isPublic ? 'Aparece na lista de salas abertas' : 'Só acessível por código'}
            </p>
          </div>

          <div className="form-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', textTransform: 'none', letterSpacing: 'normal', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={showCreatePwd}
                onChange={e => { setShowCreatePwd(e.target.checked); if (!e.target.checked) setCreatePassword(''); }}
              />
              Proteger com senha
            </label>
            {showCreatePwd && (
              <input
                type="password"
                className="input"
                placeholder="Senha da sala"
                value={createPassword}
                onChange={e => setCreatePassword(e.target.value)}
                maxLength={32}
                style={{ marginTop: 8 }}
                autoFocus
              />
            )}
          </div>
        </div>

        {/* Right column: objective */}
        <div className="create-col-right">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Tipo de partida</label>
            <div className="objective-img-grid">
              {OBJECTIVE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`obj-img-option${selectedObjective === opt.value ? ' selected' : ''}`}
                  onClick={() => setSelectedObjective(opt.value)}
                  title={opt.name}
                >
                  {opt.value === 'random' ? (
                    <div className="obj-img-random">
                      {(['center_control','outer_border','largest_group','most_dispersion'] as const).map(v => (
                        <img key={v} src={`/assets/board/${v}.jpg`} alt="" draggable={false} />
                      ))}
                    </div>
                  ) : (
                    <img src={`/assets/board/${opt.value}.jpg`} alt={opt.name} draggable={false} />
                  )}
                  <span className="obj-img-label">{opt.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <button
        className="btn btn-primary btn-large"
        disabled={!displayName.trim() || creating}
        onClick={handleCreate}
      >
        {creating ? 'Criando...' : 'Criar Sala'}
      </button>
    </div>
  );

  // ── Tab: Entrar ────────────────────────────────────────────────────────────

  const joinTab = (
    <div>
      <div className="form-group">
        <label>Código da sala</label>
        <input
          type="text"
          className="input"
          placeholder="Ex: SALA1"
          value={joinCode}
          onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
          onKeyDown={e => e.key === 'Enter' && handleJoin()}
          style={{ fontFamily: "'Courier New', monospace", letterSpacing: 2, fontWeight: 600 }}
        />
      </div>

      <div className="form-group">
        <label>Senha (se houver)</label>
        <input
          type="password"
          className="input"
          placeholder="Deixe vazio se não tiver senha"
          value={joinPassword}
          onChange={e => setJoinPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleJoin()}
          maxLength={32}
        />
      </div>

      <button
        className="btn btn-primary btn-large"
        disabled={!displayName.trim() || !joinCode.trim() || joining}
        onClick={handleJoin}
      >
        {joining ? 'Entrando...' : 'Entrar na Sala'}
      </button>

      <p className="lobby-hint">
        Entre em uma sala com o código que o anfitrião compartilhou.
      </p>
    </div>
  );

  // ── Tab: Salas Abertas ────────────────────────────────────────────────────

  const lobbyCount = rooms.filter(r => r.phase === 'LOBBY').length;
  const inGameCount = rooms.length - lobbyCount;

  const browseTab = (
    <div>
      <div className="rooms-toolbar">
        <span className="rooms-meta">
          {loadingRooms && rooms.length === 0
            ? 'Buscando...'
            : `${rooms.length} sala${rooms.length !== 1 ? 's' : ''} — ${lobbyCount} aguardando · ${inGameCount} em jogo`}
        </span>
        <button className="btn-ghost btn-icon" onClick={fetchRooms} title="Atualizar" disabled={!connected}>
          ↻
        </button>
      </div>

      {loadingRooms && rooms.length === 0 ? (
        <div className="room-loading">Buscando salas...</div>
      ) : rooms.length === 0 ? (
        <div className="room-empty">
          Nenhuma sala pública aberta.<br />Que tal criar uma?
        </div>
      ) : (
        <div className="room-list">
          {rooms.map(room => {
            const canJoin = room.phase === 'LOBBY' && room.playerCount < room.maxPlayers;
            const isExpanded = expandedRoom === room.roomId;

            return (
              <div key={room.roomId} className="room-item">
                <div className="room-item-main">
                  {room.hasPassword && (
                    <span className="room-lock" title="Protegida por senha">🔒</span>
                  )}
                  <div className="room-names">
                    <div className="room-display-name">{room.roomName}</div>
                    <div className="room-code-tag">{room.roomId}</div>
                  </div>
                  <div className="room-badges">
                    <span className="room-players">{room.playerCount}/{room.maxPlayers}</span>
                    <span className="room-obj-thumb" title={OBJ_NAMES[room.objective] ?? room.objective}>
                      <img src={`/assets/board/${room.objective}.jpg`} alt={OBJ_NAMES[room.objective]} draggable={false} />
                      <span>{OBJ_NAMES[room.objective]}</span>
                    </span>
                    <span className={`room-phase-badge ${room.phase === 'LOBBY' ? 'phase-lobby' : 'phase-ingame'}`}>
                      {phaseLabelPt(room.phase)}
                    </span>
                    <button
                      className="room-join-btn"
                      disabled={!canJoin || !displayName.trim() || browseJoining === room.roomId}
                      onClick={() => handleBrowseJoin(room.roomId, room.hasPassword)}
                    >
                      {browseJoining === room.roomId ? '...' : 'Entrar'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="room-password-row">
                    <input
                      type="password"
                      className="input"
                      placeholder="Senha da sala"
                      value={browsePasswords[room.roomId] ?? ''}
                      onChange={e => setBrowsePasswords(p => ({ ...p, [room.roomId]: e.target.value }))}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleBrowseJoin(room.roomId, true);
                        if (e.key === 'Escape') setExpandedRoom(null);
                      }}
                      autoFocus
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={!displayName.trim() || browseJoining === room.roomId}
                      onClick={() => handleBrowseJoin(room.roomId, true)}
                    >
                      OK
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => setExpandedRoom(null)}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!displayName.trim() && (
        <p className="lobby-hint" style={{ marginTop: 12 }}>
          Preencha seu nome acima para poder entrar em uma sala.
        </p>
      )}
    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="lobby">
      <div className={`lobby-card${tab !== 'join' ? ' wide' : ''}`}>
        <div className="lobby-header">
          <h1 className="game-title">REGICIDA</h1>
          <p className="game-subtitle">O jogo dos tronos e traições</p>
        </div>

        {!connected ? (
          <div className="connect-banner">Conectando ao servidor...</div>
        ) : (
          <>
            <div className="lobby-name-row">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="displayName">Seu nome</label>
                <div className="code-input-row">
                  <input
                    id="displayName"
                    type="text"
                    className="input"
                    placeholder="Ex: Lorde Stark"
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    maxLength={24}
                  />
                  <button
                    className="btn-ghost"
                    type="button"
                    onClick={() => setDisplayName(randomPlayerName())}
                    title="Gerar nome aleatório"
                  >
                    🎲
                  </button>
                </div>
              </div>
            </div>

            <div className="lobby-tabs">
              <button
                className={`tab-btn${tab === 'create' ? ' active' : ''}`}
                onClick={() => setTab('create')}
              >
                Criar Sala
              </button>
              <button
                className={`tab-btn${tab === 'join' ? ' active' : ''}`}
                onClick={() => setTab('join')}
              >
                Entrar
              </button>
              <button
                className={`tab-btn${tab === 'browse' ? ' active' : ''}`}
                onClick={() => setTab('browse')}
              >
                Salas Abertas
              </button>
            </div>

            {tab === 'create' && createTab}
            {tab === 'join' && joinTab}
            {tab === 'browse' && browseTab}
          </>
        )}
      </div>
    </div>
  );
}
