import React, { useState, useEffect } from "react";
import {
    History,
    Trophy,
    Clock,
    AlertCircle,
    RefreshCw,
    ArrowRight,
    ArrowLeft,
    Calendar,
    BookOpen,
    Users,
    Swords,
    ChevronLeft,
    ChevronRight,
    Search,
} from "lucide-react";
import type { User } from "../../../types/user";
import type {
    BattleHistoryItem,
    BattleResult,
} from "../types";
import { battleApi } from "../api/battleApi";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { getErrorMessage } from "../../../lib/apiClient";
import { BattleResultComparisonView } from "./BattleResultComparisonView";

type HistoryFilterType = "all" | "win" | "loss" | "pending_evaluation";

interface BattleHistoryPageProps {
    currentUser: User;
    isSidebarOpen?: boolean;
    onBackToBattle: () => void;
}

export const BattleHistoryPage: React.FC<BattleHistoryPageProps> = ({
    currentUser,
    isSidebarOpen = true,
    onBackToBattle,
}) => {
    // History list state
    const [items, setItems] = useState<BattleHistoryItem[]>([]);
    const [total, setTotal] = useState<number>(0);
    const [page, setPage] = useState<number>(1);
    const [limit] = useState<number>(10);
    const [filter, setFilter] = useState<HistoryFilterType>("all");
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    // Selected match detail review state
    const [selectedRoomCode, setSelectedRoomCode] = useState<string | null>(null);
    const [selectedResult, setSelectedResult] = useState<BattleResult | null>(null);
    const [selectedPendingMatch, setSelectedPendingMatch] = useState<BattleHistoryItem | null>(null);
    const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
    const [detailError, setDetailError] = useState<string | null>(null);

    // Fetch history list when page or filter changes
    useEffect(() => {
        let isMounted = true;
        battleApi
            .getBattleHistory({
                page,
                limit,
                filter,
            })
            .then((data) => {
                if (isMounted) {
                    setItems(data.items);
                    setTotal(data.total);
                    setPage(data.page);
                }
            })
            .catch((err: unknown) => {
                if (isMounted) {
                    setError(getErrorMessage(err) || "Không thể tải lịch sử thi đấu. Vui lòng thử lại.");
                }
            })
            .finally(() => {
                if (isMounted) {
                    setIsLoading(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [page, limit, filter]);

    // Manual refresh action
    const handleRefresh = () => {
        setIsLoading(true);
        setError(null);
        battleApi
            .getBattleHistory({
                page,
                limit,
                filter,
            })
            .then((data) => {
                setItems(data.items);
                setTotal(data.total);
                setPage(data.page);
            })
            .catch((err: unknown) => {
                setError(getErrorMessage(err) || "Không thể tải lịch sử thi đấu. Vui lòng thử lại.");
            })
            .finally(() => {
                setIsLoading(false);
            });
    };

    // Handle filter tab click
    const handleFilterChange = (newFilter: HistoryFilterType) => {
        if (newFilter !== filter) {
            setFilter(newFilter);
            setPage(1);
        }
    };

    // Open detail review for a finished match or pending match
    const handleSelectMatch = async (match: BattleHistoryItem) => {
        if (match.status === "pending_evaluation") {
            setSelectedPendingMatch(match);
            return;
        }

        setSelectedRoomCode(match.room_code);
        setIsLoadingDetail(true);
        setDetailError(null);

        try {
            const resultData = await battleApi.getBattleResult(match.room_code);
            setSelectedResult(resultData);
        } catch (err: unknown) {
            const msg = getErrorMessage(err) || "Không thể tải chi tiết kết quả trận đấu.";
            setDetailError(msg);
        } finally {
            setIsLoadingDetail(false);
        }
    };

    // Close detail view and return to history list
    const handleBackToList = () => {
        setSelectedRoomCode(null);
        setSelectedResult(null);
        setSelectedPendingMatch(null);
        setDetailError(null);
    };

    // Format ISO date string into readable Vietnamese format
    const formatMatchDate = (dateStr: string) => {
        try {
            const d = new Date(dateStr);
            return d.toLocaleDateString("vi-VN", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
            });
        } catch {
            return dateStr;
        }
    };

    // Compute total pages
    const totalPages = Math.max(1, Math.ceil(total / limit));

    // Render Full Page Battle Result Comparison if a finished match is selected
    if (selectedResult) {
        return (
            <div className="flex-1 w-full bg-brand-canvas animate-fadeIn overflow-y-auto">
                <BattleResultComparisonView
                    result={selectedResult}
                    currentUser={currentUser}
                    contextText={selectedResult.context_text || ""}
                    onLeaveBattle={handleBackToList}
                    leaveButtonText="Quay lại lịch sử đấu"
                />
            </div>
        );
    }

    // Render Pending Evaluation Reassurance View if an un-evaluated match is selected
    if (selectedPendingMatch) {
        return (
            <div className="flex-1 w-full flex flex-col items-center justify-center p-4 sm:p-8 bg-brand-canvas animate-fadeIn min-h-[70vh]">
                <div className="max-w-xl w-full bg-white rounded-3xl border border-amber-200/90 shadow-sm p-6 sm:p-10 text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-2xs">
                        <Clock className="w-8 h-8 text-amber-600 animate-pulse" />
                    </div>

                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Đang chờ chấm bù</span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                            {selectedPendingMatch.room_name}
                        </h2>
                        <p className="font-mono text-xs font-bold text-gray-500">
                            Mã phòng: #{selectedPendingMatch.room_code}
                        </p>
                        <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed pt-2">
                            Toàn bộ bài thi của bạn và đối thủ trong trận đấu này đã được ghi nhận an toàn trên máy chủ. Ban quản trị sẽ sớm kích hoạt chấm điểm lại bằng AI.
                        </p>
                        <p className="text-xs text-gray-400 max-w-sm mx-auto">
                            Thời gian thi: {formatMatchDate(selectedPendingMatch.played_at)}
                        </p>
                    </div>

                    {/* Opponents and Participants Summary */}
                    {selectedPendingMatch.opponents.length > 0 && (
                        <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 text-left space-y-2">
                            <span className="text-xs font-bold text-gray-600 uppercase tracking-wider block">
                                Đối thủ trong trận đấu:
                            </span>
                            <div className="flex flex-wrap gap-2">
                                {selectedPendingMatch.opponents.map((opp) => (
                                    <div
                                        key={opp.user_id}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-gray-200 shadow-2xs text-xs font-semibold text-gray-800"
                                    >
                                        <img
                                            src={getSafeAvatarUrl(opp.avatar_url, opp.user_id)}
                                            alt={opp.display_name}
                                            className="w-5 h-5 rounded-full object-cover"
                                        />
                                        <span>{opp.display_name}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="pt-2 flex items-center justify-center">
                        <button
                            type="button"
                            onClick={handleBackToList}
                            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-sm shadow-xs transition-all cursor-pointer"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Quay lại lịch sử đấu</span>
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Detail Loading Screen
    if (isLoadingDetail) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center p-8 min-h-[60vh] bg-brand-canvas animate-fadeIn">
                <div className="w-12 h-12 rounded-full border-3 border-brand-blue border-t-transparent animate-spin mb-4" />
                <h2 className="text-lg font-bold text-gray-900 mb-1">
                    Đang tải chi tiết trận đấu #{selectedRoomCode}...
                </h2>
                <p className="text-xs text-gray-500">Chuẩn bị đối chiếu bài dịch và bảng điểm 4 tiêu chí</p>
            </div>
        );
    }

    return (
        <div className={`flex-1 w-full bg-brand-canvas py-6 sm:py-8 px-4 sm:px-6 lg:px-8 space-y-6 overflow-y-auto animate-fadeIn ${!isSidebarOpen ? "pl-14 sm:pl-16" : ""}`}>
            <div className="max-w-6xl mx-auto space-y-6">
                {/* Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-200/90 shadow-2xs">
                    <div className="flex items-center gap-3.5">
                        <div>
                            <h1 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight">
                                Lịch Sử Thi Đấu
                            </h1>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={isLoading}
                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-200 hover:border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                            <span className="hidden sm:inline">Làm mới</span>
                        </button>

                        <button
                            type="button"
                            onClick={onBackToBattle}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-xs"
                        >
                            <Swords className="w-3.5 h-3.5" />
                            <span>Vào thi đấu</span>
                        </button>
                    </div>
                </div>

                {/* Detail Error Banner if detail fetching failed */}
                {detailError && (
                    <div
                        role="alert"
                        className="p-4 bg-red-50 border border-red-200 text-red-600 text-xs sm:text-sm rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn"
                    >
                        <span>{detailError}</span>
                        <button
                            type="button"
                            onClick={() => setDetailError(null)}
                            className="text-red-500 hover:text-red-700 font-bold ml-3 cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* Filter Tabs Bar */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                    <button
                        type="button"
                        onClick={() => handleFilterChange("all")}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "all"
                                ? "bg-brand-blue text-white shadow-xs"
                                : "bg-white text-gray-600 hover:bg-gray-100 border border-gray-200"
                            }`}
                    >
                        <span>Tất cả</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleFilterChange("win")}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "win"
                                ? "bg-emerald-600 text-white shadow-xs"
                                : "bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
                            }`}
                    >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Chiến thắng</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleFilterChange("loss")}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "loss"
                                ? "bg-rose-600 text-white shadow-xs"
                                : "bg-white text-rose-700 hover:bg-rose-50 border border-rose-200"
                            }`}
                    >
                        <Swords className="w-3.5 h-3.5" />
                        <span>Thất bại</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleFilterChange("pending_evaluation")}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "pending_evaluation"
                                ? "bg-amber-600 text-white shadow-xs"
                                : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
                            }`}
                    >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Chờ chấm bù</span>
                    </button>
                </div>

                {/* Error Banner */}
                {error && (
                    <div
                        role="alert"
                        className="p-4 bg-red-50 border border-red-200 text-red-600 text-xs sm:text-sm rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn"
                    >
                        <div className="flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                        <button
                            type="button"
                            onClick={handleRefresh}
                            className="underline font-bold text-xs hover:text-red-800 ml-3 cursor-pointer"
                        >
                            Thử lại
                        </button>
                    </div>
                )}

                {/* Loading State Skeleton */}
                {isLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {[1, 2, 3, 4].map((i) => (
                            <div
                                key={i}
                                className="bg-white rounded-2xl sm:rounded-3xl p-5 border border-gray-200/90 shadow-2xs space-y-4 animate-pulse"
                            >
                                <div className="flex items-center justify-between">
                                    <div className="h-5 w-40 bg-gray-200 rounded-md" />
                                    <div className="h-6 w-20 bg-gray-200 rounded-full" />
                                </div>
                                <div className="h-4 w-3/4 bg-gray-100 rounded-md" />
                                <div className="h-16 bg-gray-50 rounded-2xl" />
                                <div className="h-8 bg-gray-100 rounded-xl" />
                            </div>
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    /* Empty State */
                    <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200/90 shadow-2xs p-10 text-center space-y-4">
                        <div className="w-14 h-14 rounded-2xl bg-gray-50 border border-gray-200 text-gray-400 flex items-center justify-center mx-auto">
                            <Search className="w-6 h-6 stroke-[1.8]" />
                        </div>
                        <div className="space-y-1">
                            <h3 className="text-base font-bold text-gray-800">
                                Không tìm thấy trận đấu nào
                            </h3>
                            <p className="text-xs text-gray-500 max-w-sm mx-auto">
                                {filter === "all"
                                    ? "Bạn chưa tham gia trận đấu nào. Hãy vào phòng đấu để so tài cùng các đối thủ!"
                                    : "Không có trận đấu nào phù hợp với bộ lọc hiện tại."}
                            </p>
                        </div>
                        <div className="pt-2 flex items-center justify-center gap-3">
                            {filter !== "all" && (
                                <button
                                    type="button"
                                    onClick={() => handleFilterChange("all")}
                                    className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition-colors cursor-pointer"
                                >
                                    Xem tất cả trận đấu
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={onBackToBattle}
                                className="px-5 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                            >
                                Vào thi đấu ngay
                            </button>
                        </div>
                    </div>
                ) : (
                    /* Match Cards Grid */
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {items.map((item) => {
                            const isWin = item.outcome === "win";
                            const isLoss = item.outcome === "loss";
                            const isTie = item.outcome === "tie";
                            const isPending = item.status === "pending_evaluation";

                            return (
                                <div
                                    key={item.room_code}
                                    onClick={() => handleSelectMatch(item)}
                                    className="group bg-white rounded-2xl sm:rounded-3xl p-5 border border-gray-200/90 hover:border-blue-400 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between space-y-4"
                                >
                                    {/* Card Header: Room Name & Outcome Badge */}
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3 className="text-[15px] font-bold text-gray-900 group-hover:text-brand-blue transition-colors truncate">
                                                    {item.room_name}
                                                </h3>
                                                <span className="font-mono text-[11px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">
                                                    #{item.room_code}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs text-gray-500">
                                                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                                <span>{formatMatchDate(item.played_at)}</span>
                                            </div>
                                        </div>

                                        {/* Status / Outcome Badge */}
                                        <div className="shrink-0">
                                            {isPending ? (
                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
                                                    <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                                                    <span>Chờ chấm bù</span>
                                                </span>
                                            ) : isWin ? (
                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                                                    <Trophy className="w-3.5 h-3.5 text-emerald-600" />
                                                    <span>Chiến thắng</span>
                                                </span>
                                            ) : isTie ? (
                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-brand-blue border border-blue-200 shadow-2xs">
                                                    <Users className="w-3.5 h-3.5 text-brand-blue" />
                                                    <span>Hòa điểm</span>
                                                </span>
                                            ) : isLoss ? (
                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
                                                    <span>Thất bại</span>
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>

                                    {/* Topic & Match Specs Row */}
                                    <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
                                        <div className="inline-flex items-center gap-1.5 bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-100 font-medium">
                                            <BookOpen className="w-3.5 h-3.5 text-gray-400" />
                                            <span>{item.topic || "Tiếng Anh Tổng Quát"}</span>
                                        </div>
                                        {item.difficulty && (
                                            <span className="bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-100 font-medium capitalize text-gray-500">
                                                {item.difficulty}
                                            </span>
                                        )}
                                        <span className="text-gray-400">•</span>
                                        <span className="text-gray-500 font-medium">
                                            {item.sentence_count} câu ({item.match_duration_minutes} phút)
                                        </span>
                                    </div>

                                    {/* Score & Ranking Comparison Box */}
                                    <div className="p-3.5 rounded-2xl bg-gray-50/80 border border-gray-100/90 grid grid-cols-2 gap-3 items-center">
                                        {/* Current User Stats */}
                                        <div className="space-y-1 border-r border-gray-200/80 pr-2">
                                            <span className="text-[11px] font-semibold text-gray-400 block uppercase tracking-wider">
                                                Kết quả của bạn
                                            </span>
                                            {isPending ? (
                                                <div className="flex items-center gap-1.5 text-amber-600 font-bold text-xs pt-0.5">
                                                    <Clock className="w-3.5 h-3.5" />
                                                    <span>Đang chờ chấm</span>
                                                </div>
                                            ) : (
                                                <div className="flex items-baseline gap-2">
                                                    <span className="text-lg font-black text-gray-900">
                                                        {item.user_score !== null ? item.user_score.toFixed(1) : "—"}
                                                    </span>
                                                    <span className="text-xs font-bold text-gray-500">
                                                        / 100
                                                    </span>
                                                    {item.user_rank && (
                                                        <span className="text-xs font-bold text-brand-blue bg-blue-50 px-1.5 py-0.5 rounded ml-auto">
                                                            Hạng {item.user_rank}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Opponents Summary */}
                                        <div className="space-y-1 pl-1">
                                            <span className="text-[11px] font-semibold text-gray-400 block uppercase tracking-wider">
                                                Đối thủ
                                            </span>
                                            {item.opponents.length === 0 ? (
                                                <span className="text-xs font-medium text-gray-500">
                                                    Đấu luyện đơn
                                                </span>
                                            ) : (
                                                <div className="flex items-center gap-2 overflow-hidden">
                                                    {item.opponents.slice(0, 2).map((opp) => (
                                                        <div
                                                            key={opp.user_id}
                                                            className="flex items-center gap-1.5 min-w-0"
                                                            title={`${opp.display_name} (${opp.score !== null ? opp.score.toFixed(1) : "Chờ chấm"})`}
                                                        >
                                                            <img
                                                                src={getSafeAvatarUrl(opp.avatar_url, opp.user_id)}
                                                                alt={opp.display_name}
                                                                className="w-5 h-5 rounded-full object-cover shrink-0 border border-gray-200"
                                                            />
                                                            <span className="text-xs font-semibold text-gray-700 truncate max-w-[80px]">
                                                                {opp.display_name}
                                                            </span>
                                                        </div>
                                                    ))}
                                                    {item.opponents.length > 2 && (
                                                        <span className="text-[11px] font-bold text-gray-400">
                                                            +{item.opponents.length - 2}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Action Footer */}
                                    <div className="pt-1 flex items-center justify-between text-xs">
                                        <span className="text-gray-400 group-hover:text-gray-600 transition-colors">
                                            {isPending ? "Xem thông báo bài thi" : "Xem phân tích 4 tiêu chí & bài dịch"}
                                        </span>
                                        <span className="inline-flex items-center gap-1 font-bold text-brand-blue group-hover:translate-x-0.5 transition-all">
                                            <span>Chi tiết</span>
                                            <ArrowRight className="w-3.5 h-3.5" />
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Pagination Controls */}
                {total > limit && (
                    <div className="bg-white px-5 py-4 rounded-2xl border border-gray-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                        <span className="text-gray-500 font-medium">
                            Trang <strong className="text-gray-900">{page}</strong> trên <strong className="text-gray-900">{totalPages}</strong> ({total} trận đấu)
                        </span>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={page <= 1 || isLoading}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs transition-colors"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                <span>Trước</span>
                            </button>

                            {/* Page numbers */}
                            {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                                .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                                .map((p, idx, arr) => {
                                    const showEllipsis = idx > 0 && p - arr[idx - 1] > 1;
                                    return (
                                        <React.Fragment key={p}>
                                            {showEllipsis && (
                                                <span className="px-1 text-gray-400">...</span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setPage(p)}
                                                disabled={isLoading}
                                                className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${page === p
                                                        ? "bg-brand-blue text-white shadow-2xs"
                                                        : "text-gray-600 hover:bg-gray-100"
                                                    }`}
                                            >
                                                {p}
                                            </button>
                                        </React.Fragment>
                                    );
                                })}

                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                disabled={page >= totalPages || isLoading}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs transition-colors"
                            >
                                <span>Sau</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
