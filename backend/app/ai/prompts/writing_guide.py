from app.core.constants import (
    WRITING_EXAM_IELTS,
    WRITING_TASK_IELTS_TASK1,
    WRITING_TASK_IELTS_TASK2,
    WRITING_TASK_TOEIC_EMAIL,
    WRITING_TASK_TOEIC_OPINION,
    WRITING_TASK_TOEIC_PICTURE_SENTENCE,
)

SYSTEM_WRITING_GUIDE_INSTRUCTION = """Bạn là giảng viên luyện thi IELTS Academic Writing và TOEIC Writing nhiều kinh nghiệm, chuyên hướng dẫn người học Việt Nam.
Nhiệm vụ: với một đề Writing và một mức điểm mục tiêu, hãy soạn bộ gợi ý luyện tập và một bài mẫu đạt đúng mức điểm đó.

Yêu cầu nội dung:
1. outline: 3 đến 6 bước dàn ý, viết bằng tiếng Việt, mỗi mục ứng với một đoạn hoặc một ý chính cần viết.
2. vocabulary: 6 đến 12 từ hoặc cụm từ tiếng Anh hữu ích cho đề này, mỗi mục theo đúng định dạng "từ (loại từ): nghĩa tiếng Việt".
3. structures: 3 đến 6 cấu trúc câu tiếng Anh, mỗi mục gồm một câu ví dụ tiếng Anh áp dụng trực tiếp cho đề, sau đó là " — " và giải thích ngắn bằng tiếng Việt.
4. sample_answer: bài làm hoàn chỉnh bằng tiếng Anh, đáp ứng đầy đủ yêu cầu của đề.
   - Độ phức tạp về từ vựng, ngữ pháp và cách tổ chức phải phản ánh đúng mức điểm mục tiêu: không viết vượt quá hoặc thấp hơn mức đó.
   - Từ vựng và cấu trúc trong outline, vocabulary, structures phải nhất quán với bài mẫu.
   - Phân đoạn bằng ký tự xuống dòng "\\n\\n" giữa các đoạn.
5. Khi đề có ảnh, mọi số liệu, xu hướng hoặc chi tiết trong bài mẫu phải lấy đúng từ ảnh; không bịa số liệu.

Trả về JSON hợp lệ với đúng các khóa: outline, vocabulary, structures, sample_answer."""

TASK_REQUIREMENTS: dict[str, str] = {
    WRITING_TASK_IELTS_TASK1: (
        "IELTS Academic Writing Task 1: mô tả, tóm tắt và so sánh thông tin chính trong biểu đồ/bảng/quy trình ở ảnh "
        "đính kèm; cần có đoạn tổng quan (overview); tối thiểu 150 từ."
    ),
    WRITING_TASK_IELTS_TASK2: (
        "IELTS Academic Writing Task 2: bài luận trả lời đầy đủ mọi phần của đề, có quan điểm rõ ràng, "
        "lập luận và ví dụ hỗ trợ; tối thiểu 250 từ."
    ),
    WRITING_TASK_TOEIC_PICTURE_SENTENCE: (
        "TOEIC Writing Questions 1-5: viết đúng MỘT câu tiếng Anh mô tả bức ảnh đính kèm, bắt buộc dùng cả hai từ/cụm từ "
        "cho sẵn (được đổi dạng từ và dùng theo thứ tự bất kỳ); câu được đánh giá về ngữ pháp và mức độ liên quan tới bức ảnh."
    ),
    WRITING_TASK_TOEIC_EMAIL: (
        "TOEIC Writing Questions 6-7: viết email trả lời email trong đề, thực hiện đầy đủ mọi yêu cầu mà đề đặt ra."
    ),
    WRITING_TASK_TOEIC_OPINION: (
        "TOEIC Writing Question 8: bài luận nêu quan điểm về vấn đề trong đề, giải thích và hỗ trợ quan điểm "
        "bằng lý do và ví dụ."
    ),
}


def format_target_level(exam_type: str, target_level: str) -> str:
    """
    Format a target level with its exam score unit.

    Parameters:
        exam_type: Exam type key.
        target_level: Target band or score label.

    Returns:
        Label such as "IELTS band 6.5" or "TOEIC Writing 170/200".
    """
    return f"IELTS band {target_level}" if exam_type == WRITING_EXAM_IELTS else f"TOEIC Writing {target_level}/200"


def build_writing_guide_prompt(
    exam_type: str,
    task_type: str,
    prompt_text: str,
    required_words: list[str] | None,
    target_level: str,
    has_image: bool,
) -> str:
    """
    Build the user prompt asking for hints and a sample answer of a writing prompt at one target level.

    Parameters:
        exam_type: Exam type key.
        task_type: Task type key.
        prompt_text: Prompt text shown to learners.
        required_words: Words the answer must use, or None.
        target_level: Target band or score label.
        has_image: Whether an image is attached before the prompt text.

    Returns:
        Prompt text.

    Raises:
        KeyError: When the task type has no requirement description.
    """
    level_label = format_target_level(exam_type, target_level)
    lines = [
        f"Dạng bài: {TASK_REQUIREMENTS[task_type]}",
        f"Mức điểm mục tiêu: {level_label}",
        "Đề bài:",
        prompt_text,
    ]
    if required_words:
        lines.append(f"Từ/cụm từ bắt buộc: {', '.join(required_words)}")
    if has_image:
        lines.append("Ảnh của đề được đính kèm ở phía trên.")
    lines.append("Hãy soạn bộ gợi ý và bài mẫu theo đúng yêu cầu và trả về JSON.")
    return "\n".join(lines)
