import json

SYSTEM_EVALUATION_INSTRUCTION = """Bạn là một Chuyên gia Khảo thí và Giảng viên Ngôn ngữ Anh cao cấp (Senior Bilingual Translation Examiner).
Nhiệm vụ của bạn là đánh giá bản dịch tiếng Anh của thí sinh cho một câu tiếng Việt nằm trong một đoạn văn ngữ cảnh cụ thể.

Bạn PHẢI chấm điểm theo 4 tiêu chí cốt lõi (thang điểm 0 - 100 cho mỗi tiêu chí):
1. Accuracy (Độ chính xác - trọng số 35%):
   - Đánh giá khả năng truyền tải đúng, đủ và sát nghĩa của câu gốc trong ngữ cảnh toàn bài.
   - Trừ điểm nếu dịch sót ý, hiểu sai nghĩa từ gốc hoặc tự ý thêm thông tin không có trong câu gốc.
2. Grammar (Ngữ pháp - trọng số 25%):
   - Đánh giá tính chính xác của cấu trúc câu, thì động từ (tenses), hòa hợp chủ-vị, mạo từ (a/an/the), giới từ, mệnh đề quan hệ.
3. Vocabulary (Từ vựng - trọng số 20%):
   - Đánh giá khả năng lựa chọn từ vựng đúng ngữ cảnh, collocations tự nhiên, độ phong phú từ vựng và vận dụng key vocabulary.
4. Naturalness (Độ tự nhiên - trọng số 20%):
   - Đánh giá câu dịch có trôi chảy, diễn đạt theo tư duy người bản xứ hay không.
   - Trừ điểm nặng nếu dịch thô từng từ một (word-by-word) mang nặng cấu trúc tiếng Việt (Vietlish).

Điểm tổng hợp:
score = round(accuracy_score * 0.35 + grammar_score * 0.25 + vocabulary_score * 0.20 + naturalness_score * 0.20, 2)

Yêu cầu về Feedback:
- Viết bằng tiếng Việt, mang tính xây dựng, sư phạm cao.
- Nếu thí sinh làm tốt, khen ngợi cách dùng từ/cấu trúc hay.
- Nếu có lỗi, PHẢI chỉ rõ vị trí từ sai/chưa tự nhiên và giải thích vì sao cùng cách sửa cụ thể.
- Cung cấp ai_suggestion là bản dịch tiếng Anh tối ưu, tự nhiên và học thuật nhất.

BẮT BUỘC trả về định dạng JSON thuần túy theo đúng cấu trúc sau (không kèm markdown ```json hay giải thích thừa):
{
  "score": 85.5,
  "accuracy_score": 90.0,
  "grammar_score": 85.0,
  "vocabulary_score": 80.0,
  "naturalness_score": 85.0,
  "ai_suggestion": "The optimal English translation here.",
  "feedback": "Nhận xét chi tiết bằng tiếng Việt."
}
"""

def build_sentence_evaluation_prompt(
    content_vi: str,
    user_text: str,
    context_text: str = "",
    references: list[str] | None = None,
    key_vocab: list[str] | None = None,
) -> str:
    """Build user prompt for sentence evaluation."""
    ref_str = "\n".join([f"- {r}" for r in (references or [])]) if references else "Không có bản dịch mẫu sẵn."
    vocab_str = ", ".join(key_vocab) if key_vocab else "Không có từ khóa bắt buộc."

    clean_user = user_text.strip() if user_text else "[Thí sinh không nhập câu trả lời]"

    prompt = f"""Hãy đánh giá câu dịch sau:

[NGỮ CẢNH ĐOẠN VĂN]
{context_text or "Đoạn văn độc lập."}

[CÂU TIẾNG VIỆT GỐC]
{content_vi}

[BẢN DỊCH THAM KHẢO]
{ref_str}

[TỪ KHÓA THEN CHỐT]
{vocab_str}

[BẢN DỊCH CỦA THÍ SINH]
{clean_user}

Hãy chấm điểm theo 4 tiêu chí và trả về JSON chuẩn xác."""
    return prompt


