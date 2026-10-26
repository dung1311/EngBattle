export interface RoomSummary {
    id: string;
    room_code: string;
    name: string;
    host_id: string;
    host_name: string;
    host_avatar_url?: string | null;
    host_is_pro?: boolean;
    topic?: string | null;
    difficulty?: string | null;
    exam_title?: string | null;
    sentence_count: number;
    max_players: number;
    current_players: number;
    has_password: boolean;
    status: string;
    match_duration_minutes: number;
    created_at: string;
}

export interface CreateRoomPayload {
    name: string;
    sentence_count?: number;
    password?: string;
    max_players?: number;
    match_duration_minutes?: number;
    topic?: string;
    difficulty?: string;
    exam_id?: string;
    is_ai_generated?: boolean;
}

export interface JoinRoomPayload {
    room_code: string;
    password?: string;
}

export interface ParticipantInfo {
    id: string;
    user_id: string;
    display_name?: string | null;
    avatar_url?: string | null;
    avatar_initials: string;
    tier: string;
    is_pro: boolean;
    role: "host" | "player" | "spectator";
    is_ready: boolean;
    current_sentence_index: number;
    status: string;
    joined_at: string;
}

export interface RoomDetail {
    id: string;
    room_code: string;
    name: string;
    host_id: string;
    exam_id?: string | null;
    sentence_count: number;
    max_players: number;
    has_password: boolean;
    status: string;
    match_duration_minutes: number;
    started_at?: string | null;
    finished_at?: string | null;
    created_at: string;
    participants: ParticipantInfo[];
    exam?: {
        id: string;
        title: string;
        description?: string | null;
        topic?: string | null;
        difficulty?: string | null;
        sentence_count: number;
    } | null;
}

export interface RoomTopic {
    topic: string;
    name_vi: string;
    name_en: string;
    exam_count: number;
}
