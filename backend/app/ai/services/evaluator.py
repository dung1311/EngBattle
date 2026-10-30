import asyncio
import re
import logging
from typing import Any
from app.models.battle import BattleSubmission
from app.models.exam import ExamSentence
from ..client import gemini_client
from ..prompts.evaluation import (
    SYSTEM_EVALUATION_INSTRUCTION,
    SYSTEM_CO_EVALUATION_INSTRUCTION,
    build_sentence_evaluation_prompt,
    build_co_evaluation_prompt,
)
from ..schemas import (
    RoomCoEvaluationAIResponse,
    SentenceEvaluationAIResponse,
)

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
            return SentenceEvaluationAIResponse(
                score=0.0,
                accuracy_score=0.0,
                grammar_score=0.0,
                vocabulary_score=0.0,
                naturalness_score=0.0,
                feedback="Thí sinh chưa nộp bản dịch cho câu này.",
            )

        if is_invalid_or_spam(clean_user):
            return SentenceEvaluationAIResponse(
                score=0.0,
                accuracy_score=0.0,
                grammar_score=0.0,
                vocabulary_score=0.0,
                naturalness_score=0.0,
                feedback="Bản dịch không hợp lệ hoặc quá ngắn để đánh giá.",
            )

        if check_exact_match(clean_user, references or []):
            return SentenceEvaluationAIResponse(
                score=100.0,
                accuracy_score=100.0,
                grammar_score=100.0,
                vocabulary_score=100.0,
                naturalness_score=100.0,
                feedback="Bản dịch chính xác tuyệt đối, chuẩn ngữ pháp và sát nghĩa với văn phong bản xứ.",
            )

        prompt = build_sentence_evaluation_prompt(
            content_vi=content_vi,
            user_text=clean_user,
            context_text=context_text,
            references=references,
            key_vocab=key_vocab,
        )

        return await gemini_client.generate_structured(
            prompt=prompt,
            response_model=SentenceEvaluationAIResponse,
            action_type="evaluation",
            system_instruction=SYSTEM_EVALUATION_INSTRUCTION,
            model=model,
            temperature=temperature,
        )

    @classmethod
    async def evaluate_room_submission(
        cls,
        participants: list[Any],
        submissions: list[BattleSubmission],
        sentences: list[ExamSentence],
        context_text: str = "",
        model: str | None = None,
        temperature: float = 0.2,
    ) -> dict[Any, dict[str, Any]]:
        """
        Evaluate all room participants simultaneously using Comparative Co-Evaluation in a single API call.
        Pre-filters blank, spam, and exact-match sentences locally (0-cost).
        Batches remaining sentences into a side-by-side comparative Gemini prompt.
        Returns a mapping of user_id to participant evaluation payload.
        """
        sub_map = {(s.user_id, s.sentence_index): s for s in submissions}
        player_eval_map: dict[Any, dict[int, dict[str, Any]]] = {p.user_id: {} for p in participants}
        player_meta: dict[str, Any] = {}
        for p in participants:
            u_id_str = str(p.user_id)
            d_name = getattr(getattr(p, "user", None), "display_name", None) or getattr(getattr(p, "user", None), "email", "Thí sinh")
            player_meta[u_id_str] = {
                "participant": p,
                "display_name": d_name,
                "ai_feedback_summary": "",
                "strengths": [],
                "areas_for_improvement": [],
            }

        sentences_needing_eval: dict[int, dict[str, Any]] = {}

        # 1. Local Pre-Filter Phase (Zero API Calls)
        for sent in sentences:
            order_idx = sent.order_index
            refs = sent.reference_translations or []
            fallback_ref = refs[0] if refs else ""
            candidates_for_sent: list[dict[str, Any]] = []
            has_active_cand = False

            for p in participants:
                u_id = p.user_id
                u_id_str = str(u_id)
                d_name = player_meta[u_id_str]["display_name"]
                sub = sub_map.get((u_id, order_idx))
                raw_text = sub.translated_text if sub else ""
                clean_user = raw_text.strip()

                # Check A: Blank / Empty
                if not clean_user:
                    player_eval_map[u_id][order_idx] = {
                        "sentence_index": order_idx,
                        "content_vi": sent.content_vi,
                        "user_translation": "",
                        "reference_translation": fallback_ref,
                        "score": 0.0,
                        "accuracy_score": 0.0,
                        "grammar_score": 0.0,
                        "vocabulary_score": 0.0,
                        "naturalness_score": 0.0,
                        "feedback": "Thí sinh chưa nộp bản dịch cho câu này.",
                    }
                    candidates_for_sent.append({
                        "user_id": u_id_str,
                        "display_name": d_name,
                        "user_translation": "[Chưa nộp bản dịch]",
                    })
                    continue

                # Check B: Spam / Gibberish
                if is_invalid_or_spam(clean_user):
                    player_eval_map[u_id][order_idx] = {
                        "sentence_index": order_idx,
                        "content_vi": sent.content_vi,
                        "user_translation": clean_user,
                        "reference_translation": fallback_ref,
                        "score": 0.0,
                        "accuracy_score": 0.0,
                        "grammar_score": 0.0,
                        "vocabulary_score": 0.0,
                        "naturalness_score": 0.0,
                        "feedback": "Bản dịch không hợp lệ hoặc quá ngắn để đánh giá.",
                    }
                    candidates_for_sent.append({
                        "user_id": u_id_str,
                        "display_name": d_name,
                        "user_translation": clean_user,
                    })
                    continue

                # Check C: 100% Exact match with references
                exact_ref = check_exact_match(clean_user, refs)
                if exact_ref:
                    player_eval_map[u_id][order_idx] = {
                        "sentence_index": order_idx,
                        "content_vi": sent.content_vi,
                        "user_translation": clean_user,
                        "reference_translation": exact_ref,
                        "score": 100.0,
                        "accuracy_score": 100.0,
                        "grammar_score": 100.0,
                        "vocabulary_score": 100.0,
                        "naturalness_score": 100.0,
                        "feedback": "Bản dịch chính xác tuyệt đối, chuẩn ngữ pháp và sát nghĩa với văn phong bản xứ.",
                    }
                    candidates_for_sent.append({
                        "user_id": u_id_str,
                        "display_name": d_name,
                        "user_translation": clean_user,
                    })
                    continue

                # Candidate requires AI co-evaluation
                has_active_cand = True
                candidates_for_sent.append({
                    "user_id": u_id_str,
                    "display_name": d_name,
                    "user_translation": clean_user,
                })

            if has_active_cand:
                sentences_needing_eval[order_idx] = {
                    "sentence_index": order_idx,
                    "content_vi": sent.content_vi,
                    "references": refs,
                    "key_vocab": sent.key_vocabulary or [],
                    "candidates": candidates_for_sent,
                }

        # 2. Batch Comparative AI Evaluation Phase
        if sentences_needing_eval:
            prompt = build_co_evaluation_prompt(
                context_text=context_text,
                sentences_data=list(sentences_needing_eval.values()),
            )

            co_response = await gemini_client.generate_structured(
                prompt=prompt,
                response_model=RoomCoEvaluationAIResponse,
                action_type="evaluation",
                system_instruction=SYSTEM_CO_EVALUATION_INSTRUCTION,
                model=model,
                temperature=temperature,
            )

            # Map AI evaluation results to participants by exact user_id
            participants_by_id = {str(p.user_id): p for p in participants}
            for player_item in co_response.players:
                matched_p = participants_by_id.get(player_item.user_id.strip())
                if not matched_p:
                    logger.warning("Co-evaluation returned unknown user_id %r; ignoring it.", player_item.user_id)
                    continue

                matched_uid = matched_p.user_id
                matched_uid_str = str(matched_uid)

                player_meta[matched_uid_str]["ai_feedback_summary"] = player_item.ai_feedback_summary
                player_meta[matched_uid_str]["strengths"] = player_item.strengths
                player_meta[matched_uid_str]["areas_for_improvement"] = player_item.areas_for_improvement

                for s_item in player_item.sentence_evaluations:
                    s_idx = s_item.sentence_index

                    target_sent = next((s for s in sentences if s.order_index == s_idx), None)

                    if target_sent and s_idx not in player_eval_map[matched_uid]:
                        sub = sub_map.get((matched_uid, s_idx))
                        raw_user_text = sub.translated_text.strip() if sub and sub.translated_text else ""
                        player_eval_map[matched_uid][s_idx] = {
                            "sentence_index": s_idx,
                            "content_vi": target_sent.content_vi,
                            "user_translation": raw_user_text,
                            "reference_translation": (target_sent.reference_translations or [""])[0],
                            "score": s_item.score,
                            "accuracy_score": s_item.accuracy_score,
                            "grammar_score": s_item.grammar_score,
                            "vocabulary_score": s_item.vocabulary_score,
                            "naturalness_score": s_item.naturalness_score,
                            "feedback": s_item.feedback,
                        }

        # 3. Verify completeness and backfill any omitted sentences concurrently
        missing_tasks = []
        missing_keys = []
        for p in participants:
            u_id = p.user_id
            for sent in sentences:
                s_idx = sent.order_index
                if s_idx not in player_eval_map[u_id]:
                    logger.warning(
                        "Sentence #%d for user %s missing from co-eval response; evaluating concurrently.",
                        s_idx,
                        u_id,
                    )
                    sub = sub_map.get((u_id, s_idx))
                    raw_user_text = sub.translated_text.strip() if sub and sub.translated_text else ""
                    task = cls.evaluate_sentence(
                        content_vi=sent.content_vi,
                        user_text=raw_user_text,
                        context_text=context_text,
                        references=sent.reference_translations,
                        key_vocab=sent.key_vocabulary,
                        model=model,
                        temperature=temperature,
                    )
                    missing_tasks.append(task)
                    missing_keys.append((u_id, s_idx, sent, raw_user_text))

        if missing_tasks:
            backfill_results = await asyncio.gather(*missing_tasks, return_exceptions=True)
            for (u_id, s_idx, sent, raw_user_text), res in zip(missing_keys, backfill_results):
                if isinstance(res, Exception):
                    logger.error("Backfill evaluation failed for user %s sentence %d: %s", u_id, s_idx, res)
                    raise res
                player_eval_map[u_id][s_idx] = {
                    "sentence_index": s_idx,
                    "content_vi": sent.content_vi,
                    "user_translation": raw_user_text,
                    "reference_translation": (sent.reference_translations or [""])[0],
                    "score": res.score,
                    "accuracy_score": res.accuracy_score,
                    "grammar_score": res.grammar_score,
                    "vocabulary_score": res.vocabulary_score,
                    "naturalness_score": res.naturalness_score,
                    "feedback": res.feedback,
                }

        # 4. Calculate weighted scores and assemble final payload for each participant
        results: dict[Any, dict[str, Any]] = {}
        for p in participants:
            u_id = p.user_id
            u_id_str = str(u_id)
            ordered_eval_items = [
                player_eval_map[u_id][sent.order_index]
                for sent in sentences
                if sent.order_index in player_eval_map[u_id]
            ]

            total_accuracy = sum(item["accuracy_score"] for item in ordered_eval_items)
            total_grammar = sum(item["grammar_score"] for item in ordered_eval_items)
            total_vocabulary = sum(item["vocabulary_score"] for item in ordered_eval_items)
            total_naturalness = sum(item["naturalness_score"] for item in ordered_eval_items)

            count = max(len(sentences), 1)
            avg_accuracy = round(total_accuracy / count, 2)
            avg_grammar = round(total_grammar / count, 2)
            avg_vocab = round(total_vocabulary / count, 2)
            avg_naturalness = round(total_naturalness / count, 2)

            match_total_score = round(
                avg_accuracy * 0.35
                + avg_grammar * 0.25
                + avg_vocab * 0.20
                + avg_naturalness * 0.20,
                2,
            )

            meta = player_meta.get(u_id_str, {})
            summary_fb = meta.get("ai_feedback_summary") or ""
            strengths = meta.get("strengths") or []
            areas = meta.get("areas_for_improvement") or []

            results[u_id] = {
                "total_score": match_total_score,
                "accuracy_score": avg_accuracy,
                "grammar_score": avg_grammar,
                "vocabulary_score": avg_vocab,
                "naturalness_score": avg_naturalness,
                "ai_feedback": {
                    "summary": summary_fb,
                    "strengths": strengths,
                    "areas_for_improvement": areas,
                },
                "sentence_evaluations": ordered_eval_items,
            }

        return results