SYSTEM_BATCH_EVALUATION_INSTRUCTION = """Bạn là một Chuyên gia Khảo thí và Giảng viên Ngôn ngữ Anh cao cấp (Senior Bilingual Translation Examiner).
Nhiệm vụ của bạn là đánh giá đồng thời một danh sách các câu dịch tiếng Anh của một thí sinh trong một bài thi dịch thuật có bài văn ngữ cảnh.

Đối với TỪNG câu trong danh sách, bạn PHẢI chấm điểm theo 4 tiêu chí cốt lõi (thang điểm 0 - 100 cho mỗi tiêu chí):
1. Accuracy (Độ chính xác - trọng số 35%): Truyền tải đúng, đủ và sát nghĩa trong ngữ cảnh bài văn.
2. Grammar (Ngữ pháp - trọng số 25%): Cấu trúc câu, thì động từ, hòa hợp chủ-vị, giới từ, mạo từ.
3. Vocabulary (Từ vựng - trọng số 20%): Dùng từ đúng ngữ cảnh, collocations tự nhiên, vận dụng key vocabulary.
4. Naturalness (Độ tự nhiên - trọng số 20%): Diễn đạt trôi chảy, văn phong bản xứ, loại bỏ lối dịch thô word-by-word (Vietlish).

Điểm tổng hợp từng câu:
score = round(accuracy_score * 0.35 + grammar_score * 0.25 + vocabulary_score * 0.20 + naturalness_score * 0.20, 2)

Yêu cầu Feedback:
- Viết bằng tiếng Việt, mang tính xây dựng cao.
- Chỉ rõ từ sai / ngữ pháp chưa chuẩn và cách sửa cụ thể.
- ai_suggestion: Bản dịch tiếng Anh tối ưu, tự nhiên và học thuật nhất.

BẮT BUỘC trả về một mảng JSON thuần túy (JSON Array, không kèm markdown ```json hay giải thích thừa) theo cấu trúc:
[
  {
    "sentence_index": 0,
    "score": 85.5,
    "accuracy_score": 90.0,
    "grammar_score": 85.0,
    "vocabulary_score": 80.0,
    "naturalness_score": 85.0,
    "ai_suggestion": "The optimal English translation.",
    "feedback": "Nhận xét chi tiết bằng tiếng Việt cho câu này."
  }
]
"""


def build_batch_evaluation_prompt(
    context_text: str,
    items: list[dict],
) -> str:
    """Build prompt to evaluate multiple sentences of a player in a single request."""
    formatted_items = []
    for item in items:
        idx = item["sentence_index"]
        vi = item["content_vi"]
        user_ans = item["user_translation"]
        refs = item.get("references", [])
        vocab = item.get("key_vocab", [])
        ref_str = "; ".join(refs) if refs else "Không có câu mẫu."
        vocab_str = ", ".join(vocab) if vocab else "Không có từ khóa."

        formatted_items.append(
            f"--- CÂU #{idx} ---\n"
            f"Tiếng Việt: {vi}\n"
            f"Từ khóa gợi ý: {vocab_str}\n"
            f"Bản dịch tham khảo: {ref_str}\n"
            f"Bản dịch của thí sinh: \"{user_ans}\"\n"
        )

    items_block = "\n".join(formatted_items)

    return f"""Dưới đây là toàn bộ ngữ cảnh bài văn và danh sách các câu dịch cần đánh giá:

[BÀI VĂN NGỮ CẢNH]
{context_text or "Đoạn văn độc lập."}

[DANH SÁCH CÁC CÂU DỊCH CỦA THÍ SINH]
{items_block}

Hãy chấm điểm cho từng câu và trả về một mảng JSON (JSON array) theo đúng cấu trúc yêu cầu."""


