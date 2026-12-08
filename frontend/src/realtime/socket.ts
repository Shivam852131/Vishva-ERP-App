import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '@/src/config/env';
import { getToken } from '@/src/api';

let socketPromise: Promise<Socket | null> | null = null;
let currentSocket: Socket | null = null;
const activeListeners = new Set<{ event: string; handler: (payload: any) => void }>();

async function createSocket(): Promise<Socket | null> {
  if (!SOCKET_URL) return null;
  try {
    const token = await getToken();
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: { token: token || '' },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });
    socket.on('connect_error', () => {});
    for (const entry of activeListeners) {
      socket.on(entry.event, entry.handler);
    }
    currentSocket = socket;
    return socket;
  } catch {
    return null;
  }
}

export async function connectRealtime(): Promise<Socket | null> {
  if (!socketPromise) socketPromise = createSocket();
  return socketPromise;
}

export function subscribeRealtime<T = any>(event: string, handler: (payload: T) => void) {
  let active = true;
  const entry = { event, handler: handler as (payload: any) => void };
  activeListeners.add(entry);

  connectRealtime()
    .then(socket => {
      if (!active || !socket) return;
      socket.off(entry.event, entry.handler);
      socket.on(entry.event, entry.handler);
    })
    .catch(() => {});

  return () => {
    active = false;
    activeListeners.delete(entry);
    if (currentSocket) currentSocket.off(entry.event, entry.handler);
  };
}

export function disconnectRealtime() {
  if (currentSocket) {
    currentSocket.disconnect();
    currentSocket = null;
  }
  socketPromise = null;
}

export async function reconnectRealtime() {
  disconnectRealtime();
  return connectRealtime();
}
