import asyncio
import random
import re
import logging
from typing import Any
from app.core.constants import TRANSLATION_CRITERION_WEIGHTS
from app.models.battle import BattleSubmission
from app.models.exam import ExamSentence
from ..client import gemini_client
from ..prompts.evaluation import (
    SYSTEM_EVALUATION_INSTRUCTION,
    SYSTEM_CO_EVALUATION_INSTRUCTION,
    build_sentence_evaluation_prompt,
    build_co_evaluation_prompt,
    format_player_label,
)
from ..schemas import (
    RoomCoEvaluationAIResponse,
    SentenceEvaluationAIResponse,
)

logger = logging.getLogger("engbattle.ai.evaluator")

PLAYER_LABEL_REFERENCE_PATTERN = re.compile(r"\[(P\d+)\]")
EMPTY_TRANSLATION_FEEDBACK = "Thí sinh chưa nộp bản dịch cho câu này."
INVALID_TRANSLATION_FEEDBACK = "Bản dịch không hợp lệ hoặc quá ngắn để đánh giá."
EXACT_MATCH_FEEDBACK = "Bản dịch chính xác tuyệt đối, chuẩn ngữ pháp và sát nghĩa với văn phong bản xứ."
PRE_GRADED_EMPTY_NOTE = "câu {index}: bỏ trống (0 điểm)"
PRE_GRADED_INVALID_NOTE = "câu {index}: bản dịch không hợp lệ (0 điểm)"
PRE_GRADED_EXACT_NOTE = "câu {index}: trùng bản dịch mẫu (100 điểm)"
MIN_CRITERION_SCORE = 0.0
MAX_CRITERION_SCORE = 100.0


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


def _uniform_evaluation(score: float, feedback: str) -> SentenceEvaluationAIResponse:
    """
    Build a sentence evaluation giving every criterion the same score.

    Parameters:
        score: Score of every criterion.
        feedback: Feedback text.

    Returns:
        Sentence evaluation.
    """
    return SentenceEvaluationAIResponse(
        accuracy_score=score,
        grammar_score=score,
        vocabulary_score=score,
        naturalness_score=score,
        feedback=feedback,
    )


def weighted_translation_score(evaluation: SentenceEvaluationAIResponse) -> float:
    """
    Compute the weighted overall score of a sentence evaluation.

    Parameters:
        evaluation: Criterion scores of one sentence.

    Returns:
        Weighted score out of 100, rounded to 2 decimals.
    """
    return round(
        sum(getattr(evaluation, key) * weight for key, weight in TRANSLATION_CRITERION_WEIGHTS.items()),
        2,
    )


def _validate_criterion_scores(evaluation: SentenceEvaluationAIResponse) -> None:
    """
    Check that every criterion score of a sentence evaluation lies within 0-100.

    Parameters:
        evaluation: Sentence evaluation returned by AI.

    Raises:
        ValueError: When a criterion score is outside 0-100.
    """
    for key in TRANSLATION_CRITERION_WEIGHTS:
        value = getattr(evaluation, key)
        if not MIN_CRITERION_SCORE <= value <= MAX_CRITERION_SCORE:
            raise ValueError(f"AI {key} {value} outside {MIN_CRITERION_SCORE}-{MAX_CRITERION_SCORE}.")


def _build_eval_item(
    sentence: ExamSentence,
    user_translation: str,
    reference_translation: str,
    evaluation: SentenceEvaluationAIResponse,
) -> dict[str, Any]:
    """
    Build the stored evaluation item of one sentence with its weighted score.

    Parameters:
        sentence: Exam sentence.
        user_translation: Learner translation.
        reference_translation: Reference translation shown with the result.
        evaluation: Criterion scores and feedback.

    Returns:
        Sentence evaluation payload.
    """
    return {
        "sentence_index": sentence.order_index,
        "content_vi": sentence.content_vi,
        "user_translation": user_translation,
        "reference_translation": reference_translation,
        "score": weighted_translation_score(evaluation),
        "accuracy_score": evaluation.accuracy_score,
        "grammar_score": evaluation.grammar_score,
        "vocabulary_score": evaluation.vocabulary_score,
        "naturalness_score": evaluation.naturalness_score,
        "feedback": evaluation.feedback,
    }


