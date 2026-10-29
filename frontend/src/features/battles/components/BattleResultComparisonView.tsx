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
import { formatScore } from "../utils/score";

/**
 * Visual styling configuration for each podium rank.
 */
const THEME_STYLES = {
    gold: {
        border: "border-amber-400",
        ring: "ring-amber-100",
        badgeBg: "bg-amber-400 text-amber-950",
        scoreText: "text-amber-600",
        podiumBg: "bg-linear-to-t from-amber-200 via-amber-100 to-yellow-100",
        podiumBorder: "border-t-4 border-amber-400",
        podiumText: "text-amber-800",
        showTrophy: true,
    },
    silver: {
        border: "border-slate-300",
        ring: "ring-slate-100",
        badgeBg: "bg-slate-200 text-slate-800",
        scoreText: "text-slate-600",
        podiumBg: "bg-linear-to-t from-slate-200 to-slate-100",
        podiumBorder: "border-t-2 border-slate-300",
        podiumText: "text-slate-400",
        showTrophy: false,
    },
    bronze: {
        border: "border-amber-600/50",
        ring: "ring-orange-100",
        badgeBg: "bg-amber-700 text-white",
        scoreText: "text-amber-800",
        podiumBg: "bg-linear-to-t from-amber-100 to-orange-50",
        podiumBorder: "border-t-2 border-amber-500/60",
        podiumText: "text-amber-700/60",
        showTrophy: false,
    },
};

interface PodiumPillarProps {
    player: PlayerResultItem;
    rankDisplay: number;
    heightClass: string;
    theme: "gold" | "silver" | "bronze";
    showCrown?: boolean;
    isCurrentUser: boolean;
}

/**
 * Renders an individual podium pillar block for a ranked player.
 *
 * @param props - Pillar rendering configurations.
 * @returns JSX element representing the podium pillar.
 */
