"""
Seed writing topics, prompts and mock tests from materials/writing/seed_writing.json.

IELTS Task 1 charts are rendered as SVG and uploaded to the Cloudinary writing folder as PNG. TOEIC picture prompts use
the default avatar images as placeholder pictures. Existing topics, prompts (same exam type, task type and title) and
tests (same exam type and title) are kept unchanged, so the script can be re-run safely.

Usage: python scripts/seed_writing.py
"""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import asyncio
import json
import logging
from html import escape
from pathlib import Path
from typing import Any

import cloudinary
import cloudinary.uploader
from sqlalchemy import select

from app.core.config import settings
from app.core.constants import (
    DEFAULT_ANIMAL_AVATAR_PATHS,
    WRITING_EXAM_IELTS,
    WRITING_EXAM_TOEIC,
    WRITING_TASK_IELTS_TASK1,
    WRITING_TASK_IELTS_TASK2,
    WRITING_TASK_TOEIC_EMAIL,
    WRITING_TASK_TOEIC_OPINION,
    WRITING_TASK_TOEIC_PICTURE_SENTENCE,
)
from app.core.database import AsyncSessionLocal
from app.models.user import User
from app.models.writing import WritingPrompt, WritingTest, WritingTestItem, WritingTopic
from app.services.cloudinary import get_writing_image_folder, is_writing_image_url

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed_writing")

SEED_FILE = Path(__file__).resolve().parents[2] / "materials" / "writing" / "seed_writing.json"
CHART_WIDTH = 900
CHART_HEIGHT = 560
CHART_MARGIN = {"left": 80, "right": 30, "top": 70, "bottom": 90}
CHART_COLORS = ["#2563EB", "#F59E0B", "#10B981", "#EF4444", "#8B5CF6"]
CHART_GRID_LINES = 5


def _chart_scale_max(series: dict[str, list[float]]) -> float:
    """
    Compute the value axis maximum using the smallest 1-2-2.5-5 grid step that fits the peak value.

    Parameters:
        series: Values per series.

    Returns:
        Axis maximum equal to the grid step times the number of grid lines.
    """
    peak = max(max(values) for values in series.values())
    steps = sorted(m * 10 ** e for e in range(-1, 5) for m in (1, 2, 2.5, 5))
    step = next(candidate for candidate in steps if candidate * CHART_GRID_LINES >= peak)
    return step * CHART_GRID_LINES


