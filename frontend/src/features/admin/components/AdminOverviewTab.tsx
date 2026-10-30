import React from "react";
import { Users, Swords, BookOpen, Cpu, ArrowRight, ShieldAlert, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AdminStats } from "../types";
import type { AdminTab } from "./AdminSidebar";
import { AdminAIUsageStats } from "./AdminAIUsageStats";

interface AdminOverviewTabProps {
    stats: AdminStats | null;
    isLoading: boolean;
    onSelectTab: (tab: AdminTab) => void;
}

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
    stats,
    isLoading,
    onSelectTab,
}) => {
    if (isLoading || !stats) {
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[1, 2, 3, 4].map((i) => (
                    <div
                        key={i}
                        className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs animate-pulse"
                    >
                        <div className="h-4 bg-gray-200 rounded w-28 mb-4" />
                        <div className="h-10 bg-gray-200 rounded w-20 mb-3" />
                        <div className="h-3 bg-gray-100 rounded w-36" />
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Pending evaluations warning banner if any */}
            {stats.pending_rooms_count > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                        <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                            <ShieldAlert className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-rose-900">
                                Phát hiện {stats.pending_rooms_count} phòng đang chờ chấm bù
                            </h3>
                            <p className="text-xs text-rose-700 mt-0.5">
                                Do quota AI tạm thời gián đoạn. Bài làm của thí sinh vẫn được lưu an toàn.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => onSelectTab("ai-settings")}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                    >
                        <span>Đến trang Chấm bù</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Clickable KPI Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {/* Card 1: Users */}
                <div
                    onClick={() => onSelectTab("users")}
                    className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs hover:shadow-md hover:border-blue-400 hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between"
                >
                    <div>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                Người Dùng
                            </span>
                            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
                                <Users className="w-5 h-5" />
                            </div>
                        </div>

                        <div className="mt-3 flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold text-gray-900 tracking-tight">
                                {stats.total_users}
                            </span>
                            <span className="text-xs text-gray-400 font-medium">tài khoản</span>
                        </div>

                        <div className="mt-3 flex items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                PRO: {stats.pro_users_count}
                            </span>
                            <span className="inline-flex items-center gap-1 font-medium text-gray-600 bg-gray-50 px-2 py-0.5 rounded-md border border-gray-200">
                                FREE: {stats.free_users_count}
                            </span>
                        </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-semibold text-blue-600 group-hover:text-blue-700">
                        <span>Quản lý & chi tiết</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </div>
                </div>

                {/* Card 2: Battles */}
                <div
                    onClick={() => onSelectTab("battles")}
                    className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs hover:shadow-md hover:border-purple-400 hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between"
                >
                    <div>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                Phòng & Trận Đấu
                            </span>
                            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center group-hover:bg-purple-600 group-hover:text-white transition-colors">
                                <Swords className="w-5 h-5" />
                            </div>
                        </div>

                        <div className="mt-3 flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold text-gray-900 tracking-tight">
                                {stats.total_rooms}
                            </span>
                            <span className="text-xs text-gray-400 font-medium">trận đấu</span>
                        </div>

                        <div className="mt-3 flex items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {stats.active_rooms_count} đang diễn ra
                            </span>
                        </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-semibold text-purple-600 group-hover:text-purple-700">
                        <span>Xem danh sách trận</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </div>
                </div>

                {/* Card 3: Exams */}
                <div
                    onClick={() => onSelectTab("exam-studio")}
                    className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs hover:shadow-md hover:border-indigo-400 hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between"
                >
                    <div>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                Ngân Hàng Đề Thi
                            </span>
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                <BookOpen className="w-5 h-5" />
                            </div>
                        </div>

                        <div className="mt-3 flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold text-gray-900 tracking-tight">
                                {stats.total_exams}
                            </span>
                            <span className="text-xs text-gray-400 font-medium">bài thi</span>
                        </div>

                        <div className="mt-3 text-xs text-gray-500">
                            <span>Sáng tác bài văn ngữ cảnh & tách dịch</span>
                        </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-semibold text-indigo-600 group-hover:text-indigo-700">
                        <span>Mở AI Exam Studio</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </div>
                </div>

                {/* Card 4: AI Engine */}
                <div
                    onClick={() => onSelectTab("ai-settings")}
                    className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs hover:shadow-md hover:border-emerald-400 hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between"
                >
                    <div>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                Hạ Tầng AI
                            </span>
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                <Cpu className="w-5 h-5" />
                            </div>
                        </div>

                        <div className="mt-3">
                            <span className="text-lg font-bold text-gray-900 truncate block">
                                {stats.ai_status.model_name || "gemini-3.5-flash-lite"}
                            </span>
                        </div>

                        <div className="mt-3 flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                {stats.ai_status.key_count} Keys
                            </span>

                            {stats.pending_rooms_count > 0 && (
                                <span className="inline-flex items-center gap-1 font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                                    <AlertTriangle className="w-3 h-3 text-rose-600" />
                                    {stats.pending_rooms_count} lỗi
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-semibold text-emerald-600 group-hover:text-emerald-700">
                        <span>Cấu hình & Keys pool</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </div>
                </div>
            </div>

            {/* System-wide AI API Call Statistics */}
            <AdminAIUsageStats />
        </div>
    );
};
