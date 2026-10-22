export interface User {
  id: string;
  email: string;
  username: string;
  full_name: string;
  avatar_initials: string;
  avatar_url?: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface UserLoginRequest {
  email: string;
  password: string;
}

export interface UserRegisterRequest {
  email: string;
  username: string;
  password: string;
  full_name: string;
}