def _replace_player_labels(text: str, names_by_label: dict[str, str]) -> str:
    """
    Replace bracketed anonymous player labels such as [P2] with player display names.

    Parameters:
        text: AI feedback text.
        names_by_label: Display name of each player label.

    Returns:
        Text with known labels replaced; unknown labels are kept as written.
    """
    return PLAYER_LABEL_REFERENCE_PATTERN.sub(lambda m: names_by_label.get(m.group(1), m.group(0)), text)


class AIEvaluationService:
    """Service providing AI-powered sentence and match translation evaluation."""

    @staticmethod
    async def evaluate_sentence(
        content_vi: str,
        user_text: str,
        context_text: str = "",
        references: list[str] | None = None,
        key_vocab: list[str] | None = None,
        temperature: float = 0.2,
    ) -> SentenceEvaluationAIResponse:
        """
        Evaluate a single translated sentence on Accuracy, Grammar, Vocabulary and Naturalness using Google Gemini.

        Parameters:
            content_vi: Vietnamese source sentence.
            user_text: Learner translation.
            context_text: Context passage of the exam.
            references: Reference translations.
            key_vocab: Key vocabulary of the sentence.
            temperature: Sampling temperature.

        Returns:
            Criterion scores and feedback.

        Raises:
            ValueError: When AI returns a criterion score outside 0-100.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When Gemini fails.
        """
        clean_user = user_text.strip() if user_text else ""
        if not clean_user:
            return _uniform_evaluation(MIN_CRITERION_SCORE, EMPTY_TRANSLATION_FEEDBACK)
        if is_invalid_or_spam(clean_user):
            return _uniform_evaluation(MIN_CRITERION_SCORE, INVALID_TRANSLATION_FEEDBACK)
        if check_exact_match(clean_user, references or []):
            return _uniform_evaluation(MAX_CRITERION_SCORE, EXACT_MATCH_FEEDBACK)

        prompt = build_sentence_evaluation_prompt(
            content_vi=content_vi,
            user_text=clean_user,
            context_text=context_text,
            references=references,
            key_vocab=key_vocab,
        )
        evaluation = await gemini_client.generate_structured(
            prompt=prompt,
            response_model=SentenceEvaluationAIResponse,
            action_type="evaluation",
            system_instruction=SYSTEM_EVALUATION_INSTRUCTION,
            temperature=temperature,
        )
        _validate_criterion_scores(evaluation)
        return evaluation

    @classmethod
    async def evaluate_room_submission(
        cls,
        participants: list[Any],
        submissions: list[BattleSubmission],
        sentences: list[ExamSentence],
        context_text: str = "",
        temperature: float = 0.2,
    ) -> dict[Any, dict[str, Any]]:
        """
        Evaluate all room participants in a single comparative Gemini call.

        Blank, spam and exact-match sentences are scored locally and only summarised in the prompt; AI grades the other
        translations, and writes the match summary of every player. Players are sent to AI under randomly assigned
        anonymous labels, listed in a random order per sentence; labels written in AI feedback are replaced with
        player display names. Sentence and match scores are computed from the criterion scores with
        TRANSLATION_CRITERION_WEIGHTS. Sentences missing from the comparative response are evaluated one by one.

        Parameters:
            participants: Room participants to evaluate, with their user loaded.
            submissions: Submitted translations of the room.
            sentences: Exam sentences.
            context_text: Context passage of the exam.
            temperature: Sampling temperature.

        Returns:
            Mapping of user_id to the participant evaluation payload.

        Raises:
            ValueError: When AI returns a criterion score outside 0-100.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When Gemini fails.
        """
        sub_map = {(s.user_id, s.sentence_index): s for s in submissions}
        player_eval_map: dict[Any, dict[int, dict[str, Any]]] = {p.user_id: {} for p in participants}

        label_order = list(participants)
        random.shuffle(label_order)
        participant_by_label: dict[str, Any] = {}
        label_by_user_id: dict[Any, str] = {}
        names_by_label: dict[str, str] = {}
        for position, p in enumerate(label_order, start=1):
            label = format_player_label(position)
            participant_by_label[label] = p
            label_by_user_id[p.user_id] = label
            user = getattr(p, "user", None)
            names_by_label[label] = getattr(user, "display_name", None) or getattr(user, "email", "Thí sinh")

        player_meta: dict[Any, dict[str, Any]] = {
            p.user_id: {"ai_feedback_summary": "", "strengths": [], "areas_for_improvement": []}
            for p in participants
        }
        sentences_by_index = {s.order_index: s for s in sentences}
        sentences_needing_eval: list[dict[str, Any]] = []
        pre_graded_notes: dict[str, list[str]] = {label: [] for label in participant_by_label}

        # 1. Local pre-filter phase (no API calls)
        for sent in sentences:
            order_idx = sent.order_index
            refs = sent.reference_translations or []
            first_ref = refs[0] if refs else ""
            candidates_for_sent: list[dict[str, Any]] = []

            for p in participants:
                label = label_by_user_id[p.user_id]
                sub = sub_map.get((p.user_id, order_idx))
                clean_user = (sub.translated_text if sub else "").strip()

                if not clean_user:
                    local_eval = _uniform_evaluation(MIN_CRITERION_SCORE, EMPTY_TRANSLATION_FEEDBACK)
                    player_eval_map[p.user_id][order_idx] = _build_eval_item(sent, "", first_ref, local_eval)
                    pre_graded_notes[label].append(PRE_GRADED_EMPTY_NOTE.format(index=order_idx))
                elif is_invalid_or_spam(clean_user):
                    local_eval = _uniform_evaluation(MIN_CRITERION_SCORE, INVALID_TRANSLATION_FEEDBACK)
                    player_eval_map[p.user_id][order_idx] = _build_eval_item(sent, clean_user, first_ref, local_eval)
                    pre_graded_notes[label].append(PRE_GRADED_INVALID_NOTE.format(index=order_idx))
                elif exact_ref := check_exact_match(clean_user, refs):
                    local_eval = _uniform_evaluation(MAX_CRITERION_SCORE, EXACT_MATCH_FEEDBACK)
                    player_eval_map[p.user_id][order_idx] = _build_eval_item(sent, clean_user, exact_ref, local_eval)
                    pre_graded_notes[label].append(PRE_GRADED_EXACT_NOTE.format(index=order_idx))
                else:
                    candidates_for_sent.append({"player_label": label, "user_translation": clean_user})

            if candidates_for_sent:
                random.shuffle(candidates_for_sent)
                sentences_needing_eval.append({
                    "sentence_index": order_idx,
                    "content_vi": sent.content_vi,
                    "references": refs,
                    "key_vocab": sent.key_vocabulary or [],
                    "candidates": candidates_for_sent,
                })

        # 2. Batch comparative AI evaluation phase
        if sentences_needing_eval:
            prompt = build_co_evaluation_prompt(
                context_text=context_text,
                sentences_data=sentences_needing_eval,
                player_labels=list(participant_by_label),
                pre_graded_notes=pre_graded_notes,
            )
            co_response = await gemini_client.generate_structured(
                prompt=prompt,
                response_model=RoomCoEvaluationAIResponse,
                action_type="evaluation",
                system_instruction=SYSTEM_CO_EVALUATION_INSTRUCTION,
                temperature=temperature,
            )

            for player_item in co_response.players:
                label = player_item.player_label.strip().strip("[]")
                matched_p = participant_by_label.get(label)
                if not matched_p:
                    logger.warning("Co-evaluation returned unknown player label %r; ignoring it.", player_item.player_label)
                    continue

                matched_uid = matched_p.user_id
                player_meta[matched_uid] = {
                    "ai_feedback_summary": _replace_player_labels(player_item.ai_feedback_summary, names_by_label),
                    "strengths": [_replace_player_labels(t, names_by_label) for t in player_item.strengths],
                    "areas_for_improvement": [
                        _replace_player_labels(t, names_by_label) for t in player_item.areas_for_improvement
                    ],
                }

                for s_item in player_item.sentence_evaluations:
                    target_sent = sentences_by_index.get(s_item.sentence_index)
                    if not target_sent or s_item.sentence_index in player_eval_map[matched_uid]:
                        continue
                    _validate_criterion_scores(s_item)
                    sub = sub_map.get((matched_uid, s_item.sentence_index))
                    raw_user_text = sub.translated_text.strip() if sub and sub.translated_text else ""
                    s_item.feedback = _replace_player_labels(s_item.feedback, names_by_label)
                    player_eval_map[matched_uid][s_item.sentence_index] = _build_eval_item(
                        target_sent,
                        raw_user_text,
                        (target_sent.reference_translations or [""])[0],
                        s_item,
                    )

        # 3. Evaluate sentences omitted by the comparative response one by one, concurrently
        missing_tasks = []
        missing_keys = []
        for p in participants:
            for sent in sentences:
                if sent.order_index in player_eval_map[p.user_id]:
                    continue
                logger.warning(
                    "Sentence #%d for user %s missing from co-eval response; evaluating concurrently.",
                    sent.order_index,
                    p.user_id,
                )
                sub = sub_map.get((p.user_id, sent.order_index))
                raw_user_text = sub.translated_text.strip() if sub and sub.translated_text else ""
                missing_tasks.append(cls.evaluate_sentence(
                    content_vi=sent.content_vi,
                    user_text=raw_user_text,
                    context_text=context_text,
                    references=sent.reference_translations,
                    key_vocab=sent.key_vocabulary,
                    temperature=temperature,
                ))
                missing_keys.append((p.user_id, sent, raw_user_text))

        if missing_tasks:
            backfill_results = await asyncio.gather(*missing_tasks, return_exceptions=True)
            for (u_id, sent, raw_user_text), res in zip(missing_keys, backfill_results):
                if isinstance(res, BaseException):
                    logger.error("Backfill evaluation failed for user %s sentence %d: %s", u_id, sent.order_index, res)
                    raise res
                player_eval_map[u_id][sent.order_index] = _build_eval_item(
                    sent, raw_user_text, (sent.reference_translations or [""])[0], res
                )

        # 4. Average criterion scores and assemble the final payload of each participant
        results: dict[Any, dict[str, Any]] = {}
        count = max(len(sentences), 1)
        for p in participants:
            ordered_eval_items = [
                player_eval_map[p.user_id][sent.order_index]
                for sent in sentences
                if sent.order_index in player_eval_map[p.user_id]
            ]
            averages = {
                key: round(sum(item[key] for item in ordered_eval_items) / count, 2)
                for key in TRANSLATION_CRITERION_WEIGHTS
            }
            match_total_score = round(
                sum(averages[key] * weight for key, weight in TRANSLATION_CRITERION_WEIGHTS.items()),
                2,
            )
            meta = player_meta[p.user_id]
            results[p.user_id] = {
                "total_score": match_total_score,
                **averages,
                "ai_feedback": {
                    "summary": meta["ai_feedback_summary"],
                    "strengths": meta["strengths"],
                    "areas_for_improvement": meta["areas_for_improvement"],
                },
                "sentence_evaluations": ordered_eval_items,
            }

        return results
