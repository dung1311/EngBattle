export interface User {
  id: string;
  email: string;
  username?: string | null;
  display_name?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  avatar_initials?: string;
  avatar_url?: string | null;
  tier: "free" | "pro";
  role: "user" | "admin";
  is_pro: boolean;
  tier_expires_at?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface QuotaDetail {
  feature: string;
  name: string;
  used: number;
  limit: number;
  remaining: number;
  is_unlimited: boolean;
}

export interface UserQuotasResponse {
  tier: string;
  is_pro: boolean;
  tier_expires_at?: string | null;
  reset_at: string;
  quotas: QuotaDetail[];
}

export interface DemoFeatureResponse {
  message: string;
  quota?: QuotaDetail | null;
  user_tier: string;
}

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

export interface UpdateProfileRequest {
  display_name?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  avatar_url?: string | null;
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


