import React, { useRef, useState } from "react";
import axios from "axios";
import { ImagePlus, RefreshCw, Trash2, UploadCloud, AlertCircle } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";

interface WritingImageUploaderProps {
    imageUrl: string | null;
    onChange: (imageUrl: string | null) => void;
}

/**
 * Extracts a readable message from a failed Cloudinary or API request.
 *
 * @param err - Thrown error
 * @returns Vietnamese or Cloudinary-provided error message
 */
const getUploadErrorMessage = (err: unknown): string => {
    if (axios.isAxiosError(err)) {
        const cloudinaryMessage = (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message;
        if (cloudinaryMessage) {
            return `Cloudinary từ chối ảnh: ${cloudinaryMessage}`;
        }
    }
    return getErrorMessage(err);
};

/**
 * Returns the lowercase extension of a file name.
 *
 * @param fileName - File name
 * @returns Extension without the dot, or an empty string
 */
const getFileExtension = (fileName: string): string => {
    const dotIndex = fileName.lastIndexOf(".");
    return dotIndex >= 0 ? fileName.slice(dotIndex + 1).toLowerCase() : "";
};

/**
 * Drag-and-drop image picker that uploads directly to Cloudinary with a backend-issued signature.
 */
export const WritingImageUploader: React.FC<WritingImageUploaderProps> = ({ imageUrl, onChange }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [lastFile, setLastFile] = useState<File | null>(null);

    const uploadFile = async (file: File) => {
        setLastFile(file);
        setError(null);
        setIsUploading(true);
        setProgress(0);
        try {
            const signature = await writingAdminApi.getImageUploadSignature();
            const allowedFormats = signature.allowed_formats.split(",").map((f) => f.trim().toLowerCase());
            const extension = getFileExtension(file.name);
            if (!allowedFormats.includes(extension)) {
                setError(`Chỉ chấp nhận ảnh định dạng: ${allowedFormats.join(", ")}.`);
                return;
            }
            if (file.size > signature.max_file_bytes) {
                const maxMb = (signature.max_file_bytes / (1024 * 1024)).toFixed(1);
                setError(`Ảnh vượt quá dung lượng tối đa ${maxMb} MB.`);
                return;
            }
            const secureUrl = await writingAdminApi.uploadImageToCloudinary(file, signature, setProgress);
            onChange(secureUrl);
            setLastFile(null);
        } catch (err: unknown) {
            setError(getUploadErrorMessage(err));
        } finally {
            setIsUploading(false);
        }
    };

    const handleFiles = (files: FileList | null) => {
        const file = files?.[0];
        if (file) {
            void uploadFile(file);
        }
    };

    const openPicker = () => inputRef.current?.click();

    return (
        <div className="space-y-2">
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    handleFiles(e.target.files);
                    e.target.value = "";
                }}
            />

            {imageUrl && !isUploading ? (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-2 space-y-2">
                    <img src={imageUrl} alt="Ảnh đề bài" className="w-full max-h-64 object-contain rounded-lg bg-white" />
                    <div className="flex items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={openPicker}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                        >
                            <UploadCloud className="w-3.5 h-3.5" />
                            Đổi ảnh
                        </button>
                        <button
                            type="button"
                            onClick={() => onChange(null)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                            Gỡ ảnh
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={openPicker}
                    disabled={isUploading}
                    onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        if (!isUploading) handleFiles(e.dataTransfer.files);
                    }}
                    className={`w-full rounded-xl border-2 border-dashed px-4 py-8 flex flex-col items-center justify-center gap-2 text-xs transition-colors cursor-pointer disabled:cursor-wait ${isDragging
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-gray-300 bg-gray-50 text-gray-500 hover:border-blue-400 hover:bg-blue-50/50"
                        }`}
                >
                    {isUploading ? (
                        <div className="w-full max-w-xs space-y-2">
                            <div className="flex items-center justify-center gap-2 text-blue-700 font-semibold">
                                <RefreshCw className="w-4 h-4 animate-spin" />
                                Đang tải ảnh lên... {progress}%
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-blue-100 overflow-hidden">
                                <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
                            </div>
                        </div>
                    ) : (
                        <>
                            <ImagePlus className="w-6 h-6" />
                            <span className="font-semibold">Kéo thả ảnh vào đây hoặc bấm để chọn ảnh</span>
                        </>
                    )}
                </button>
            )}

            {error && (
                <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    <span className="flex items-start gap-1.5">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        {error}
                    </span>
                    {lastFile && (
                        <button
                            type="button"
                            onClick={() => void uploadFile(lastFile)}
                            className="font-bold underline shrink-0 cursor-pointer"
                        >
                            Thử lại
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};
