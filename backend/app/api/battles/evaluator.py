import re
import difflib
from typing import Any
from app.models.battle import BattleSubmission
from app.models.exam import ExamSentence

class AIEvaluator:
    @staticmethod
    def evaluate_sentence(
        user_text: str,
        content_vi: str,
        references: list[str],
        key_vocab: list[str] | None = None,
    ) -> dict[str, Any]:
        """
        Evaluates a single translated sentence against reference translations and key vocabulary.
        Returns accuracy, grammar, vocabulary, naturalness, ai_suggestion, and feedback.
        """
        user_clean = user_text.strip()
        if not user_clean:
            ref = references[0] if references else ""
            return {
                "score": 0.0,
                "accuracy": 0.0,
                "grammar": 0.0,
                "vocabulary": 0.0,
                "naturalness": 0.0,
                "ai_suggestion": ref,
                "feedback": "Chưa có bản dịch cho câu này.",
            }

        # 1. Similarity with reference translations
        best_ratio = 0.0
        best_ref = references[0] if references else ""
        for r in references:
            ratio = difflib.SequenceMatcher(None, user_clean.lower(), r.lower()).ratio()
            if ratio > best_ratio:
                best_ratio = ratio
                best_ref = r

        # 2. Key vocabulary coverage
        vocab_hits = 0
        if key_vocab:
            user_words = set(re.findall(r"\b\w+\b", user_clean.lower()))
            for v in key_vocab:
                v_words = set(re.findall(r"\b\w+\b", v.lower()))
                if v_words.issubset(user_words) or any(w in user_words for w in v_words):
                    vocab_hits += 1
            vocab_ratio = vocab_hits / max(len(key_vocab), 1)
        else:
            vocab_ratio = 0.8

        # 3. Basic grammar heuristics
        grammar_score = 80.0
        # Capitalization at start
        if not user_clean[0].isupper():
            grammar_score -= 10.0
        # Punctuation at end
        if user_clean[-1] not in (".", "!", "?"):
            grammar_score -= 10.0
        # Word length check (too short compared to ref)
        ref_word_count = len(best_ref.split())
        user_word_count = len(user_clean.split())
        if user_word_count < ref_word_count * 0.5:
            grammar_score -= 20.0

        grammar_score = max(30.0, min(100.0, grammar_score))

        # 4. Accuracy & Naturalness calculation
        accuracy_score = max(40.0, min(100.0, (best_ratio * 70.0) + (vocab_ratio * 30.0)))
        vocabulary_score = max(40.0, min(100.0, (vocab_ratio * 60.0) + (best_ratio * 40.0)))
        naturalness_score = max(40.0, min(100.0, (best_ratio * 80.0) + 15.0))

        # Weighted total for this sentence
        sentence_score = (
            accuracy_score * 0.35
            + grammar_score * 0.25
            + vocabulary_score * 0.20
            + naturalness_score * 0.20
        )
        sentence_score = round(sentence_score, 1)

        # Generate constructive feedback
        if sentence_score >= 85:
            feedback = "Bản dịch xuất sắc, sát nghĩa và dùng từ rất tự nhiên như người bản xứ."
        elif sentence_score >= 70:
            feedback = "Bản dịch tốt, truyền tải đúng ý chính. Có thể trau chuốt thêm cấu trúc câu để tự nhiên hơn."
        elif sentence_score >= 50:
            feedback = "Bản dịch cơ bản đạt yêu cầu, tuy nhiên còn dùng từ tương đối thô hoặc chưa đúng thì của câu."
        else:
            feedback = "Bản dịch chưa sát nghĩa hoặc còn thiếu từ khóa quan trọng trong câu gốc."

        return {
            "score": sentence_score,
            "accuracy": round(accuracy_score, 1),
            "grammar": round(grammar_score, 1),
            "vocabulary": round(vocabulary_score, 1),
            "naturalness": round(naturalness_score, 1),
            "ai_suggestion": best_ref,
            "feedback": feedback,
        }

    @classmethod
    def evaluate_player_submission(
        cls,
        submissions: list[BattleSubmission],
        sentences: list[ExamSentence],
    ) -> dict[str, Any]:
        """
        Evaluates an entire player's match submission.
        Computes 4 criteria scores: Accuracy, Grammar, Vocabulary, Naturalness, and total.
        """
        sub_by_index = {s.sentence_index: s for s in submissions}
        eval_items = []

        total_accuracy = 0.0
        total_grammar = 0.0
        total_vocabulary = 0.0
        total_naturalness = 0.0

        for sent in sentences:
            sub = sub_by_index.get(sent.order_index)
            user_text = sub.translated_text if sub else ""

            item_res = cls.evaluate_sentence(
                user_text=user_text,
                content_vi=sent.content_vi,
                references=sent.reference_translations or [],
                key_vocab=sent.key_vocabulary or [],
            )

            total_accuracy += item_res["accuracy"]
            total_grammar += item_res["grammar"]
            total_vocabulary += item_res["vocabulary"]
            total_naturalness += item_res["naturalness"]

            eval_items.append({
                "sentence_index": sent.order_index,
                "content_vi": sent.content_vi,
                "user_translation": user_text,
                "reference_translation": item_res["ai_suggestion"],
                "ai_suggestion": item_res["ai_suggestion"],
                "score": item_res["score"],
                "feedback": item_res["feedback"],
            })

        count = max(len(sentences), 1)
        avg_accuracy = round(total_accuracy / count, 1)
        avg_grammar = round(total_grammar / count, 1)
        avg_vocab = round(total_vocabulary / count, 1)
        avg_natural = round(total_naturalness / count, 1)

        total_score = round(
            avg_accuracy * 0.35 + avg_grammar * 0.25 + avg_vocab * 0.20 + avg_natural * 0.20,
            1,
        )

        # Strengths & areas for improvement
        strengths = []
        improvements = []

        if avg_accuracy >= 75:
            strengths.append("Khả năng nắm bắt và chuyển ngữ chuẩn xác ngữ nghĩa của đoạn văn.")
        else:
            improvements.append("Cần chú ý đọc kỹ toàn bài văn để nắm trọn vẹn ngữ cảnh trước khi dịch.")

        if avg_grammar >= 75:
            strengths.append("Nắm chắc ngữ pháp, dấu câu và trật tự từ trong câu tiếng Anh.")
        else:
            improvements.append("Cần chú ý chia thì của động từ và viết hoa đầu câu, dấu chấm kết câu.")

        if avg_vocab >= 75:
            strengths.append("Vốn từ vựng học thuật phong phú, sử dụng đúng ngữ cảnh.")
        else:
            improvements.append("Nên bổ sung thêm các cụm từ cố định (collocations) chuyên đề.")

        if avg_natural >= 75:
            strengths.append("Diễn đạt lưu loát, tự nhiên và mạch lạc.")
        else:
            improvements.append("Tránh dịch từng từ một (word-by-word), hãy dịch theo cụm ý nghĩa trọn vẹn.")

        if total_score >= 80:
            summary = "Phần thi rất ấn tượng! Bạn thể hiện sự am hiểu ngôn ngữ sâu sắc và tốc độ dịch nhạy bén."
        elif total_score >= 65:
            summary = "Phần thi tốt! Bạn đã hoàn thành trọn vẹn bài dịch với độ chính xác khá cao."
        else:
            summary = "Bài thi hoàn thành. Bạn có nhiều tiềm năng, hãy tiếp tục luyện tập đều đặn mỗi ngày để bứt phá band điểm!"

        return {
            "total_score": total_score,
            "accuracy_score": avg_accuracy,
            "grammar_score": avg_grammar,
            "vocabulary_score": avg_vocab,
            "naturalness_score": avg_natural,
            "ai_feedback": {
                "summary": summary,
                "strengths": strengths,
                "areas_for_improvement": improvements,
            },
            "sentence_evaluations": eval_items,
        }
