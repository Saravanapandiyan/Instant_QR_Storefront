import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User, AuthResponse } from '@instant-qr/shared-types';
import { queryClient } from '../lib/queryClient';
import { useActiveStore } from './useActiveStore';
import { forgetStaffPush } from '../hooks/useStaffPush';
import { resetOwnerSocket } from '../lib/socket';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  setAuth: (data: AuthResponse) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      setAuth: (data: AuthResponse) => {
        // Clear previous user's query cache, live connection and active store
        try {
          resetOwnerSocket();
          queryClient.clear();
          useActiveStore.getState().resetActiveStore();
        } catch {
          // ignore
        }
        set({
          user: data.user,
          token: data.accessToken,
          isAuthenticated: true,
        });
      },

      setUser: (user: User) =>
        set({
          user,
        }),

      logout: () => {
        // This browser should stop getting the signed-out person's order alerts
        forgetStaffPush(get().token);
        // Wipe all cached data for previous session completely
        try {
          resetOwnerSocket();
          queryClient.clear();
          useActiveStore.getState().resetActiveStore();
        } catch {
          // ignore
        }
        set({
          user: null,
          token: null,
          isAuthenticated: false,
        });
      },
    }),
    {
      name: 'instant-qr-owner-auth',
    }
  )
);