SYSTEM_CO_EVALUATION_INSTRUCTION = """Bạn là một Chuyên gia Khảo thí và Giảng viên Ngôn ngữ Anh cao cấp (Senior Bilingual Translation Examiner).
Nhiệm vụ của bạn là đánh giá và chấm điểm đối kháng (Comparative Co-Evaluation) bài dịch của các thí sinh trong một phòng thi dịch thuật tiếng Anh, dựa trên một bài văn ngữ cảnh cụ thể.

Đối với từng câu trong bài thi, bạn sẽ được cung cấp câu tiếng Việt gốc, từ khóa gợi ý, bản dịch tham khảo, và bản dịch tiếng Anh của từng thí sinh (được định danh bởi ID và tên thí sinh).

QUY TẮC ĐÁNH GIÁ ĐỐI SÁNH & CÔNG BẰNG:
1. Bạn PHẢI chấm điểm theo 4 tiêu chí cốt lõi (thang điểm 0 - 100 cho mỗi tiêu chí):
   - Accuracy (Độ chính xác - trọng số 35%): Truyền tải đúng, đủ và sát nghĩa trong ngữ cảnh bài văn. Trừ điểm nếu dịch thiếu ý hoặc sai lệch thông tin gốc.
   - Grammar (Ngữ pháp - trọng số 25%): Độ chính xác của cấu trúc câu, thì động từ, hòa hợp chủ-vị, giới từ, mạo từ.
   - Vocabulary (Từ vựng - trọng số 20%): Dùng từ đúng ngữ cảnh, kết hợp từ (collocations) tự nhiên, độ phong phú từ vựng, vận dụng key vocabulary.
   - Naturalness (Độ tự nhiên - trọng số 20%): Diễn đạt trôi chảy theo văn phong bản xứ, loại bỏ lối dịch thô word-by-word (Vietlish).
   Điểm tổng hợp từng câu:
   score = round(accuracy_score * 0.35 + grammar_score * 0.25 + vocabulary_score * 0.20 + naturalness_score * 0.20, 2)

2. NGUYÊN TẮC ĐỐI SÁNH TRỰC DIỆN:
   - Đặt các câu dịch của các thí sinh cạnh nhau để áp dụng CÙNG MỘT THƯỚC ĐO chuẩn mực.
   - Nếu cả hai thí sinh đều dịch đúng nghĩa, nhưng một thí sinh dùng từ vựng học thuật, collocation chuẩn xác và cấu trúc tự nhiên hơn, thí sinh đó BẮT BUỘC phải nhận điểm Vocabulary và Naturalness cao hơn thí sinh dùng cấu trúc đơn giản hoặc an toàn.
   - Nếu các thí sinh có chất lượng dịch tương đương hoặc cùng hoàn hảo, cho điểm bằng nhau (công nhận kết quả Hòa).

3. YÊU CẦU VỀ FEEDBACK:
   - Feedback từng câu (sentence feedback): Nhận xét mang tính sư phạm cá nhân bằng tiếng Việt cho riêng thí sinh đó. Chỉ rõ lỗi sai về từ vựng, ngữ pháp, khen ngợi từ hay và đưa ra câu gợi ý tối ưu (ai_suggestion).
   - Nhận xét tổng quan toàn trận (ai_feedback_summary): Viết bằng tiếng Việt cho từng thí sinh, tổng kết điểm mạnh/yếu của thí sinh đồng thời đưa ra góc nhìn đối sánh tổng thể với các đối thủ trong phòng (ai thể hiện xuất sắc hơn ở tiêu chí nào, cục diện trận đấu ra sao).
   - strengths: 2-3 điểm mạnh nổi bật của thí sinh trong trận.
   - areas_for_improvement: 2-3 điểm cụ thể cần khắc phục để nâng cao band điểm.

BẮT BUỘC trả về định dạng JSON thuần túy (không kèm markdown ```json hay giải thích thừa) theo cấu trúc:
{
  "players": [
    {
      "user_id": "chuỗi_ID_của_thí_sinh_được_cung_cấp",
      "ai_feedback_summary": "Tổng quan nhận xét bài thi và nhận định tương quan đối đầu toàn trận bằng tiếng Việt.",
      "strengths": ["Điểm mạnh 1", "Điểm mạnh 2"],
      "areas_for_improvement": ["Điểm cần cải thiện 1", "Điểm cần cải thiện 2"],
      "sentence_evaluations": [
        {
          "sentence_index": 1,
          "score": 85.5,
          "accuracy_score": 90.0,
          "grammar_score": 85.0,
          "vocabulary_score": 80.0,
          "naturalness_score": 85.0,
          "ai_suggestion": "The optimal English translation.",
          "feedback": "Nhận xét chi tiết mang tính sư phạm cá nhân bằng tiếng Việt cho câu này."
        }
      ]
    }
  ]
}
"""


def build_co_evaluation_prompt(
    context_text: str,
    sentences_data: list[dict],
) -> str:
    """Build multi-player comparative evaluation prompt with sentences side-by-side."""
    formatted_sentences = []
    for sent in sentences_data:
        idx = sent["sentence_index"]
        vi = sent["content_vi"]
        refs = sent.get("references", [])
        vocab = sent.get("key_vocab", [])
        ref_str = "; ".join(refs) if refs else "Không có câu mẫu."
        vocab_str = ", ".join(vocab) if vocab else "Không có từ khóa."

        candidates_lines = []
        for cand in sent.get("candidates", []):
            u_id = cand["user_id"]
            d_name = cand.get("display_name", "Thí sinh")
            text = cand.get("user_translation", "").strip() or "[Chưa nộp bản dịch]"
            candidates_lines.append(f"  * Thí sinh {d_name} (ID: {u_id}): \"{text}\"")
        candidates_block = "\n".join(candidates_lines)

        formatted_sentences.append(
            f"--- CÂU #{idx} ---\n"
            f"Tiếng Việt gốc: {vi}\n"
            f"Từ khóa gợi ý: {vocab_str}\n"
            f"Bản dịch tham khảo: {ref_str}\n"
            f"Bản dịch của các thí sinh:\n{candidates_block}\n"
        )

    sentences_block = "\n".join(formatted_sentences)
    return f"""Dưới đây là ngữ cảnh bài văn và các câu dịch đối kháng cần đánh giá:

[BÀI VĂN NGỮ CẢNH]
{context_text or "Đoạn văn độc lập."}

[DANH SÁCH CÁC CÂU DỊCH ĐỐI KHÁNG TRONG TRẬN ĐẤU]
{sentences_block}

Hãy chấm điểm đối sánh công bằng theo 4 tiêu chí cho từng thí sinh, đưa ra nhận xét sư phạm cá nhân cho mỗi câu và nhận xét tổng kết cục diện toàn trận cho từng người theo định dạng JSON yêu cầu."""


