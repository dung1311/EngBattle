import React, { useState, useMemo } from "react";
import {
    Trophy,
    Award,
    Crown,
    Sparkles,
    LogOut,
    BookOpen,
    MessageSquare,
    CheckCircle2,
    Eye,
    ChevronDown,
    ChevronUp,
} from "lucide-react";
import type { BattleResult, PlayerResultItem, SentenceEvaluationItem } from "../types";
import type { User } from "../../../types/user";
import { getSafeAvatarUrl } from "../../../constants/avatars";

const DEFAULT_WINNER_NAME = "Người chiến thắng";

interface BattleResultComparisonViewProps {
    result: BattleResult;
    currentUser: User;
    contextText?: string;
    onLeaveBattle: () => void;
    onReviewExam?: () => void;
    leaveButtonText?: string;
}

export const BattleResultComparisonView: React.FC<BattleResultComparisonViewProps> = ({
    result,
    currentUser,
    contextText,
    onLeaveBattle,
    onReviewExam,
    leaveButtonText,
}) => {
    // Sort players by rank
    const sortedPlayers = useMemo(() => {
        return [...(result.results || [])].sort((a, b) => a.rank - b.rank);
    }, [result.results]);

    // Primary player: current logged-in user if participated, otherwise 1st place winner
    const primaryPlayer: PlayerResultItem = useMemo(() => {
        const found = sortedPlayers.find((p) => p.user_id === currentUser.id);
        return found || sortedPlayers[0] || ({} as PlayerResultItem);
    }, [sortedPlayers, currentUser.id]);

    // Available opponents to compare against (all other players except primary player)
    const opponents = useMemo(() => {
        return sortedPlayers.filter((p) => p.user_id !== primaryPlayer.user_id);
    }, [sortedPlayers, primaryPlayer.user_id]);

    // Selected opponent ID (defaults to first opponent in rank order)
    const [selectedOpponentId, setSelectedOpponentId] = useState<string>(() => {
        return opponents[0]?.user_id || "";
    });

    // Currently selected opponent
    const selectedOpponent: PlayerResultItem | undefined = useMemo(() => {
        return opponents.find((p) => p.user_id === selectedOpponentId) || opponents[0];
    }, [opponents, selectedOpponentId]);

    // State for context paragraph modal
    const [isContextModalOpen, setIsContextModalOpen] = useState(false);

    // Collapsed state for sentences (all open by default for rich review)
    const [collapsedSentences, setCollapsedSentences] = useState<Record<number, boolean>>({});

    const toggleSentenceCollapse = (idx: number) => {
        setCollapsedSentences((prev) => ({
            ...prev,
            [idx]: !prev[idx],
        }));
    };

    // Total sentences count from evaluations
    const sentenceCount = useMemo(() => {
        return Math.max(
            primaryPlayer.sentence_evaluations?.length || 0,
            selectedOpponent?.sentence_evaluations?.length || 0
        );
    }, [primaryPlayer, selectedOpponent]);

    // Helper to format score badge colors
    const getScoreBadgeClass = (score: number) => {
        if (score >= 80) return "bg-emerald-50 text-emerald-700 border-emerald-200";
        if (score >= 60) return "bg-blue-50 text-brand-blue border-blue-200";
        if (score >= 40) return "bg-amber-50 text-amber-700 border-amber-200";
        return "bg-red-50 text-red-600 border-red-200";
    };

    // Helper to get avatar URL safely
    const getAvatarUrl = (player?: PlayerResultItem) => {
        return getSafeAvatarUrl(player?.avatar_url, player?.user_id);
    };

    // Determine winner details
    const winnerPlayer = sortedPlayers[0];

    return (
        <div className="flex-1 w-full bg-brand-canvas py-6 px-3 sm:px-6 lg:px-8 space-y-6 max-w-7xl mx-auto animate-fadeIn">
            {/* Top Navigation & Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-200 shadow-2xs">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
                        <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-base sm:text-lg font-black text-gray-900">
                                Kết Quả Thi Đấu & So Sánh Bài Dịch
                            </h1>
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                                #{result.room_code}
                            </span>
                        </div>
                        <p className="text-xs text-gray-500">
                            Phân tích chi tiết 4 tiêu chí và đối chiếu song song từng câu dịch
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {/* View Context Reading Passage Button */}
                    {contextText && (
                        <button
                            type="button"
                            onClick={() => setIsContextModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-gray-200 hover:border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs transition-colors cursor-pointer shadow-2xs"
                        >
                            <Eye className="w-3.5 h-3.5 text-brand-blue" />
                            <span>Đọc lại bài văn gốc</span>
                        </button>
                    )}

                    {/* Review Exam Mode Button */}
                    {onReviewExam && (
                        <button
                            type="button"
                            onClick={onReviewExam}
                            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-gray-200 hover:border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs transition-colors cursor-pointer shadow-2xs"
                        >
                            <BookOpen className="w-3.5 h-3.5 text-gray-500" />
                            <span>Xem lại đề thi</span>
                        </button>
                    )}

                    {/* Exit / Return to Lobby Button */}
                    <button
                        type="button"
                        onClick={onLeaveBattle}
                        className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-xs"
                    >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{leaveButtonText || "Rời phòng"}</span>
                    </button>
                </div>
            </div>

            {/* Section 1: Hero Victory Celebratory Banner or Podium */}
            {sortedPlayers.length <= 2 ? (
                /* 1v1 Hero Banner */
                <div className="relative overflow-hidden bg-linear-to-br from-indigo-900 via-blue-900 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-md border border-blue-900/40 text-center">
                    {/* Background glow effects */}
                    <div className="absolute -top-16 -left-16 w-48 h-48 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-16 -right-16 w-48 h-48 bg-amber-500/20 rounded-full blur-3xl pointer-events-none" />

                    <div className="relative z-10 flex flex-col items-center space-y-3">
                        <div className="relative">
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-linear-to-tr from-amber-400 to-yellow-200 text-amber-950 flex items-center justify-center shadow-lg shadow-amber-500/30">
                                <Trophy className="w-8 h-8 sm:w-10 sm:h-10 stroke-[2.2]" />
                            </div>
                            <span className="absolute -bottom-1 -right-1 flex h-6 w-6">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-6 w-6 bg-amber-500 items-center justify-center text-[10px] font-bold text-white">
                                    ★
                                </span>
                            </span>
                        </div>

                        <div>

                            {result.is_tie ? (
                                <h2 className="text-2xl sm:text-3xl font-black text-white">
                                    Kết Quả: Hòa Điểm Đôi Bên!
                                </h2>
                            ) : (
                                <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center justify-center gap-2 flex-wrap">
                                    <span>Chiến Thắng Thuộc Về:</span>
                                    <span className="text-transparent bg-clip-text bg-linear-to-r from-amber-300 to-yellow-100 underline decoration-amber-400/50 decoration-wavy">
                                        {winnerPlayer?.display_name || DEFAULT_WINNER_NAME}
                                    </span>
                                </h2>
                            )}
                        </div>

                        {/* 1v1 Score Comparison Pill Cards */}
                        <div className="w-full max-w-lg grid grid-cols-2 gap-3 pt-2">
                            {sortedPlayers.map((player) => {
                                const isWinner = player.rank === 1 && !result.is_tie;
                                const isYou = player.user_id === currentUser.id;

                                return (
                                    <div
                                        key={player.user_id}
                                        className={`p-3.5 rounded-2xl border text-left transition-all relative overflow-hidden ${isWinner
                                            ? "bg-white/15 border-amber-300/80 shadow-md ring-2 ring-amber-300/30"
                                            : "bg-white/5 border-white/10"
                                            }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="relative shrink-0">
                                                <img
                                                    src={getAvatarUrl(player)}
                                                    alt={player.display_name}
                                                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-white/20"
                                                />
                                                <span
                                                    className={`absolute -top-1.5 -left-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-black uppercase shadow-xs ${player.rank === 1
                                                        ? "bg-amber-400 text-amber-950"
                                                        : "bg-gray-400 text-gray-900"
                                                        }`}
                                                >
                                                    #{player.rank}
                                                </span>
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                                                    <span>{player.display_name}</span>
                                                    {isYou && (
                                                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-500/50 text-blue-100 font-semibold">
                                                            Bạn
                                                        </span>
                                                    )}
                                                    {isWinner && (
                                                        <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                                    )}
                                                </div>
                                                <div className="text-xs text-blue-200 font-mono">
                                                    Điểm:{" "}
                                                    <span className="font-extrabold text-amber-300 text-sm">
                                                        {Math.round(player.total_score)}
                                                    </span>
                                                    /100
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            ) : (
                /* Multi-player (>=3 players): 3D-style Podium Leaderboard */
                <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-2xs border border-gray-200 space-y-6">
                    <div className="text-center space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200">
                            <Trophy className="w-3.5 h-3.5 text-amber-500" />
                            <span>Bảng Xếp Hạng Toàn Phòng ({sortedPlayers.length} người chơi)</span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-gray-900">
                            Bục Vinh Danh Chiến Thắng
                        </h2>
                    </div>

                    {/* Podium Stage for Top 3 */}
                    <div className="max-w-2xl mx-auto grid grid-cols-3 gap-2 sm:gap-4 items-end pt-4 pb-2">
                        {/* 2nd Place (Silver - Left) */}
                        {sortedPlayers[1] && (
                            <div className="flex flex-col items-center text-center space-y-2 order-1">
                                <div className="relative">
                                    <img
                                        src={getAvatarUrl(sortedPlayers[1])}
                                        alt={sortedPlayers[1].display_name}
                                        className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-slate-300 shadow-sm"
                                    />
                                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-200 text-slate-800 border border-slate-300 font-black text-xs flex items-center justify-center shadow-xs">
                                        #2
                                    </span>
                                </div>
                                <div className="min-w-0 w-full px-1">
                                    <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                                        {sortedPlayers[1].display_name}
                                    </p>
                                    <p className="text-xs font-mono font-extrabold text-slate-600">
                                        {Math.round(sortedPlayers[1].total_score)}đ
                                    </p>
                                </div>
                                {/* Podium Block */}
                                <div className="w-full h-20 sm:h-24 bg-linear-to-t from-slate-200 to-slate-100 rounded-t-2xl border-t-2 border-slate-300 flex items-center justify-center font-black text-slate-400 text-lg sm:text-xl">
                                    2
                                </div>
                            </div>
                        )}

                        {/* 1st Place (Gold - Center, Tallest) */}
                        {sortedPlayers[0] && (
                            <div className="flex flex-col items-center text-center space-y-2 order-2">
                                <div className="relative">
                                    <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                                        <Crown className="w-5 h-5 text-amber-500 fill-amber-400 animate-bounce" />
                                    </div>
                                    <img
                                        src={getAvatarUrl(sortedPlayers[0])}
                                        alt={sortedPlayers[0].display_name}
                                        className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl object-cover border-3 border-amber-400 shadow-md ring-4 ring-amber-100"
                                    />
                                    <span className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-amber-400 text-amber-950 font-black text-xs flex items-center justify-center shadow-sm">
                                        #1
                                    </span>
                                </div>
                                <div className="min-w-0 w-full px-1">
                                    <p className="text-sm sm:text-base font-black text-gray-900 truncate">
                                        {sortedPlayers[0].display_name}
                                    </p>
                                    <p className="text-xs sm:text-sm font-mono font-black text-amber-600">
                                        {Math.round(sortedPlayers[0].total_score)}đ
                                    </p>
                                </div>
                                {/* Podium Block */}
                                <div className="w-full h-28 sm:h-32 bg-linear-to-t from-amber-200 via-amber-100 to-yellow-100 rounded-t-2xl border-t-4 border-amber-400 flex flex-col items-center justify-center shadow-xs">
                                    <Trophy className="w-5 h-5 text-amber-600 mb-0.5" />
                                    <span className="font-black text-amber-800 text-xl sm:text-2xl">1</span>
                                </div>
                            </div>
                        )}

                        {/* 3rd Place (Bronze - Right) */}
                        {sortedPlayers[2] && (
                            <div className="flex flex-col items-center text-center space-y-2 order-3">
                                <div className="relative">
                                    <img
                                        src={getAvatarUrl(sortedPlayers[2])}
                                        alt={sortedPlayers[2].display_name}
                                        className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-amber-600/50 shadow-sm"
                                    />
                                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-amber-700 text-white font-black text-xs flex items-center justify-center shadow-xs">
                                        #3
                                    </span>
                                </div>
                                <div className="min-w-0 w-full px-1">
                                    <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                                        {sortedPlayers[2].display_name}
                                    </p>
                                    <p className="text-xs font-mono font-extrabold text-amber-800">
                                        {Math.round(sortedPlayers[2].total_score)}đ
                                    </p>
                                </div>
                                {/* Podium Block */}
                                <div className="w-full h-16 sm:h-18 bg-linear-to-t from-amber-100 to-orange-50 rounded-t-2xl border-t-2 border-amber-500/60 flex items-center justify-center font-black text-amber-700/60 text-lg sm:text-xl">
                                    3
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Remaining Ranks (Rank 4+) List if any */}
                    {sortedPlayers.length > 3 && (
                        <div className="border-t border-gray-100 pt-3 flex flex-wrap items-center justify-center gap-2">
                            {sortedPlayers.slice(3).map((p) => (
                                <div
                                    key={p.user_id}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs"
                                >
                                    <span className="font-bold text-gray-500 font-mono">#{p.rank}</span>
                                    <img
                                        src={getAvatarUrl(p)}
                                        alt={p.display_name}
                                        className="w-5 h-5 rounded-md object-cover"
                                    />
                                    <span className="font-semibold text-gray-800">{p.display_name}</span>
                                    <span className="font-mono font-bold text-gray-600">
                                        {Math.round(p.total_score)}đ
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Section 2: Opponent Selector Chips (Shown whenever there are multiple opponents) */}
            {opponents.length > 1 && (
                <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-gray-800">
                        <Sparkles className="w-4 h-4 text-brand-blue" />
                        <span>Chọn đối thủ để so sánh bài làm song song với bạn:</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {opponents.map((opp) => {
                            const isSelected = opp.user_id === selectedOpponent?.user_id;
                            return (
                                <button
                                    key={opp.user_id}
                                    type="button"
                                    onClick={() => setSelectedOpponentId(opp.user_id)}
                                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${isSelected
                                        ? "bg-brand-blue text-white border-brand-blue shadow-xs"
                                        : "bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200"
                                        }`}
                                >
                                    <img
                                        src={getAvatarUrl(opp)}
                                        alt={opp.display_name}
                                        className="w-4 h-4 rounded-full object-cover"
                                    />
                                    <span>{opp.display_name}</span>
                                    <span
                                        className={`font-mono text-[11px] px-1 rounded ${isSelected ? "bg-blue-800 text-white" : "bg-gray-200 text-gray-700"
                                            }`}
                                    >
                                        #{opp.rank} • {Math.round(opp.total_score)}đ
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Section 3: Comparative 4-Criteria Scorecard (You vs Selected Opponent) */}
            {selectedOpponent && (
                <div className="bg-white p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-2xs space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                        <div className="flex items-center gap-2">
                            <Award className="w-5 h-5 text-brand-blue" />
                            <h3 className="text-base font-bold text-gray-900">
                                Đối Chiếu 4 Tiêu Chí Cốt Lõi:{" "}
                                <span className="text-brand-blue font-extrabold">
                                    {primaryPlayer.display_name} (Bạn)
                                </span>{" "}
                                vs{" "}
                                <span className="text-amber-600 font-extrabold">
                                    {selectedOpponent.display_name} (#{selectedOpponent.rank})
                                </span>
                            </h3>
                        </div>
                        <span className="text-xs text-gray-500 bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-200 font-medium">
                            Chính xác 35% • Ngữ pháp 25% • Từ vựng 20% • Tự nhiên 20%
                        </span>
                    </div>

                    {/* 4 Criteria Parallel Comparison Bars */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {/* 1. Accuracy */}
                        <div className="p-4 rounded-2xl bg-blue-50/40 border border-blue-100 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-gray-600">
                                <span className="uppercase tracking-wider">Độ chính xác</span>
                                <span className="text-brand-blue">35%</span>
                            </div>
                            <div className="space-y-1.5">
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {primaryPlayer.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-brand-blue">
                                            {Math.round(primaryPlayer.accuracy_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-blue-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-brand-blue h-2 rounded-full"
                                            style={{ width: `${Math.min(100, primaryPlayer.accuracy_score)}%` }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {selectedOpponent.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-amber-600">
                                            {Math.round(selectedOpponent.accuracy_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-amber-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-amber-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, selectedOpponent.accuracy_score)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 2. Grammar */}
                        <div className="p-4 rounded-2xl bg-emerald-50/40 border border-emerald-100 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-gray-600">
                                <span className="uppercase tracking-wider">Ngữ pháp</span>
                                <span className="text-emerald-600">25%</span>
                            </div>
                            <div className="space-y-1.5">
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {primaryPlayer.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-emerald-600">
                                            {Math.round(primaryPlayer.grammar_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-emerald-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-emerald-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, primaryPlayer.grammar_score)}%` }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {selectedOpponent.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-amber-600">
                                            {Math.round(selectedOpponent.grammar_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-amber-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-amber-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, selectedOpponent.grammar_score)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 3. Vocabulary */}
                        <div className="p-4 rounded-2xl bg-purple-50/40 border border-purple-100 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-gray-600">
                                <span className="uppercase tracking-wider">Từ vựng</span>
                                <span className="text-purple-600">20%</span>
                            </div>
                            <div className="space-y-1.5">
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {primaryPlayer.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-purple-600">
                                            {Math.round(primaryPlayer.vocabulary_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-purple-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-purple-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, primaryPlayer.vocabulary_score)}%` }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {selectedOpponent.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-amber-600">
                                            {Math.round(selectedOpponent.vocabulary_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-amber-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-amber-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, selectedOpponent.vocabulary_score)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 4. Naturalness */}
                        <div className="p-4 rounded-2xl bg-amber-50/40 border border-amber-100 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-gray-600">
                                <span className="uppercase tracking-wider">Độ tự nhiên</span>
                                <span className="text-amber-600">20%</span>
                            </div>
                            <div className="space-y-1.5">
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {primaryPlayer.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-brand-blue">
                                            {Math.round(primaryPlayer.naturalness_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-blue-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-brand-blue h-2 rounded-full"
                                            style={{ width: `${Math.min(100, primaryPlayer.naturalness_score)}%` }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between text-xs font-semibold mb-0.5">
                                        <span className="text-gray-700 truncate max-w-30">
                                            {selectedOpponent.display_name}
                                        </span>
                                        <span className="font-mono font-bold text-amber-600">
                                            {Math.round(selectedOpponent.naturalness_score)}đ
                                        </span>
                                    </div>
                                    <div className="w-full bg-amber-100 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-amber-500 h-2 rounded-full"
                                            style={{ width: `${Math.min(100, selectedOpponent.naturalness_score)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* AI Feedback Summary for Primary Player */}
                    {primaryPlayer.ai_feedback_summary && (
                        <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200/70 text-xs sm:text-sm text-gray-700 space-y-1">
                            <div className="font-bold text-brand-blue flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Nhận xét tổng quan của AI dành cho bạn:</span>
                            </div>
                            <p className="leading-relaxed">{primaryPlayer.ai_feedback_summary}</p>
                        </div>
                    )}
                </div>
            )}

            {/* Section 4: Side-by-Side Sentence-by-Sentence Comparison Cards */}
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="text-base sm:text-lg font-black text-gray-900 flex items-center gap-2">
                        <BookOpen className="w-5 h-5 text-brand-blue" />
                        <span>Đối Chiếu Chi Tiết Từng Câu Dịch ({sentenceCount} câu)</span>
                    </h3>
                    <span className="text-xs text-gray-500 font-medium">
                        So sánh song song bài dịch của bạn và đối thủ
                    </span>
                </div>

                {Array.from({ length: sentenceCount }).map((_, idx) => {
                    const sentIdx = idx + 1;
                    const isCollapsed = Boolean(collapsedSentences[idx]);

                    // Primary player sentence evaluation
                    const p1Eval = primaryPlayer.sentence_evaluations?.find(
                        (s) => s.sentence_index === sentIdx
                    ) || (primaryPlayer.sentence_evaluations?.[idx] as SentenceEvaluationItem | undefined);

                    // Selected opponent sentence evaluation
                    const p2Eval = selectedOpponent?.sentence_evaluations?.find(
                        (s) => s.sentence_index === sentIdx
                    ) || (selectedOpponent?.sentence_evaluations?.[idx] as SentenceEvaluationItem | undefined);

                    const contentVi = p1Eval?.content_vi || p2Eval?.content_vi || `Câu ${sentIdx}`;
                    const aiOptimal = p1Eval?.ai_suggestion || p2Eval?.ai_suggestion || "";

                    const score1 = p1Eval?.score != null ? p1Eval.score : 0;
                    const score2 = p2Eval?.score != null ? p2Eval.score : 0;

                    const isP1Higher = score1 > score2;
                    const isP2Higher = score2 > score1;

                    return (
                        <div
                            key={sentIdx}
                            className="bg-white rounded-3xl border border-gray-200 shadow-2xs overflow-hidden transition-all"
                        >
                            {/* Card Top: Vietnamese Sentence Header */}
                            <div className="p-4 sm:p-5 border-b border-gray-100 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <span className="px-2.5 py-1 rounded-xl bg-gray-100 text-gray-800 font-black text-xs">
                                            Câu #{sentIdx}
                                        </span>
                                        {isP1Higher && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                                <Crown className="w-3 h-3 text-emerald-600" />
                                                <span>Bạn thắng câu này (+{Math.round(score1 - score2)}đ)</span>
                                            </span>
                                        )}
                                        {isP2Higher && selectedOpponent && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                                <Crown className="w-3 h-3 text-amber-600" />
                                                <span>{selectedOpponent.display_name} thắng câu này (+{Math.round(score2 - score1)}đ)</span>
                                            </span>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => toggleSentenceCollapse(idx)}
                                        className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
                                        title={isCollapsed ? "Mở rộng câu" : "Thu gọn câu"}
                                    >
                                        {isCollapsed ? (
                                            <ChevronDown className="w-4 h-4" />
                                        ) : (
                                            <ChevronUp className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>

                                {/* Vietnamese Original Text */}
                                <div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                                        Đoạn gốc Tiếng Việt:
                                    </div>
                                    <p className="text-sm sm:text-base font-semibold text-gray-900 leading-relaxed bg-gray-50/80 p-3 rounded-2xl border border-gray-200">
                                        {contentVi}
                                    </p>
                                </div>

                                {/* Optimal AI Suggestion (Shown prominently for educational study) */}
                                {aiOptimal && (
                                    <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-1">
                                        <div className="text-[11px] font-bold text-brand-blue uppercase tracking-wider flex items-center gap-1.5">
                                            <Sparkles className="w-3.5 h-3.5" />
                                            <span>Bản dịch tiếng Anh tối ưu từ AI:</span>
                                        </div>
                                        <p className="text-xs sm:text-sm font-mono font-medium text-blue-900 leading-relaxed">
                                            {aiOptimal}
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Card Body: Side-by-Side Dual Columns */}
                            {!isCollapsed && (
                                <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50/40">
                                    {/* Left Column: Primary Player (You) */}
                                    <div
                                        className={`bg-white rounded-2xl p-4 border space-y-3 shadow-2xs relative ${isP1Higher
                                            ? "border-emerald-300 ring-2 ring-emerald-100"
                                            : "border-gray-200"
                                            }`}
                                    >
                                        {/* Column Header: Player info & score badge */}
                                        <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <img
                                                    src={getAvatarUrl(primaryPlayer)}
                                                    alt={primaryPlayer.display_name}
                                                    className="w-7 h-7 rounded-lg object-cover border border-gray-200"
                                                />
                                                <div className="min-w-0">
                                                    <span className="text-xs font-bold text-gray-900 truncate block">
                                                        {primaryPlayer.display_name} (Bạn)
                                                    </span>
                                                </div>
                                            </div>

                                            <span
                                                className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${getScoreBadgeClass(
                                                    score1
                                                )}`}
                                            >
                                                {Math.round(score1)}/100
                                            </span>
                                        </div>

                                        {/* Translated Text */}
                                        <div>
                                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                                                Bài làm của bạn:
                                            </div>
                                            <div
                                                className={`p-3 rounded-xl border text-xs sm:text-sm font-mono leading-relaxed ${p1Eval?.user_translation
                                                    ? "bg-white border-gray-200 text-gray-900"
                                                    : "bg-red-50/50 border-red-200 text-red-600 italic"
                                                    }`}
                                            >
                                                {p1Eval?.user_translation || "(Chưa làm câu này - 0 điểm)"}
                                            </div>
                                        </div>

                                        {/* AI Feedback */}
                                        {p1Eval?.feedback && (
                                            <div>
                                                <div className="text-[10.5px] font-bold uppercase tracking-wider text-gray-500 mb-1 flex items-center gap-1">
                                                    <MessageSquare className="w-3 h-3 text-brand-blue" />
                                                    <span>Nhận xét chi tiết từ AI:</span>
                                                </div>
                                                <p className="p-2.5 rounded-xl bg-gray-50 text-gray-700 text-xs leading-relaxed border border-gray-100">
                                                    {p1Eval.feedback}
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Right Column: Selected Opponent */}
                                    {selectedOpponent && (
                                        <div
                                            className={`bg-white rounded-2xl p-4 border space-y-3 shadow-2xs relative ${isP2Higher
                                                ? "border-amber-300 ring-2 ring-amber-100"
                                                : "border-gray-200"
                                                }`}
                                        >
                                            {/* Column Header: Opponent info & score badge */}
                                            <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <img
                                                        src={getAvatarUrl(selectedOpponent)}
                                                        alt={selectedOpponent.display_name}
                                                        className="w-7 h-7 rounded-lg object-cover border border-gray-200"
                                                    />
                                                    <div className="min-w-0">
                                                        <span className="text-xs font-bold text-gray-900 truncate block">
                                                            {selectedOpponent.display_name} (#{selectedOpponent.rank})
                                                        </span>
                                                    </div>
                                                </div>

                                                <span
                                                    className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${getScoreBadgeClass(
                                                        score2
                                                    )}`}
                                                >
                                                    {Math.round(score2)}/100
                                                </span>
                                            </div>

                                            {/* Opponent Translated Text */}
                                            <div>
                                                <div className="text-[10.5px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                                                    Bài làm của đối thủ:
                                                </div>
                                                <div
                                                    className={`p-3 rounded-xl border text-xs sm:text-sm font-mono leading-relaxed ${p2Eval?.user_translation
                                                        ? "bg-white border-gray-200 text-gray-900"
                                                        : "bg-red-50/50 border-red-200 text-red-600 italic"
                                                        }`}
                                                >
                                                    {p2Eval?.user_translation || "(Đối thủ chưa làm câu này - 0 điểm)"}
                                                </div>
                                            </div>

                                            {/* Opponent AI Feedback */}
                                            {p2Eval?.feedback && (
                                                <div>
                                                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-gray-500 mb-1 flex items-center gap-1">
                                                        <MessageSquare className="w-3 h-3 text-amber-600" />
                                                        <span>Nhận xét chi tiết từ AI:</span>
                                                    </div>
                                                    <p className="p-2.5 rounded-xl bg-gray-50 text-gray-700 text-xs leading-relaxed border border-gray-100">
                                                        {p2Eval.feedback}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Floating Action Bottom Footer */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-gray-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Bài thi đã được lưu và cập nhật vào bảng thành tích cá nhân của bạn.</span>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onLeaveBattle}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer shadow-xs hover:shadow-md"
                    >
                        <LogOut className="w-4 h-4" />
                        <span>Rời phòng & Về danh sách</span>
                    </button>
                </div>
            </div>

            {/* Context Reading Passage Modal */}
            {isContextModalOpen && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => setIsContextModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                                <BookOpen className="w-4.5 h-4.5 text-brand-blue" />
                                <span>Bài Văn Ngữ Cảnh Gốc</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsContextModalOpen(false)}
                                className="text-gray-400 hover:text-gray-600 font-bold text-lg p-1 cursor-pointer"
                            >
                                ×
                            </button>
                        </div>

                        <div className="max-h-[60vh] overflow-y-auto pr-1">
                            <p className="text-sm text-gray-800 leading-relaxed font-serif whitespace-pre-line bg-gray-50 p-4 rounded-2xl border border-gray-200">
                                {contextText || "Không có đoạn văn ngữ cảnh."}
                            </p>
                        </div>

                        <div className="pt-2 text-right">
                            <button
                                type="button"
                                onClick={() => setIsContextModalOpen(false)}
                                className="px-5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition-colors cursor-pointer"
                            >
                                Đóng
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
