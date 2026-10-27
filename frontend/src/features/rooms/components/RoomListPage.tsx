import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
    Swords,
    Search,
    Plus,
    RotateCw,
    PanelLeft,
    PanelLeftClose,
    Users,
    Info,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { RoomSummary, RoomDetail } from "../types";
import { roomApi } from "../api/roomApi";
import { CreateRoomModal } from "./CreateRoomModal";
import { FindRoomModal } from "./FindRoomModal";
import { RoomInfoModal } from "./RoomInfoModal";
import { getErrorMessage } from "../../../lib/apiClient";

interface RoomListPageProps {
    currentUser: User;
    onEnterRoom?: (room: RoomDetail) => void;
    roomAlertMessage?: string | null;
    onClearRoomAlert?: () => void;
    onUpgradePro?: () => void;
}

const TOPIC_NAMES: Record<string, string> = {
    education: "Giáo dục",
    education_work: "Giáo dục & Việc làm",
    technology: "Công nghệ",
    technology_media: "Công nghệ & Truyền thông",
    environment: "Môi trường",
    environment_nature: "Môi trường & Tự nhiên",
    health: "Sức khỏe",
    health_lifestyle: "Sức khỏe & Đời sống",
    economy_business: "Kinh tế & Kinh doanh",
    culture_history: "Văn hóa & Lịch sử",
    tourism_transport: "Du lịch & Giao thông",
    government_society: "Chính phủ & Xã hội",
    family_children: "Gia đình & Trẻ em",
    crime_law: "Tội phạm & Luật pháp",
};

const getTopicDisplayName = (topic?: string | null): string => {
    if (!topic) return "Ngẫu nhiên";
    const key = topic.trim().toLowerCase();
    return TOPIC_NAMES[key] || TOPIC_NAMES[topic] || topic;
};

