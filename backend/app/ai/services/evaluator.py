import asyncio
import re
import uuid
import logging
from typing import Any
from app.models.battle import BattleSubmission
from app.models.exam import ExamSentence
from ..client import gemini_client
from ..prompts.evaluation import (
    SYSTEM_EVALUATION_INSTRUCTION,
    SYSTEM_BATCH_EVALUATION_INSTRUCTION,
    SYSTEM_CO_EVALUATION_INSTRUCTION,
    build_sentence_evaluation_prompt,
    build_batch_evaluation_prompt,
    build_co_evaluation_prompt,
)
from ..schemas import (
    SentenceEvaluationAIResponse,
    CO_EVALUATION_RESPONSE_SCHEMA,
    SENTENCE_EVALUATION_RESPONSE_SCHEMA,
    BATCH_EVALUATION_RESPONSE_SCHEMA,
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
            response_schema=SENTENCE_EVALUATION_RESPONSE_SCHEMA,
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
                    response_schema=BATCH_EVALUATION_RESPONSE_SCHEMA,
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
                        "ai_suggestion": fallback_ref,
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
                        "ai_suggestion": fallback_ref,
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
                        "ai_suggestion": exact_ref,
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

            try:
                raw_response = await gemini_client.generate_json(
                    prompt=prompt,
                    system_instruction=SYSTEM_CO_EVALUATION_INSTRUCTION,
                    model=model,
                    temperature=temperature,
                    response_schema=CO_EVALUATION_RESPONSE_SCHEMA,
                )

                # Normalize JSON response format
                players_list: list[dict[str, Any]] = []
                if isinstance(raw_response, dict):
                    if "players" in raw_response and isinstance(raw_response["players"], list):
                        players_list = raw_response["players"]
                    else:
                        for val in raw_response.values():
                            if isinstance(val, list):
                                players_list = val
                                break
                elif isinstance(raw_response, list):
                    players_list = raw_response

                # Map AI evaluation results to corresponding participants defensively
                for p_dict in players_list:
                    resp_uid = str(p_dict.get("user_id", "")).strip().lower()
                    matched_p = next(
                        (p for p in participants if str(p.user_id).lower() == resp_uid or str(p.user_id).lower() in resp_uid or resp_uid in str(p.user_id).lower()),
                        None,
                    )
                    if not matched_p:
                        for p in participants:
                            d_name = getattr(getattr(p, "user", None), "display_name", "") or ""
                            email = getattr(getattr(p, "user", None), "email", "") or ""
                            if d_name and (d_name.lower() in resp_uid or resp_uid in d_name.lower()):
                                matched_p = p
                                break
                            if email and (email.lower() in resp_uid or resp_uid in email.lower()):
                                matched_p = p
                                break

                    if not matched_p and len(participants) == 1:
                        matched_p = participants[0]

                    if not matched_p:
                        continue

                    matched_uid = matched_p.user_id
                    matched_uid_str = str(matched_uid)

                    player_meta[matched_uid_str]["ai_feedback_summary"] = p_dict.get("ai_feedback_summary", "")
                    player_meta[matched_uid_str]["strengths"] = p_dict.get("strengths") or []
                    player_meta[matched_uid_str]["areas_for_improvement"] = p_dict.get("areas_for_improvement") or []

                    sent_evals = p_dict.get("sentence_evaluations", [])
                    for s_item in sent_evals:
                        raw_idx = s_item.get("sentence_index")
                        try:
                            s_idx = int(raw_idx)
                        except (ValueError, TypeError):
                            continue

                        # Check 1-based order_index match first
                        target_sent = next((s for s in sentences if s.order_index == s_idx), None)
                        # Fallback for 0-based index from AI
                        if not target_sent:
                            target_sent = next((s for s in sentences if s.order_index == s_idx + 1), None)
                            if target_sent:
                                s_idx = target_sent.order_index

                        if target_sent and s_idx not in player_eval_map[matched_uid]:
                            sub = sub_map.get((matched_uid, s_idx))
                            raw_user_text = sub.translated_text.strip() if sub and sub.translated_text else ""
                            ai_sug = s_item.get("ai_suggestion") or (target_sent.reference_translations[0] if target_sent.reference_translations else "")
                            player_eval_map[matched_uid][s_idx] = {
                                "sentence_index": s_idx,
                                "content_vi": target_sent.content_vi,
                                "user_translation": raw_user_text,
                                "reference_translation": ai_sug,
                                "ai_suggestion": ai_sug,
                                "score": float(s_item.get("score", 0.0)),
                                "accuracy_score": float(s_item.get("accuracy_score", 0.0)),
                                "grammar_score": float(s_item.get("grammar_score", 0.0)),
                                "vocabulary_score": float(s_item.get("vocabulary_score", 0.0)),
                                "naturalness_score": float(s_item.get("naturalness_score", 0.0)),
                                "feedback": s_item.get("feedback", ""),
                            }

            except Exception as ai_err:
                logger.error("Comparative Co-Evaluation AI call failed: %s", ai_err)
                raise ai_err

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
                    "reference_translation": res.ai_suggestion,
                    "ai_suggestion": res.ai_suggestion,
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
            summary_fb = meta.get("ai_feedback_summary")
            if not summary_fb:
                if match_total_score >= 85:
                    summary_fb = "Bài thi xuất sắc! Bản dịch lưu loát, tự nhiên và sát nghĩa với văn phong bản xứ."
                elif match_total_score >= 70:
                    summary_fb = "Bài thi tốt! Truyền tải đầy đủ nội dung cốt lõi, cần hoàn thiện thêm một số liên từ và từ vựng nâng cao."
                elif match_total_score >= 50:
                    summary_fb = "Bài thi đạt mức trung bình. Một số câu còn dịch thô (Vietlish) hoặc cấu trúc câu chưa chặt chẽ."
                else:
                    summary_fb = "Bài thi cần trau dồi thêm về cấu trúc ngữ pháp và độ phong phú từ vựng."

            strengths = meta.get("strengths") or (
                ["Ngữ cảnh bài văn được truyền tải đầy đủ"] if match_total_score >= 70 else []
            )
            areas = meta.get("areas_for_improvement") or (
                ["Cần trau dồi thêm từ vựng và tự nhiên hóa câu văn"] if match_total_score < 70 else []
            )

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
