import React from "react";
import { Swords, History, PanelLeftClose, PanelLeft, PenLine, Timer } from "lucide-react";

export type MainNavTab = "battle" | "history" | "learn-writing" | "mock-writing";

interface AppSidebarProps {
    activeTab: MainNavTab;
    onSelectTab: (tab: MainNavTab) => void;
    isOpen: boolean;
    onClose: () => void;
    onOpen: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
    activeTab,
    onSelectTab,
    isOpen,
    onClose,
    onOpen,
}) => {
    if (!isOpen) {
        return (
            <div className="fixed top-18.5 left-4 sm:left-6 z-30">
                <div className="relative group inline-flex items-center">
                    <button
                        type="button"
                        aria-label="Mở thanh điều hướng"
                        onClick={onOpen}
                        className="w-8.5 h-8.5 rounded-xl border border-gray-200 bg-white hover:bg-blue-50 hover:border-brand-blue text-gray-500 hover:text-brand-blue flex items-center justify-center transition-all shadow-2xs hover:shadow-xs cursor-pointer"
                    >
                        <PanelLeft className="w-4 h-4" />
                    </button>
                    {/* Tooltip on hover */}
                    <div className="absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-brand-blue text-white text-[12px] font-medium rounded-lg whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-all pointer-events-none z-50 flex items-center">
                        <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-brand-blue" />
                        <span>Mở thanh điều hướng</span>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <aside className="w-54 shrink-0 bg-white border-r border-gray-200 py-6 px-4 flex flex-col gap-5 transition-all animate-fadeIn sticky top-15 h-[calc(100vh-3.75rem)] overflow-y-auto">
            {/* Collapse Sidebar Button (Figma Frame #39:468) */}
            <div className="flex items-center justify-between">
                <div className="relative group inline-flex items-center">
                    <button
                        type="button"
                        aria-label="Thu gọn"
                        onClick={onClose}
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
                    onClick={() => onSelectTab("battle")}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeTab === "battle"
                            ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                        }`}
                >
                    <Swords className="w-4 h-4 stroke-[2.2]" />
                    <span>Thi đấu</span>
                </button>

                {/* Item 2: Lịch sử đấu */}
                <button
                    type="button"
                    onClick={() => onSelectTab("history")}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeTab === "history"
                            ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                        }`}
                >
                    <History className="w-4 h-4 stroke-[2.2]" />
                    <span>Lịch sử đấu</span>
                </button>

                {/* Item 3: Học Writing */}
                <button
                    type="button"
                    onClick={() => onSelectTab("learn-writing")}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeTab === "learn-writing"
                            ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                        }`}
                >
                    <PenLine className="w-4 h-4 stroke-[2.2]" />
                    <span>Học Writing</span>
                </button>

                {/* Item 4: Thi thử Writing */}
                <button
                    type="button"
                    onClick={() => onSelectTab("mock-writing")}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${activeTab === "mock-writing"
                            ? "bg-blue-50/80 text-brand-blue shadow-2xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                        }`}
                >
                    <Timer className="w-4 h-4 stroke-[2.2]" />
                    <span>Thi thử Writing</span>
                </button>
            </nav>
        </aside>
    );
};
