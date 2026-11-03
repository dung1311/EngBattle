import random

from app.core.config import settings

DEFAULT_ANIMAL_AVATAR_PATHS: list[str] = [
    "v1792729243/EngBattle/default_avatars/avatar_01_penguin.svg",
    "v1792729246/EngBattle/default_avatars/avatar_02_fox.svg",
    "v1792729247/EngBattle/default_avatars/avatar_03_monkey.svg",
    "v1792729248/EngBattle/default_avatars/avatar_04_elephant.svg",
    "v1792729250/EngBattle/default_avatars/avatar_05_rabbit.svg",
    "v1792729252/EngBattle/default_avatars/avatar_06_lion.svg",
    "v1792729254/EngBattle/default_avatars/avatar_07_deer.svg",
    "v1792729255/EngBattle/default_avatars/avatar_08_bluebird.svg",
    "v1792729256/EngBattle/default_avatars/avatar_09_raccoon.svg",
    "v1792729259/EngBattle/default_avatars/avatar_10_frog.svg",
    "v1792729262/EngBattle/default_avatars/avatar_11_beaver.svg",
    "v1792729264/EngBattle/default_avatars/avatar_12_panther.svg",
    "v1792729265/EngBattle/default_avatars/avatar_13_giraffe.svg",
    "v1792729267/EngBattle/default_avatars/avatar_14_parrot.svg",
    "v1792729268/EngBattle/default_avatars/avatar_15_koala.svg",
    "v1792729270/EngBattle/default_avatars/avatar_16_dolphin.svg",
    "v1792729271/EngBattle/default_avatars/avatar_17_sloth.svg",
    "v1792729272/EngBattle/default_avatars/avatar_18_panda.svg",
    "v1792729275/EngBattle/default_avatars/avatar_19_duck.svg",
    "v1792729276/EngBattle/default_avatars/avatar_20_squirrel.svg",
    "v1792729278/EngBattle/default_avatars/avatar_21_wolf.svg",
    "v1792729280/EngBattle/default_avatars/avatar_22_turtle.svg",
    "v1792729282/EngBattle/default_avatars/avatar_23_tiger.svg",
    "v1792729284/EngBattle/default_avatars/avatar_24_toucan.svg",
]


def get_random_default_avatar() -> str:
    """Returns a randomly selected default animal avatar Cloudinary URL."""
    return f"{settings.avatar_url_prefix}{random.choice(DEFAULT_ANIMAL_AVATAR_PATHS)}"


EXAM_DIFFICULTIES: tuple[str, ...] = ("easy", "medium", "hard")
EXAM_DIFFICULTY_PATTERN = r"^(easy|medium|hard)$"
EXAM_TOPIC_MAX_LENGTH = 50
ROOM_TOPIC_MAX_LENGTH = 150
EXAM_DIFFICULTY_LANGUAGE_LEVELS: dict[str, str] = {
    "easy": "B1 / IELTS 5.0 - 5.5 / TOEIC Writing 120 - 150",
    "medium": "B2 / IELTS 6.0 - 6.5 / TOEIC Writing 160 - 170",
    "hard": "C1 / IELTS 7.0 - 7.5+ / TOEIC Writing 180 - 200",
}
EXAM_SOURCE_MATERIAL = "material"
EXAM_SOURCE_ADMIN = "admin"
EXAM_SOURCE_USER = "user"
EXAM_SOURCES: tuple[str, ...] = (EXAM_SOURCE_MATERIAL, EXAM_SOURCE_ADMIN, EXAM_SOURCE_USER)
EXAM_DIFFICULTY_SENTENCE_COUNTS: dict[str, int] = {
    "easy": 5,
    "medium": 7,
    "hard": 8,
}
TRANSLATION_CRITERION_WEIGHTS: dict[str, float] = {
    "accuracy_score": 0.35,
    "grammar_score": 0.25,
    "vocabulary_score": 0.20,
    "naturalness_score": 0.20,
}

