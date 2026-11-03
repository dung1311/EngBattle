import { apiClient } from "../../../lib/apiClient";
import { waitForAITask, type AITask } from "../../../lib/aiTask";
import type {
    RoomSummary,
    CreateRoomPayload,
    JoinRoomPayload,
    RoomDetail,
    RoomTopic,
} from "../types";

export const roomApi = {
    /**
     * Fetch list of active public waiting rooms with optional difficulty and topic filters.
     */
    getWaitingRooms: async (
        limit: number = 50,
        offset: number = 0,
        difficulty?: string,
        topic?: string
    ): Promise<RoomSummary[]> => {
        const response = await apiClient.get<RoomSummary[]>("/rooms", {
            params: {
                limit,
                offset,
                difficulty: difficulty || undefined,
                topic: topic || undefined,
            },
        });
        return response.data;
    },

    /**
     * Create a new battle room.
     */
    createRoom: async (payload: CreateRoomPayload): Promise<RoomDetail> => {
        if (payload.is_ai_generated) {
            const response = await apiClient.post<AITask<RoomDetail>>("/rooms", payload);
            return waitForAITask(response.data);
        }
        const response = await apiClient.post<RoomDetail>("/rooms", payload);
        return response.data;
    },

    /**
     * Join an existing battle room with room code and optional password.
     */
    joinRoom: async (payload: JoinRoomPayload): Promise<RoomDetail> => {
        const response = await apiClient.post<RoomDetail>("/rooms/join", payload);
        return response.data;
    },

    /**
     * Fetch detailed room data by 6-character room code.
     */
    getRoomDetail: async (roomCode: string): Promise<RoomDetail> => {
        const response = await apiClient.get<RoomDetail>(`/rooms/${roomCode.toUpperCase()}`);
        return response.data;
    },

    /**
     * Toggle player ready status in waiting room.
     */
    toggleReady: async (roomCode: string, isReady: boolean): Promise<RoomDetail> => {
        const response = await apiClient.post<RoomDetail>(`/rooms/${roomCode.toUpperCase()}/ready`, {
            is_ready: isReady,
        });
        return response.data;
    },

    /**
     * Host triggers battle start.
     */
    startBattle: async (roomCode: string): Promise<RoomDetail> => {
        const response = await apiClient.post<RoomDetail>(`/rooms/${roomCode.toUpperCase()}/start`);
        return response.data;
    },

    /**
     * Leave waiting room.
     */
    leaveRoom: async (roomCode: string): Promise<{ success: boolean; message: string }> => {
        const response = await apiClient.post<{ success: boolean; message: string }>(
            `/rooms/${roomCode.toUpperCase()}/leave`
        );
        return response.data;
    },

    /**
     * Heartbeat pulse to prevent room from becoming stale.
     */
    heartbeat: async (roomCode: string): Promise<{ alive: boolean }> => {
        const response = await apiClient.post<{ alive: boolean }>(
            `/rooms/${roomCode.toUpperCase()}/heartbeat`
        );
        return response.data;
    },

    /**
     * Host kicks a player from waiting room, optionally blocking them from rejoining.
     */
    kickPlayer: async (roomCode: string, targetUserId: string, block = false): Promise<RoomDetail> => {
        const response = await apiClient.post<RoomDetail>(
            `/rooms/${roomCode.toUpperCase()}/kick`,
            { target_user_id: targetUserId, block }
        );
        return response.data;
    },

    /**
     * Host updates room privacy (switch between Public and Private with password).
     */
    updatePrivacy: async (
        roomCode: string,
        payload: { has_password: boolean; password?: string | null; match_duration_minutes?: number }
    ): Promise<RoomDetail> => {
        const response = await apiClient.patch<RoomDetail>(
            `/rooms/${roomCode.toUpperCase()}/privacy`,
            payload
        );
        return response.data;
    },

    /**
     * Host updates room settings (match duration and/or privacy with password).
     */
    updateSettings: async (
        roomCode: string,
        payload: {
            has_password?: boolean;
            password?: string | null;
            match_duration_minutes?: number;
        }
    ): Promise<RoomDetail> => {
        const response = await apiClient.patch<RoomDetail>(
            `/rooms/${roomCode.toUpperCase()}/settings`,
            payload
        );
        return response.data;
    },

    /**
     * Fetch list of available exam topics.
     */
    getTopics: async (): Promise<RoomTopic[]> => {
        const response = await apiClient.get<RoomTopic[]>("/rooms/topics");
        return response.data;
    },
};

