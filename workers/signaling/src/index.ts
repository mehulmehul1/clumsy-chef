export interface Env {
  BISTRO_ROOMS: DurableObjectNamespace;
}

type Role = 'host' | 'p1' | 'p2';

interface ClientMeta {
  role: Role;
}

/**
 * Cloudflare Worker entry point routing WebSocket handshakes and NAT-fallback relays
 * to the 1-room-per-code BistroSignalingRoom Durable Object.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'clumsychef-signaling' });
    }

    const match = url.pathname.match(/^\/ws\/([A-Z0-9]{4,8})$/i);
    if (!match) {
      return new Response('Use /ws/<ROOM_CODE>?role=host|p1|p2', { status: 404 });
    }

    const roomCode = match[1].toUpperCase();
    const id = env.BISTRO_ROOMS.idFromName(roomCode);
    const stub = env.BISTRO_ROOMS.get(id);
    return stub.fetch(request);
  },
};

export class BistroSignalingRoom implements DurableObject {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const roleParam = url.searchParams.get('role');
    const role: Role = roleParam === 'host' || roleParam === 'p1' || roleParam === 'p2' ? roleParam : 'p2';

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const existingRoles: Role[] = [];
    for (const peer of this.state.getWebSockets()) {
      const pMeta = peer.deserializeAttachment() as ClientMeta | null;
      if (pMeta?.role && !existingRoles.includes(pMeta.role)) {
        existingRoles.push(pMeta.role);
      }
    }

    this.state.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role } satisfies ClientMeta);

    // Inform newly joined client (e.g. TV Host starting after QR phones connected) of present peers
    if (existingRoles.length > 0) {
      try {
        server.send(JSON.stringify({ type: 'peer-list', roles: existingRoles }));
      } catch {
        // Ignore immediate close
      }
    }

    // Notify existing peers immediately when a partner joins
    this.broadcastExcept(server, JSON.stringify({ type: 'peer-joined', role }));

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const meta = ws.deserializeAttachment() as ClientMeta | null;
    if (typeof message !== 'string') {
      // Binary WebSocket NAT-fallback relay for 12-byte NetHandInput / snapshots
      this.broadcastExcept(ws, message);
      return;
    }

    // Relay JSON signaling envelopes (SDP offer/answer/ice & snapshot fallback)
    try {
      const parsed = JSON.parse(message) as Record<string, unknown>;
      parsed.fromRole = meta?.role ?? 'p2';
      this.broadcastExcept(ws, JSON.stringify(parsed), typeof parsed.targetRole === 'string' ? parsed.targetRole : undefined);
    } catch {
      this.broadcastExcept(ws, message);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const meta = ws.deserializeAttachment() as ClientMeta | null;
    this.broadcastExcept(ws, JSON.stringify({ type: 'peer-left', role: meta?.role ?? 'p2' }));
  }

  private broadcastExcept(sender: WebSocket, data: string | ArrayBuffer, targetRole?: string): void {
    for (const peer of this.state.getWebSockets()) {
      if (peer === sender) continue;
      if (targetRole) {
        const meta = peer.deserializeAttachment() as ClientMeta | null;
        if (meta?.role !== targetRole) continue;
      }
      try {
        peer.send(data);
      } catch {
        // Closed socket cleanup handled by runtime
      }
    }
  }
}
