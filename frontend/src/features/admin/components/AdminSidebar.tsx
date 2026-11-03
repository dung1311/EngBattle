import React from "react";
import {
    LayoutDashboard,
    Users,
    Swords,
    Sparkles,
    Cpu,
    ArrowLeft,
    Shield,
    X,
    CreditCard,
    PenLine,
    SlidersHorizontal,
} from "lucide-react";
import type { User } from "../../../types/user";
import { DEFAULT_AVATARS } from "../../../constants/avatars";

export type AdminTab =
    | "dashboard"
    | "users"
    | "battles"
    | "exam-studio"
    | "writing-studio"
    | "payments"
    | "plan-settings"
    | "ai-settings";

interface AdminSidebarProps {
    currentTab: AdminTab;
    onSelectTab: (tab: AdminTab) => void;
    currentUser: User;
    onBackToApp: () => void;
    pendingCount?: number;
    isOpenMobile: boolean;
    onCloseMobile: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
    currentTab,
    onSelectTab,
    currentUser,
    onBackToApp,
    pendingCount = 0,
    isOpenMobile,
    onCloseMobile,
}) => {
    const navItems: Array<{
        id: AdminTab;
        label: string;
        icon: React.ElementType;
        badge?: number;
    }> = [
        { id: "dashboard", label: "Tổng quan", icon: LayoutDashboard },
        { id: "users", label: "Quản lý Người dùng", icon: Users },
        { id: "battles", label: "Quản lý Trận đấu", icon: Swords },
        { id: "exam-studio", label: "AI Exam Studio", icon: Sparkles },
        { id: "writing-studio", label: "Writing Studio", icon: PenLine },
        { id: "payments", label: "Đơn Thanh Toán", icon: CreditCard },
        { id: "plan-settings", label: "Gói & Hạn mức", icon: SlidersHorizontal },
        {
            id: "ai-settings",
            label: "Cấu hình AI & Keys",
            icon: Cpu,
            badge: pendingCount > 0 ? pendingCount : undefined,
        },
    ];

    const sidebarContent = (
        <div className="h-full flex flex-col justify-between bg-slate-900 text-slate-200 w-64 border-r border-slate-800">
            {/* Top Brand section */}
            <div>
                <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-md">
                            <Shield className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="font-bold text-white text-base tracking-tight block">
                                EngBattle
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-400 block -mt-0.5">
                                Admin Portal
                            </span>
                        </div>
                    </div>

                    {/* Close button on mobile */}
                    <button
                        type="button"
                        onClick={onCloseMobile}
                        className="md:hidden text-slate-400 hover:text-white p-1 rounded-lg"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Navigation items */}
                <nav className="p-3 space-y-1">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = currentTab === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                    onSelectTab(item.id);
                                    onCloseMobile();
                                }}
                                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-blue-600 text-white shadow-xs"
                                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/60"
                                }`}
                            >
                                <div className="flex items-center gap-2.5">
                                    <Icon
                                        className={`w-4 h-4 ${
                                            isActive
                                                ? "text-white"
                                                : item.id === "exam-studio"
                                                ? "text-yellow-400"
                                                : "text-slate-400"
                                        }`}
                                    />
                                    <span>{item.label}</span>
                                </div>

                                {item.badge !== undefined && (
                                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                                        {item.badge}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>
            </div>

            {/* Bottom section: Admin info & Back to App */}
            <div className="p-3 border-t border-slate-800 space-y-2">
                {/* Current Admin profile card */}
                <div className="px-3 py-2 rounded-xl bg-slate-800/50 border border-slate-700/50 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-700 bg-blue-950 shrink-0">
                        <img
                            src={currentUser.avatar_url || DEFAULT_AVATARS[0].url}
                            alt={currentUser.display_name || "Admin"}
                            className="w-full h-full object-cover"
                        />
                    </div>
                    <div className="overflow-hidden text-left flex-1">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                            {currentUser.display_name || currentUser.email}
                        </div>
                        <div className="text-[10px] font-medium text-emerald-400">
                            Quản trị viên cấp cao
                        </div>
                    </div>
                </div>

                {/* Back to App button */}
                <button
                    type="button"
                    onClick={onBackToApp}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
                    title="Trở về giao diện người chơi thi đấu"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Về ứng dụng chính</span>
                </button>
            </div>
        </div>
    );

    return (
        <>
            {/* Desktop fixed sidebar */}
            <aside className="hidden md:block fixed inset-y-0 left-0 z-30">
                {sidebarContent}
            </aside>

            {/* Mobile drawer overlay */}
            {isOpenMobile && (
                <div className="md:hidden fixed inset-0 z-50 flex">
                    <div
                        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
                        onClick={onCloseMobile}
                    />
                    <div className="relative z-10 animate-slideInLeft">
                        {sidebarContent}
                    </div>
                </div>
            )}
        </>
    );
};
