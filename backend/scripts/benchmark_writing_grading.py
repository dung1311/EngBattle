"""
Measure how far the Writing grader's scores are from examiner scores on a benchmark dataset.

Each item of the dataset (see scripts/benchmark/writing_benchmark.example.json) is graded with the same AI grading
call and score computation as learner answers, using the AI settings stored in the database (model, thinking level,
temperature). Every run makes real Gemini calls, recorded in the AI call log with the system owner.

Usage: python scripts/benchmark_writing_grading.py scripts/benchmark/ielts_official_task2.json [--runs 3]
"""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import argparse
import asyncio
import base64
import json
import mimetypes
import statistics
from pathlib import Path
from typing import Any, Optional

from app.ai.config import DEFAULT_TEMPERATURE_EVAL
from app.ai.gemini_types import InlineData
from app.ai.key_pool import gemini_key_pool
from app.ai.services import AISettingsService, AIWritingGraderService
from app.api.writing.grading_service import validate_grade
from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.utils.text import count_words

WITHIN_TOLERANCE = 0.5


def load_image(image_path: Optional[str], dataset_dir: Path) -> Optional[InlineData]:
    """
    Load a local prompt image as inline Gemini data.

    Parameters:
        image_path: Image path relative to the dataset file, or None.
        dataset_dir: Directory of the dataset file.

    Returns:
        Inline image data, or None when the item has no image.

    Raises:
        ValueError: When the file type is not an image.
    """
    if not image_path:
        return None
    path = dataset_dir / image_path
    mime_type, _ = mimetypes.guess_type(path.name)
    if not mime_type or not mime_type.startswith("image/"):
        raise ValueError(f"{path} is not an image file.")
    return InlineData(mime_type=mime_type, data=base64.b64encode(path.read_bytes()).decode("ascii"))


async def grade_item(item: dict[str, Any], image: Optional[InlineData], temperature: float) -> float:
    """
    Grade one benchmark answer the way a learner answer is graded.

    Parameters:
        item: Benchmark item.
        image: Inline prompt image, or None.
        temperature: Sampling temperature.

    Returns:
        The answer score (task band for IELTS, rating for TOEIC).
    """
    word_count = count_words(item["answer_text"])
    result = await AIWritingGraderService.grade_answer(
        task_type=item["task_type"],
        prompt_text=item["prompt_text"],
        required_words=item.get("required_words"),
        image=image,
        answer_text=item["answer_text"],
        word_count=word_count,
        min_words=settings.writing_task_min_words.get(item["task_type"]),
        temperature=temperature,
    )
    score, _, _ = validate_grade(item["task_type"], word_count, result)
    return score


async def main(dataset_path: Path, runs: int) -> None:
    """
    Grade every benchmark item the given number of times and print per-item and overall deviation statistics.

    Parameters:
        dataset_path: Path of the benchmark JSON file.
        runs: Number of grading runs per item.
    """
    items = json.loads(dataset_path.read_text(encoding="utf-8"))
    async with AsyncSessionLocal() as db:
        await gemini_key_pool.ensure_synced(db)
        raw_settings = await AISettingsService.get_raw_settings(db)
    temperature = float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL))

    deviations: list[float] = []
    print(f"{'id':<16}{'expected':>9}{'actual (runs)':>24}{'mean':>7}{'diff':>7}")
    for item in items:
        image = load_image(item.get("image_path"), dataset_path.parent)
        scores = [await grade_item(item, image, temperature) for _ in range(runs)]
        mean = statistics.mean(scores)
        diff = mean - item["expected_score"]
        deviations.append(diff)
        runs_text = ", ".join(f"{score:g}" for score in scores)
        print(f"{item['id']:<16}{item['expected_score']:>9g}{runs_text:>24}{mean:>7.2f}{diff:>+7.2f}")

    absolute = [abs(d) for d in deviations]
    within = sum(1 for d in absolute if d <= WITHIN_TOLERANCE)
    print()
    print(f"Items: {len(items)}, runs per item: {runs}")
    print(f"Mean absolute error: {statistics.mean(absolute):.2f}")
    print(f"Mean signed error (negative = grader scores lower than examiners): {statistics.mean(deviations):+.2f}")
    print(f"Within {WITHIN_TOLERANCE} of the examiner score: {within}/{len(items)}")
    print(f"Largest absolute error: {max(absolute):.2f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    parser.add_argument("dataset", type=Path, help="Benchmark JSON file")
    parser.add_argument("--runs", type=int, default=1, help="Grading runs per item (default 1)")
    args = parser.parse_args()
    asyncio.run(main(args.dataset, args.runs))
