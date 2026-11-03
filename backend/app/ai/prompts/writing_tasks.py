from app.core.config import settings
from app.core.constants import (
    WRITING_TASK_IELTS_TASK1,
    WRITING_TASK_IELTS_TASK2,
    WRITING_TASK_TOEIC_EMAIL,
    WRITING_TASK_TOEIC_OPINION,
    WRITING_TASK_TOEIC_PICTURE_SENTENCE,
)

WRITING_TASK_DESCRIPTIONS: dict[str, str] = {
    WRITING_TASK_IELTS_TASK1: (
        "IELTS Academic Writing Task 1: summarise, select and compare the main features of the chart, table, map or "
        "process in the attached image, with a clear overview of the main trends or differences; minimum 150 words."
    ),
    WRITING_TASK_IELTS_TASK2: (
        "IELTS Writing Task 2: an essay that addresses every part of the prompt with a clear position developed by "
        "relevant, extended and supported ideas; minimum 250 words."
    ),
    WRITING_TASK_TOEIC_PICTURE_SENTENCE: (
        "TOEIC Writing Questions 1-5: exactly ONE grammatical sentence describing the attached picture that uses "
        "forms of both given key words, in any order."
    ),
    WRITING_TASK_TOEIC_EMAIL: (
        "TOEIC Writing Questions 6-7: a reply to the email in the prompt that completes every task it asks for "
        "(questions, requests, information) with clear organisation and an appropriate tone."
    ),
    WRITING_TASK_TOEIC_OPINION: (
        "TOEIC Writing Question 8: an opinion essay that states a position and supports it with reasons and "
        "examples; an effective essay usually has at least 300 words."
    ),
}


def describe_writing_task(task_type: str) -> str:
    """
    Return the English description of a writing task type shared by every writing prompt.

    Parameters:
        task_type: Task type key.

    Returns:
        Task name and its main requirements.

    Raises:
        KeyError: When the task type has no description.
    """
    return WRITING_TASK_DESCRIPTIONS[task_type]


def get_sample_word_range(task_type: str) -> tuple[int, int]:
    """
    Return the target word count range of a sample answer for a task type.

    Parameters:
        task_type: Task type key.

    Returns:
        (minimum, maximum) word counts.

    Raises:
        KeyError: When the task type has no configured range.
    """
    return settings.writing_sample_word_ranges[task_type]
