import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { adminAuth } from '../lib/firebase-admin.ts';
import { syncFirebaseUserToDb, type UserRole } from '../middleware/auth.ts';

interface AuthenticatedClient {
  ws: WebSocket;
  userId: number;
  role: UserRole;
  channels: Set<string>;
}

const clients = new Set<AuthenticatedClient>();

export function initRealtimeServer(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname !== '/ws') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let clientRecord: AuthenticatedClient | null = null;

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          channel?: string;
        };

        if (msg.type === 'auth' && msg.token) {
          const decoded = await adminAuth.verifyIdToken(msg.token);
          const dbUser = await syncFirebaseUserToDb(decoded);
          clientRecord = {
            ws,
            userId: dbUser.id,
            role: dbUser.role,
            channels: new Set([`user:${dbUser.id}`, `role:${dbUser.role}`]),
          };
          clients.add(clientRecord);
          ws.send(
            JSON.stringify({
              type: 'auth:ok',
              userId: dbUser.id,
              role: dbUser.role,
            }),
          );
          return;
        }

        if (msg.type === 'subscribe' && msg.channel && clientRecord) {
          // Only allow subscribing to order channels or role-permitted channels
          if (
            msg.channel.startsWith('order:') ||
            msg.channel === 'delivery:pool' ||
            clientRecord.role === 'founder' ||
            clientRecord.role === 'super_admin' ||
            clientRecord.role === 'admin' ||
            msg.channel.startsWith('restaurant:')
          ) {
            clientRecord.channels.add(msg.channel);
          }
        }
      } catch {
        // Ignore malformed messages without crashing socket server
      }
    });

    ws.on('close', () => {
      if (clientRecord) {
        clients.delete(clientRecord);
      }
    });
  });
}

export function broadcastEvent(
  channels: string[],
  eventType: string,
  payload: Record<string, unknown>,
): void {
  const message = JSON.stringify({
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });

  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    const isAdmin =
      client.role === 'founder' || client.role === 'super_admin' || client.role === 'admin';
    const matchesChannel = channels.some((ch) => client.channels.has(ch));
    if (isAdmin || matchesChannel) {
      client.ws.send(message);
    }
  }
}
