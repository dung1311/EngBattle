export interface AdminAISettings {
    model_name: string;
    key_count: number;
    api_keys_masked: string[];
    temperature_eval: number;
    temperature_gen: number;
    cooldown_seconds?: number;
    updated_at: string | null;
}

export interface UpdateAdminAISettingsPayload {
    model_name?: string;
    api_keys?: string[];
    temperature_eval?: number;
    temperature_gen?: number;
    cooldown_seconds?: number;
}

export interface AdminRecentRoomItem {
    id: string;
    room_code: string;
    name: string;
    status: "waiting" | "in_progress" | "evaluating" | "pending_evaluation" | "finished";
    sentence_count: number;
    participant_count: number;
    created_at: string | null;
    evaluation_error: string | null;
}

export interface AdminStats {
    total_users: number;
    pro_users_count: number;
    free_users_count: number;
    total_exams: number;
    total_rooms: number;
    active_rooms_count: number;
    pending_rooms_count: number;
    recent_rooms: AdminRecentRoomItem[];
    ai_status: {
        model_name: string;
        key_count: number;
        has_keys: boolean;
        pending_evaluations: number;
    };
}

export interface GeneratedSentence {
    order_index: number;
    content_vi: string;
    reference_translations: string[];
    key_vocabulary: string[];
    hint?: string | null;
}

export interface ExamGenerationData {
    title: string;
    topic: string;
    difficulty: string;
    context_text: string;
    sentences: GeneratedSentence[];
}

export interface GenerateExamResponse {
    success: boolean;
    exam_id: string | null;
    data: ExamGenerationData;
}

export interface RetryPendingResponse {
    total_pending: number;
    success_count: number;
    failed_count: number;
}

export interface AdminUserItem {
    id: string;
    email: string;
    display_name: string | null;
    avatar_url: string | null;
    role: "admin" | "user";
    tier: "free" | "pro";
    is_pro: boolean;
    is_active: boolean;
    created_at: string | null;
}

export interface AdminUserListResponse {
    total: number;
    page: number;
    limit: number;
    items: AdminUserItem[];
}

export interface AdminUserDetailResponse {
    id: string;
    email: string;
    display_name: string | null;
    avatar_url: string | null;
    role: "admin" | "user";
    tier: "free" | "pro";
    is_pro: boolean;
    is_active: boolean;
    gender: string | null;
    birth_date: string | null;
    tier_expires_at: string | null;
    is_google_linked: boolean;
    has_password: boolean;
    battles_count: number;
    created_at: string | null;
    updated_at: string | null;
}

export interface AdminRoomListResponse {
    total: number;
    page: number;
    limit: number;
    items: AdminRecentRoomItem[];
}

