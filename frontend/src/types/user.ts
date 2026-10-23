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
