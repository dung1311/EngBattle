import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface DropdownOption<T extends string | number> {
    value: T;
    label: string;
    disabled?: boolean;
}

export type DropdownSize = "sm" | "md" | "lg";

interface DropdownProps<T extends string | number> {
    value: T | null;
    options: DropdownOption<T>[];
    onChange: (value: NoInfer<T>) => void;
    placeholder?: string;
    size?: DropdownSize;
    align?: "left" | "right";
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
    className?: string;
}

const TRIGGER_SIZE_CLASSES: Record<DropdownSize, string> = {
    sm: "h-8 pl-3 pr-2.5 gap-2 rounded-lg border-gray-200 text-xs",
    md: "h-10.5 pl-3.5 pr-3 gap-2.5 rounded-xl border-gray-300 text-[14px]",
    lg: "h-12 pl-3.5 pr-3 gap-2.5 rounded-lg border-gray-300 text-[14px]",
};

const OPTION_SIZE_CLASSES: Record<DropdownSize, string> = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-3.5 py-2 text-[13px]",
    lg: "px-3.5 py-2 text-[14px]",
};

/**
 * App-wide dropdown: a trigger button with the selected label and a rotating chevron, and a floating option list
 * with a check on the selected option; closes on outside click, Escape, Tab or selection, and supports Arrow keys
 * and Enter.
 */
export function Dropdown<T extends string | number>({
    value,
    options,
    onChange,
    placeholder,
    size = "md",
    align = "left",
    disabled = false,
    id,
    ariaLabel,
    className = "",
}: DropdownProps<T>) {
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const containerRef = useRef<HTMLDivElement>(null);
    const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

    const selectedIndex = options.findIndex((o) => o.value === value);
    const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

    // Close the list on outside click
    useEffect(() => {
        if (!isOpen) return;
        const handleMouseDown = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
        };
        document.addEventListener("mousedown", handleMouseDown);
        return () => document.removeEventListener("mousedown", handleMouseDown);
    }, [isOpen]);

    // Keep the highlighted option visible
    useEffect(() => {
        if (isOpen && activeIndex >= 0) optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }, [isOpen, activeIndex]);

    const open = () => {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled));
        setIsOpen(true);
    };

    const select = (option: DropdownOption<T>) => {
        if (option.disabled) return;
        setIsOpen(false);
        if (option.value !== value) onChange(option.value);
    };

    /**
     * Returns the next enabled option index in a direction, wrapping around.
     *
     * @param from - Current index
     * @param step - 1 for down, -1 for up
     * @returns Next enabled index, or the current index when none is enabled
     */
    const nextEnabledIndex = (from: number, step: number): number => {
        for (let i = 1; i <= options.length; i++) {
            const index = (from + step * i + options.length) % options.length;
            if (!options[index].disabled) return index;
        }
        return from;
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
        if (disabled) return;
        if (!isOpen) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open();
            }
            return;
        }
        if (e.key === "Escape" || e.key === "Tab") {
            setIsOpen(false);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((current) => nextEnabledIndex(current, e.key === "ArrowDown" ? 1 : -1));
        } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (activeIndex >= 0) select(options[activeIndex]);
        }
    };

    return (
        <div ref={containerRef} className={`relative inline-block ${className}`}>
            <button
                id={id}
                type="button"
                disabled={disabled}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                onClick={() => (isOpen ? setIsOpen(false) : open())}
                onKeyDown={handleKeyDown}
                className={`w-full border bg-white text-gray-900 flex items-center justify-between font-medium focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${TRIGGER_SIZE_CLASSES[size]}`}
            >
                {selected ? (
                    <span className="truncate">{selected.label}</span>
                ) : (
                    <span className="truncate font-normal text-gray-400">{placeholder}</span>
                )}
                <ChevronDown
                    className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                />
            </button>

            {isOpen && (
                <div
                    role="listbox"
                    className={`absolute top-full mt-1 min-w-full w-max max-w-xs bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto overscroll-contain py-1 animate-fadeIn ${align === "right" ? "right-0" : "left-0"}`}
                >
                    {options.map((option, index) => {
                        const isSelected = option.value === value;
                        const isActive = index === activeIndex;
                        return (
                            <button
                                key={String(option.value)}
                                ref={(el) => {
                                    optionRefs.current[index] = el;
                                }}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                disabled={option.disabled}
                                onClick={() => select(option)}
                                onMouseEnter={() => setActiveIndex(index)}
                                className={`w-full text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${OPTION_SIZE_CLASSES[size]} ${isSelected
                                    ? "bg-blue-50 text-brand-blue font-semibold"
                                    : isActive
                                        ? "bg-gray-50 text-gray-900"
                                        : "text-gray-700"
                                    }`}
                            >
                                <span>{option.label}</span>
                                {isSelected && <Check className="w-4 h-4 text-brand-blue shrink-0" />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