const PodiumPillar: React.FC<PodiumPillarProps> = ({
    player,
    rankDisplay,
    heightClass,
    theme,
    showCrown = false,
    isCurrentUser,
}) => {
    const styles = THEME_STYLES[theme];

    return (
        <div className="flex flex-col items-center text-center space-y-2 w-full">
            <div className="relative">
                {showCrown && (
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                        <Crown className="w-5 h-5 text-amber-500 fill-amber-400 animate-bounce" />
                    </div>
                )}
                <img
                    src={getSafeAvatarUrl(player.avatar_url, player.user_id)}
                    alt={player.display_name}
                    className={`w-12 h-12 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 shadow-sm ${styles.border} ${isCurrentUser ? "ring-3 ring-brand-blue ring-offset-2" : `ring-2 ${styles.ring}`
                        }`}
                />
                <span
                    className={`absolute -top-2 -right-2 w-6 h-6 rounded-full font-black text-xs flex items-center justify-center shadow-xs ${styles.badgeBg}`}
                >
                    #{rankDisplay}
                </span>
            </div>

            <div className="min-w-0 w-full px-1">
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    <p className="text-xs sm:text-sm font-bold text-gray-900 text-center leading-snug wrap-break-word">
                        {player.display_name}
                    </p>
                    {isCurrentUser && (
                        <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded-full bg-blue-100 text-brand-blue font-bold">
                            Bạn
                        </span>
                    )}
                </div>
                <p className={`text-xs sm:text-sm font-mono font-extrabold ${styles.scoreText}`}>
                    {formatScore(player.total_score)}đ
                </p>
            </div>

            <div
                className={`w-full ${heightClass} ${styles.podiumBg} rounded-t-2xl ${styles.podiumBorder} flex flex-col items-center justify-center shadow-xs`}
            >
                {styles.showTrophy && <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 mb-0.5" />}
                <span className={`font-black text-lg sm:text-2xl ${styles.podiumText}`}>{rankDisplay}</span>
            </div>
        </div>
    );
};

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

    // Determine whether the result is a tie
    const isTie = useMemo(() => {
        return Boolean(
            result.is_tie ||
            (sortedPlayers.length >= 2 && sortedPlayers[0].total_score === sortedPlayers[1].total_score)
        );
    }, [result.is_tie, sortedPlayers]);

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

            {/* Section 1: Unified Adaptive Podium Leaderboard */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-2xs border border-gray-200 space-y-6">
                <div className="text-center space-y-1">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200">
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                        <span>Bảng Xếp Hạng Toàn Phòng</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-gray-900">
                        {isTie ? "Kết Quả: Hòa nhau" : "Bục Vinh Danh Chiến Thắng"}
                    </h2>
                </div>

                {/* Adaptive stage for single player rooms */}
                {sortedPlayers.length === 1 && (
                    <div className="max-w-xs mx-auto flex justify-center items-end pt-4 pb-2">
                        <PodiumPillar
                            player={sortedPlayers[0]}
                            rankDisplay={1}
                            heightClass="h-28 sm:h-32"
                            theme="gold"
                            showCrown={true}
                            isCurrentUser={sortedPlayers[0].user_id === currentUser.id}
                        />
                    </div>
                )}

                {/* 2-player tie: Single merged podium pillar with both players on it */}
                {sortedPlayers.length === 2 && isTie && (
                    <div className="max-w-md mx-auto flex flex-col items-center pt-4 pb-2 w-full">
                        {/* Both players standing side-by-side above the single shared podium block */}
                        <div className="grid grid-cols-2 gap-4 sm:gap-8 w-full mb-3 px-2">
                            {sortedPlayers.map((player) => {
                                const isCurrentUser = player.user_id === currentUser.id;
                                return (
                                    <div key={player.user_id} className="flex flex-col items-center text-center space-y-2">
                                        <div className="relative">
                                            <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                                                <Crown className="w-5 h-5 text-amber-500 fill-amber-400 animate-bounce" />
                                            </div>
                                            <img
                                                src={getSafeAvatarUrl(player.avatar_url, player.user_id)}
                                                alt={player.display_name}
                                                className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-amber-400 shadow-sm ${isCurrentUser ? "ring-3 ring-brand-blue ring-offset-2" : "ring-2 ring-amber-100"
                                                    }`}
                                            />
                                            <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full font-black text-xs flex items-center justify-center shadow-xs bg-amber-400 text-amber-950">
                                                #1
                                            </span>
                                        </div>

                                        <div className="min-w-0 w-full px-1">
                                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                                <p className="text-xs sm:text-sm font-bold text-gray-900 text-center leading-snug wrap-break-word">
                                                    {player.display_name}
                                                </p>
                                                {isCurrentUser && (
                                                    <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded-full bg-blue-100 text-brand-blue font-bold">
                                                        Bạn
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs sm:text-sm font-mono font-extrabold text-amber-600">
                                                {formatScore(player.total_score)}đ
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Single shared podium block */}
                        <div className="w-full h-28 sm:h-32 bg-linear-to-t from-amber-200 via-amber-100 to-yellow-100 rounded-t-2xl border-t-4 border-amber-400 flex flex-col items-center justify-center shadow-xs">
                            <Trophy className="w-6 h-6 text-amber-600 mb-1" />
                            <span className="font-black text-amber-800 text-xl sm:text-2xl">1</span>
                        </div>
                    </div>
                )}

                {/* Adaptive stage for 2-player matches (not tied) */}
                {sortedPlayers.length === 2 && !isTie && (
                    <div className="max-w-md mx-auto grid grid-cols-2 gap-3 sm:gap-6 items-end pt-4 pb-2">
                        {/* Left pillar: 2nd place */}
                        <PodiumPillar
                            player={sortedPlayers[1]}
                            rankDisplay={2}
                            heightClass="h-20 sm:h-24"
                            theme="silver"
                            showCrown={false}
                            isCurrentUser={sortedPlayers[1].user_id === currentUser.id}
                        />

                        {/* Right pillar: 1st place winner */}
                        <PodiumPillar
                            player={sortedPlayers[0]}
                            rankDisplay={1}
                            heightClass="h-28 sm:h-32"
                            theme="gold"
                            showCrown={true}
                            isCurrentUser={sortedPlayers[0].user_id === currentUser.id}
                        />
                    </div>
                )}

                {/* Adaptive stage for 3 or more players */}
                {sortedPlayers.length >= 3 && (
                    <div className="max-w-2xl mx-auto grid grid-cols-3 gap-2 sm:gap-4 items-end pt-4 pb-2">
                        {/* Left column: 2nd place */}
                        {sortedPlayers[1] && (
                            <div className="order-1">
                                <PodiumPillar
                                    player={sortedPlayers[1]}
                                    rankDisplay={isTie ? 1 : 2}
                                    heightClass={isTie ? "h-28 sm:h-32" : "h-20 sm:h-24"}
                                    theme={isTie ? "gold" : "silver"}
                                    showCrown={isTie}
                                    isCurrentUser={sortedPlayers[1].user_id === currentUser.id}
                                />
                            </div>
                        )}

                        {/* Center column: 1st place */}
                        {sortedPlayers[0] && (
                            <div className="order-2">
                                <PodiumPillar
                                    player={sortedPlayers[0]}
                                    rankDisplay={1}
                                    heightClass="h-28 sm:h-32"
                                    theme="gold"
                                    showCrown={true}
                                    isCurrentUser={sortedPlayers[0].user_id === currentUser.id}
                                />
                            </div>
                        )}

                        {/* Right column: 3rd place */}
                        {sortedPlayers[2] && (
                            <div className="order-3">
                                <PodiumPillar
                                    player={sortedPlayers[2]}
                                    rankDisplay={3}
                                    heightClass="h-16 sm:h-18"
                                    theme="bronze"
                                    showCrown={false}
                                    isCurrentUser={sortedPlayers[2].user_id === currentUser.id}
                                />
                            </div>
                        )}
                    </div>
                )}

                {/* Remaining ranks (Rank 4+) list */}
                {sortedPlayers.length > 3 && (
                    <div className="border-t border-gray-100 pt-3 flex flex-wrap items-center justify-center gap-2">
                        {sortedPlayers.slice(3).map((p) => {
                            const isYou = p.user_id === currentUser.id;
                            return (
                                <div
                                    key={p.user_id}
                                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-colors ${isYou
                                        ? "bg-blue-50 border-blue-200 text-brand-blue font-bold shadow-2xs"
                                        : "bg-gray-50 border-gray-200 text-gray-800"
                                        }`}
                                >
                                    <span className="font-bold text-gray-500 font-mono">#{p.rank}</span>
                                    <img
                                        src={getAvatarUrl(p)}
                                        alt={p.display_name}
                                        className={`w-5 h-5 rounded-md object-cover ${isYou ? "ring-1 ring-brand-blue" : ""
                                            }`}
                                    />
                                    <span className="font-semibold">{p.display_name}</span>
                                    {isYou && (
                                        <span className="text-[10px] px-1 py-0.2 rounded bg-blue-100 text-brand-blue font-bold">
                                            Bạn
                                        </span>
                                    )}
                                    <span className="font-mono font-bold text-gray-600">
                                        {formatScore(p.total_score)}đ
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Section 2: Score Criteria Matrix Table for All Players */}
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-2xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div className="flex items-center gap-2">
                        <Award className="w-5 h-5 text-brand-blue" />
                        <div>
                            <h3 className="text-base font-bold text-gray-900">
                                Bảng Tổng Kết Điểm
                            </h3>
                        </div>
                    </div>
                </div>

                {/* Score table container */}
                <div className="overflow-x-auto rounded-2xl border border-gray-200">
                    <table className="w-full text-left text-xs sm:text-sm border-collapse">
                        <thead>
                            <tr className="bg-gray-50/80 text-gray-600 border-b border-gray-200 font-bold">
                                <th scope="col" className="py-3 px-3 sm:px-4">Thí sinh</th>
                                <th scope="col" className="py-3 px-3 sm:px-4 text-center">
                                    <span className="block font-bold text-gray-800">Độ chính xác</span>
                                    <span className="text-[11px] font-medium text-brand-blue">35%</span>
                                </th>
                                <th scope="col" className="py-3 px-3 sm:px-4 text-center">
                                    <span className="block font-bold text-gray-800">Ngữ pháp</span>
                                    <span className="text-[11px] font-medium text-emerald-600">25%</span>
                                </th>
                                <th scope="col" className="py-3 px-3 sm:px-4 text-center">
                                    <span className="block font-bold text-gray-800">Từ vựng</span>
                                    <span className="text-[11px] font-medium text-purple-600">20%</span>
                                </th>
                                <th scope="col" className="py-3 px-3 sm:px-4 text-center">
                                    <span className="block font-bold text-gray-800">Độ tự nhiên</span>
                                    <span className="text-[11px] font-medium text-amber-600">20%</span>
                                </th>
                                <th scope="col" className="py-3 px-3 sm:px-4 text-center">
                                    <span className="block font-bold text-gray-900">Tổng điểm</span>
                                    <span className="text-[11px] font-medium text-gray-500">100đ</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {sortedPlayers.map((player) => {
                                const isCurrentUser = player.user_id === currentUser.id;
                                return (
                                    <tr
                                        key={player.user_id}
                                        className={`transition-colors ${isCurrentUser
                                            ? "bg-blue-50/60 font-semibold"
                                            : "hover:bg-gray-50/50"
                                            }`}
                                    >
                                        <td className="py-3.5 px-3 sm:px-4">
                                            <div className="flex items-center gap-2.5">
                                                <span
                                                    className={`w-6 h-6 rounded-full font-black text-xs flex items-center justify-center shrink-0 ${player.rank === 1
                                                        ? "bg-amber-400 text-amber-950"
                                                        : player.rank === 2
                                                            ? "bg-slate-200 text-slate-800"
                                                            : player.rank === 3
                                                                ? "bg-amber-700 text-white"
                                                                : "bg-gray-100 text-gray-600"
                                                        }`}
                                                >
                                                    #{player.rank}
                                                </span>
                                                <img
                                                    src={getAvatarUrl(player)}
                                                    alt={player.display_name}
                                                    className={`w-8 h-8 rounded-xl object-cover shrink-0 border ${isCurrentUser
                                                        ? "ring-2 ring-brand-blue border-brand-blue"
                                                        : "border-gray-200"
                                                        }`}
                                                />
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="font-bold text-gray-900 text-xs sm:text-sm">
                                                            {player.display_name}
                                                        </span>
                                                        {isCurrentUser && (
                                                            <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded-full bg-blue-100 text-brand-blue font-bold">
                                                                Bạn
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="py-3.5 px-3 sm:px-4 text-center font-mono">
                                            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-blue-50 text-brand-blue font-extrabold border border-blue-100">
                                                {formatScore(player.accuracy_score)}đ
                                            </span>
                                        </td>

                                        <td className="py-3.5 px-3 sm:px-4 text-center font-mono">
                                            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-extrabold border border-emerald-100">
                                                {formatScore(player.grammar_score)}đ
                                            </span>
                                        </td>

                                        <td className="py-3.5 px-3 sm:px-4 text-center font-mono">
                                            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-purple-50 text-purple-700 font-extrabold border border-purple-100">
                                                {formatScore(player.vocabulary_score)}đ
                                            </span>
                                        </td>

                                        <td className="py-3.5 px-3 sm:px-4 text-center font-mono">
                                            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-700 font-extrabold border border-amber-100">
                                                {formatScore(player.naturalness_score)}đ
                                            </span>
                                        </td>

                                        <td className="py-3.5 px-3 sm:px-4 text-center font-mono">
                                            <span
                                                className={`inline-block px-2.5 py-1 rounded-xl text-xs sm:text-sm font-black border ${getScoreBadgeClass(
                                                    player.total_score
                                                )}`}
                                            >
                                                {formatScore(player.total_score)}đ
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Section 2.5: Global AI Match Assessment & Feedback */}
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-2xs space-y-4">
                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                    <Sparkles className="w-5 h-5 text-amber-500" />
                    <div>
                        <h3 className="text-base font-bold text-gray-900">
                            Đánh Giá Toàn Cục & Nhận Định Từ AI
                        </h3>
                        <p className="text-xs text-gray-500">
                            Phân tích chuyên sâu về phong cách diễn đạt, vốn từ và tương quan năng lực giữa các thí sinh
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {sortedPlayers.map((player) => {
                        const isYou = player.user_id === currentUser.id;
                        return (
                            <div
                                key={player.user_id}
                                className={`p-4 sm:p-5 rounded-2xl border space-y-3 transition-all ${isYou
                                    ? "bg-blue-50/40 border-blue-200 ring-1 ring-blue-100"
                                    : "bg-gray-50/60 border-gray-200"
                                    }`}
                            >
                                <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <img
                                            src={getAvatarUrl(player)}
                                            alt={player.display_name}
                                            className="w-8 h-8 rounded-xl object-cover border border-gray-200 shadow-2xs"
                                        />
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                                                    {player.display_name}
                                                </span>
                                                {isYou && (
                                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-brand-blue text-white font-bold">
                                                        Bạn
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[11px] font-mono text-gray-500">
                                                Hạng #{player.rank} • {formatScore(player.total_score)}đ
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {player.ai_feedback_summary && (
                                    <p className="text-xs sm:text-[13px] leading-relaxed text-gray-700 bg-white p-3 rounded-xl border border-gray-100">
                                        {player.ai_feedback_summary}
                                    </p>
                                )}

                                {player.strengths && player.strengths.length > 0 && (
                                    <div className="space-y-1">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
                                            Điểm mạnh nổi bật:
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {player.strengths.map((s, sIdx) => (
                                                <span
                                                    key={sIdx}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200/80"
                                                >
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                                    <span>{s}</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {player.areas_for_improvement && player.areas_for_improvement.length > 0 && (
                                    <div className="space-y-1">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 block">
                                            Cần cải thiện:
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {player.areas_for_improvement.map((area, aIdx) => (
                                                <span
                                                    key={aIdx}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-medium border border-amber-200/80"
                                                >
                                                    <span>•</span>
                                                    <span>{area}</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Section 3: Opponent Selector Chips (Shown whenever there are multiple opponents) */}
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
                                        #{opp.rank} • {formatScore(opp.total_score)}đ
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Section 4: Side-by-Side Sentence-by-Sentence Comparison Cards */}
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="text-base sm:text-lg font-black text-gray-900 flex items-center gap-2">
                        <BookOpen className="w-5 h-5 text-brand-blue" />
                        <span>Chi Tiết</span>
                    </h3>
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
                                                <span>Bạn thắng câu này</span>
                                            </span>
                                        )}
                                        {isP2Higher && selectedOpponent && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                                <Crown className="w-3 h-3 text-amber-600" />
                                                <span>{selectedOpponent.display_name} thắng câu này</span>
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
                                                {formatScore(score1)}/100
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
                                                    {formatScore(score2)}/100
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
