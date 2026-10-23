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

export interface UpdateProfileRequest {
  display_name?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  avatar_url?: string | null;
}
