# ĐẶC TẢ TÍCH HỢP AI CHẤM ĐIỂM (AI GRADING SPECIFICATION)

Tài liệu này định nghĩa hệ thống chấm điểm dịch thuật tự động bằng Trí tuệ nhân tạo (AI Grader), các tiêu chí chấm điểm, cấu trúc Prompt kỹ thuật, Pydantic Schema cho Structured Output và thuật toán so sánh Diff.

---

## 1. NGUYÊN TẮC THIẾT KẾ AI CHẤM ĐIỂM

1. **Chấm theo ngữ cảnh (Contextual Evaluation):** Không chỉ chấm từng câu đơn lẻ, AI phải đọc toàn bộ bài văn để hiểu đại từ xưng hô, thì của động từ (Past Simple / Present), không khí câu chuyện.
2. **Khách quan & Nhất quán:** Cả 2 người chơi trong trận đấu được gửi chung trong một lượt gọi API duy nhất (Single-Turn Batch Evaluation) để đảm bảo cùng một hệ quy chiếu và tiết kiệm tối đa chi phí gọi LLM.
3. **Đầu ra có cấu trúc nghiêm ngặt (Strict Structured Output):** Bắt buộc AI trả về định dạng JSON thuần tuý khớp 100% với Pydantic Schema, không chứa văn bản rườm rà ngoài JSON.
4. **Mang tính sư phạm (Pedagogical Value):** Chỉ ra lỗi sai cụ thể và giải thích tại sao sai bằng tiếng Việt dễ hiểu, đưa ra câu gợi ý tự nhiên hơn.

---

## 2. BỐN TIÊU CHÍ CHẤM ĐIỂM (THE 4 CRITERIA)

Tổng điểm tối đa của mỗi người chơi cho cả bài thi là **100 điểm**, được tính trung bình có trọng số từ các câu:

| Tiêu chí | Điểm tối đa | Mô tả chi tiết | Tiêu chuẩn đánh giá |
| :--- | :---: | :--- | :--- |
| **1. Đúng ý (Meaning)** | **40 điểm** | Mức độ trung thành của bản dịch so với câu gốc tiếng Việt. | Đầy đủ ý chính, không dịch thiếu/thừa thông tin, không làm biến đổi nghĩa của câu trong ngữ cảnh bài văn. |
| **2. Ngữ pháp (Grammar)** | **30 điểm** | Độ chính xác về thì, cấu trúc câu, trật tự từ, giới từ, mạo từ. | Chia đúng thì quá khứ/hiện tại, đúng cấu trúc động từ đi kèm (V-ing / to-V), không mắc lỗi hòa hợp chủ vị (S-V agreement). |
| **3. Từ vựng (Vocabulary)** | **20 điểm** | Khả năng chọn lọc từ ngữ và cụm từ cố định (Collocations). | Dùng từ vựng phong phú, sử dụng cụm từ tự nhiên thay vì dịch từ đối từ (Word-by-word translation). |
| **4. Tự nhiên (Naturalness)** | **10 điểm** | Độ mượt mà, lưu loát khi người bản xứ đọc bản dịch. | Câu văn nghe tự nhiên, nhịp điệu mượt, không mang cảm giác gượng gạo như dịch máy. |

---

## 3. PROMPT SYSTEM CHUẨN (SYSTEM PROMPT & INSTRUCTIONS)

Dưới đây là Prompt hoàn chỉnh được cấu hình trong `app/services/ai_grader.py`:

```text
Bạn là một Chuyên gia Thẩm định và Giám khảo Dịch thuật Tiếng Anh - Tiếng Việt cao cấp (Senior English-Vietnamese Translation Grader).
Nhiệm vụ của bạn là chấm điểm bài thi đấu dịch thuật giữa 2 thí sinh (Player 1 và Player 2) cho một câu chuyện cụ thể.

NGUYÊN TẮC CHẤM:
1. Đọc kỹ "Ngữ cảnh toàn bài" để nắm bắt dòng thời gian, ngôi xưng hô và văn phong chung.
2. Đánh giá bản dịch của từng người chơi theo 4 tiêu chí cốt lõi:
   - meaning (Đúng ý): tối đa 40 điểm
   - grammar (Ngữ pháp): tối đa 30 điểm
   - vocabulary (Từ vựng): tối đa 20 điểm
   - naturalness (Tự nhiên): tối đa 10 điểm
   Tổng điểm của mỗi người chơi là tổng 4 tiêu chí trên (thang điểm 100).
3. Với từng câu riêng lẻ:
   - Cho điểm câu đó trên thang 10.0 (lấy 1 chữ số thập phân, ví dụ: 8.0, 9.5).
   - Đưa ra một câu dịch gợi ý tối ưu và tự nhiên nhất (ai_suggested_translation).
   - Đưa ra lời giải thích ngữ pháp ngắn gọn, súc tích (grammar_explanation) bằng tiếng Việt.
   - Trích xuất đoạn lỗi sai cụ thể (diff_highlight) gồm:
     * incorrect_fragment: Cụm từ người dùng viết chưa chuẩn.
     * suggested_fragment: Cụm từ nên dùng thay thế.

ĐỊNH DẠNG ĐẦU RA:
Bắt buộc phải trả về duy nhất một chuỗi JSON hợp lệ tuân thủ nghiêm ngặt Schema được cung cấp. Không bao gồm Markdown backticks (```json) hoặc bất kỳ văn bản giải thích nào khác.
```

---

## 4. SCHEMA ĐẦU RA BẰNG PYDANTIC (STRUCTURED OUTPUT SCHEMA)

```python
from pydantic import BaseModel, Field
from typing import List, Dict

