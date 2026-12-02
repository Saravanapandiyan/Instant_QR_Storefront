import { io, type Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

function getSocketBaseUrl(): string | undefined {
  const apiBase = (import.meta.env as any).VITE_API_BASE_URL as string | undefined;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    try {
      return new URL(apiBase).origin;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function getCustomerSocket(): Socket {
  if (!socketInstance) {
    const baseUrl = getSocketBaseUrl();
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
