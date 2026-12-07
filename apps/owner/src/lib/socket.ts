import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '../store/useAuthStore';

let socketInstance: Socket | null = null;

/** How many parts of the app currently want each room ("restaurant:<id>", "branch:<id>") */
const roomUsers = new Map<string, number>();

const roomKey = (kind: 'restaurant' | 'branch', id: string) => `${kind}:${id}`;

function emitJoin(socket: Socket, key: string) {
  const [kind, id] = key.split(':');
  socket.emit(`join:${kind}`, kind === 'restaurant' ? { restaurantId: id } : { branchId: id });
}

export function getOwnerSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      // Under /api so the live proxy forwards it like every other API call (keep in step with the API)
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      autoConnect: true,
      // The server only lets signed-in members into a restaurant's rooms. A function, so every
      // reconnect sends the current token.
      auth: (cb) => cb({ token: useAuthStore.getState().token || '' }),
    });
    // After a reconnect the server has forgotten our rooms: join every room still in use
    socketInstance.on('connect', () => {
      for (const key of roomUsers.keys()) emitJoin(socketInstance!, key);
    });
  }
  return socketInstance;
}

/**
 * Join a restaurant or outlet room for as long as the returned function is not called.
 * Several screens can share a room; it is only left when the last one lets go, so leaving the
 * Orders page never silences the new-order alert.
 */
export function joinRoom(kind: 'restaurant' | 'branch', id: string | null | undefined): () => void {
  if (!id) return () => undefined;
  const key = roomKey(kind, id);
  const socket = getOwnerSocket();
  const count = roomUsers.get(key) || 0;
  roomUsers.set(key, count + 1);
  if (count === 0 && socket.connected) emitJoin(socket, key);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (roomUsers.get(key) || 1) - 1;
    if (left > 0) {
      roomUsers.set(key, left);
      return;
    }
    roomUsers.delete(key);
    if (socketInstance?.connected) socketInstance.emit(`leave:${kind}`, kind === 'restaurant' ? { restaurantId: id } : { branchId: id });
  };
}

/** On sign-out / sign-in as someone else: drop the connection so nothing of the last account arrives */
export function resetOwnerSocket() {
  roomUsers.clear();
  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }
}
