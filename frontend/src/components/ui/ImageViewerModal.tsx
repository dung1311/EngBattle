import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

interface ImageViewerModalProps {
    isOpen: boolean;
    src: string;
    alt: string;
    onClose: () => void;
}

/**
 * Full-screen modal that displays an image fitted to the viewport.
 * Closes on the close button, a backdrop click or the Escape key, and locks page scroll while open.
 *
 * @param isOpen - Whether the modal is visible.
 * @param src - Image URL.
 * @param alt - Image alternative text.
 * @param onClose - Callback invoked when the modal requests to close.
 */
export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({ isOpen, src, alt, onClose }) => {
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={alt}
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 sm:p-8 animate-fadeIn"
            onClick={onClose}
        >
            <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="absolute top-4 right-4 p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
                <X className="w-6 h-6" />
            </button>
            <img
                src={src}
                alt={alt}
                onClick={(e) => e.stopPropagation()}
                className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg bg-white shadow-2xl"
            />
        </div>,
        document.body
    );
};
