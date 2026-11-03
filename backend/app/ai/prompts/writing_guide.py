from app.ai.prompts.writing_tasks import describe_writing_task, get_sample_word_range
from app.core.constants import WRITING_EXAM_IELTS

SYSTEM_WRITING_GUIDE_INSTRUCTION = """Bạn là giảng viên luyện thi IELTS Academic Writing và TOEIC Writing nhiều kinh nghiệm, chuyên hướng dẫn người học Việt Nam.
Nhiệm vụ: với một đề Writing và một mức điểm mục tiêu, hãy soạn bộ gợi ý luyện tập và một bài mẫu đạt đúng mức điểm đó.

Yêu cầu nội dung:
1. outline: 3 đến 6 bước dàn ý, viết bằng tiếng Việt, mỗi mục ứng với một đoạn hoặc một ý chính cần viết.
2. vocabulary: 6 đến 12 từ hoặc cụm từ tiếng Anh hữu ích cho đề này, mỗi mục theo đúng định dạng "từ (loại từ): nghĩa tiếng Việt".
3. structures: 3 đến 6 cấu trúc câu tiếng Anh, mỗi mục gồm một câu ví dụ tiếng Anh áp dụng trực tiếp cho đề, sau đó là " — " và giải thích ngắn bằng tiếng Việt.
4. sample_answer: bài làm hoàn chỉnh bằng tiếng Anh, đáp ứng đầy đủ yêu cầu của đề.
   - Độ phức tạp về từ vựng, ngữ pháp và cách tổ chức phải phản ánh đúng mức điểm mục tiêu: không viết vượt quá hoặc thấp hơn mức đó.
   - Từ vựng và cấu trúc trong outline, vocabulary, structures phải nhất quán với bài mẫu.
   - Độ dài bài mẫu PHẢI nằm trong khoảng số từ được nêu trong yêu cầu.
   - Phân đoạn bằng ký tự xuống dòng "\\n\\n" giữa các đoạn.
5. Khi đề có ảnh, mọi số liệu, xu hướng hoặc chi tiết trong bài mẫu phải lấy đúng từ ảnh; không bịa số liệu.

Trả về JSON hợp lệ với đúng các khóa: outline, vocabulary, structures, sample_answer."""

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
    previous_word_count: int | None = None,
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
        previous_word_count: Word count of a rejected previous sample answer outside the target range, or None.

    Returns:
        Prompt text.

    Raises:
        KeyError: When the task type has no description or sample word range.
    """
    level_label = format_target_level(exam_type, target_level)
    min_words, max_words = get_sample_word_range(task_type)
    lines = [
        f"Dạng bài: {describe_writing_task(task_type)}",
        f"Mức điểm mục tiêu: {level_label}",
        f"Độ dài bài mẫu: từ {min_words} đến {max_words} từ.",
        "Đề bài:",
        prompt_text,
    ]
    if required_words:
        lines.append(f"Từ/cụm từ bắt buộc: {', '.join(required_words)}")
    if has_image:
        lines.append("Ảnh của đề được đính kèm ở phía trên.")
    if previous_word_count is not None:
        lines.append(
            f"Bài mẫu lần trước có {previous_word_count} từ, nằm ngoài khoảng {min_words} - {max_words} từ; "
            "hãy viết lại bài mẫu với độ dài đúng khoảng này."
        )
    lines.append("Hãy soạn bộ gợi ý và bài mẫu theo đúng yêu cầu và trả về JSON.")
    return "\n".join(lines)
