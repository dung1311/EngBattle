import re

WORD_PATTERN = re.compile(r"\S+")


def count_words(text: str) -> int:
    """
    Count whitespace-separated words of a text.

    Parameters:
        text: Text to count.

    Returns:
        Number of words.
    """
    return len(WORD_PATTERN.findall(text))
