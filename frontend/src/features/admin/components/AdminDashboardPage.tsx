import React, { useState, useEffect } from "react";
import { AlertCircle } from "lucide-react";
import type { User } from "../../../types/user";
import { adminApi } from "../adminApi";
import type { AdminStats } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

import { AdminSidebar, type AdminTab } from "./AdminSidebar";
import { AdminTopBar } from "./AdminTopBar";
import { AdminOverviewTab } from "./AdminOverviewTab";
import { AdminUsersTab } from "./AdminUsersTab";
import { AdminBattlesTab } from "./AdminBattlesTab";
import { AdminExamStudioTab } from "./AdminExamStudioTab";
import { AdminAISettingsTab } from "./AdminAISettingsTab";
import { AdminPaymentsTab } from "./AdminPaymentsTab";
import { AdminPlanSettingsTab } from "./AdminPlanSettingsTab";
import { AdminWritingStudioTab } from "../writing/components/AdminWritingStudioTab";

interface AdminDashboardPageProps {
    currentUser: User;
    onBackToApp: () => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
    currentUser,
    onBackToApp,
}) => {
    const [stats, setStats] = useState<AdminStats | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [activeTab, setActiveTab] = useState<AdminTab>("dashboard");
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const loadStats = async (isSilent = false) => {
        if (!isSilent) setIsLoading(true);
        else setIsRefreshing(true);
        setErrorMessage(null);

        try {
            const data = await adminApi.getStats();
            setStats(data);
        } catch (err: unknown) {
            setErrorMessage(getErrorMessage(err));
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    };

    useEffect(() => {
        let isCancelled = false;
        adminApi
            .getStats()
            .then((data) => {
                if (!isCancelled) {
                    setStats(data);
                }
            })
            .catch((err: unknown) => {
                if (!isCancelled) {
                    setErrorMessage(getErrorMessage(err));
                }
            })
            .finally(() => {
                if (!isCancelled) {
                    setIsLoading(false);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, []);

    return (
        <div className="min-h-screen bg-gray-50 flex font-sans">
            {/* Sidebar Navigation */}
            <AdminSidebar
                currentTab={activeTab}
                onSelectTab={setActiveTab}
                currentUser={currentUser}
                onBackToApp={onBackToApp}
                pendingCount={stats?.pending_rooms_count ?? 0}
                isOpenMobile={isMobileSidebarOpen}
                onCloseMobile={() => setIsMobileSidebarOpen(false)}
            />

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col md:pl-64 min-w-0">
                {/* Top Bar Header */}
                <AdminTopBar
                    currentTab={activeTab}
                    onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
                    onRefresh={() => loadStats(true)}
                    isRefreshing={isRefreshing}
                />

                {/* Main View Container */}
                <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
                    {/* Error Banner if any */}
                    {errorMessage && (
                        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-3 shadow-xs">
                            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    {/* Active Tab Views */}
                    {activeTab === "dashboard" && (
                        <AdminOverviewTab
                            stats={stats}
                            isLoading={isLoading}
                            onSelectTab={setActiveTab}
                        />
                    )}

                    {activeTab === "users" && (
                        <AdminUsersTab currentAdminId={currentUser.id} />
                    )}

                    {activeTab === "battles" && (
                        <AdminBattlesTab onRefreshParent={() => loadStats(true)} />
                    )}

                    {activeTab === "exam-studio" && <AdminExamStudioTab />}

                    {activeTab === "writing-studio" && <AdminWritingStudioTab />}

                    {activeTab === "payments" && <AdminPaymentsTab />}

                    {activeTab === "plan-settings" && <AdminPlanSettingsTab />}

                    {activeTab === "ai-settings" && (
                        <AdminAISettingsTab
                            pendingRoomsCount={stats?.pending_rooms_count ?? 0}
                            onSettingsUpdated={() => loadStats(true)}
                            onPendingRetried={() => loadStats(true)}
                        />
                    )}
                </main>
            </div>
        </div>
    );
};
