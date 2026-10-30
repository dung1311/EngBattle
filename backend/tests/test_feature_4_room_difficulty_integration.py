"""
Unit and integration tests for Room Creation and Exam Filtering by Difficulty (Feature 1).
Validates schema validation, difficulty query parameters, ExamService filtering, and RoomService integration.
"""
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import uuid
import datetime
from pydantic import ValidationError
from fastapi import HTTPException

from app.schemas.room import CreateRoomRequest, RoomSummaryResponse, RoomDetailResponse
from app.api.exams.services import ExamService
from app.api.rooms.services import RoomService
from app.models.exam import Exam, ExamSentence
from app.models.room import Room
from app.models.user import User


class TestRoomDifficultySchemas(unittest.TestCase):
    """Test CreateRoomRequest schema validation for difficulty and topic."""

    def test_valid_difficulties(self):
        """Test accepting valid difficulty values easy, medium, and hard."""
        for diff in ["easy", "medium", "hard"]:
            req = CreateRoomRequest(name="Battle Room", difficulty=diff)
            self.assertEqual(req.difficulty, diff)

    def test_difficulty_case_and_whitespace_normalization(self):
        """Test normalizing case and trimming whitespace for difficulty input."""
        req1 = CreateRoomRequest(name="Battle Room", difficulty="  EASY ")
        self.assertEqual(req1.difficulty, "easy")

        req2 = CreateRoomRequest(name="Battle Room", difficulty="Medium")
        self.assertEqual(req2.difficulty, "medium")

        req3 = CreateRoomRequest(name="Battle Room", difficulty=" HARD\t")
        self.assertEqual(req3.difficulty, "hard")

    def test_difficulty_empty_string_converted_to_none(self):
        """Test converting empty or whitespace-only difficulty strings to None."""
        req1 = CreateRoomRequest(name="Battle Room", difficulty="")
        self.assertIsNone(req1.difficulty)

        req2 = CreateRoomRequest(name="Battle Room", difficulty="   ")
        self.assertIsNone(req2.difficulty)

    def test_difficulty_none_allowed(self):
        """Test allowing None as default difficulty value."""
        req = CreateRoomRequest(name="Battle Room", difficulty=None)
        self.assertIsNone(req.difficulty)

    def test_invalid_difficulty_raises_validation_error(self):
        """Test raising ValidationError when difficulty is not easy, medium, or hard."""
        invalid_values = ["extreme", "beginner", "intermediate", "expert", "123"]
        for val in invalid_values:
            with self.assertRaises(ValidationError) as ctx:
                CreateRoomRequest(name="Battle Room", difficulty=val)
            self.assertIn("Độ khó không hợp lệ", str(ctx.exception))

    def test_topic_normalization(self):
        """Test trimming whitespace and lowercasing topic values."""
        req = CreateRoomRequest(name="Battle Room", topic="  EDUCATION  ")
        self.assertEqual(req.topic, "education")

        req_empty = CreateRoomRequest(name="Battle Room", topic="   ")
        self.assertIsNone(req_empty.topic)


class TestExamServiceDifficultyFiltering(unittest.IsolatedAsyncioTestCase):
    """Test ExamService.get_random_exam with topic and difficulty filters."""

    async def test_get_random_exam_success(self):
        """Test retrieving exam matching topic and difficulty."""
        mock_db = AsyncMock()
        mock_exam = Exam(
            id=uuid.uuid4(),
            title="Reading Passage",
            topic="education",
            difficulty="easy",
            sentence_count=5,
            context_text="Context text",
            is_active=True,
        )

        mock_scalars = MagicMock()
        mock_scalars.all.return_value = [mock_exam]
        mock_result = MagicMock()
        mock_result.scalars.return_value = mock_scalars
        mock_db.execute.return_value = mock_result

        result = await ExamService.get_random_exam(
            db=mock_db,
            topic="Education",
            difficulty="EASY",
        )

        self.assertEqual(result.id, mock_exam.id)
        self.assertEqual(result.difficulty, "easy")
        mock_db.execute.assert_called_once()

    async def test_get_random_exam_not_found_raises_404(self):
        """Test raising 404 HTTPException when no exams match criteria."""
        mock_db = AsyncMock()
        mock_scalars = MagicMock()
        mock_scalars.all.return_value = []
        mock_result = MagicMock()
        mock_result.scalars.return_value = mock_scalars
        mock_db.execute.return_value = mock_result

        with self.assertRaises(HTTPException) as ctx:
            await ExamService.get_random_exam(
                db=mock_db,
                topic="nonexistent_topic",
                difficulty="hard",
            )
        self.assertEqual(ctx.exception.status_code, 404)


