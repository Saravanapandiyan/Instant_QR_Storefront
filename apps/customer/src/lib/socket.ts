import { io, type Socket } from 'socket.io-client';
import { API_ORIGIN } from './apiBase';

let socketInstance: Socket | null = null;

export function getCustomerSocket(): Socket {
  if (!socketInstance) {
    const baseUrl = API_ORIGIN || undefined;
    const options = {
      // Under /api so the live proxy forwards it like every other API call (keep in step with the API)
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      autoConnect: true,
    };
    socketInstance = baseUrl ? io(baseUrl, options) : io(options);
  }
  return socketInstance;
}
