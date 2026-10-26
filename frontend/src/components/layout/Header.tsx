import React from "react";
import engbattleLogo from "../../assets/logo.png";

interface HeaderProps {
    rightAction?: React.ReactNode;
    onLogoClick?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ rightAction, onLogoClick }) => {
    return (
        <header className="w-full h-15 px-4 sm:px-6 lg:px-8 bg-white border-b border-brand-border flex items-center justify-between sticky top-0 z-50">
            {/* Left side: Logo & Brand */}
            {onLogoClick ? (
                <button
                    type="button"
                    onClick={onLogoClick}
                    title="Về danh sách phòng thi"
                    className="flex items-center gap-1.5 cursor-pointer group rounded-xl p-1 -ml-1 hover:bg-gray-100/70 transition-all focus:outline-none text-left"
                >
                    <img
                        src={engbattleLogo}
                        alt="EngBattle Logo"
                        className="w-10 h-10 object-contain transition-transform group-hover:scale-105 duration-200"
                    />
                    <span className="font-extrabold text-[25px] text-brand-slate tracking-tight mt-1 group-hover:text-brand-blue transition-colors">
                        EngBattle
                    </span>
                </button>
            ) : (
                <div className="flex items-center gap-1.5">
                    <img
                        src={engbattleLogo}
                        alt="EngBattle Logo"
                        className="w-10 h-10 object-contain"
                    />
                    <span className="font-extrabold text-[25px] text-brand-slate tracking-tight mt-1">
                        EngBattle
                    </span>
                </div>
            )}

            {/* Right side */}
            <div className="flex items-center gap-4">
                {rightAction}
            </div>

        </header>
    );
};