class TestRoomServiceWaitingRoomsFiltering(unittest.IsolatedAsyncioTestCase):
    """Test RoomService.get_waiting_rooms with difficulty and topic filters."""

    async def test_get_waiting_rooms_filtering(self):
        """Test querying waiting rooms with difficulty and topic criteria."""
        mock_db = AsyncMock()
        mock_room = Room(
            id=uuid.uuid4(),
            room_code="ABCDEF",
            name="Room 1",
            host_id=uuid.uuid4(),
            sentence_count=7,
            max_players=2,
            has_password=False,
            status="waiting",
            match_duration_minutes=15,
            created_at=datetime.datetime.now(datetime.timezone.utc),
        )

        row_tuple = (
            mock_room,
            "Host Player",
            "host@example.com",
            None,
            "free",
            None,
            "user",
            "technology",
            "medium",
            "Passage Title",
            1,
        )

        mock_result = MagicMock()
        mock_result.all.return_value = [row_tuple]
        mock_db.execute.return_value = mock_result

        results = await RoomService.get_waiting_rooms(
            db=mock_db,
            limit=10,
            offset=0,
            difficulty="medium",
            topic="technology",
        )

        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].difficulty, "medium")
        self.assertEqual(results[0].topic, "technology")
        mock_db.execute.assert_called_once()


class TestRoomServiceCreateRoomWithDifficulty(unittest.IsolatedAsyncioTestCase):
    """Test RoomService.create_room integrating difficulty selection."""

    @patch("app.api.rooms.services.ExamService.get_random_exam")
    @patch("app.api.rooms.services.RoomService.generate_unique_room_code")
    async def test_create_room_with_difficulty(self, mock_gen_code, mock_get_random_exam):
        """Test creating room and assigning exam with matching difficulty."""
        mock_gen_code.return_value = "TEST01"
        mock_exam = Exam(
            id=uuid.uuid4(),
            title="Easy Exam",
            topic="health",
            difficulty="easy",
            sentence_count=5,
            context_text="Sample health passage",
            is_active=True,
            created_at=datetime.datetime.now(datetime.timezone.utc),
        )
        mock_get_random_exam.return_value = mock_exam

        mock_db = AsyncMock()
        mock_db.flush = AsyncMock()
        mock_db.commit = AsyncMock()
        mock_db.add = MagicMock()

        user = User(
            id=uuid.uuid4(),
            email="creator@example.com",
            display_name="Creator",
            tier="free",
            role="user",
            is_active=True,
            is_verified=True,
        )

        payload = CreateRoomRequest(
            name="Health Easy Room",
            topic="health",
            difficulty="easy",
        )

        with patch("app.api.rooms.services.check_user_match_quota", new_callable=AsyncMock), \
             patch("app.api.rooms.services.touch_room_heartbeat", new_callable=AsyncMock), \
             patch("app.api.rooms.services.RoomService.get_room_by_code") as mock_get_room:
            mock_full_room = Room(
                id=uuid.uuid4(),
                room_code="TEST01",
                name="Health Easy Room",
                host_id=user.id,
                exam_id=mock_exam.id,
                sentence_count=5,
                max_players=2,
                has_password=False,
                status="waiting",
                match_duration_minutes=15,
                created_at=datetime.datetime.now(datetime.timezone.utc),
            )
            mock_full_room.host = user
            mock_full_room.exam = mock_exam
            mock_full_room.participants = []
            mock_get_room.return_value = RoomDetailResponse.model_validate(mock_full_room)

            result = await RoomService.create_room(
                db=mock_db,
                user=user,
                payload=payload,
            )

            mock_get_random_exam.assert_called_once_with(
                db=mock_db,
                topic="health",
                difficulty="easy",
            )
            self.assertEqual(result.room_code, "TEST01")
            self.assertEqual(result.sentence_count, 5)


if __name__ == "__main__":
    unittest.main()