WRITING_EXAM_IELTS = "ielts"
WRITING_EXAM_TOEIC = "toeic"
WRITING_EXAM_TYPES: tuple[str, ...] = (WRITING_EXAM_IELTS, WRITING_EXAM_TOEIC)
WRITING_EXAM_TYPE_PATTERN = r"^(ielts|toeic)$"
WRITING_TASK_IELTS_TASK1 = "ielts_task1"
WRITING_TASK_IELTS_TASK2 = "ielts_task2"
WRITING_TASK_TOEIC_PICTURE_SENTENCE = "toeic_picture_sentence"
WRITING_TASK_TOEIC_EMAIL = "toeic_email"
WRITING_TASK_TOEIC_OPINION = "toeic_opinion"
WRITING_TASK_TYPES_BY_EXAM: dict[str, tuple[str, ...]] = {
    WRITING_EXAM_IELTS: (WRITING_TASK_IELTS_TASK1, WRITING_TASK_IELTS_TASK2),
    WRITING_EXAM_TOEIC: (
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_EMAIL,
        WRITING_TASK_TOEIC_OPINION,
    ),
}
WRITING_TASK_TYPES: tuple[str, ...] = tuple(
    task_type for task_types in WRITING_TASK_TYPES_BY_EXAM.values() for task_type in task_types
)
WRITING_TASK_TYPE_PATTERN = rf"^({'|'.join(WRITING_TASK_TYPES)})$"
WRITING_IMAGE_TASK_TYPES: frozenset[str] = frozenset(
    {WRITING_TASK_IELTS_TASK1, WRITING_TASK_TOEIC_PICTURE_SENTENCE}
)
WRITING_REQUIRED_WORDS_TASK_TYPES: frozenset[str] = frozenset({WRITING_TASK_TOEIC_PICTURE_SENTENCE})
WRITING_REQUIRED_WORDS_COUNT = 2
WRITING_TOPIC_SLUG_PATTERN = r"^[a-z0-9]+(?:_[a-z0-9]+)*$"
WRITING_PUBLISH_FIELD_IMAGE = "image"
WRITING_PUBLISH_FIELD_REQUIRED_WORDS = "required_words"
WRITING_TEST_STRUCTURE: dict[str, tuple[str, ...]] = {
    WRITING_EXAM_IELTS: (WRITING_TASK_IELTS_TASK1, WRITING_TASK_IELTS_TASK2),
    WRITING_EXAM_TOEIC: (
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_PICTURE_SENTENCE,
        WRITING_TASK_TOEIC_EMAIL,
        WRITING_TASK_TOEIC_EMAIL,
        WRITING_TASK_TOEIC_OPINION,
    ),
}
WRITING_MODE_PRACTICE = "practice"
WRITING_MODE_MOCK = "mock"
WRITING_MODES: tuple[str, ...] = (WRITING_MODE_PRACTICE, WRITING_MODE_MOCK)
WRITING_MODE_PATTERN = r"^(practice|mock)$"
WRITING_ATTEMPT_IN_PROGRESS = "in_progress"
WRITING_ATTEMPT_SUBMITTED = "submitted"
WRITING_ATTEMPT_EXPIRED = "expired"
WRITING_ATTEMPT_ABANDONED = "abandoned"
WRITING_ATTEMPT_GRADING = "grading"
WRITING_ATTEMPT_GRADED = "graded"
WRITING_ATTEMPT_FAILED = "failed"
WRITING_ATTEMPT_STATUSES: tuple[str, ...] = (
    WRITING_ATTEMPT_IN_PROGRESS,
    WRITING_ATTEMPT_SUBMITTED,
    WRITING_ATTEMPT_GRADING,
    WRITING_ATTEMPT_GRADED,
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_EXPIRED,
    WRITING_ATTEMPT_ABANDONED,
)
WRITING_ATTEMPT_SUBMITTED_STATUSES: tuple[str, ...] = (
    WRITING_ATTEMPT_SUBMITTED,
    WRITING_ATTEMPT_GRADING,
    WRITING_ATTEMPT_GRADED,
    WRITING_ATTEMPT_FAILED,
)
WRITING_ATTEMPT_STATUS_PATTERN = r"^(in_progress|submitted|grading|graded|failed|expired|abandoned)$"
WRITING_IELTS_CRITERIA_BY_TASK: dict[str, tuple[str, ...]] = {
    WRITING_TASK_IELTS_TASK1: ("task_achievement", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"),
    WRITING_TASK_IELTS_TASK2: ("task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"),
}
WRITING_IELTS_CRITERION_LABELS: dict[str, str] = {
    "task_achievement": "Task Achievement",
    "task_response": "Task Response",
    "coherence_cohesion": "Coherence & Cohesion",
    "lexical_resource": "Lexical Resource",
    "grammatical_range_accuracy": "Grammatical Range & Accuracy",
}
WRITING_IELTS_BAND_MAX = 9
WRITING_IELTS_SHORT_RESPONSE_MAX_WORDS = 20
WRITING_IELTS_SHORT_RESPONSE_BAND = 1
WRITING_CORRECTION_KIND_ERROR = "error"
WRITING_CORRECTION_KIND_IMPROVEMENT = "improvement"
WRITING_GRADE_MAX_ERRORS = 15
WRITING_GRADE_MAX_IMPROVEMENTS = 8
WRITING_DRAFT_MAX_ISSUES = 3
WRITING_DRAFT_FEEDBACK_HISTORY_SIZE = 9
WRITING_TOEIC_MAX_SCORE_BY_TASK: dict[str, int] = {
    WRITING_TASK_TOEIC_PICTURE_SENTENCE: 3,
    WRITING_TASK_TOEIC_EMAIL: 4,
    WRITING_TASK_TOEIC_OPINION: 5,
}
WRITING_TOEIC_CRITERIA_BY_TASK: dict[str, tuple[str, ...]] = {
    WRITING_TASK_TOEIC_PICTURE_SENTENCE: ("grammar", "key_words", "relevance"),
    WRITING_TASK_TOEIC_EMAIL: ("task_completion", "sentence_quality", "vocabulary", "organization"),
    WRITING_TASK_TOEIC_OPINION: ("opinion_support", "grammar", "vocabulary", "organization"),
}
WRITING_TOEIC_CRITERION_LABELS: dict[str, str] = {
    "grammar": "Ngữ pháp",
    "key_words": "Dùng từ bắt buộc",
    "relevance": "Liên quan tới tranh",
    "task_completion": "Hoàn thành yêu cầu email",
    "sentence_quality": "Chất lượng & đa dạng câu",
    "vocabulary": "Từ vựng",
    "organization": "Tổ chức bài",
    "opinion_support": "Lý do & ví dụ hỗ trợ quan điểm",
}
WRITING_TOEIC_SCALED_MAX = 200
WRITING_TOEIC_SCALED_STEP = 10

ROOM_MIN_PLAYERS = 2
ROOM_MAX_PLAYERS_CAP = 4
