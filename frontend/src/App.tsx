import { useState } from "react";
import { Header } from "./components/layout/Header";
import { LoginForm, RegisterForm, GuestNav, useRegister } from "./features/auth";

export default function App() {
    const [mode, setMode] = useState<"login" | "register">("register");
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    // Production hook managing registration async state
    const { register, isLoading, error: serverError, clearError } = useRegister({
        onSuccess: () => {
            setSuccessMessage("Đăng ký tài khoản thành công! Vui lòng đăng nhập để bắt đầu.");
            setMode("login");
        },
    });

    const handleSwitchMode = (nextMode: "login" | "register") => {
        clearError();
        setSuccessMessage(null);
        setMode(nextMode);
    };

    return (
        <div className="min-h-screen bg-brand-canvas flex flex-col">
            <Header 
                rightAction={
                    <GuestNav 
                        mode={mode} 
                        onSwitchMode={handleSwitchMode} 
                    />
                } 
            />

            <main className="flex-1 flex flex-col items-center justify-center p-4">
                {/* Global Success Notification banner if navigated from register */}
                {successMessage && mode === "login" && (
                    <div 
                        role="status"
                        className="w-full max-w-md mb-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] rounded-card flex items-center justify-between shadow-sm animate-fadeIn"
                    >
                        <span>{successMessage}</span>
                        <button
                            type="button"
                            onClick={() => setSuccessMessage(null)}
                            className="text-emerald-600 hover:text-emerald-900 font-bold ml-2 text-sm cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}

                {mode === "login" ? (
                    <LoginForm 
                        onSwitchToRegister={() => handleSwitchMode("register")} 
                    />
                ) : (
                    <RegisterForm 
                        onSubmit={register}
                        isLoading={isLoading}
                        serverError={serverError}
                        onSwitchToLogin={() => handleSwitchMode("login")} 
                    />
                )}
            </main>
        </div>
    );
}
