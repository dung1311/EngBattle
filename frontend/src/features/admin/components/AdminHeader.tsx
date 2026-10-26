import React from "react";
import { Shield, ArrowLeft, RefreshCw } from "lucide-react";
import type { User } from "../../../types/user";
import { DEFAULT_AVATARS } from "../../../constants/avatars";

interface AdminHeaderProps {
    currentUser: User;
    onBackToApp: () => void;
    onRefresh: () => void;
    isRefreshing: boolean;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
    currentUser,
    onBackToApp,
    onRefresh,
    isRefreshing,
}) => {
    return (
        <header className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-xs">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
                {/* Left: Brand & Admin Badge */}
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onBackToApp}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-gray-100 transition-colors border border-gray-200 cursor-pointer"
                        title="Quay lại giao diện phòng đấu"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        <span className="hidden sm:inline">Về ứng dụng</span>
                    </button>

                    <div className="h-5 w-px bg-gray-200" />

                    <button
                        type="button"
                        onClick={onBackToApp}
                        className="flex items-center gap-2 cursor-pointer group text-left p-1 -m-1 rounded-xl hover:bg-gray-100/70 transition-all"
                        title="Về danh sách phòng thi"
                    >
                        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                            <Shield className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <span className="font-bold text-gray-900 tracking-tight text-base group-hover:text-blue-600 transition-colors">
                                    EngBattle
                                </span>
                                <span className="px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider rounded bg-blue-50 text-blue-700 border border-blue-200">
                                    Admin Portal
                                </span>
                            </div>
                        </div>
                    </button>
                </div>

                {/* Right: Refresh button & Admin profile */}
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onRefresh}
                        disabled={isRefreshing}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 border border-gray-200 transition-colors cursor-pointer disabled:opacity-50"
                        title="Tải lại số liệu"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-blue-600" : ""}`} />
                        <span className="hidden sm:inline">Làm mới</span>
                    </button>

                    <div className="h-5 w-px bg-gray-200 hidden sm:block" />

                    {/* Admin Profile Display (Clickable to go back) */}
                    <button
                        type="button"
                        onClick={onBackToApp}
                        className="flex items-center gap-2.5 pl-1 cursor-pointer group text-left p-1 rounded-xl hover:bg-gray-100/70 transition-all"
                        title="Về danh sách phòng thi"
                    >
                        <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 bg-blue-50 group-hover:ring-2 group-hover:ring-blue-400/40 transition-all">
                            <img
                                src={currentUser.avatar_url || DEFAULT_AVATARS[0].url}
                                alt={currentUser.display_name || "Admin"}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                        </div>
                        <div className="hidden sm:block text-left">
                            <div className="text-xs font-semibold text-gray-900 leading-tight group-hover:text-blue-600 transition-colors">
                                {currentUser.display_name || currentUser.email}
                            </div>
                            <div className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">
                                Quản trị viên
                            </div>
                        </div>
                    </button>
                </div>
            </div>
        </header>
    );
};
