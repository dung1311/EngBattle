import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    WRITING_CORRECTION_KIND_META,
    WRITING_CORRECTION_POPOVER_CLOSE_DELAY_MS,
    WRITING_CORRECTION_POPOVER_GAP_PX,
    WRITING_CORRECTION_POPOVER_VIEWPORT_MARGIN_PX,
    WRITING_CORRECTION_POPOVER_WIDTH_PX,
} from "../writingSharedConstants";
import type { WritingAnswerCorrection } from "../writingSharedTypes";

interface WritingCorrectionHighlightProps {
    text: string;
    correction: WritingAnswerCorrection;
}

interface PopoverPosition {
    top: number;
    left: number;
    width: number;
    placement: "below" | "above";
}

/**
 * Computes a viewport-clamped popover position next to an anchor rectangle.
 *
 * @param rect - Bounding rectangle of the highlighted text
 * @returns Fixed-position coordinates, width and whether the popover sits below or above the text
 */
const computePosition = (rect: DOMRect): PopoverPosition => {
    const margin = WRITING_CORRECTION_POPOVER_VIEWPORT_MARGIN_PX;
    const width = Math.min(WRITING_CORRECTION_POPOVER_WIDTH_PX, window.innerWidth - margin * 2);
    const left = Math.min(Math.max(rect.left, margin), window.innerWidth - width - margin);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement = spaceBelow >= rect.top ? "below" : "above";
    const top =
        placement === "below"
            ? rect.bottom + WRITING_CORRECTION_POPOVER_GAP_PX
            : rect.top - WRITING_CORRECTION_POPOVER_GAP_PX;
    return { top, left, width, placement };
};

/**
 * Highlighted excerpt of a graded answer with a popover showing the original, the corrected text and the explanation.
 * Opens on hover, keyboard focus or tap; closes on leave, blur, outside tap, Escape, scroll or resize.
 *
 * @param text - Excerpt of the learner answer to highlight
 * @param correction - Error or improvement suggestion attached to the excerpt
 */
export const WritingCorrectionHighlight: React.FC<WritingCorrectionHighlightProps> = ({ text, correction }) => {
    const meta = WRITING_CORRECTION_KIND_META[correction.kind];
    const popoverId = useId();
    const anchorRef = useRef<HTMLSpanElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [position, setPosition] = useState<PopoverPosition | null>(null);

    const cancelClose = useCallback(() => {
        if (closeTimerRef.current !== null) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
    }, []);

    const open = useCallback(() => {
        cancelClose();
        if (anchorRef.current) setPosition(computePosition(anchorRef.current.getBoundingClientRect()));
    }, [cancelClose]);

    const close = useCallback(() => {
        cancelClose();
        setPosition(null);
    }, [cancelClose]);

    const scheduleClose = useCallback(() => {
        cancelClose();
        closeTimerRef.current = setTimeout(close, WRITING_CORRECTION_POPOVER_CLOSE_DELAY_MS);
    }, [cancelClose, close]);

    const isOpen = position !== null;

    // Close on outside pointer, Escape, scroll and resize while open
    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDown = (e: PointerEvent) => {
            const target = e.target as Node;
            if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
            close();
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") close();
        };
        document.addEventListener("pointerdown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        window.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        return () => {
            document.removeEventListener("pointerdown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("scroll", close, true);
            window.removeEventListener("resize", close);
        };
    }, [isOpen, close]);

    useEffect(() => cancelClose, [cancelClose]);

    return (
        <>
            <span
                ref={anchorRef}
                role="button"
                tabIndex={0}
                aria-expanded={isOpen}
                aria-describedby={isOpen ? popoverId : undefined}
                onMouseEnter={open}
                onMouseLeave={scheduleClose}
                onFocus={open}
                onBlur={close}
                onClick={open}
                className={`rounded-sm underline decoration-2 underline-offset-4 cursor-help outline-none transition-colors ${meta.markClass}`}
            >
                {text}
            </span>
            {position &&
                createPortal(
                    <div
                        ref={popoverRef}
                        id={popoverId}
                        role="tooltip"
                        onMouseEnter={cancelClose}
                        onMouseLeave={scheduleClose}
                        style={{ top: position.top, left: position.left, width: position.width }}
                        className={`fixed z-50 rounded-xl border border-gray-200 bg-white p-3 shadow-xl space-y-2 text-left animate-fadeIn ${
                            position.placement === "above" ? "-translate-y-full" : ""
                        }`}
                    >
                        <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-bold ${meta.chipClass}`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                        </span>
                        <p className="text-sm leading-relaxed">
                            <span className="line-through text-gray-400">{correction.original}</span>
                            <span className="mx-1.5 text-gray-400">→</span>
                            <span className="font-semibold text-emerald-700">{correction.corrected}</span>
                        </p>
                        <p className="text-xs text-gray-600 leading-relaxed">{correction.explanation}</p>
                    </div>,
                    document.body
                )}
        </>
    );
};
