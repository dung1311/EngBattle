export interface GenderOption {
    value: string;
    label: string;
    aliases: string[];
}

export const GENDER_OPTIONS: GenderOption[] = [
    { value: "Nam", label: "Nam", aliases: ["male", "nam"] },
    { value: "Nữ", label: "Nữ", aliases: ["female", "nữ", "nu"] },
    { value: "Khác", label: "Khác", aliases: ["other", "khác", "khac"] },
];

export const normalizeGender = (val?: string | null): string => {
    if (!val) return "";
    const lower = val.toLowerCase().trim();
    for (const opt of GENDER_OPTIONS) {
        if (opt.value === val || opt.aliases.includes(lower)) {
            return opt.value;
        }
    }
    return val;
};
