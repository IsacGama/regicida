import { useEffect, useRef, useState, useCallback } from 'react';
import { socket } from '../socket/socket';

const STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/**
 * STUN gets ~85% of peers connected; the rest (symmetric/restrictive NATs)
 * need a TURN relay. The server hands out ephemeral TURN credentials when a
 * coturn is configured — when it isn't, this resolves to STUN-only.
 */
async function fetchIceServers(): Promise<RTCIceServer[]> {
  try {
    const res = await fetch('/api/turn-credentials');
    if (!res.ok) return STUN_SERVERS;
    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    return [...STUN_SERVERS, ...(data.iceServers ?? [])];
  } catch {
    return STUN_SERVERS;
  }
}

type VoiceSignal =
  | { type: 'offer';  sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice';    candidate: RTCIceCandidateInit | null };

interface PeerEntry {
  pc: RTCPeerConnection;
  speakTimer?: ReturnType<typeof setInterval>;
}

export interface VoiceChatState {
  joined: boolean;
  muted: boolean;
  voicePeers: string[];        // socket IDs currently in voice
  speaking: Set<string>;       // socket IDs (+ 'me') that are speaking
  join: () => Promise<void>;
  leave: () => void;
  toggleMute: () => void;
  error: string | null;
}

export function useVoiceChat(roomId: string | null): VoiceChatState {
  const [joined, setJoined]         = useState(false);
  const [muted, setMuted]           = useState(false);
  const [voicePeers, setVoicePeers] = useState<string[]>([]);
  const [speaking, setSpeaking]     = useState<Set<string>>(new Set());
  const [error, setError]           = useState<string | null>(null);

  const localStreamRef  = useRef<MediaStream | null>(null);
  const peersRef        = useRef<Map<string, PeerEntry>>(new Map());
  const selfTimerRef    = useRef<ReturnType<typeof setInterval> | null>(null);
  const joinedRef       = useRef(false);
  const joinRequest     = useRef(0);
  const iceServersRef   = useRef<RTCIceServer[]>(STUN_SERVERS);

  // ── Speaking detection ──────────────────────────────────────────────────

  function watchSpeaking(id: string, stream: MediaStream, onStop?: () => void): ReturnType<typeof setInterval> {
    const ctx      = new AudioContext();
    const source   = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);

    return setInterval(() => {
      analyser.getByteFrequencyData(buf);
      const rms = buf.reduce((s, v) => s + v, 0) / buf.length;
      setSpeaking(prev => {
        const next = new Set(prev);
        if (rms > 12) next.add(id); else next.delete(id);
        return next;
      });
    }, 100);
  }

  // ── Create RTCPeerConnection ─────────────────────────────────────────────

  const createPeer = useCallback((targetId: string, initiator: boolean) => {
    const stream = localStreamRef.current;
    if (!stream || !roomId) return;

    if (peersRef.current.has(targetId)) return; // already connected

    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    stream.getTracks().forEach(t => pc.addTrack(t, stream));

    pc.onicecandidate = (e) => {
      const signal: VoiceSignal = { type: 'ice', candidate: e.candidate?.toJSON() ?? null };
      socket.emit('voice_signal', { roomId, targetId, signal: signal as unknown as Record<string, unknown> });
    };

    pc.ontrack = (e) => {
      const remoteStream = e.streams[0];
      if (!remoteStream) return;

      const audio     = new Audio();
      audio.srcObject = remoteStream;
      audio.autoplay  = true;
      audio.play().catch(() => {});

      const timer = watchSpeaking(targetId, remoteStream);
      const entry = peersRef.current.get(targetId);
      if (entry) entry.speakTimer = timer;
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        destroyPeer(targetId);
      }
    };

    peersRef.current.set(targetId, { pc });
    setVoicePeers(prev => prev.includes(targetId) ? prev : [...prev, targetId]);

    if (initiator) {
      pc.createOffer()
        .then(offer => pc.setLocalDescription(offer))
        .then(() => {
          const signal: VoiceSignal = { type: 'offer', sdp: pc.localDescription! };
          socket.emit('voice_signal', { roomId, targetId, signal: signal as unknown as Record<string, unknown> });
        })
        .catch(console.error);
    }
  }, [roomId]);

  function destroyPeer(peerId: string) {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    if (entry.speakTimer) clearInterval(entry.speakTimer);
    entry.pc.close();
    peersRef.current.delete(peerId);
    setVoicePeers(prev => prev.filter(id => id !== peerId));
    setSpeaking(prev => { const n = new Set(prev); n.delete(peerId); return n; });
  }

  // ── Socket event handlers ────────────────────────────────────────────────

  useEffect(() => {
    const onVoicePeers = ({ peers }: { peers: string[] }) => {
      // We just joined — initiate to everyone already in voice
      peers.forEach(id => createPeer(id, true));
    };

    const onPeerJoined = ({ peerId }: { peerId: string }) => {
      // Someone else joined — they will initiate to us (we answer)
      if (joinedRef.current) createPeer(peerId, false);
      else setVoicePeers(prev => prev.includes(peerId) ? prev : [...prev, peerId]);
    };

    const onPeerLeft = ({ peerId }: { peerId: string }) => {
      destroyPeer(peerId);
    };

    const onSignal = ({ fromId, signal }: { fromId: string; signal: Record<string, unknown> }) => {
      const entry = peersRef.current.get(fromId);
      if (!entry) return;
      const { pc } = entry;
      const s = signal as unknown as VoiceSignal;

      if (s.type === 'offer') {
        pc.setRemoteDescription(new RTCSessionDescription(s.sdp))
          .then(() => pc.createAnswer())
          .then(answer => pc.setLocalDescription(answer))
          .then(() => {
            const reply: VoiceSignal = { type: 'answer', sdp: pc.localDescription! };
            socket.emit('voice_signal', { roomId: roomId!, targetId: fromId, signal: reply as unknown as Record<string, unknown> });
          })
          .catch(console.error);
      } else if (s.type === 'answer') {
        pc.setRemoteDescription(new RTCSessionDescription(s.sdp)).catch(console.error);
      } else if (s.type === 'ice' && s.candidate) {
        pc.addIceCandidate(new RTCIceCandidate(s.candidate)).catch(console.error);
      }
    };

    socket.on('voice_peers',       onVoicePeers);
    socket.on('voice_peer_joined', onPeerJoined);
    socket.on('voice_peer_left',   onPeerLeft);
    socket.on('voice_signal',      onSignal);

    return () => {
      socket.off('voice_peers',       onVoicePeers);
      socket.off('voice_peer_joined', onPeerJoined);
      socket.off('voice_peer_left',   onPeerLeft);
      socket.off('voice_signal',      onSignal);
    };
  }, [roomId, createPeer]);

  // ── Public API ───────────────────────────────────────────────────────────

  const join = useCallback(async () => {
    if (!roomId || !socket.connected || joinedRef.current) return;
    const request = ++joinRequest.current;
    const socketId = socket.id;
    setError(null);

    try {
      const [stream, iceServers] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ audio: true, video: false }),
        fetchIceServers(),
      ]);
      // Permission can resolve after leaving the table or losing the connection.
      if (request !== joinRequest.current || !socket.connected || socket.id !== socketId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      iceServersRef.current = iceServers;
      localStreamRef.current = stream;
      joinedRef.current = true;
      setJoined(true);

      // Self speaking detection
      selfTimerRef.current = watchSpeaking('me', stream);

      socket.emit('voice_join', { roomId });
    } catch (e: unknown) {
      const msg = e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Permissão de microfone negada'
        : 'Não foi possível acessar o microfone';
      setError(msg);
    }
  }, [roomId]);

  const leave = useCallback(() => {
    ++joinRequest.current;
    if (!roomId || !joinedRef.current) return;
    if (socket.connected) socket.emit('voice_leave', { roomId });

    peersRef.current.forEach((_, id) => destroyPeer(id));
    peersRef.current.clear();

    if (selfTimerRef.current) { clearInterval(selfTimerRef.current); selfTimerRef.current = null; }
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;

    joinedRef.current = false;
    setJoined(false);
    setMuted(false);
    setVoicePeers([]);
    setSpeaking(new Set());
  }, [roomId]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach(t => { t.enabled = !next; });
    setMuted(next);
  }, [muted]);

  // Cleanup on unmount
  useEffect(() => leave, [leave]);

  return { joined, muted, voicePeers, speaking, join, leave, toggleMute, error };
}