def render_chart_svg(chart: dict[str, Any]) -> str:
    """
    Render a bar or line chart with gridlines, axis labels and a legend as SVG.

    Parameters:
        chart: Chart definition with type ("bar" or "line"), title, unit, x_labels and series.

    Returns:
        SVG document text.
    """
    labels: list[str] = chart["x_labels"]
    series: dict[str, list[float]] = chart["series"]
    unit = chart.get("unit", "")
    plot_left = CHART_MARGIN["left"]
    plot_right = CHART_WIDTH - CHART_MARGIN["right"]
    plot_top = CHART_MARGIN["top"]
    plot_bottom = CHART_HEIGHT - CHART_MARGIN["bottom"]
    plot_width = plot_right - plot_left
    plot_height = plot_bottom - plot_top
    y_max = _chart_scale_max(series)

    def y_of(value: float) -> float:
        return plot_bottom - value / y_max * plot_height

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{CHART_WIDTH}" height="{CHART_HEIGHT}" '
        f'viewBox="0 0 {CHART_WIDTH} {CHART_HEIGHT}" '
        f'font-family="Helvetica, Arial, sans-serif">',
        f'<rect width="{CHART_WIDTH}" height="{CHART_HEIGHT}" fill="#FFFFFF"/>',
        f'<text x="{CHART_WIDTH / 2}" y="38" text-anchor="middle" font-size="22" font-weight="bold" fill="#111827">'
        f"{escape(chart['title'])}</text>",
    ]
    for i in range(CHART_GRID_LINES + 1):
        value = y_max * i / CHART_GRID_LINES
        y = y_of(value)
        parts.append(f'<line x1="{plot_left}" y1="{y}" x2="{plot_right}" y2="{y}" stroke="#E5E7EB"/>')
        parts.append(
            f'<text x="{plot_left - 10}" y="{y + 5}" text-anchor="end" font-size="14" fill="#374151">'
            f"{value:g}{escape(unit)}</text>"
        )
    parts.append(f'<line x1="{plot_left}" y1="{plot_bottom}" x2="{plot_right}" y2="{plot_bottom}" stroke="#111827"/>')

    slot = plot_width / len(labels)
    for index, label in enumerate(labels):
        x = plot_left + slot * (index + 0.5)
        parts.append(
            f'<text x="{x}" y="{plot_bottom + 26}" text-anchor="middle" font-size="15" fill="#111827">'
            f"{escape(label)}</text>"
        )

    names = list(series)
    if chart["type"] == "bar":
        bar_width = slot * 0.7 / len(names)
        for s_index, name in enumerate(names):
            color = CHART_COLORS[s_index % len(CHART_COLORS)]
            for index, value in enumerate(series[name]):
                x = plot_left + slot * index + slot * 0.15 + bar_width * s_index
                y = y_of(value)
                parts.append(
                    f'<rect x="{x}" y="{y}" width="{bar_width - 2}" height="{plot_bottom - y}" fill="{color}"/>'
                )
                parts.append(
                    f'<text x="{x + bar_width / 2 - 1}" y="{y - 6}" text-anchor="middle" font-size="12" '
                    f'fill="#374151">{value:g}</text>'
                )
    else:
        for s_index, name in enumerate(names):
            color = CHART_COLORS[s_index % len(CHART_COLORS)]
            points = [(plot_left + slot * (i + 0.5), y_of(v)) for i, v in enumerate(series[name])]
            path = " ".join(f"{x},{y}" for x, y in points)
            parts.append(f'<polyline points="{path}" fill="none" stroke="{color}" stroke-width="3"/>')
            for (x, y), value in zip(points, series[name]):
                parts.append(f'<circle cx="{x}" cy="{y}" r="5" fill="{color}"/>')
                parts.append(
                    f'<text x="{x}" y="{y - 10}" text-anchor="middle" font-size="12" fill="#374151">{value:g}</text>'
                )

    legend_y = CHART_HEIGHT - 30
    legend_x = plot_left
    for s_index, name in enumerate(names):
        color = CHART_COLORS[s_index % len(CHART_COLORS)]
        parts.append(f'<rect x="{legend_x}" y="{legend_y - 12}" width="16" height="16" fill="{color}"/>')
        parts.append(
            f'<text x="{legend_x + 22}" y="{legend_y + 1}" font-size="15" fill="#111827">{escape(name)}</text>'
        )
        legend_x += 30 + 10 * len(name) + 40
    parts.append("</svg>")
    return "".join(parts)


def upload_chart(key: str, chart: dict[str, Any]) -> str:
    """
    Upload a chart to the writing image folder as PNG, overwriting the previous seed upload with the same key.

    Parameters:
        key: Seed key of the prompt, used as the public id.
        chart: Chart definition.

    Returns:
        Secure delivery URL of the PNG image.

    Raises:
        RuntimeError: When the uploaded URL is outside the writing image folder.
    """
    svg = render_chart_svg(chart).encode("utf-8")
    response = cloudinary.uploader.upload(
        svg,
        folder=get_writing_image_folder(),
        public_id=f"seed_{key}",
        overwrite=True,
        format="png",
        resource_type="image",
    )
    url = response["secure_url"]
    if not is_writing_image_url(url):
        raise RuntimeError(f"Uploaded chart URL is outside the writing folder: {url}")
    return url


