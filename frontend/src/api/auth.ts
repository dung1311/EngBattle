import { apiClient } from "./client";
import type {
  TokenResponse,
  User,
  UserLoginRequest,
  UserRegisterRequest,
} from "../types/auth";

export const authApi = {
  login: async (data: UserLoginRequest): Promise<TokenResponse> => {
    const response = await apiClient.post<TokenResponse>("/api/auth/login", data);
    return response.data;
  },

  register: async (data: UserRegisterRequest): Promise<User> => {
    const response = await apiClient.post<User>("/api/auth/register", data);
    return response.data;
  },
};
