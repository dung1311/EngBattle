import React from "react";
import engbattleLogo from "../../assets/logo.png";

interface HeaderProps {
    rightAction?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({ rightAction }) => {
    return (
        <header className="w-full h-15 px-4 sm:px-6 lg:px-8 bg-white border-b border-brand-border flex items-center justify-between sticky top-0 z-50">
            {/* Left side: Logo & Brand */}
            <div className="flex items-center gap-1">
                {/* Logo Image */}
                <img
                    src={engbattleLogo}
                    alt="EngBattle Logo"
                    className="w-10 h-10 object-contain"
                />

                {/* EngBattle Brand Name */}
                <span className="font-extrabold text-[25px] text-brand-slate tracking-tight mt-3">
                    EngBattle
                </span>
            </div>

            {/* Right side */}
            <div className="flex items-center gap-4">
                {rightAction}
            </div>

        </header>
    )
};
