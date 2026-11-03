from pydantic import BaseModel, Field, model_validator

from app.core.constants import ROOM_MAX_PLAYERS_CAP, ROOM_MIN_PLAYERS


class PlanSettings(BaseModel):
    """Free and PRO usage limits and PRO plan prices; field defaults are the seeded values."""

    free_match_daily_limit: int = Field(default=3, ge=0, description="Battles a Free user can play per day")
    room_free_max_players: int = Field(default=2, ge=ROOM_MIN_PLAYERS, le=ROOM_MAX_PLAYERS_CAP)
    room_pro_max_players: int = Field(default=4, ge=ROOM_MIN_PLAYERS, le=ROOM_MAX_PLAYERS_CAP)
    ai_exam_gen_free_daily_limit: int = Field(default=1, ge=0)
    ai_exam_gen_pro_daily_limit: int = Field(default=5, ge=0)
    writing_practice_free_daily_limit: int = Field(default=1, ge=0)
    writing_practice_pro_daily_limit: int = Field(default=10, ge=0)
    writing_mock_free_daily_limit: int = Field(default=1, ge=0)
    writing_mock_pro_daily_limit: int = Field(default=3, ge=0)
    writing_draft_feedback_free_limit: int = Field(default=3, ge=0, description="Draft feedback requests per answer")
    writing_draft_feedback_pro_limit: int = Field(default=10, ge=0, description="Draft feedback requests per answer")
    writing_draft_feedback_free_daily_limit: int = Field(default=5, ge=0)
    writing_draft_feedback_pro_daily_limit: int = Field(default=30, ge=0)
    plan_price_pro_1m: int = Field(default=49000, ge=1000, description="VND")
    plan_price_pro_6m: int = Field(default=249000, ge=1000, description="VND")
    plan_price_pro_1y: int = Field(default=399000, ge=1000, description="VND")

    @model_validator(mode="after")
    def check_pro_not_below_free(self) -> "PlanSettings":
        """
        Validate that every PRO limit is at least its Free counterpart.

        Returns:
            The validated settings.

        Raises:
            ValueError: When a PRO limit is lower than the matching Free limit.
        """
        pairs = [
            ("room_free_max_players", "room_pro_max_players"),
            ("ai_exam_gen_free_daily_limit", "ai_exam_gen_pro_daily_limit"),
            ("writing_practice_free_daily_limit", "writing_practice_pro_daily_limit"),
            ("writing_mock_free_daily_limit", "writing_mock_pro_daily_limit"),
            ("writing_draft_feedback_free_limit", "writing_draft_feedback_pro_limit"),
            ("writing_draft_feedback_free_daily_limit", "writing_draft_feedback_pro_daily_limit"),
        ]
        for free_field, pro_field in pairs:
            if getattr(self, pro_field) < getattr(self, free_field):
                raise ValueError(f"Hạn mức PRO ({pro_field}) không được thấp hơn hạn mức Free ({free_field}).")
        return self
