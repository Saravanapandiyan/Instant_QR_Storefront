import { apiClient } from '../../../lib/api-client';
import { API_ENDPOINTS } from '../../../constants/api-endpoints';
import type {
  LoginInput,
  RegisterInput,
  AuthResponse,
  User,
  UpdateProfileInput,
  ChangePasswordInput,
} from '@instant-qr/shared-types';

export const authApi = {
  login: async (credentials: LoginInput): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.LOGIN, credentials);
  },

  register: async (data: RegisterInput): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.REGISTER, data);
  },

  getMe: async (): Promise<User> => {
    return apiClient.get<User>(API_ENDPOINTS.AUTH.ME);
  },

  updateProfile: async (data: UpdateProfileInput): Promise<User> => {
    return apiClient.patch<User>(API_ENDPOINTS.AUTH.UPDATE_PROFILE, data);
  },

  /** One-time code that signs another device in to this account */
  createQrLogin: async (): Promise<{ token: string; expiresAt: string }> => {
    return apiClient.post(API_ENDPOINTS.AUTH.QR_LOGIN_CREATE);
  },

  redeemQrLogin: async (token: string): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.QR_LOGIN_REDEEM, { token });
  },

  /** accessToken: a new sign-in for this device (sign-ins made with the old password stop working) */
  changePassword: async (data: ChangePasswordInput): Promise<{ message: string; accessToken?: string }> => {
    return apiClient.patch<{ message: string; accessToken?: string }>(API_ENDPOINTS.AUTH.CHANGE_PASSWORD, data);
  },
};

