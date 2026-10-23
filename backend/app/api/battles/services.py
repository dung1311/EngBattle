import datetime
from typing import Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status

from app.models.room import Room, RoomParticipant
from app.models.exam import Exam, ExamSentence
from app.models.battle import BattleSubmission, BattleResult
from app.models.user import User
from app.schemas.battle import (
    BattleExamResponse,
    SubmitSentenceRequest,
    BattleProgressResponse,
    ParticipantProgress,
    BattleResultResponse,
    PlayerResultItem,
    SentenceEvaluationItem,
)
from app.schemas.exam import ExamSentencePublic
from .evaluator import AIEvaluator

class BattleService:
    @staticmethod
    async def get_battle_exam(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleExamResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants),
                selectinload(Room.exam).selectinload(Exam.sentences),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")

        # Check user is participant
        is_member = any(p.user_id == user.id for p in room.participants if p.status != "left")
        if not is_member:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không phải là thành viên của phòng đấu này.",
            )

        if room.status == "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Trận đấu chưa bắt đầu. Vui lòng chờ trong phòng chờ.",
            )

        if not room.exam:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Không tìm thấy đề thi cho phòng đấu này.",
            )

        sentences = [
            ExamSentencePublic(
                id=s.id,
                order_index=s.order_index,
                content_vi=s.content_vi,
                hint=s.hint,
                key_vocabulary=s.key_vocabulary or [],
            )
            for s in room.exam.sentences
        ]

        return BattleExamResponse(
            room_code=room.room_code,
            room_name=room.name,
            context_text=room.exam.context_text,
            total_sentences=len(sentences),
            time_per_sentence_sec=room.time_per_sentence_sec,
            sentences=sentences,
        )

    @staticmethod
    async def submit_sentence(
        db: AsyncSession,
        user: User,
        room_code: str,
        payload: SubmitSentenceRequest,
    ) -> dict[str, Any]:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants),
                selectinload(Room.exam).selectinload(Exam.sentences),
                selectinload(Room.submissions),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room or room.status != "in_progress":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng đấu không ở trạng thái thi đấu.",
            )

        participant = next((p for p in room.participants if p.user_id == user.id and p.status != "left"), None)
        if not participant:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không ở trong phòng đấu này.",
            )

        # 1. Upsert submission for this sentence
        stmt_sub = select(BattleSubmission).where(
            BattleSubmission.room_id == room.id,
            BattleSubmission.user_id == user.id,
            BattleSubmission.sentence_index == payload.sentence_index,
        )
        res_sub = await db.execute(stmt_sub)
        submission = res_sub.scalar_one_or_none()

        if submission:
            submission.translated_text = payload.translated_text.strip()
            submission.time_spent_seconds = payload.time_spent_seconds
            submission.submitted_at = datetime.datetime.now(datetime.timezone.utc)
        else:
            submission = BattleSubmission(
                room_id=room.id,
                user_id=user.id,
                sentence_id=payload.sentence_id,
                sentence_index=payload.sentence_index,
                translated_text=payload.translated_text.strip(),
                time_spent_seconds=payload.time_spent_seconds,
            )
            db.add(submission)

        # 2. Update participant progress
        participant.current_sentence_index = max(participant.current_sentence_index, payload.sentence_index)
        total_sents = room.sentence_count

        if participant.current_sentence_index >= total_sents:
            participant.status = "submitted"
            participant.submitted_at = datetime.datetime.now(datetime.timezone.utc)

        await db.commit()

        # 3. Check if ALL active participants have submitted all sentences
        active_participants = [p for p in room.participants if p.status in ("in_battle", "submitted")]
        all_completed = len(active_participants) > 0 and all(
            p.status == "submitted" or p.current_sentence_index >= total_sents
            for p in active_participants
        )

        if all_completed:
            room.status = "evaluating"
            room.finished_at = datetime.datetime.now(datetime.timezone.utc)
            await db.commit()
            # Trigger AI evaluation
            await BattleService.run_evaluation(db, room)

        return {
            "success": True,
            "sentence_index": payload.sentence_index,
            "is_all_completed": all_completed,
            "user_completed": participant.status == "submitted",
            "message": "Nộp câu thành công.",
        }

    @staticmethod
    async def get_progress(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleProgressResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")

        progress_items = []
        for p in room.participants:
            if p.status == "left":
                continue
            u = p.user
            progress_items.append(
                ParticipantProgress(
                    user_id=p.user_id,
                    display_name=u.display_name or u.username or "Người chơi",
                    avatar_url=u.avatar_url,
                    avatar_initials=u.avatar_initials,
                    current_sentence_index=p.current_sentence_index,
                    total_sentences=room.sentence_count,
                    is_completed=p.status == "submitted" or p.current_sentence_index >= room.sentence_count,
                    status=p.status,
                )
            )

        return BattleProgressResponse(
            room_code=room.room_code,
            status=room.status,
            participants=progress_items,
        )

    @staticmethod
    async def run_evaluation(db: AsyncSession, room: Room) -> None:
        """Runs the 4-criteria AI evaluation for all participants in the finished room."""
        # Refresh with submissions and sentences
        stmt = (
            select(Room)
            .where(Room.id == room.id)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.exam).selectinload(Exam.sentences),
                selectinload(Room.submissions),
                selectinload(Room.results),
            )
        )
        res = await db.execute(stmt)
        full_room = res.scalars().first()
        if not full_room or not full_room.exam:
            return

        exam_sentences = full_room.exam.sentences
        active_participants = [p for p in full_room.participants if p.status in ("submitted", "in_battle")]

        evaluated_scores = []
        for p in active_participants:
            user_subs = [s for s in full_room.submissions if s.user_id == p.user_id]
            eval_data = AIEvaluator.evaluate_player_submission(user_subs, exam_sentences)

            # Check existing result
            existing_res = next((r for r in full_room.results if r.user_id == p.user_id), None)
            if existing_res:
                existing_res.total_score = eval_data["total_score"]
                existing_res.accuracy_score = eval_data["accuracy_score"]
                existing_res.grammar_score = eval_data["grammar_score"]
                existing_res.vocabulary_score = eval_data["vocabulary_score"]
                existing_res.naturalness_score = eval_data["naturalness_score"]
                existing_res.ai_feedback = eval_data["ai_feedback"]
                existing_res.sentence_evaluations = eval_data["sentence_evaluations"]
                res_obj = existing_res
            else:
                res_obj = BattleResult(
                    room_id=full_room.id,
                    user_id=p.user_id,
                    total_score=eval_data["total_score"],
                    accuracy_score=eval_data["accuracy_score"],
                    grammar_score=eval_data["grammar_score"],
                    vocabulary_score=eval_data["vocabulary_score"],
                    naturalness_score=eval_data["naturalness_score"],
                    ai_feedback=eval_data["ai_feedback"],
                    sentence_evaluations=eval_data["sentence_evaluations"],
                )
                db.add(res_obj)

            evaluated_scores.append(res_obj)

        # Sort and assign ranks
        evaluated_scores.sort(key=lambda r: r.total_score, reverse=True)
        for idx, r in enumerate(evaluated_scores):
            r.rank = idx + 1

        full_room.status = "finished"
        await db.commit()

    @staticmethod
    async def get_results(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleResultResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.exam).selectinload(Exam.sentences),
                selectinload(Room.submissions),
                selectinload(Room.results).selectinload(BattleResult.user),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")

        # If evaluating and results not generated yet, trigger now
        if room.status == "evaluating" or (room.status == "finished" and not room.results):
            await BattleService.run_evaluation(db, room)
            # Re-fetch
            res = await db.execute(stmt.execution_options(populate_existing=True))
            room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")

        if room.status == "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Trận đấu chưa bắt đầu, chưa có kết quả.",
            )

        results_by_score = sorted(room.results, key=lambda r: r.total_score, reverse=True)
        player_items = []
        winner_name = None
        is_tie = False

        if len(results_by_score) >= 2 and results_by_score[0].total_score == results_by_score[1].total_score:
            is_tie = True

        for idx, r in enumerate(results_by_score):
            u = r.user
            d_name = u.display_name or u.username or "Người chơi"
            if idx == 0 and not is_tie:
                winner_name = d_name

            # Map sentence evaluations
            sentence_items = []
            for s in (r.sentence_evaluations or []):
                sentence_items.append(
                    SentenceEvaluationItem(
                        sentence_index=s.get("sentence_index", 1),
                        content_vi=s.get("content_vi", ""),
                        user_translation=s.get("user_translation", ""),
                        reference_translation=s.get("reference_translation", ""),
                        ai_suggestion=s.get("ai_suggestion", ""),
                        score=s.get("score", 0.0),
                        feedback=s.get("feedback", ""),
                    )
                )

            ai_fb = r.ai_feedback or {}
            player_items.append(
                PlayerResultItem(
                    user_id=r.user_id,
                    display_name=d_name,
                    avatar_url=u.avatar_url,
                    avatar_initials=u.avatar_initials,
                    tier=u.tier,
                    rank=r.rank,
                    total_score=r.total_score,
                    accuracy_score=r.accuracy_score,
                    grammar_score=r.grammar_score,
                    vocabulary_score=r.vocabulary_score,
                    naturalness_score=r.naturalness_score,
                    ai_feedback_summary=ai_fb.get("summary", ""),
                    strengths=ai_fb.get("strengths", []),
                    areas_for_improvement=ai_fb.get("areas_for_improvement", []),
                    sentence_evaluations=sentence_items,
                )
            )

        return BattleResultResponse(
            room_code=room.room_code,
            room_name=room.name,
            status=room.status,
            winner_name=winner_name,
            is_tie=is_tie,
            results=player_items,
            evaluated_at=room.finished_at,
        )
