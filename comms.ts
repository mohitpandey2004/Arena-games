import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './online';
import { sfx } from './sound';

export interface ChatMsg { id: number; seat: number; name: string; text: string; mine: boolean; at: number }
export interface Reaction { id: number; seat: number; name: string; emoji: string; x: number }

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
let uid = 1;

/** Chat, emoji reactions and mesh voice chat for a room. All traffic is Realtime broadcast (nothing is stored). */
export function useComms(code: string | null, seat: number, name: string, chatOpen: boolean) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [unread, setUnread] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceSeats, setVoiceSeats] = useState<number[]>([]);
  const [speaking, setSpeaking] = useState<number[]>([]);
  const [mutedSeats, setMutedSeats] = useState<number[]>([]);
  const mutedRef = useRef<number[]>([]);
  const allMutedRef = useRef(false);
  const [allMuted, setAllMuted] = useState(false);
  const voiceSeatsRef = useRef<number[]>([]);
  useEffect(() => { voiceSeatsRef.current = voiceSeats; }, [voiceSeats]);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const ch = useRef<any>(null);
  const voiceRef = useRef(false);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const nameRef = useRef(name); nameRef.current = name;
  const local = useRef<MediaStream | null>(null);
  const pcs = useRef(new Map<number, RTCPeerConnection>());
  const pending = useRef(new Map<number, RTCIceCandidateInit[]>());
  const audios = useRef(new Map<number, HTMLAudioElement>());
  const analysers = useRef(new Map<number, AnalyserNode>());
  const actx = useRef<AudioContext | null>(null);
  const lastSend = useRef(0);

  const send = (event: string, payload: Record<string, unknown>) => {
    ch.current?.send({ type: 'broadcast', event, payload });
  };

  const watch = (key: number, stream: MediaStream) => {
    try {
      const C = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!actx.current) actx.current = new C();
      const src = actx.current!.createMediaStreamSource(stream);
      const an = actx.current!.createAnalyser(); an.fftSize = 256;
      src.connect(an); analysers.current.set(key, an);
    } catch { /* ignore */ }
  };

  const closePeer = (p: number) => {
    pcs.current.get(p)?.close(); pcs.current.delete(p); pending.current.delete(p);
    const a = audios.current.get(p); if (a) { a.srcObject = null; audios.current.delete(p); }
    analysers.current.delete(p);
  };

  const makePc = (peer: number) => {
    const pc = new RTCPeerConnection(ICE);
    local.current?.getTracks().forEach((t) => pc.addTrack(t, local.current!));
    pc.onicecandidate = (e) => { if (e.candidate) send('rtc', { from: seat, to: peer, kind: 'ice', data: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0]; if (!stream) return;
      let a = audios.current.get(peer);
      if (!a) { a = new Audio(); a.autoplay = true; (a as any).playsInline = true; audios.current.set(peer, a); }
      a.muted = allMutedRef.current || mutedRef.current.includes(peer);
      a.srcObject = stream; a.play().catch(() => { /* needs gesture */ });
      watch(peer, stream);
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') closePeer(peer); };
    pcs.current.set(peer, pc);
    return pc;
  };

  const callPeer = async (peer: number) => {
    if (pcs.current.has(peer) || !voiceRef.current) return;
    const pc = makePc(peer);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send('rtc', { from: seat, to: peer, kind: 'offer', data: offer });
  };

  // channel
  useEffect(() => {
    if (!code) return;
    const c = supabase.channel('comm-' + code, { config: { broadcast: { self: false } } });
    ch.current = c;
    c.on('broadcast', { event: 'chat' }, ({ payload }: any) => {
      setMsgs((m) => [...m.slice(-39), { id: uid++, seat: payload.seat, name: String(payload.name || 'Player').slice(0, 20), text: String(payload.text || '').slice(0, 120), mine: false, at: Date.now() }]);
      if (!chatOpenRef.current) { setUnread((u) => u + 1); sfx.pop(); }
    });
    c.on('broadcast', { event: 'emoji' }, ({ payload }: any) => {
      addReaction(payload.seat, String(payload.name || ''), String(payload.emoji || '').slice(0, 4));
      sfx.emoji();
    });
    c.on('broadcast', { event: 'vjoin' }, ({ payload }: any) => {
      const p = payload.seat as number;
      setVoiceSeats((v) => (v.includes(p) ? v : [...v, p]));
      if (voiceRef.current) { send('vhere', { seat }); if (seat < p) callPeer(p); }
    });
    c.on('broadcast', { event: 'vhere' }, ({ payload }: any) => {
      const p = payload.seat as number;
      setVoiceSeats((v) => (v.includes(p) ? v : [...v, p]));
      if (voiceRef.current && seat < p) callPeer(p);
    });
    c.on('broadcast', { event: 'vleave' }, ({ payload }: any) => {
      setVoiceSeats((v) => v.filter((x) => x !== payload.seat)); closePeer(payload.seat);
    });
    c.on('broadcast', { event: 'rtc' }, async ({ payload }: any) => {
      if (payload.to !== seat || !voiceRef.current) return;
      const from = payload.from as number;
      try {
        if (payload.kind === 'offer') {
          const pc = pcs.current.get(from) ?? makePc(from);
          await pc.setRemoteDescription(payload.data);
          const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
          send('rtc', { from: seat, to: from, kind: 'answer', data: ans });
          (pending.current.get(from) || []).forEach((i) => pc.addIceCandidate(i).catch(() => {})); pending.current.delete(from);
        } else if (payload.kind === 'answer') {
          await pcs.current.get(from)?.setRemoteDescription(payload.data);
          (pending.current.get(from) || []).forEach((i) => pcs.current.get(from)?.addIceCandidate(i).catch(() => {})); pending.current.delete(from);
        } else if (payload.kind === 'ice') {
          const pc = pcs.current.get(from);
          if (pc && pc.remoteDescription) await pc.addIceCandidate(payload.data).catch(() => {});
          else pending.current.set(from, [...(pending.current.get(from) || []), payload.data]);
        }
      } catch { /* ignore a bad signal */ }
    });
    c.subscribe();
    return () => { stopVoice(true); supabase.removeChannel(c); ch.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, seat]);

  // speaking indicator
  useEffect(() => {
    if (!voiceOn) { setSpeaking([]); return; }
    const iv = setInterval(() => {
      const on: number[] = [];
      analysers.current.forEach((an, key) => {
        if (key === seat && muted) return;
        const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
        let s = 0; for (let i = 0; i < d.length; i++) s += d[i];
        if (s / d.length > 22) on.push(key);
      });
      setSpeaking((o) => (o.length === on.length && o.every((x) => on.includes(x)) ? o : on));
    }, 350);
    return () => clearInterval(iv);
  }, [voiceOn, muted, seat]);

  function addReaction(s: number, n: string, emoji: string) {
    const id = uid++;
    setReactions((r) => [...r.slice(-8), { id, seat: s, name: n, emoji, x: 18 + Math.random() * 64 }]);
    setTimeout(() => setReactions((r) => r.filter((x) => x.id !== id)), 2600);
  }

  const sendChat = useCallback((text: string) => {
    const t = text.trim().slice(0, 120);
    const now = Date.now();
    if (!t || now - lastSend.current < 700) return;
    lastSend.current = now;
    setMsgs((m) => [...m.slice(-39), { id: uid++, seat, name: nameRef.current, text: t, mine: true, at: Date.now() }]);
    send('chat', { seat, name: nameRef.current, text: t });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seat]);

  const sendEmoji = useCallback((emoji: string) => {
    const now = Date.now();
    if (now - lastSend.current < 400) return;
    lastSend.current = now;
    addReaction(seat, nameRef.current, emoji);
    send('emoji', { seat, name: nameRef.current, emoji });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seat]);

  const applyMute = () => {
    audios.current.forEach((a, p) => { a.muted = allMutedRef.current || mutedRef.current.includes(p); });
    setMutedSeats([...mutedRef.current]); setAllMuted(allMutedRef.current);
  };
  /** mute / unmute ONE player's voice for me only (they can still hear me) */
  const toggleSeatMute = useCallback((p: number) => {
    if (allMutedRef.current) { // materialise "everyone muted", then flip this one
      mutedRef.current = voiceSeatsRef.current.filter((x) => x !== seat); allMutedRef.current = false;
    }
    mutedRef.current = mutedRef.current.includes(p) ? mutedRef.current.filter((x) => x !== p) : [...mutedRef.current, p];
    applyMute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seat]);
  /** mute / unmute EVERY other player for me only */
  const muteAll = useCallback((on: boolean) => { allMutedRef.current = on; if (!on) mutedRef.current = []; applyMute(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearUnread = useCallback(() => setUnread(0), []);

  async function startVoice(micOn = true) {
    if (voiceRef.current) return;
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      local.current = stream; voiceRef.current = true; setVoiceOn(true);
      stream.getAudioTracks().forEach((t) => { t.enabled = micOn; }); setMuted(!micOn);
      setVoiceSeats((v) => (v.includes(seat) ? v : [...v, seat]));
      watch(seat, stream);
      send('vjoin', { seat });
    } catch {
      setVoiceError('Microphone permission needed for voice chat');
    }
  }
  function stopVoice(silent = false) {
    if (!voiceRef.current && !local.current) return;
    voiceRef.current = false;
    local.current?.getTracks().forEach((t) => t.stop()); local.current = null;
    [...pcs.current.keys()].forEach(closePeer);
    analysers.current.clear();
    if (!silent) { send('vleave', { seat }); setVoiceOn(false); setVoiceSeats((v) => v.filter((x) => x !== seat)); }
  }
  const toggleMute = () => {
    const m = !muted; setMuted(m);
    local.current?.getAudioTracks().forEach((t) => { t.enabled = !m; });
  };

  return { msgs, reactions, unread, clearUnread, sendChat, sendEmoji, voiceOn, muted, voiceSeats, speaking, voiceError, startVoice, stopVoice, toggleMute, mutedSeats, allMuted, toggleSeatMute, muteAll };
}
