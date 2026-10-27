/**
 * Topic mapping and translation utilities for room modules.
 */

export const TOPIC_NAMES: Record<string, string> = {
    education: "Giáo dục",
    education_work: "Giáo dục & Việc làm",
    technology: "Công nghệ",
    technology_media: "Công nghệ & Truyền thông",
    environment: "Môi trường",
    environment_nature: "Môi trường & Tự nhiên",
    health: "Sức khỏe",
    health_lifestyle: "Sức khỏe & Đời sống",
    economy_business: "Kinh tế & Kinh doanh",
    culture_history: "Văn hóa & Lịch sử",
    tourism_transport: "Du lịch & Giao thông",
    government_society: "Chính phủ & Xã hội",
    family_children: "Gia đình & Trẻ em",
    crime_law: "Tội phạm & Luật pháp",
};

/**
 * Returns localized Vietnamese display name for an exam topic key.
 *
 * @param topic - Topic slug or name
 * @returns Localized display name string
 */
export const getTopicDisplayName = (topic?: string | null): string => {
    if (!topic) return "Ngẫu nhiên";
    const key = topic.trim().toLowerCase();
    return TOPIC_NAMES[key] || TOPIC_NAMES[topic] || topic;
};
