import React, { useState } from 'react';
import { useVoiceChat } from '../../hooks/useVoiceChat';
import { useCornerDock } from '../../hooks/useCornerDock';
import { ClientGameState } from '@regicida/shared';
import '../../styles/voice.css';

interface VoiceChatProps {
  roomId: string;
  myId: string;
  players: ClientGameState['players'];
}

export function VoiceChat({ roomId, myId, players }: VoiceChatProps) {
  const { joined, muted, voicePeers, speaking, join, leave, toggleMute, error } = useVoiceChat(roomId);
  const [open, setOpen] = useState(false);
  const dock = useCornerDock('regicida.dock.voice', 'bl');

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

  const someoneSpeaking = speaking.size > 0;

  return (
    <div
      className={[
        'voice-widget',
        `dock-${dock.corner}`,
        dock.dragging ? 'dock-dragging' : '',
        joined ? 'voice-active' : '',
      ].filter(Boolean).join(' ')}
      style={dock.dragStyle}
    >
      <button
        className={`voice-toggle${someoneSpeaking && joined ? ' voice-speaking-ring' : ''}`}
        onPointerDown={dock.onPointerDown}
        onClick={() => {
          if (dock.consumeDrag()) return;
          setOpen(o => !o);
        }}
        title="Chat de voz (arraste para mover)"
      >
        {joined ? (muted ? '🔇' : '🎙') : '🎙'}
        {joined && allVoice.length > 0 && (
          <span className="voice-badge">{allVoice.length}</span>
        )}
      </button>

      {open && (
        <div className="voice-panel">
          <div className="voice-header">
            <span className="voice-title">Canal de Voz</span>
            {joined && <span className="voice-live-tag">ao vivo</span>}
            <button className="voice-close" onClick={() => setOpen(false)}>✕</button>
          </div>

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
        </div>
      )}
    </div>
  );
}