async def seed_writing() -> None:
    """
    Create missing writing topics, published prompts and published mock tests from the seed file.

    Raises:
        RuntimeError: When Cloudinary credentials or an admin user are missing.
    """
    if not (settings.cloudinary_cloud_name and settings.cloudinary_api_key and settings.cloudinary_api_secret):
        raise RuntimeError("Cloudinary credentials are not configured.")
    cloudinary.config(
        cloud_name=settings.cloudinary_cloud_name,
        api_key=settings.cloudinary_api_key,
        api_secret=settings.cloudinary_api_secret,
        secure=True,
    )
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))

    async with AsyncSessionLocal() as db:
        admin = (await db.execute(select(User).where(User.role == "admin").order_by(User.created_at))).scalars().first()
        if admin is None:
            raise RuntimeError("No admin user found. Run scripts/seed_admin.py first.")

        topics: dict[tuple[str, str], WritingTopic] = {}
        for item in data["topics"]:
            stmt = select(WritingTopic).where(
                WritingTopic.exam_type == item["exam_type"], WritingTopic.slug == item["slug"]
            )
            topic = (await db.execute(stmt)).scalars().first()
            if topic is None:
                topic = WritingTopic(exam_type=item["exam_type"], slug=item["slug"], name=item["name"])
                db.add(topic)
                await db.flush()
                logger.info("Created topic %s/%s", item["exam_type"], item["slug"])
            topics[(item["exam_type"], item["slug"])] = topic

        avatar_urls = [f"{settings.avatar_url_prefix}{path}" for path in DEFAULT_ANIMAL_AVATAR_PATHS]
        specs: list[dict[str, Any]] = []
        for item in data["ielts_task1"]:
            specs.append({**item, "exam_type": WRITING_EXAM_IELTS, "task_type": WRITING_TASK_IELTS_TASK1})
        for item in data["ielts_task2"]:
            specs.append({**item, "exam_type": WRITING_EXAM_IELTS, "task_type": WRITING_TASK_IELTS_TASK2})
        for index, item in enumerate(data["toeic_picture"]):
            specs.append({
                **item,
                "exam_type": WRITING_EXAM_TOEIC,
                "task_type": WRITING_TASK_TOEIC_PICTURE_SENTENCE,
                "prompt_text": data["toeic_picture_prompt_text"],
                "image_url": avatar_urls[index % len(avatar_urls)],
            })
        for item in data["toeic_email"]:
            specs.append({**item, "exam_type": WRITING_EXAM_TOEIC, "task_type": WRITING_TASK_TOEIC_EMAIL})
        for item in data["toeic_opinion"]:
            specs.append({**item, "exam_type": WRITING_EXAM_TOEIC, "task_type": WRITING_TASK_TOEIC_OPINION})

        prompts_by_key: dict[str, WritingPrompt] = {}
        for spec in specs:
            stmt = select(WritingPrompt).where(
                WritingPrompt.exam_type == spec["exam_type"],
                WritingPrompt.task_type == spec["task_type"],
                WritingPrompt.title == spec["title"],
                WritingPrompt.deleted_at.is_(None),
            )
            prompt = (await db.execute(stmt)).scalars().first()
            if prompt is None:
                image_url = upload_chart(spec["key"], spec["chart"]) if "chart" in spec else spec.get("image_url")
                prompt = WritingPrompt(
                    exam_type=spec["exam_type"],
                    task_type=spec["task_type"],
                    topic_id=topics[(spec["exam_type"], spec["topic"])].id,
                    title=spec["title"],
                    prompt_text=spec["prompt_text"],
                    image_url=image_url,
                    required_words=spec.get("required_words"),
                    is_published=True,
                    created_by_id=admin.id,
                )
                db.add(prompt)
                await db.flush()
                logger.info("Created prompt [%s] %s", spec["task_type"], spec["title"])
            prompts_by_key[spec["key"]] = prompt

        for item in data["tests"]:
            stmt = select(WritingTest).where(
                WritingTest.exam_type == item["exam_type"],
                WritingTest.title == item["title"],
                WritingTest.deleted_at.is_(None),
            )
            if (await db.execute(stmt)).scalars().first() is not None:
                continue
            test = WritingTest(exam_type=item["exam_type"], title=item["title"], is_published=True, created_by_id=admin.id)
            db.add(test)
            await db.flush()
            for order_index, key in enumerate(item["items"], start=1):
                db.add(WritingTestItem(test_id=test.id, prompt_id=prompts_by_key[key].id, order_index=order_index))
            logger.info("Created mock test %s", item["title"])

        await db.commit()
    logger.info("Writing seed completed.")


if __name__ == "__main__":
    asyncio.run(seed_writing())
