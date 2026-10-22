import { Zap } from "lucide-react";
import React from "react";

interface HeaderProps {
    rightAction?: React.ReactNode
}

export const Header: React.FC<HeaderProps> = ({ rightAction }) => {
    return (
        <header className="w-full h-22 px-6 lg:px-16 bg-white border-b border-brand-border flex items-center justify-between sticky top-0 z-50">
            {/* Left side: Logo*/}
            <div className="flex items-center gap-3">
                {/* Logo */}
                <div className="w-9 h-10 bg-[#5988FF] rounded-lg flex items-center justify-center text-white shadow-sm">
                    <Zap className="w-6 h-6 fill-white" />
                </div>

                {/* EngBattle */}
                <span className="font-extrabold text-[25px] text-brand-slate tracking-tight">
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
