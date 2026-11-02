import math
from decimal import Decimal
from typing import Optional

from app.core.config import settings
from app.core.constants import (
    WRITING_EXAM_IELTS,
    WRITING_TASK_IELTS_TASK1,
    WRITING_TASK_IELTS_TASK2,
    WRITING_TASK_TOEIC_EMAIL,
    WRITING_TASK_TOEIC_OPINION,
    WRITING_TASK_TOEIC_PICTURE_SENTENCE,
    WRITING_TOEIC_SCALED_STEP,
)


def round_to_half_band(value: float) -> float:
    """
    Round a band value to the nearest half band, rounding halves of a half band upward.

    Parameters:
        value: Unrounded band.

    Returns:
        Band rounded to a multiple of 0.5.
    """
    return math.floor(value * 2 + 0.5) / 2


def ielts_task_band(criteria_scores: list[float]) -> float:
    """
    Compute an IELTS task band as the mean of its four equally weighted criteria.

    Parameters:
        criteria_scores: Whole-band scores of the task criteria.

    Returns:
        Task band rounded to the nearest half band.
    """
    return round_to_half_band(sum(criteria_scores) / len(criteria_scores))


def ielts_writing_band(task_bands: dict[str, float]) -> float:
    """
    Compute the IELTS Writing band of a mock test with Task 2 weighted twice Task 1.

    Parameters:
        task_bands: Band per task type key ("ielts_task1", "ielts_task2").

    Returns:
        Writing band rounded to the nearest half band.
    """
    return round_to_half_band(
        (task_bands[WRITING_TASK_IELTS_TASK1] + 2 * task_bands[WRITING_TASK_IELTS_TASK2]) / 3
    )


def toeic_scaled_score(ratings_by_task: dict[str, list[float]]) -> int:
    """
    Convert TOEIC Writing question ratings to an estimated 0–200 scaled score using the configured proficiency
    level rules derived from the ETS proficiency descriptors.

    The first rule, ordered from the highest level, whose picture-sentence, email and opinion totals and raw total
    meet its minimums gives the level; the score inside the level range is interpolated by the raw total between
    the rule's raw floor and the next higher rule's raw floor, in steps of 10.

    Parameters:
        ratings_by_task: Ratings per task type key ("toeic_picture_sentence", "toeic_email", "toeic_opinion").

    Returns:
        Scaled score between 0 and 200 in steps of 10.
    """
    picture = sum(ratings_by_task.get(WRITING_TASK_TOEIC_PICTURE_SENTENCE, []))
    email = sum(ratings_by_task.get(WRITING_TASK_TOEIC_EMAIL, []))
    opinion = sum(ratings_by_task.get(WRITING_TASK_TOEIC_OPINION, []))
    raw = picture + email + opinion
    rules = settings.writing_toeic_level_rules

    def rule_floor(rule: dict[str, int]) -> int:
        return max(rule["raw_min"], rule["picture_min"] + rule["email_min"] + rule["opinion_min"])

    for index, rule in enumerate(rules):
        if (
            picture >= rule["picture_min"]
            and email >= rule["email_min"]
            and opinion >= rule["opinion_min"]
            and raw >= rule["raw_min"]
        ):
            low, high = rule["min_score"], rule["max_score"]
            if low == high:
                return low
            if index == 0:
                return high
            floor = rule_floor(rule)
            ceiling = rule_floor(rules[index - 1])
            fraction = 0.0 if ceiling <= floor else min(1.0, max(0.0, (raw - floor) / (ceiling - floor)))
            steps = (high - low) // WRITING_TOEIC_SCALED_STEP
            return low + round(fraction * steps) * WRITING_TOEIC_SCALED_STEP
    return rules[-1]["min_score"]


def select_feedback_level(levels: list[str], exam_type: str, achieved: float) -> str:
    """
    Select the target level of mock test feedback: the lowest configured level above the achieved score, or the
    highest configured level when none is above.

    Parameters:
        levels: Configured target levels in ascending order.
        exam_type: Exam type key.
        achieved: Achieved IELTS band or TOEIC scaled score.

    Returns:
        Target level label.
    """
    parse = float if exam_type == WRITING_EXAM_IELTS else int
    for level in levels:
        if parse(level) > achieved:
            return level
    return levels[-1]


def to_decimal(value: Optional[float]) -> Optional[Decimal]:
    """
    Convert a score to a Decimal with one fractional digit for numeric columns.

    Parameters:
        value: Score or None.

    Returns:
        Decimal score, or None.
    """
    return None if value is None else Decimal(str(round(value, 1)))
