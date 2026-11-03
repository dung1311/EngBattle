import React from "react";
import { Menu, RefreshCw } from "lucide-react";
import type { AdminTab } from "./AdminSidebar";

interface AdminTopBarProps {
    currentTab: AdminTab;
    onOpenMobileSidebar: () => void;
    onRefresh: () => void;
    isRefreshing: boolean;
}

const TAB_METADATA: Record<AdminTab, { title: string; subtitle: string }> = {
    dashboard: {
        title: "Tổng quan Hệ thống",
        subtitle: "Bảng điều khiển các chỉ số vận hành và hạ tầng EngBattle",
    },
    users: {
        title: "Quản lý Người dùng",
        subtitle: "Danh sách tài khoản, chi tiết thông tin và kiểm soát truy cập",
    },
    battles: {
        title: "Quản lý Trận đấu",
        subtitle: "Theo dõi các phòng thi đấu đối kháng và trạng thái chấm điểm",
    },
    "exam-studio": {
        title: "AI Exam Studio",
        subtitle: "Biên soạn đề thi dịch thuật tự động theo bài văn ngữ cảnh",
    },
    "writing-studio": {
        title: "Writing Studio",
        subtitle: "Quản lý ngân hàng câu hỏi và chủ đề Writing IELTS Academic & TOEIC",
    },
    payments: {
        title: "Quản lý Đơn Thanh Toán & Nâng Cấp PRO",
        subtitle: "Đối soát chuyển khoản VietQR, duyệt nâng cấp tài khoản và cấu hình ngân hàng",
    },
    "plan-settings": {
        title: "Gói & Hạn mức",
        subtitle: "Cấu hình hạn mức Free/PRO và giá các gói PRO",
    },
    "ai-settings": {
        title: "Cấu hình AI & Keys",
        subtitle: "Quản lý mô hình Gemini, danh sách khóa API và trung tâm chấm bù",
    },
};

export const AdminTopBar: React.FC<AdminTopBarProps> = ({
    currentTab,
    onOpenMobileSidebar,
    onRefresh,
    isRefreshing,
}) => {
    const meta = TAB_METADATA[currentTab] || {
        title: "Admin Portal",
        subtitle: "Hệ thống quản trị EngBattle",
    };

    return (
        <header className="h-16 bg-white border-b border-gray-200 sticky top-0 z-20 px-4 sm:px-6 flex items-center justify-between shadow-2xs">
            <div className="flex items-center gap-3">
                {/* Mobile hamburger menu */}
                <button
                    type="button"
                    onClick={onOpenMobileSidebar}
                    className="md:hidden p-2 rounded-lg text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors"
                    title="Mở menu điều hướng"
                >
                    <Menu className="w-5 h-5" />
                </button>

                <div>
                    <h1 className="text-base font-bold text-gray-900 leading-tight">
                        {meta.title}
                    </h1>
                    <p className="text-xs text-gray-500 hidden sm:block">
                        {meta.subtitle}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-700 hover:text-gray-900 bg-gray-50 hover:bg-gray-100 border border-gray-200 transition-colors cursor-pointer disabled:opacity-50"
                    title="Tải lại số liệu từ máy chủ"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-blue-600" : ""}`} />
                    <span className="hidden sm:inline">Làm mới dữ liệu</span>
                </button>
            </div>
        </header>
    );
};
