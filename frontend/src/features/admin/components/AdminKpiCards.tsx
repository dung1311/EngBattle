import React from "react";
import { Users, Swords, BookOpen, Cpu, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { AdminStats } from "../types";

interface AdminKpiCardsProps {
    stats: AdminStats | null;
    isLoading: boolean;
    onGoToPending?: () => void;
}

export const AdminKpiCards: React.FC<AdminKpiCardsProps> = ({
    stats,
    isLoading,
    onGoToPending,
}) => {
    if (isLoading || !stats) {
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                    <div
                        key={i}
                        className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs animate-pulse"
                    >
                        <div className="h-4 bg-gray-200 rounded w-24 mb-3" />
                        <div className="h-8 bg-gray-200 rounded w-16 mb-2" />
                        <div className="h-3 bg-gray-100 rounded w-32" />
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Users */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs hover:border-blue-300 transition-colors">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Tổng Người Dùng
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <Users className="w-4 h-4" />
                    </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-gray-900 tracking-tight">
                        {stats.total_users}
                    </span>
                    <span className="text-xs text-gray-400">tài khoản</span>
                </div>
                <div className="mt-3 flex items-center gap-2 pt-2 border-t border-gray-100 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        PRO: {stats.pro_users_count}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-gray-600 bg-gray-50 px-2 py-0.5 rounded border border-gray-200">
                        FREE: {stats.free_users_count}
                    </span>
                </div>
            </div>

            {/* Card 2: Battles */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs hover:border-blue-300 transition-colors">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Phòng & Trận Đấu
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                        <Swords className="w-4 h-4" />
                    </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-gray-900 tracking-tight">
                        {stats.total_rooms}
                    </span>
                    <span className="text-xs text-gray-400">trận</span>
                </div>
                <div className="mt-3 flex items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        {stats.active_rooms_count} đang diễn ra
                    </span>
                </div>
            </div>

            {/* Card 3: Exams */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs hover:border-blue-300 transition-colors">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Ngân Hàng Đề Thi
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <BookOpen className="w-4 h-4" />
                    </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-gray-900 tracking-tight">
                        {stats.total_exams}
                    </span>
                    <span className="text-xs text-gray-400">đề thi</span>
                </div>
                <div className="mt-3 flex items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500">
                    <span className="text-gray-500">Hỗ trợ AI sinh đề đa dạng cấp độ</span>
                </div>
            </div>

            {/* Card 4: AI Status */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs hover:border-blue-300 transition-colors">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Hạ Tầng AI
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <Cpu className="w-4 h-4" />
                    </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-base font-bold text-gray-900 truncate">
                        {stats.ai_status.model_name || "gemini-3.5-flash-lite"}
                    </span>
                </div>
                <div className="mt-3 flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                    <div className="flex items-center gap-1.5 text-gray-600">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{stats.ai_status.key_count} Keys khả dụng</span>
                    </div>

                    {stats.pending_rooms_count > 0 ? (
                        <button
                            type="button"
                            onClick={onGoToPending}
                            className="inline-flex items-center gap-1 font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                            title="Có phòng chờ chấm bù do AI bận"
                        >
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            {stats.pending_rooms_count} chờ bù
                        </button>
                    ) : (
                        <span className="text-emerald-600 font-medium bg-emerald-50 px-1.5 py-0.5 rounded text-[11px]">
                            Ổn định
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
};
