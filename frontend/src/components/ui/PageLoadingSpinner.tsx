import React from "react";

interface PageLoadingSpinnerProps {
    isFullScreen?: boolean;
}

/**
 * Centered spinner shown while a lazily loaded page chunk is being fetched.
 *
 * @param isFullScreen - Whether the spinner fills the whole viewport instead of the remaining content area.
 */
export const PageLoadingSpinner: React.FC<PageLoadingSpinnerProps> = ({ isFullScreen = false }) => (
    <div
        role="status"
        aria-label="Đang tải trang"
        className={`flex flex-1 items-center justify-center w-full ${isFullScreen ? "min-h-screen bg-brand-canvas" : "min-h-[50vh]"}`}
    >
        <div className="inline-block w-8 h-8 border-3 border-brand-blue border-t-transparent rounded-full animate-spin" />
    </div>
);
