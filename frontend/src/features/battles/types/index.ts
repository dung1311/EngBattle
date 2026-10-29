export interface ExamSentence {
    id: string;
    order_index: number;
    content_vi: string;
    hint?: string | null;
    key_vocabulary?: string[] | null;
}

export interface BattleExam {
    room_code: string;
    room_name: string;
    context_text: string;
    total_sentences: number;
    match_duration_minutes: number;
    started_at?: string | null;
    remaining_seconds?: number | null;
    is_submitted?: boolean;
    user_submissions?: Record<number, string>;
    sentences: ExamSentence[];
}

export interface SubmitSentencePayload {
    sentence_index: number;
    sentence_id: string;
    translated_text: string;
    time_spent_seconds: number;
    is_completed?: boolean;
}

export interface SubmitSentenceResponse {
    success: boolean;
    sentence_index: number;
    is_all_completed: boolean;
    user_completed: boolean;
    message: string;
}

export interface ParticipantProgress {
    user_id: string;
    display_name: string;
    avatar_url?: string | null;
    avatar_initials: string;
    current_sentence_index: number;
    total_sentences: number;
    is_completed: boolean;
    status: string;
}

export interface BattleProgress {
    room_code: string;
    status: string;
    participants: ParticipantProgress[];
    remaining_seconds?: number | null;
}

export interface SentenceEvaluationItem {
    sentence_index: number;
    content_vi: string;
    user_translation: string;
    reference_translation: string;
    ai_suggestion: string;
    score: number;
    feedback: string;
}

export interface PlayerResultItem {
    user_id: string;
    display_name: string;
    avatar_url?: string | null;
    avatar_initials: string;
    tier: string;
    rank: number;
    total_score: number;
    accuracy_score: number;
    grammar_score: number;
    vocabulary_score: number;
    naturalness_score: number;
    ai_feedback_summary: string;
    strengths: string[];
    areas_for_improvement: string[];
    sentence_evaluations: SentenceEvaluationItem[];
}

export interface BattleResult {
    room_code: string;
    room_name: string;
    status: string;
    winner_name?: string | null;
    is_tie: boolean;
    context_text?: string | null;
    results: PlayerResultItem[];
    evaluated_at?: string | null;
}

export interface BattleHistoryOpponentSummary {
    user_id: string;
    display_name: string;
    avatar_url: string | null;
    avatar_initials: string;
    score: number | null;
    rank: number | null;
}

export interface BattleHistoryItem {
    room_code: string;
    room_name: string;
    topic: string | null;
    difficulty: string | null;
    sentence_count: number;
    match_duration_minutes: number;
    status: string; // "finished" | "pending_evaluation"
    played_at: string;
    user_score: number | null;
    user_rank: number | null;
    outcome: "win" | "loss" | "tie" | null;
    opponents: BattleHistoryOpponentSummary[];
}

export interface BattleHistoryListResponse {
    total: number;
    page: number;
    limit: number;
    items: BattleHistoryItem[];
}
