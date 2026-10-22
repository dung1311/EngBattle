import React from "react";

interface GuestNavProps {
    mode: "login" | "register";
    onSwitchMode: (mode: "login" | "register") => void;
}

export const GuestNav: React.FC<GuestNavProps> = ({ mode, onSwitchMode }) => {
    const isLogin = mode === "login";
    return (
        <div className="flex items-center gap-4">
            <span className="text-[13px] text-brand-muted">
                {isLogin ? "Chưa có tài khoản?" : "Đã có tài khoản?"}
            </span>
            <button
                type="button"
                onClick={() => onSwitchMode(isLogin ? "register" : "login")}
                className="h-10 px-4 bg-brand-blue hover:bg-blue-700 text-white text-[13px] font-semibold rounded-[10px] transition-colors"
            >
                {isLogin ? "Đăng ký ngay" : "Đăng nhập"}
            </button>
        </div>
    );
};
