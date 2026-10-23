import random

DEFAULT_ANIMAL_AVATARS: list[str] = [
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729243/EngBattle/default_avatars/avatar_01_penguin.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729246/EngBattle/default_avatars/avatar_02_fox.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729247/EngBattle/default_avatars/avatar_03_monkey.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729248/EngBattle/default_avatars/avatar_04_elephant.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729250/EngBattle/default_avatars/avatar_05_rabbit.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729252/EngBattle/default_avatars/avatar_06_lion.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729254/EngBattle/default_avatars/avatar_07_deer.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729255/EngBattle/default_avatars/avatar_08_bluebird.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729256/EngBattle/default_avatars/avatar_09_raccoon.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729259/EngBattle/default_avatars/avatar_10_frog.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729262/EngBattle/default_avatars/avatar_11_beaver.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729264/EngBattle/default_avatars/avatar_12_panther.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729265/EngBattle/default_avatars/avatar_13_giraffe.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729267/EngBattle/default_avatars/avatar_14_parrot.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729268/EngBattle/default_avatars/avatar_15_koala.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729270/EngBattle/default_avatars/avatar_16_dolphin.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729271/EngBattle/default_avatars/avatar_17_sloth.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729272/EngBattle/default_avatars/avatar_18_panda.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729275/EngBattle/default_avatars/avatar_19_duck.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729276/EngBattle/default_avatars/avatar_20_squirrel.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729278/EngBattle/default_avatars/avatar_21_wolf.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729280/EngBattle/default_avatars/avatar_22_turtle.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729282/EngBattle/default_avatars/avatar_23_tiger.svg",
    "https://res.cloudinary.com/dxjwzkk8j/image/upload/v1792729284/EngBattle/default_avatars/avatar_24_toucan.svg",
]


def get_random_default_avatar() -> str:
    """Returns a randomly selected default animal avatar Cloudinary URL."""
    return random.choice(DEFAULT_ANIMAL_AVATARS)
