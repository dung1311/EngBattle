import React from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

interface AppErrorBoundaryProps {
    children: React.ReactNode;
}

interface AppErrorBoundaryState {
    hasError: boolean;
}

/**
 * Root error boundary that replaces the whole app with a reload screen when a descendant throws during render.
 *
 * @param children - Application tree rendered while no render error has been caught.
 */
export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
    state: AppErrorBoundaryState = { hasError: false };

    /**
     * Switches the boundary into the error state after a descendant render error.
     *
     * @returns State update marking that an error was caught.
     */
    static getDerivedStateFromError(): AppErrorBoundaryState {
        return { hasError: true };
    }

    /**
     * Reloads the current page.
     */
    handleReload = () => {
        window.location.reload();
    };

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        return (
            <div className="min-h-screen bg-brand-canvas flex items-center justify-center p-4">
                <div
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="app-error-title"
                    aria-describedby="app-error-description"
                    className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-center animate-fadeIn"
                >
                    <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto bg-amber-100 text-brand-amber ring-4 ring-amber-50">
                        <AlertTriangle className="w-6 h-6 stroke-[2.2]" />
                    </div>

                    <div className="space-y-2">
                        <h3 id="app-error-title" className="text-[18px] font-bold text-gray-900 tracking-tight">
                            Đã xảy ra lỗi hiển thị
                        </h3>
                        <p id="app-error-description" className="text-[13.5px] text-gray-600 leading-relaxed px-2">
                            Trang gặp sự cố ngoài ý muốn. Vui lòng tải lại trang để tiếp tục.
                        </p>
                    </div>

                    <div className="pt-2">
                        <button
                            type="button"
                            onClick={this.handleReload}
                            autoFocus
                            className="w-full h-10.5 rounded-xl bg-brand-blue hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                        >
                            <RotateCw className="w-4 h-4" />
                            <span>Tải lại trang</span>
                        </button>
                    </div>
                </div>
            </div>
        );
    }
}
