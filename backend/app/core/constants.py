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
