import { io, type Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getOwnerSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      // Under /api so the live proxy forwards it like every other API call (keep in step with the API)
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      autoConnect: true,
    });
  }
  return socketInstance;
}
