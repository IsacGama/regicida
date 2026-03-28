import React, { useState } from 'react';
import { useVoiceChat } from '../../hooks/useVoiceChat';
import { ClientGameState } from '@regicida/shared';
import '../../styles/voice.css';

interface VoiceChatProps {
  roomId: string;
  myId: string;
  players: ClientGameState['players'];
}

export function VoiceChat({ roomId, myId, players }: VoiceChatProps) {
  const { joined, muted, voicePeers, speaking, join, leave, toggleMute, error } = useVoiceChat(roomId);
  const [collapsed, setCollapsed] = useState(false);

  const nameOf = (id: string) => {
    if (id === myId || id === 'me') {
      const me = players.find(p => p.id === myId);
      return (me?.displayName ?? 'Você') + ' (eu)';
    }
    return players.find(p => p.id === id)?.displayName ?? id.slice(0, 6);
  };

  const allVoice = joined
    ? [myId, ...voicePeers.filter(id => id !== myId)]
    : voicePeers;

  return (
    <div className={`voice-widget${collapsed ? ' collapsed' : ''}${joined ? ' voice-active' : ''}`}>
      <div className="voice-header" onClick={() => setCollapsed(c => !c)}>
        <span className="voice-icon">{joined ? (muted ? '🔇' : '🎙') : '🎙'}</span>
        <span className="voice-title">Voz</span>
        {joined && (
          <span className="voice-count">{allVoice.length}</span>
        )}
        <span className="voice-chevron">{collapsed ? '▲' : '▼'}</span>
      </div>

      {!collapsed && (
        <div className="voice-body">
          {error && <div className="voice-error">{error}</div>}

          {allVoice.length > 0 && (
            <ul className="voice-peer-list">
              {allVoice.map(id => {
                const isSpeaking = speaking.has(id === myId ? 'me' : id);
                return (
                  <li key={id} className={`voice-peer${isSpeaking ? ' speaking' : ''}`}>
                    <span className="voice-peer-dot" />
                    <span className="voice-peer-name">{nameOf(id)}</span>
                    {id === myId && muted && <span className="voice-muted-tag">mudo</span>}
                  </li>
                );
              })}
            </ul>
          )}

          {!joined && allVoice.length === 0 && (
            <p className="voice-empty">Ninguém no canal de voz ainda.</p>
          )}

          <div className="voice-actions">
            {joined ? (
              <>
                <button
                  className={`voice-btn${muted ? ' btn-unmute' : ' btn-mute'}`}
                  onClick={toggleMute}
                  title={muted ? 'Desmutar' : 'Mutar'}
                >
                  {muted ? '🔇 Desmutar' : '🎙 Mutar'}
                </button>
                <button className="voice-btn btn-leave" onClick={leave} title="Sair do canal de voz">
                  Sair
                </button>
              </>
            ) : (
              <button className="voice-btn btn-join" onClick={join}>
                Entrar no canal de voz
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