export const RoomListPage: React.FC<RoomListPageProps> = ({
    currentUser,
    onEnterRoom,
    roomAlertMessage,
    onClearRoomAlert,
    onUpgradePro,
}) => {
    const [rooms, setRooms] = useState<RoomSummary[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
    const [isFindModalOpen, setIsFindModalOpen] = useState<boolean>(false);
    const [selectedRoom, setSelectedRoom] = useState<RoomSummary | null>(null);
    const [joiningCode, setJoiningCode] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Sidebar state: toggled with single button as designed in Figma (#39:447 & #3:5426)
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
    const [activeNav, setActiveNav] = useState<"battle" | "learning">("battle");

    // Fetch open waiting rooms
    const fetchRooms = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const data = await roomApi.getWaitingRooms(50, 0);
            setRooms(data);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchRooms();
        // Auto refresh room list every 10 seconds when tab is active
        const timer = setInterval(() => {
            if (document.hidden) return;
            roomApi
                .getWaitingRooms(50, 0)
                .then(setRooms)
                .catch(() => { });
        }, 10000);

        const handleVisibilityChange = () => {
            if (!document.hidden) {
                roomApi
                    .getWaitingRooms(50, 0)
                    .then(setRooms)
                    .catch(() => { });
            }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, [fetchRooms]);

    // Rule: Hide rooms with passwords (only public rooms are shown in room list)
    const publicRooms = useMemo(() => {
        return rooms.filter((r) => !r.has_password);
    }, [rooms]);

    const filteredRooms = publicRooms;

    // Handle join room with optional password
    const handleJoinRoom = async (roomCode: string, password?: string) => {
        setJoiningCode(roomCode);
        setError(null);
        try {
            const room = await roomApi.joinRoom({
                room_code: roomCode,
                password,
            });
            setSelectedRoom(null);
            if (onEnterRoom) {
                onEnterRoom(room);
            }
        } catch (err) {
            setError(getErrorMessage(err));
            throw err;
        } finally {
            setJoiningCode(null);
        }
    };

    return (
        <div className="w-full flex-1 flex flex-col bg-brand-canvas animate-fadeIn min-w-0">
            {/* Main Content Area with Sidebar Layout (Figma Frame #39:466) */}
            <div className="flex-1 flex w-full min-w-0">

                {/* Left Sidebar (Figma Frame #39:467, width: 216px) */}
                {isSidebarOpen && (
                    <aside className="w-54 shrink-0 bg-white border-r border-gray-200 py-6 px-4 flex flex-col gap-5 transition-all animate-fadeIn">
                        {/* Collapse Sidebar Button (Figma Frame #39:468) */}
                        <div className="flex items-center justify-between">
                            <div className="relative group inline-flex items-center">
                                <button
                                    type="button"
                                    aria-label="Thu gọn"
                                    onClick={() => setIsSidebarOpen(false)}
                                    className="w-8 h-8 rounded-full border border-gray-200 bg-white hover:bg-blue-50 hover:border-brand-blue text-gray-500 hover:text-brand-blue flex items-center justify-center transition-all shadow-2xs cursor-pointer"
                                >
                                    <PanelLeftClose className="w-4 h-4" />
                                </button>
                                {/* Tooltip on hover */}
                                <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 px-2.5 py-1 bg-brand-blue text-white text-[12px] font-medium rounded-lg whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-all pointer-events-none z-50 flex items-center">
                                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-brand-blue" />
                                    <span>Thu gọn</span>
                                </div>
                            </div>
                        </div>

                        {/* Navigation Menu Items (Figma Frame #39:471) */}
                        <nav className="flex flex-col gap-1.5">
                            {/* Item 1: Thi đấu (2 crossing swords) */}
                            <button
                                type="button"
                                onClick={() => setActiveNav("battle")}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeNav === "battle"
                                    ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                                    }`}
                            >
                                <Swords className="w-4 h-4 stroke-[2.2]" />
                                <span>Thi đấu</span>
                            </button>

                            {/* Item 2: Học tập (book open) */}
                            {/* <button
                                type="button"
                                onClick={() => setActiveNav("learning")}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeNav === "learning"
                                    ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                                    }`}
                            >
                                <BookOpen className="w-4 h-4" />
                                <span>Học tập</span>
                            </button> */}

                            {/* Separator Divider */}
                            {/* <div className="h-px bg-gray-200 my-1.5" /> */}

                            {/* Item 3: Cách chơi (Help info) */}
                            {/* <button
                                type="button"
                                onClick={() => { }}
                                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-gray-500 hover:text-gray-800 hover:bg-gray-50 transition-all cursor-pointer"
                            >
                                <CircleHelp className="w-4 h-4 text-gray-400" />
                                <span>Cách chơi</span>
                            </button> */}
                        </nav>
                    </aside>
                )}

                {/* Right Main Content (Figma Frame #39:485 - Khám phá phòng) */}
                <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 space-y-6 max-w-7xl mx-auto w-full">
                    {/* Header Banner (Figma Frame #39:491) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                            {/* Single toggle button when collapsed */}
                            {!isSidebarOpen && (
                                <div className="relative group inline-flex items-center shrink-0 mt-0.5">
                                    <button
                                        type="button"
                                        aria-label="Mở ra"
                                        onClick={() => setIsSidebarOpen(true)}
                                        className="w-8 h-8 rounded-full border border-gray-200 bg-white hover:bg-blue-50 hover:border-brand-blue text-gray-500 hover:text-brand-blue flex items-center justify-center transition-all shadow-2xs cursor-pointer"
                                    >
                                        <PanelLeft className="w-4 h-4" />
                                    </button>
                                    {/* Tooltip on hover */}
                                    <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 px-2.5 py-1 bg-brand-blue text-white text-[12px] font-medium rounded-lg whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-all pointer-events-none z-50 flex items-center">
                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-brand-blue" />
                                        <span>Mở ra</span>
                                    </div>
                                </div>
                            )}

                            <div>
                                <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                                    Danh sách phòng
                                </h1>
                            </div>
                        </div>


                        {/* Action buttons: Refresh, Find Room, Create Room */}
                        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                            <button
                                type="button"
                                onClick={fetchRooms}
                                title="Làm mới danh sách phòng"
                                disabled={isLoading}
                                className="h-10.5 w-10.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-blue flex items-center justify-center transition-all shadow-2xs cursor-pointer disabled:opacity-60"
                            >
                                <RotateCw
                                    className={`w-4 h-4 ${isLoading ? "animate-spin text-brand-blue" : ""}`}
                                />
                            </button>

                            <button
                                type="button"
                                onClick={() => setIsFindModalOpen(true)}
                                className="inline-flex items-center justify-center gap-2 h-10.5 px-4 rounded-xl border border-gray-300 hover:border-brand-blue bg-white hover:bg-blue-50/50 text-gray-700 hover:text-brand-blue font-semibold text-[13.5px] transition-all shadow-2xs cursor-pointer"
                            >
                                <Search className="w-4 h-4 stroke-[2.2]" />
                                <span>Tìm phòng</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setIsCreateModalOpen(true)}
                                className="inline-flex items-center justify-center gap-2 h-10.5 px-5 rounded-xl bg-brand-blue hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-[13.5px] transition-all shadow-sm cursor-pointer"
                            >
                                <Plus className="w-4 h-4 stroke-[2.5]" />
                                <span>Tạo phòng mới</span>
                            </button>
                        </div>
                    </div>

                    {/* Room Alert Banner (e.g. room cancelled or left notification) */}
                    {roomAlertMessage && (
                        <div
                            role="status"
                            className="p-4 bg-amber-50 border border-amber-200 text-amber-900 text-[13.5px] rounded-xl flex items-center justify-between shadow-2xs animate-fadeIn"
                        >
                            <div className="flex items-center gap-2.5">
                                <Info className="w-4.5 h-4.5 text-amber-600 shrink-0" />
                                <span className="font-medium">{roomAlertMessage}</span>
                            </div>
                            {onClearRoomAlert && (
                                <button
                                    type="button"
                                    onClick={onClearRoomAlert}
                                    className="text-amber-600 hover:text-amber-800 font-bold ml-3 cursor-pointer text-base leading-none"
                                >
                                    ×
                                </button>
                            )}
                        </div>
                    )}

                    {/* Error Banner */}
                    {error && (
                        <div
                            role="alert"
                            className="p-4 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-xl flex items-center justify-between"
                        >
                            <div className="flex flex-col gap-1">
                                <span>{error}</span>
                                {(error.includes("PRO") || error.includes("lượt thi đấu")) && onUpgradePro && (
                                    <button
                                        type="button"
                                        onClick={onUpgradePro}
                                        className="text-amber-700 hover:text-amber-800 font-bold underline text-[12px] text-left cursor-pointer"
                                    >
                                        Nâng cấp tài khoản PRO ngay →
                                    </button>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setError(null)}
                                className="text-red-500 hover:text-red-700 font-bold ml-3 self-start cursor-pointer"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    {/* Room List Table Container (Figma Frame #39:510) */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto">
                            <div className="min-w-170">
                                {/* Table Header (Figma Frame #39:521) */}
                                <div className="px-6 py-3.5 border-b border-gray-200 bg-gray-50/80 flex items-center text-[11px] font-semibold text-gray-500 uppercase tracking-wider gap-4">
                                    <div className="w-64 lg:w-80 shrink-0">Phòng / Mã phòng</div>
                                    <div className="flex-1 min-w-0">Chủ đề</div>
                                    <div className="w-36 text-center shrink-0">Số lượng</div>
                                </div>

                                {/* Room Rows */}
                                {isLoading && rooms.length === 0 ? (
                                    <div className="py-16 text-center space-y-3">
                                        <div className="inline-block w-8 h-8 border-3 border-brand-blue border-t-transparent rounded-full animate-spin" />
                                        <div className="text-[14px] text-gray-500">
                                            Đang tải danh sách phòng...
                                        </div>
                                    </div>
                                ) : filteredRooms.length === 0 ? (
                                    <div className="py-16 px-4 text-center space-y-3">
                                        <div className="w-14 h-14 rounded-full bg-blue-50 text-brand-blue flex items-center justify-center mx-auto">
                                            <Users className="w-7 h-7" />
                                        </div>
                                        <h3 className="text-[16px] font-bold text-gray-800">
                                            Chưa có phòng công khai nào đang chờ
                                        </h3>
                                        <p className="text-[13px] text-gray-500 max-w-sm mx-auto">
                                            Hãy là người đầu tiên tạo phòng để mời bạn bè cùng tham gia so tài.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setIsCreateModalOpen(true)}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 mt-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-medium text-[13px] transition-colors cursor-pointer"
                                        >
                                            <Plus className="w-4 h-4" />
                                            <span>Tạo phòng ngay</span>
                                        </button>
                                    </div>
                                ) : (
                                    <div className="divide-y divide-gray-100">
                                        {filteredRooms.map((room) => {
                                            return (
                                                <div
                                                    key={room.id}
                                                    onClick={() => setSelectedRoom(room)}
                                                    className="px-6 py-4 flex items-center hover:bg-blue-50/35 transition-colors gap-4 cursor-pointer group"
                                                    title="Nhấp để xem thông tin phòng"
                                                >
                                                    {/* Col 1: Room name & code */}
                                                    <div className="w-64 lg:w-80 shrink-0 min-w-0">
                                                        <div className="text-[15px] font-bold text-gray-900 group-hover:text-brand-blue transition-colors truncate">
                                                            {room.name}
                                                        </div>
                                                        <div className="mt-0.5 text-[12px] font-semibold text-brand-slate uppercase font-mono tracking-wider">
                                                            {room.room_code}
                                                        </div>
                                                    </div>

                                                    {/* Col 2: Exam Title (top) & Topic + Sentence Count Card (bottom) */}
                                                    <div className="flex-1 min-w-0 pr-4 flex flex-col justify-center gap-1">
                                                        {/* Article / Exam title on top (allow full text up to 2 lines) */}
                                                        <div
                                                            className="text-[14px] font-bold text-gray-900 leading-snug wrap-break-word line-clamp-2"
                                                            title={room.exam_title || "Bài dịch chuẩn"}
                                                        >
                                                            {room.exam_title || "Bài dịch chuẩn"}
                                                        </div>

                                                        {/* Topic in Vietnamese + Sentence count in same card */}
                                                        <div className="flex items-center gap-2">
                                                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-50/80 border border-blue-100/90 text-brand-blue text-[11.5px] font-semibold max-w-full">
                                                                <span className="truncate max-w-55" title={getTopicDisplayName(room.topic)}>
                                                                    {getTopicDisplayName(room.topic)}
                                                                </span>
                                                                <span className="w-1 h-1 rounded-full bg-blue-300 shrink-0" />
                                                                <span className="shrink-0 text-blue-600 font-bold">
                                                                    {room.sentence_count} câu
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Col 3: Players slot status */}
                                                    <div className="w-36 flex justify-center shrink-0">
                                                        <div className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[12px] font-medium border border-emerald-200/60 whitespace-nowrap">
                                                            <span>
                                                                {room.current_players}/{room.max_players} người chơi
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </main>
            </div>

            {/* Find / Join Room Modal */}
            <FindRoomModal
                isOpen={isFindModalOpen}
                onClose={() => setIsFindModalOpen(false)}
                availableRooms={publicRooms}
                onRoomJoined={(joinedRoom) => {
                    setIsFindModalOpen(false);
                    fetchRooms();
                    if (onEnterRoom) {
                        onEnterRoom(joinedRoom);
                    }
                }}
            />

            {/* Create Room Modal */}
            <CreateRoomModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                currentUser={currentUser}
                onUpgradePro={onUpgradePro}
                onRoomCreated={(createdRoom) => {
                    setIsCreateModalOpen(false);
                    fetchRooms();
                    if (onEnterRoom) {
                        onEnterRoom(createdRoom);
                    }
                }}
            />

            {/* Room Info / Detail Modal */}
            <RoomInfoModal
                room={selectedRoom}
                isOpen={!!selectedRoom}
                onClose={() => setSelectedRoom(null)}
                onJoin={handleJoinRoom}
                isJoining={joiningCode === selectedRoom?.room_code}
                currentUserId={currentUser.id}
            />
        </div>
    );
};
