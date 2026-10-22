import { useState } from "react";
import { Header } from "./components/layout/Header";
import { LoginForm } from "./features/auth";

export default function App() {
    const [mode, setMode] = useState<"login" | "register">("login");

    return (
        <div className="min-h-screen bg-brand-canvas flex flex-col">
            <Header />

            <main className="flex-1 flex items-center justify-center p-4">
                {mode === "login" ? (
                    <LoginForm onSwitchToRegister={() => setMode("register")} />
                ) : (
                    <div className="text-brand-muted text-sm">
                        (Màn hình Đăng ký)
                    </div>
                )}
            </main>
        </div>
    );
}
