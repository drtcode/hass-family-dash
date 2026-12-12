// Live camera video the way Home Assistant's own player does it, without a library:
// WebRTC (HA's go2rtc covers most RTSP cameras), then native HLS (mostly iPhones), and the
// caller falls back to the MJPEG proxy and then refreshing snapshots.
// Nothing here logs tokens, URLs or SDP.

import type { Hass } from './types';

export type StreamKind = 'web_rtc' | 'hls';

export const TIMEOUT_MS: Record<StreamKind, number> = { web_rtc: 10_000, hls: 8_000 };
const HLS_TYPE = 'application/vnd.apple.mpegurl';

/** Which video paths to try, in order. `types` is null when camera/capabilities failed (older HA). */
export function pickPaths(types: string[] | null, features: number, has: { rtc: boolean; hls: boolean }): StreamKind[] {
  const list = types ?? (features & 2 ? ['hls'] : []);
  const out: StreamKind[] = [];
  if (has.rtc && list.includes('web_rtc')) out.push('web_rtc');
  if (has.hls && list.includes('hls')) out.push('hls');
  return out;
}

/** A remote candidate as RTCIceCandidateInit: HA sends an object (older HA, a string); sdpMid "0" when missing. */
export function normCandidate(c: unknown): RTCIceCandidateInit | null {
  if (typeof c === 'string') return c ? { candidate: c, sdpMid: '0' } : null;
  if (!c || typeof c !== 'object' || typeof (c as RTCIceCandidateInit).candidate !== 'string') return null;
  const o = c as RTCIceCandidateInit;
  return o.sdpMid || o.sdpMLineIndex != null ? o : { candidate: o.candidate, sdpMid: '0' };
}

/** A stream path from HA as a full URL: the frontend's hassUrl() when there is one, else relative (same origin). */
export function streamUrl(h: Pick<Hass, 'hassUrl' | 'auth'>, url: string): string {
  if (!url.startsWith('/')) return url;
  if (typeof h.hassUrl === 'function') return h.hassUrl(url);
  const base = h.auth?.data?.hassUrl;
  return base ? base.replace(/\/$/, '') + url : url;
}

/** Rejects after `ms` unless `p` settles first. */
export function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })])
    .finally(() => clearTimeout(t));
}

/**
 * One live stream into one <video>. start() tries each path in order and resolves with the one
 * that plays, or null (fall back to MJPEG/snapshot). stop() tears everything down; safe to call twice.
 */
export class LiveStream {
  readonly video: HTMLVideoElement;
  private pc?: RTCPeerConnection;
  private unsub?: Promise<() => Promise<void>>;
  private stopped = false;

  private h: Hass;
  private entity: string;

  constructor(h: Hass, entity: string) {
    this.h = h;
    this.entity = entity;
    const v = document.createElement('video');
    v.muted = true; v.autoplay = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    this.video = v;
  }

  static support(): { rtc: boolean; hls: boolean } {
    return { rtc: typeof RTCPeerConnection === 'function', hls: !!document.createElement('video').canPlayType(HLS_TYPE) };
  }

  async paths(): Promise<StreamKind[]> {
    let types: string[] | null = null;
    try { types = (await this.h.callWS<{ frontend_stream_types?: string[] }>({ type: 'camera/capabilities', entity_id: this.entity })).frontend_stream_types ?? []; } catch { /* older HA */ }
    return pickPaths(types, Number(this.h.states[this.entity]?.attributes.supported_features ?? 0), LiveStream.support());
  }

  async start(): Promise<StreamKind | null> {
    for (const kind of await this.paths()) {
      if (this.stopped) return null;
      try {
        await within(kind === 'web_rtc' ? this.webRtc() : this.hls(), TIMEOUT_MS[kind]);
        if (!this.stopped) return kind;
      } catch { /* fall through to the next path */ }
      this.teardown();
    }
    return null;
  }

  stop() { this.stopped = true; this.teardown(); this.video.remove(); }

  private teardown() {
    const u = this.unsub;
    this.unsub = undefined;
    u?.then((f) => f()).catch(() => {});
    this.pc?.close();
    this.pc = undefined;
    const s = this.video.srcObject as MediaStream | null;
    s?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
    if (this.video.getAttribute('src')) { this.video.removeAttribute('src'); this.video.load(); }
  }

  /** Resolves once the video is actually playing; rejects on a media error. */
  private playing(): Promise<void> {
    return new Promise((ok, no) => {
      const v = this.video;
      v.addEventListener('playing', () => ok(), { once: true });
      v.addEventListener('error', () => no(new Error('media')), { once: true });
      v.play?.()?.catch(() => {}); // muted autoplay is allowed; 'playing' decides
    });
  }

  private async webRtc(): Promise<void> {
    const h = this.h;
    const entity_id = this.entity;
    let cfg: { configuration?: RTCConfiguration; dataChannel?: string } = {};
    try { cfg = await h.callWS({ type: 'camera/webrtc/get_client_config', entity_id }); } catch { /* defaults */ }
    const pc = new RTCPeerConnection(cfg.configuration ?? {});
    this.pc = pc;
    if (cfg.dataChannel) pc.createDataChannel(cfg.dataChannel);
    const media = new MediaStream();
    pc.ontrack = (e) => { media.addTrack(e.track); };
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.addTransceiver('video', { direction: 'recvonly' });

    let session = '';
    const early: RTCIceCandidateInit[] = []; // local candidates found before HA names the session
    const send = (candidate: RTCIceCandidateInit) => h.callWS({ type: 'camera/webrtc/candidate', entity_id, session_id: session, candidate }).catch(() => {});
    pc.onicecandidate = (e) => {
      if (!e.candidate?.candidate) return;
      const c = e.candidate.toJSON();
      if (session) send(c); else early.push(c);
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (this.pc !== pc) throw new Error('stopped');
    this.video.srcObject = media;
    const play = this.playing();
    const failed = new Promise<never>((_, no) => {
      this.unsub = h.connection.subscribeMessage<{ type: string; session_id?: string; answer?: string; candidate?: unknown; message?: string }>(async (m) => {
        if (this.pc !== pc) return;
        if (m.type === 'session' && m.session_id) { session = m.session_id; early.splice(0).forEach(send); }
        else if (m.type === 'answer' && m.answer) { try { await pc.setRemoteDescription({ type: 'answer', sdp: m.answer }); } catch { no(new Error('answer')); } }
        else if (m.type === 'candidate') { const c = normCandidate(m.candidate); if (c) pc.addIceCandidate(c).catch(() => {}); }
        else if (m.type === 'error') no(new Error('offer'));
      }, { type: 'camera/webrtc/offer', entity_id, offer: offer.sdp ?? '' });
      this.unsub.catch(() => no(new Error('subscribe')));
      pc.addEventListener('iceconnectionstatechange', () => { if (pc.iceConnectionState === 'failed') no(new Error('ice')); });
    });
    await Promise.race([play, failed]);
  }

  private async hls(): Promise<void> {
    const r = await this.h.callWS<{ url: string }>({ type: 'camera/stream', entity_id: this.entity, format: 'hls' });
    if (this.stopped) throw new Error('stopped');
    const play = this.playing();
    this.video.src = streamUrl(this.h, r.url);
    await play;
  }
}
