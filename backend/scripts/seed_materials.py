import os
import sys

# Ensure backend root directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import glob
import json
import asyncio
import logging
from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.models.exam import Exam, ExamSentence
from app.core.constants import EXAM_SOURCE_MATERIAL

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed_materials")

async def seed_materials() -> None:
    # Path to materials folder
    script_dir = os.path.dirname(os.path.abspath(__file__))
    materials_dir = os.path.join(script_dir, "..", "..", "materials")
    json_files = sorted(glob.glob(os.path.join(materials_dir, "*.json")))

    if not json_files:
        logger.error(f"No json files found in {materials_dir}")
        return

    async with AsyncSessionLocal() as db:
        try:
            total_exams_seeded = 0
            total_sentences_seeded = 0

            for filepath in json_files:
                filename = os.path.basename(filepath)
                if filename == "index.json":
                    continue

                with open(filepath, "r", encoding="utf-8") as f:
                    data = json.load(f)

                topic_id = data.get("topic_id", "general")
                passages = data.get("passages", [])

                for p in passages:
                    slug = p.get("id")
                    # Check if exam already exists
                    stmt = select(Exam).where(Exam.slug == slug)
                    res = await db.execute(stmt)
                    existing_exam = res.scalars().first()

                    if existing_exam:
                        logger.info(f"Exam '{slug}' already exists, skipping...")
                        continue

                    exam = Exam(
                        slug=slug,
                        title=p.get("title", "Bài thi dịch"),
                        topic=topic_id,
                        difficulty=p["difficulty"],
                        context_text=p.get("context_text", ""),
                        sentence_count=len(p.get("sentences", [])),
                        is_published=True,
                        source=EXAM_SOURCE_MATERIAL,
                    )
                    db.add(exam)
                    await db.flush()  # Populate exam.id

                    for s in p.get("sentences", []):
                        sentence = ExamSentence(
                            exam_id=exam.id,
                            order_index=s.get("order_index", 1),
                            content_vi=s.get("content_vi", ""),
                            reference_translations=s.get("reference_translations", []),
                            hint=s.get("hint"),
                            key_vocabulary=s.get("key_vocabulary", []),
                        )
                        db.add(sentence)
                        total_sentences_seeded += 1

                    total_exams_seeded += 1

            await db.commit()
            logger.info(f"Successfully seeded {total_exams_seeded} exams and {total_sentences_seeded} sentences!")
        except Exception as e:
            await db.rollback()
            logger.exception(f"Failed to seed materials: {e}")
            raise

if __name__ == "__main__":
    asyncio.run(seed_materials())
