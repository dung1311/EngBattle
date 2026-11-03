export type AIActionType =
    | "evaluation"
    | "exam_generation"
    | "writing_guide_generation"
    | "writing_grading"
    | "writing_rewrite"
    | "writing_draft_feedback";

export type AIThinkingLevel = "minimal" | "low" | "medium" | "high";

export interface AIModelPrice {
    input_per_1m_usd: number;
    cached_input_per_1m_usd: number;
    output_per_1m_usd: number;
}

export interface AdminAISettings {
    models: Record<AIActionType, string>;
    model_pricing: Record<string, AIModelPrice>;
    key_count: number;
    api_keys_masked: string[];
    temperature_eval: number;
    temperature_gen: number;
    cooldown_seconds?: number;
    thinking_levels: Record<AIActionType, AIThinkingLevel>;
    updated_at: string | null;
}

export interface UpdateAdminAISettingsPayload {
    models?: Record<AIActionType, string>;
    model_pricing?: Record<string, AIModelPrice>;
    api_keys?: string[];
    temperature_eval?: number;
    temperature_gen?: number;
    cooldown_seconds?: number;
    thinking_levels?: Record<AIActionType, AIThinkingLevel>;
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
        model_names: string[];
        key_count: number;
        has_keys: boolean;
        pending_evaluations: number;
    };
}

export type AdminAIStatsWindowDays = 1 | 7 | 30;

export interface AdminAIUsageGroup {
    key: string | null;
    calls: number;
    success_calls: number;
    failed_calls: number;
    users: number;
    prompt_tokens: number;
    cached_tokens: number;
    output_tokens: number;
    thoughts_tokens: number;
    estimated_cost_usd: number;
}

export interface AdminAIStats {
    days: AdminAIStatsWindowDays | null;
    total_calls: number;
    success_calls: number;
    failed_calls: number;
    estimated_cost_usd: number;
    pricing: Record<string, AIModelPrice>;
    unpriced_models: string[];
    by_tier: AdminAIUsageGroup[];
    by_action: AdminAIUsageGroup[];
}

export interface GeneratedSentence {
    content_vi: string;
    reference_translations: string[];
    key_vocabulary: string[];
    hint?: string | null;
}

export interface ExamGenerationData {
    title: string;
    topic: string;
    context_text: string;
    sentences: GeneratedSentence[];
}

export interface GenerateExamResponse {
    success: boolean;
    exam_id: string | null;
    difficulty: string;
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

export type AdminExamSource = "material" | "admin" | "user";

export interface AdminExamItem {
    id: string;
    title: string;
    topic: string;
    difficulty: string;
    sentence_count: number;
    is_published: boolean;
    source: AdminExamSource;
    room_count: number;
    created_at: string | null;
}

export interface AdminExamListResponse {
    total: number;
    page: number;
    limit: number;
    items: AdminExamItem[];
}

export interface AdminExamSentence {
    id: string;
    order_index: number;
    content_vi: string;
    hint: string | null;
    key_vocabulary: string[] | null;
    reference_translations: string[];
}

export interface AdminExamDetail extends AdminExamItem {
    context_text: string;
    sentences: AdminExamSentence[];
}

export interface PlanSettings {
    free_match_daily_limit: number;
    room_free_max_players: number;
    room_pro_max_players: number;
    ai_exam_gen_free_daily_limit: number;
    ai_exam_gen_pro_daily_limit: number;
    writing_practice_free_daily_limit: number;
    writing_practice_pro_daily_limit: number;
    writing_mock_free_daily_limit: number;
    writing_mock_pro_daily_limit: number;
    writing_draft_feedback_free_limit: number;
    writing_draft_feedback_pro_limit: number;
    writing_draft_feedback_free_daily_limit: number;
    writing_draft_feedback_pro_daily_limit: number;
    plan_price_pro_1m: number;
    plan_price_pro_6m: number;
    plan_price_pro_1y: number;
}
