import type { User } from "../../../types/user";

export type {
  QuotaDetail,
  UserQuotasResponse,
  DemoFeatureResponse,
  UpdateProfileRequest,
} from "../../profile/types";

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
  refresh_token?: string | null;
}

export interface UserLoginRequest {
  email: string;
  password: string;
}

export interface UserRegisterRequest {
  username: string;
  email: string;
  password: string;
}


export interface GoogleAuthRequest {
  id_token: string;
}

export interface GoogleConfigResponse {
  client_id: string;
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export interface ResendOtpRequest {
  email: string;
}

export interface RefreshTokenRequest {
  refresh_token?: string | null;
}

export interface MessageResponse {
  message: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface VerifyResetOtpRequest {
  email: string;
  otp: string;
}

export interface VerifyResetOtpResponse {
  reset_token: string;
  message: string;
}

export interface ResetPasswordRequest {
  reset_token?: string;
  email?: string;
  otp?: string;
  new_password: string;
}