class CriteriaScore(BaseModel):
    meaning: int = Field(description="Điểm Đúng ý, từ 0 đến 40")
    grammar: int = Field(description="Điểm Ngữ pháp, từ 0 đến 30")
    vocabulary: int = Field(description="Điểm Từ vựng, từ 0 đến 20")
    naturalness: int = Field(description="Điểm Tự nhiên, từ 0 đến 10")
    total: int = Field(description="Tổng điểm, từ 0 đến 100")

class PlayerOverallResult(BaseModel):
    player_id: int
    rank: int = Field(description="Hạng 1 (thắng) hoặc Hạng 2")
    criteria: CriteriaScore

class DiffHighlight(BaseModel):
    incorrect_fragment: str = Field(description="Đoạn từ viết chưa chuẩn trong bản dịch người chơi")
    suggested_fragment: str = Field(description="Đoạn từ chuẩn được AI gợi ý thay thế")

class SentenceReviewDetail(BaseModel):
    sentence_index: int = Field(description="Thứ tự câu (0-indexed)")
    source_vi: str
    player_scores: Dict[str, float] = Field(description="Key là user_id dạng string, value là điểm thang 10.0")
    player_translations: Dict[str, str] = Field(description="Key là user_id, value là bản dịch của họ")
    ai_suggested_translation: str = Field(description="Bản dịch gợi ý hoàn hảo từ AI")
    grammar_explanation: str = Field(description="Giải thích quy tắc ngữ pháp hoặc cách dùng từ bằng tiếng Việt")
    diff_highlight: DiffHighlight

class MatchGradingResult(BaseModel):
    winner_id: int
    players: List[PlayerOverallResult]
    sentence_reviews: List[SentenceReviewDetail]
```

---

## 5. VÍ DỤ MINH HỌA ĐIỂN HÌNH (FEW-SHOT EXAMPLE)

Trường hợp thực tế trích xuất trực tiếp từ giao diện Figma (`#3:4284`):

### Đầu vào (Input):
* **Ngữ cảnh bài văn:** *"Một ngày ở Đà Lạt"* (Chuyến đi đã diễn ra trong quá khứ $\rightarrow$ Các động từ chia thì Quá khứ đơn).
* **Câu nguồn (Câu 6):** *"Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ."*
* **Bản dịch Thí sinh 1 (Minh Anh):** *"Although it was raining, we still decided walking around the lake."*
* **Bản dịch Thí sinh 2 (Hoàng Nam):** *"Even though rain, we decided walk around the lake."*

### Kết quả AI trả về (Output JSON):
```json
{
  "winner_id": 1,
  "players": [
    {
      "player_id": 1,
      "rank": 1,
      "criteria": {
        "meaning": 36,
        "grammar": 25,
        "vocabulary": 17,
        "naturalness": 8,
        "total": 86
      }
    },
    {
      "player_id": 2,
      "rank": 2,
      "criteria": {
        "meaning": 34,
        "grammar": 23,
        "vocabulary": 16,
        "naturalness": 8,
        "total": 81
      }
    }
  ],
  "sentence_reviews": [
    {
      "sentence_index": 5,
      "source_vi": "Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ.",
      "player_scores": {
        "1": 8.0,
        "2": 7.5
      },
      "player_translations": {
        "1": "Although it was raining, we still decided walking around the lake.",
        "2": "Even though rain, we decided walk around the lake."
      },
      "ai_suggested_translation": "Although it was raining, we still decided to walk around the lake.",
      "grammar_explanation": "Sau động từ decide, ta dùng cấu trúc to-infinitive (decide to do sth), không dùng dạng V-ing (walking).",
      "diff_highlight": {
        "incorrect_fragment": "walking",
        "suggested_fragment": "to walk"
      }
    }
  ]
}
```

---

## 6. THUẬT TOÁN HIGHLIGHT DIFF TRÊN GIAO DIỆN REACT

Khi nhận được dữ liệu từ AI, Component React `<AiDiffSuggestion />` sẽ hiển thị theo cơ chế:
1. Bản dịch của người dùng:
   ```html
   Although it was raining, we still decided <span class="bg-red-100 text-red-600 line-through font-semibold px-1 rounded">walking</span> around the lake.
   ```
2. Gợi ý từ AI:
   ```html
   Although it was raining, we still decided <span class="bg-emerald-100 text-emerald-700 font-bold px-1 rounded">to walk</span> around the lake.
   ```
Cơ chế này trực quan hóa sai lầm ngay lập tức, giúp người học ghi nhớ sâu và cải thiện rõ rệt trình độ dịch thuật sau mỗi trận đấu.
