import re
import logging
from typing import Any
from app.models.battle import BattleSubmission
from app.models.exam import ExamSentence
from ..client import gemini_client
from ..prompts.evaluation import (
    SYSTEM_EVALUATION_INSTRUCTION,
    SYSTEM_BATCH_EVALUATION_INSTRUCTION,
    build_sentence_evaluation_prompt,
    build_batch_evaluation_prompt,
)
from ..schemas import SentenceEvaluationAIResponse

logger = logging.getLogger("engbattle.ai.evaluator")


def is_invalid_or_spam(text: str) -> bool:
    """Check if the translation is gibberish, spam, or too short to evaluate."""
    clean = text.strip()
    if len(clean) < 4:
        return True
    # If string contains no Latin letters (only symbols, numbers, emojis)
    if not re.search(r"[a-zA-Z]", clean):
        return True
    return False


def check_exact_match(text: str, references: list[str]) -> str | None:
    """Check if the translation exactly matches any pre-configured reference translation."""
    clean_norm = text.strip().lower().rstrip(".,!?")
    for ref in references:
        if ref.strip().lower().rstrip(".,!?") == clean_norm:
            return ref.strip()
    return None


class AIEvaluationService:
    """Service providing AI-powered sentence and match translation evaluation."""

    @staticmethod
    async def evaluate_sentence(
        content_vi: str,
        user_text: str,
        context_text: str = "",
        references: list[str] | None = None,
        key_vocab: list[str] | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> SentenceEvaluationAIResponse:
        """
        Evaluate a single translated sentence using Google Gemini.
        Evaluates 4 criteria: Accuracy (35%), Grammar (25%), Vocabulary (20%), Naturalness (20%).
        """
        clean_user = user_text.strip() if user_text else ""
        if not clean_user:
            ref = references[0] if references else ""
            return SentenceEvaluationAIResponse(
                score=0.0,
                accuracy_score=0.0,
                grammar_score=0.0,
                vocabulary_score=0.0,
                naturalness_score=0.0,
                ai_suggestion=ref,
                feedback="Thí sinh chưa nộp bản dịch cho câu này.",
            )

        if is_invalid_or_spam(clean_user):
            ref = references[0] if references else ""
            return SentenceEvaluationAIResponse(
                score=0.0,
                accuracy_score=0.0,
                grammar_score=0.0,
                vocabulary_score=0.0,
                naturalness_score=0.0,
                ai_suggestion=ref,
                feedback="Bản dịch không hợp lệ hoặc quá ngắn để đánh giá.",
            )

        exact = check_exact_match(clean_user, references or [])
        if exact:
            return SentenceEvaluationAIResponse(
                score=100.0,
                accuracy_score=100.0,
                grammar_score=100.0,
                vocabulary_score=100.0,
                naturalness_score=100.0,
                ai_suggestion=exact,
                feedback="Bản dịch chính xác tuyệt đối, chuẩn ngữ pháp và sát nghĩa với văn phong bản xứ.",
            )

        prompt = build_sentence_evaluation_prompt(
            content_vi=content_vi,
            user_text=clean_user,
            context_text=context_text,
            references=references,
            key_vocab=key_vocab,
        )

        data = await gemini_client.generate_json(
            prompt=prompt,
            system_instruction=SYSTEM_EVALUATION_INSTRUCTION,
            model=model,
            temperature=temperature,
        )

        return SentenceEvaluationAIResponse.model_validate(data)

    @classmethod
    async def evaluate_player_submission(
        cls,
        submissions: list[BattleSubmission],
        sentences: list[ExamSentence],
        context_text: str = "",
        model: str | None = None,
        temperature: float = 0.2,
    ) -> dict[str, Any]:
        """
        Evaluate an entire player's match submission with maximum cost efficiency.
        Filters out blank / spam / exact match sentences locally (0 API calls).
        Batches all remaining valid sentences into a single Gemini API request.
        """
        sub_by_index = {s.sentence_index: s for s in submissions}
        eval_items_map: dict[int, dict[str, Any]] = {}
        to_evaluate_batch: list[dict[str, Any]] = []

        # 1. Local Pre-Filter Phase (Zero-Cost, 0 API Calls)
        for sent in sentences:
            order_idx = sent.order_index
            sub = sub_by_index.get(order_idx)
            raw_text = sub.translated_text if sub else ""
            clean_user = raw_text.strip()
            refs = sent.reference_translations or []
            fallback_ref = refs[0] if refs else ""

            # Check A: Blank / Empty
            if not clean_user:
                eval_items_map[order_idx] = {
                    "sentence_index": order_idx,
                    "content_vi": sent.content_vi,
                    "user_translation": "",
                    "reference_translation": fallback_ref,
                    "ai_suggestion": fallback_ref,
                    "score": 0.0,
                    "accuracy_score": 0.0,
                    "grammar_score": 0.0,
                    "vocabulary_score": 0.0,
                    "naturalness_score": 0.0,
                    "feedback": "Thí sinh chưa nộp bản dịch cho câu này.",
                }
                continue

            # Check B: Spam / Gibberish / Too short (< 4 chars)
            if is_invalid_or_spam(clean_user):
                eval_items_map[order_idx] = {
                    "sentence_index": order_idx,
                    "content_vi": sent.content_vi,
                    "user_translation": clean_user,
                    "reference_translation": fallback_ref,
                    "ai_suggestion": fallback_ref,
                    "score": 0.0,
                    "accuracy_score": 0.0,
                    "grammar_score": 0.0,
                    "vocabulary_score": 0.0,
                    "naturalness_score": 0.0,
                    "feedback": "Bản dịch không hợp lệ hoặc quá ngắn để đánh giá.",
                }
                continue

            # Check C: 100% Exact match with references
            exact_ref = check_exact_match(clean_user, refs)
            if exact_ref:
                eval_items_map[order_idx] = {
                    "sentence_index": order_idx,
                    "content_vi": sent.content_vi,
                    "user_translation": clean_user,
                    "reference_translation": exact_ref,
                    "ai_suggestion": exact_ref,
                    "score": 100.0,
                    "accuracy_score": 100.0,
                    "grammar_score": 100.0,
                    "vocabulary_score": 100.0,
                    "naturalness_score": 100.0,
                    "feedback": "Bản dịch chính xác tuyệt đối, chuẩn ngữ pháp và sát nghĩa với văn phong bản xứ.",
                }
                continue

            # Sentence needs actual AI evaluation
            to_evaluate_batch.append({
                "sentence_index": order_idx,
                "content_vi": sent.content_vi,
                "user_translation": clean_user,
                "references": refs,
                "key_vocab": sent.key_vocabulary or [],
            })

        # 2. Batch AI Evaluation Phase (Single API Call for all remaining sentences)
        if to_evaluate_batch:
            prompt = build_batch_evaluation_prompt(
                context_text=context_text,
                items=to_evaluate_batch,
            )

            try:
                raw_response = await gemini_client.generate_json(
                    prompt=prompt,
                    system_instruction=SYSTEM_BATCH_EVALUATION_INSTRUCTION,
                    model=model,
                    temperature=temperature,
                )

                # Normalize response into list of items
                resp_items: list[dict] = []
                if isinstance(raw_response, list):
                    resp_items = raw_response
                elif isinstance(raw_response, dict):
                    # In case Gemini wrapped inside {"sentences": [...]} or similar
                    for val in raw_response.values():
                        if isinstance(val, list):
                            resp_items = val
                            break
                    if not resp_items:
                        resp_items = [raw_response]

                # Map AI results back by sentence_index (with positional fallback)
                for idx_pos, item_dict in enumerate(resp_items):
                    try:
                        parsed = SentenceEvaluationAIResponse.model_validate(item_dict)
                        s_idx = parsed.sentence_index
                        # If index is omitted or invalid, match by position in batch
                        if s_idx is None or not any(s["sentence_index"] == s_idx for s in to_evaluate_batch):
                            if idx_pos < len(to_evaluate_batch):
                                s_idx = to_evaluate_batch[idx_pos]["sentence_index"]
                            else:
                                continue
                        target_sent = next((s for s in to_evaluate_batch if s["sentence_index"] == s_idx), None)
                        if target_sent:
                            eval_items_map[s_idx] = {
                                "sentence_index": s_idx,
                                "content_vi": target_sent["content_vi"],
                                "user_translation": target_sent["user_translation"],
                                "reference_translation": parsed.ai_suggestion,
                                "ai_suggestion": parsed.ai_suggestion,
                                "score": parsed.score,
                                "accuracy_score": parsed.accuracy_score,
                                "grammar_score": parsed.grammar_score,
                                "vocabulary_score": parsed.vocabulary_score,
                                "naturalness_score": parsed.naturalness_score,
                                "feedback": parsed.feedback,
                            }
                    except Exception as parse_err:
                        logger.warning("Error parsing item in batch evaluation: %s", parse_err)

            except Exception as ai_err:
                logger.error("Batch AI call failed: %s", ai_err)
                raise ai_err

            # Evaluate any sentence omitted from batch individually
            for item in to_evaluate_batch:
                s_idx = item["sentence_index"]
                if s_idx not in eval_items_map:
                    logger.warning(
                        "Sentence #%d was omitted from batch AI response; evaluating individually.",
                        s_idx,
                    )
                    single_res = await cls.evaluate_sentence(
                        content_vi=item["content_vi"],
                        user_text=item["user_translation"],
                        context_text=context_text,
                        references=item["references"],
                        key_vocab=item["key_vocab"],
                        model=model,
                        temperature=temperature,
                    )
                    eval_items_map[s_idx] = {
                        "sentence_index": s_idx,
                        "content_vi": item["content_vi"],
                        "user_translation": item["user_translation"],
                        "reference_translation": single_res.ai_suggestion,
                        "ai_suggestion": single_res.ai_suggestion,
                        "score": single_res.score,
                        "accuracy_score": single_res.accuracy_score,
                        "grammar_score": single_res.grammar_score,
                        "vocabulary_score": single_res.vocabulary_score,
                        "naturalness_score": single_res.naturalness_score,
                        "feedback": single_res.feedback,
                    }

        # 3. Assemble and calculate weighted overall scores
        ordered_eval_items = [eval_items_map[sent.order_index] for sent in sentences if sent.order_index in eval_items_map]

        total_accuracy = sum(item["accuracy_score"] for item in ordered_eval_items)
        total_grammar = sum(item["grammar_score"] for item in ordered_eval_items)
        total_vocabulary = sum(item["vocabulary_score"] for item in ordered_eval_items)
        total_naturalness = sum(item["naturalness_score"] for item in ordered_eval_items)

        count = max(len(sentences), 1)
        avg_accuracy = round(total_accuracy / count, 1)
        avg_grammar = round(total_grammar / count, 1)
        avg_vocab = round(total_vocabulary / count, 1)
        avg_naturalness = round(total_naturalness / count, 1)

        match_total_score = round(
            avg_accuracy * 0.35
            + avg_grammar * 0.25
            + avg_vocab * 0.20
            + avg_naturalness * 0.20,
            1,
        )

        # Generate summary feedback
        if match_total_score >= 85:
            summary_fb = "Bài thi xuất sắc! Khả năng chuyển ngữ linh hoạt, tự nhiên và sát nghĩa với văn phong bản xứ."
        elif match_total_score >= 70:
            summary_fb = "Bài thi tốt! Truyền tải đầy đủ nội dung cốt lõi, cần chú ý thêm một số cấu trúc ngữ pháp và từ vựng nâng cao."
        elif match_total_score >= 50:
            summary_fb = "Bài thi cơ bản đạt yêu cầu. Một số câu còn dịch thô (Vietlish) hoặc chia sai thì của động từ."
        else:
            summary_fb = "Bài thi cần cải thiện nhiều về vốn từ vựng và cấu trúc ngữ pháp cơ bản."

        return {
            "total_score": match_total_score,
            "accuracy_score": avg_accuracy,
            "grammar_score": avg_grammar,
            "vocabulary_score": avg_vocab,
            "naturalness_score": avg_naturalness,
            "ai_feedback": {
                "summary": summary_fb,
                "strengths": ["Ngữ cảnh bài văn được truyền tải đầy đủ"] if match_total_score >= 70 else [],
                "areas_for_improvement": ["Cần trau dồi thêm từ vựng và tự nhiên hóa câu văn"] if match_total_score < 70 else [],
            },
            "sentence_evaluations": ordered_eval_items,
        }
