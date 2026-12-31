import type { InputPollContext, InputProvider, NetHandInput } from '../core/input/InputTypes';
import {
  decodeNetHandInput,
  encodeNetHandInput,
  type NetStateSnapshot,
  type OnlineRole,
} from './NetProtocol';

export type NetConnectionStatus = 'offline' | 'connecting' | 'p2p-connected' | 'relay-connected';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function getDefaultSignalingUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const override = window.localStorage.getItem('clumsychef_signaling_url');
    if (override && override.startsWith('ws')) return override;
  } catch {
    // Ignore storage failures
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

/**
 * WebRTC Peer-to-Peer transport + Cloudflare Worker signaling client + NAT WebSocket / local BroadcastChannel
 * fallback. Sends 12-byte binary NetHandInput packets @ 60Hz andHost state snapshots @ 30Hz.
 */
export class WebRtcNetProvider implements InputProvider {
  public readonly id = 'webrtc-net';

  public role: OnlineRole = 'local';
  public status: NetConnectionStatus = 'offline';
  public roomCode = '';
  public signalingBaseUrl = getDefaultSignalingUrl();

  public latestRemoteP1: NetHandInput | null = null;
  public latestRemoteP2: NetHandInput | null = null;
  public latestRemoteP2Flags = { leftStickSteerOverride: false };
  public latestStateSnapshot: NetStateSnapshot | null = null;
  public pendingEmotes: Array<{ player: 1 | 2; emoteId: number }> = [];
  public lastRttMs = 0;

  private ws: WebSocket | null = null;
  private readonly peers = new Map<string, RTCPeerConnection>();
  private readonly channels = new Map<string, RTCDataChannel>();
  private bc: BroadcastChannel | null = null;
  private p2pTimeoutId: number | null = null;
  private outSeq = 1;
  private lastAckRemoteSeqP1 = 0;
  private lastAckRemoteSeqP2 = 0;
  private lastSnapshotSentMs = 0;

  private hasOpenChannel(): boolean {
    for (const ch of this.channels.values()) {
      if (ch.readyState === 'open') return true;
    }
    return false;
  }

  constructor() {}

  public getInviteUrl(ctrlRole?: 'p1' | 'p2'): string {
    if (typeof window === 'undefined') return `?join=${this.roomCode}`;
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('join', this.roomCode || 'ABCD');
    if (ctrlRole) {
      url.searchParams.set('ctrl', ctrlRole);
    }
    return url.toString();
  }

  public startHost(role: 'host-p1' | 'tv-host' = 'host-p1', customCode?: string): string {
    this.disconnect();
    this.role = role;
    this.roomCode = (customCode || generateRoomCode()).toUpperCase();
    this.status = 'connecting';
    this.connectLocalLoopback();
    this.connectSignaling('host');
    return this.roomCode;
  }

  public joinRoom(
    roomCode: string,
    role: 'guest-p2' | 'qr-pad-p1' | 'qr-pad-p2' = 'guest-p2'
  ): void {
    this.disconnect();
    this.role = role;
    this.roomCode = roomCode.trim().toUpperCase().replace(/^BISTRO-/, '') || 'ABCD';
    this.status = 'connecting';
    this.connectLocalLoopback();
    const wsRole = role === 'qr-pad-p1' ? 'p1' : 'p2';
    this.connectSignaling(wsRole);
  }

  public disconnect(): void {
    if (this.p2pTimeoutId !== null) {
      window.clearTimeout(this.p2pTimeoutId);
      this.p2pTimeoutId = null;
    }
    for (const ch of this.channels.values()) {
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
    for (const pc of this.peers.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    try {
      this.bc?.close();
    } catch {
      // ignore
    }
    this.channels.clear();
    this.peers.clear();
    this.ws = null;
    this.bc = null;
    this.role = 'local';
    this.status = 'offline';
    this.roomCode = '';
    this.latestRemoteP1 = null;
    this.latestRemoteP2 = null;
    this.latestStateSnapshot = null;
    this.pendingEmotes = [];
    this.lastAckRemoteSeqP1 = 0;
    this.lastAckRemoteSeqP2 = 0;
  }

  private connectLocalLoopback(): void {
    if (typeof BroadcastChannel === 'undefined' || !this.roomCode) return;
    try {
      this.bc = new BroadcastChannel(`clumsychef_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const msg = ev.data as { senderRole?: OnlineRole; packet?: ArrayBuffer; snapshot?: NetStateSnapshot; handRole?: 1 | 2 };
        if (!msg || msg.senderRole === this.role) return;
        if (this.status === 'connecting') {
          this.status = 'p2p-connected';
        }
        if (msg.packet instanceof ArrayBuffer) {
          this.handleBinaryPacket(msg.packet, msg.handRole ?? (msg.senderRole === 'qr-pad-p1' ? 1 : 2));
        } else if (msg.snapshot && msg.snapshot.type === 'state' && this.role === 'guest-p2') {
          this.latestStateSnapshot = msg.snapshot;
        }
      };
    } catch {
      // Ignore BroadcastChannel restriction
    }
  }

  private connectSignaling(wsRole: 'host' | 'p1' | 'p2'): void {
    if (typeof WebSocket === 'undefined') return;
    // Skip external dialing during offline/localhost dev or OpenGame sandbox unless overridden via localStorage
    const hasCustomSignaling = (() => {
      try {
        return Boolean(window.localStorage.getItem('clumsychef_signaling_url'));
      } catch {
        return false;
      }
    })();
    if (
      !this.signalingBaseUrl ||
      (typeof window !== 'undefined' &&
        (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
        !hasCustomSignaling)
    ) {
      return;
    }

    try {
      const target = `${this.signalingBaseUrl.replace(/\/$/, '')}/ws/${this.roomCode}?role=${wsRole}`;
      const ws = new WebSocket(target);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (wsRole !== 'host') {
          void this.initiatePeerConnection(wsRole, 'host');
        }
        // Fallback smoothly to WS relay if WebRTC P2P takes >2.5s behind strict NAT
        this.p2pTimeoutId = window.setTimeout(() => {
          if (!this.hasOpenChannel() && this.ws?.readyState === WebSocket.OPEN) {
            this.status = 'relay-connected';
          }
        }, 2500);
      };

      ws.onmessage = async (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          this.handleBinaryPacket(ev.data, 2);
          return;
        }
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'state' && this.role === 'guest-p2') {
            this.latestStateSnapshot = msg as unknown as NetStateSnapshot;
            return;
          }
          if (msg.type === 'peer-list' && wsRole === 'host' && Array.isArray(msg.roles)) {
            for (const r of msg.roles) {
              if (r === 'p1' || r === 'p2') {
                void this.initiatePeerConnection('host', r);
              }
            }
            return;
          }
          if (msg.type === 'peer-joined' && wsRole === 'host') {
            const joinedRole = typeof msg.role === 'string' ? msg.role : 'p2';
            if (joinedRole !== 'host') {
              void this.initiatePeerConnection('host', joinedRole);
            }
            return;
          }
          await this.handleSignalingEnvelope(msg);
        } catch {
          // Ignore malformed envelopes
        }
      };

      ws.onerror = () => {
        if (this.status === 'connecting' && this.bc) {
          // BroadcastChannel remains active for local tab testing
        }
      };
    } catch {
      // Ignore WebSocket errors gracefully
    }
  }

  private getOrCreatePeer(peerRole: string): RTCPeerConnection | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peers.get(peerRole);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.peers.set(peerRole, pc);
    pc.onicecandidate = (e) => {
      if (e.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate, targetRole: peerRole }));
      }
    };
    pc.ondatachannel = (ev) => this.attachDataChannel(peerRole, ev.channel);
    return pc;
  }

  private async initiatePeerConnection(localWsRole: 'host' | 'p1' | 'p2', targetRole = 'p2'): Promise<void> {
    const pc = this.getOrCreatePeer(targetRole);
    if (!pc) return;

    if (localWsRole === 'host' && !this.channels.has(targetRole)) {
      const channel = pc.createDataChannel('bistro-udp', { ordered: false, maxRetransmits: 0 });
      this.attachDataChannel(targetRole, channel);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.ws?.send(JSON.stringify({ type: 'offer', sdp: offer, targetRole }));
    }
  }

  private attachDataChannel(peerRole: string, channel: RTCDataChannel): void {
    channel.binaryType = 'arraybuffer';
    this.channels.set(peerRole, channel);
    channel.onopen = () => {
      this.status = 'p2p-connected';
    };
    channel.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        const fallbackRole: 1 | 2 = peerRole === 'p1' ? 1 : 2;
        this.handleBinaryPacket(ev.data, fallbackRole);
      } else {
        try {
          const parsed = JSON.parse(String(ev.data)) as NetStateSnapshot;
          if (parsed.type === 'state' && this.role === 'guest-p2') {
            this.latestStateSnapshot = parsed;
          }
        } catch {
          // ignore
        }
      }
    };
  }

  private async handleSignalingEnvelope(msg: Record<string, unknown>): Promise<void> {
    const peerRole = typeof msg.fromRole === 'string' ? msg.fromRole : 'host';
    const pc = this.getOrCreatePeer(peerRole);
    if (!pc) return;

    if (msg.type === 'offer' && msg.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.ws?.send(JSON.stringify({ type: 'answer', sdp: answer, targetRole: peerRole }));
    } else if (msg.type === 'answer' && msg.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
    } else if (msg.type === 'ice' && msg.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
    }
  }

  public handleBinaryPacket(buf: ArrayBuffer, fallbackHandPlayer: 1 | 2): void {
    if (buf.byteLength < 12) return;
    const decoded = decodeNetHandInput(buf);
    const handPlayer: 1 | 2 = this.role === 'tv-host' ? decoded.handRole : fallbackHandPlayer;
    if (handPlayer === 1) {
      if (decoded.seq <= this.lastAckRemoteSeqP1) return;
      this.lastAckRemoteSeqP1 = decoded.seq;
      this.latestRemoteP1 = decoded;
    } else {
      if (decoded.seq <= this.lastAckRemoteSeqP2) return;
      this.lastAckRemoteSeqP2 = decoded.seq;
      this.latestRemoteP2 = decoded;
      this.latestRemoteP2Flags.leftStickSteerOverride = decoded.leftStickSteerOverride;
    }
    if (decoded.emoteId && decoded.emoteId >= 1 && decoded.emoteId <= 4) {
      this.pendingEmotes.push({ player: handPlayer, emoteId: decoded.emoteId });
    }
  }

  public sendLocalHandInput(
    input: Omit<NetHandInput, 'seq'>,
    leftStickSteerOverride = false,
    handRole: 1 | 2 = 2
  ): number {
    const seq = this.outSeq++;
    const packet = encodeNetHandInput({ ...input, seq }, leftStickSteerOverride, handRole);
    let sentP2P = false;
    for (const ch of this.channels.values()) {
      if (ch.readyState === 'open') {
        ch.send(packet);
        sentP2P = true;
      }
    }
    if (!sentP2P && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(packet);
    }
    this.bc?.postMessage({ senderRole: this.role, packet, handRole });
    return seq;
  }

  public sendStateSnapshot(snapshot: NetStateSnapshot): void {
    const now = performance.now();
    if (now - this.lastSnapshotSentMs < 30) return; // ~33Hz compact snapshot stream
    this.lastSnapshotSentMs = now;
    const payload = JSON.stringify(snapshot);
    let sentP2P = false;
    for (const ch of this.channels.values()) {
      if (ch.readyState === 'open') {
        ch.send(payload);
        sentP2P = true;
      }
    }
    if (!sentP2P && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    }
    this.bc?.postMessage({ senderRole: this.role, snapshot });
  }

  public getLastAckSeqP2(): number {
    return this.lastAckRemoteSeqP2;
  }

  public reset(): void {
    this.pendingEmotes = [];
  }

  public poll(_ctx: InputPollContext): void {
    // Net channels are injected via InputManager role-enforcement & remote feed
  }
}
