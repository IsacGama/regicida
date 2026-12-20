import React, { useState, useEffect, useRef } from 'react';
import { ChatMessagePayload } from '@regicida/shared';
import { socket } from '../../socket/socket';
import { useCornerDock } from '../../hooks/useCornerDock';
import { encryptMessage, decryptMessage } from '../../crypto/chat';
import './chat.css';

interface DecryptedMessage {
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  failed?: boolean;
}

interface ChatBoxProps {
  roomId: string;
  myId: string;
}

export function ChatBox({ roomId, myId }: ChatBoxProps) {
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const dock = useCornerDock('regicida.dock.chat', 'br');

  useEffect(() => {
    const handler = async (payload: ChatMessagePayload) => {
      let text: string;
      let failed = false;
      try {
        text = await decryptMessage(roomId, payload.iv, payload.ciphertext);
      } catch {
        text = '[mensagem não pôde ser descriptografada]';
        failed = true;
      }
      const msg: DecryptedMessage = {
        senderId: payload.senderId,
        senderName: payload.senderName,
        text,
        timestamp: payload.timestamp,
        failed,
      };
      setMessages(prev => [...prev, msg]);
      if (!open) setUnread(n => n + 1);
    };

    socket.on('chat_message', handler);
    return () => { socket.off('chat_message', handler); };
  }, [roomId, open]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    try {
      const { iv, ciphertext } = await encryptMessage(roomId, text);
      if (socket.connected && socket.id === myId) socket.emit('send_chat', { roomId, iv, ciphertext });
    } catch (e) {
      console.error('[chat] encrypt failed', e);
    }
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className={[
        'chat-widget',
        `dock-${dock.corner}`,
        dock.dragging ? 'dock-dragging' : '',
        open ? 'chat-open' : '',
      ].filter(Boolean).join(' ')}
      style={dock.style}
    >
      <button
        className="chat-toggle"
        onPointerDown={dock.onPointerDown}
        onClick={() => {
          if (dock.consumeDrag()) return;
          setOpen(o => !o);
        }}
        title="Chat da sala (arraste para mover)"
      >
        💬
        {unread > 0 && <span className="chat-badge">{unread}</span>}
      </button>

      {open && (
        <div className="chat-panel">
          <div className="chat-header">
            <span>Chat da Sala</span>
            <span className="chat-e2ee-badge" title="Mensagens cifradas com AES-256-GCM. O servidor não lê o conteúdo.">
              🔒 E2EE
            </span>
            <button className="chat-close" onClick={() => setOpen(false)}>✕</button>
          </div>

          <div className="chat-messages">
            {messages.length === 0 && (
              <p className="chat-empty">Nenhuma mensagem ainda.</p>
            )}
            {messages.map((msg, i) => {
              const isMe = msg.senderId === myId;
              return (
                <div key={i} className={`chat-msg ${isMe ? 'msg-me' : 'msg-other'} ${msg.failed ? 'msg-failed' : ''}`}>
                  {!isMe && (
                    <span className="msg-sender">{msg.senderName}</span>
                  )}
                  <span className="msg-text">{msg.text}</span>
                  <span className="msg-time">
                    {new Date(msg.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          <div className="chat-input-row">
            <input
              className="chat-input"
              type="text"
              placeholder="Mensagem..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              maxLength={300}
            />
            <button className="chat-send" onClick={handleSend} disabled={!input.trim()}>
              ➤
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
