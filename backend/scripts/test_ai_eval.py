#!/usr/bin/env python3
"""
EngBattle - AI Translation Evaluation Trial Script with Google Gemini (gemini-2.5-flash-lite).
Tests evaluation on 2 sample translations (one high-band and one with grammatical/Vietlish errors).

Usage:
    python backend/scripts/test_ai_eval.py
    or:
    python backend/scripts/test_ai_eval.py --key AIzaSyYourKeyHere...
"""

import os
import sys
import time
import argparse
import asyncio
from pathlib import Path

# Add backend directory to sys.path
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

# Load .env if present
env_path = BASE_DIR / ".env"
if env_path.exists():
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

from app.ai.key_pool import gemini_key_pool
from app.ai.client import gemini_client
from app.ai.services import AIEvaluationService
from app.ai.config import DEFAULT_MODEL_NAME


SAMPLE_CONTEXT = (
    "Trong thời đại kỹ thuật số, trí tuệ nhân tạo đang thay đổi căn bản cách con người làm việc và học tập. "
    "Mặc dù công nghệ mang lại hiệu suất vượt bậc, nhiều chuyên gia cảnh báo rằng sự phụ thuộc quá mức vào "
    "máy móc có thể làm suy giảm tư duy phản biện của thế hệ trẻ."
)

SAMPLE_SENTENCE_VI = (
    "Mặc dù công nghệ mang lại hiệu suất vượt bậc, nhiều chuyên gia cảnh báo rằng sự phụ thuộc quá mức "
    "vào máy móc có thể làm suy giảm tư duy phản biện của thế hệ trẻ."
)

SAMPLE_REFERENCES = [
    "Although technology delivers remarkable efficiency, many experts warn that over-reliance on machines may impair the critical thinking of the younger generation.",
    "While technology provides outstanding productivity, numerous specialists caution that excessive dependence on computers could erode young people's critical thinking skills.",
]

SAMPLE_KEY_VOCAB = [
    "remarkable efficiency",
    "over-reliance",
    "critical thinking",
    "younger generation",
]

# 2 Sample Translations for Trial
TRANSLATION_1_EXCELLENT = (
    "Although technology delivers remarkable efficiency, many experts warn that over-reliance on machines may impair the critical thinking of the younger generation."
)

TRANSLATION_2_FLAWED = (
    "Although technology bring very big effect, many doctor warn that too much depend on machine can make down thinking of young people."
)


async def run_trial(api_keys: list[str], model: str = DEFAULT_MODEL_NAME):
    print("=" * 80)
    print("🎯 ENGBATTLE - AI TRANSLATION EVALUATION TRIAL")
    print(f"📌 Model: {model}")
    print(f"🔑 API Keys count: {len(api_keys)}")
    print("=" * 80)

    # Set keys to pool
    gemini_key_pool.set_keys(api_keys)
    gemini_client.default_model = model

    print("\n📖 [CONTEXT PASSAGE]")
    print(SAMPLE_CONTEXT)
    print("\n[ORIGINAL VIETNAMESE SENTENCE]")
    print(SAMPLE_SENTENCE_VI)
    print("\n[KEY VOCABULARY]")
    print(", ".join(SAMPLE_KEY_VOCAB))

    test_cases = [
        ("SAMPLE 1: ADVANCED / NATIVE TRANSLATION (BAND 7.5+)", TRANSLATION_1_EXCELLENT),
        ("SAMPLE 2: TRANSLATION WITH GRAMMAR & VIETLISH ERRORS (BAND 4.5 - 5.0)", TRANSLATION_2_FLAWED),
    ]

    for title, user_text in test_cases:
        print("\n" + "-" * 80)
        print(f"🧪 {title}")
        print(f"👉 Candidate translation: \"{user_text}\"")
        print("⏳ Sending request to Gemini AI...")

        start_time = time.time()
        try:
            result = await AIEvaluationService.evaluate_sentence(
                content_vi=SAMPLE_SENTENCE_VI,
                user_text=user_text,
                context_text=SAMPLE_CONTEXT,
                references=SAMPLE_REFERENCES,
                key_vocab=SAMPLE_KEY_VOCAB,
                model=model,
            )
            elapsed = time.time() - start_time

            print(f"✅ Completed in {elapsed:.2f}s!")
            print(f"📊 OVERALL SCORE: {result.score} / 100")
            print(f"   • Accuracy (35%):    {result.accuracy_score} / 100")
            print(f"   • Grammar (25%):     {result.grammar_score} / 100")
            print(f"   • Vocabulary (20%):  {result.vocabulary_score} / 100")
            print(f"   • Naturalness (20%): {result.naturalness_score} / 100")
            print(f"\n💡 AI SUGGESTION (ai_suggestion):")
            print(f"   \"{result.ai_suggestion}\"")
            print(f"\n📝 DETAILED FEEDBACK (feedback):")
            print(f"   {result.feedback}")

        except Exception as e:
            print(f"❌ AI CALL ERROR: {e}")

    print("\n" + "=" * 80)
    print("🎉 TRIAL COMPLETED")
    print("=" * 80)


def main():
    parser = argparse.ArgumentParser(description="Test EngBattle AI Evaluation with Gemini")
    parser.add_argument("--key", type=str, help="Google Gemini API key(s) separated by comma")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL_NAME, help="Model name (default: gemini-2.5-flash-lite)")
    args = parser.parse_args()

    keys = []
    if args.key:
        keys = [k.strip() for k in args.key.split(",") if k.strip()]
    else:
        env_keys = os.environ.get("GEMINI_API_KEYS") or os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
        if env_keys:
            keys = [k.strip() for k in env_keys.split(",") if k.strip()]

    if not keys:
        print("\n⚠️  NO API KEY PROVIDED!")
        print("Please pass key via argument or add it to backend/.env:")
        print("    python backend/scripts/test_ai_eval.py --key AIzaSy...")
        print("    or set GEMINI_API_KEYS=key1,key2 in backend/.env\n")
        sys.exit(1)

    asyncio.run(run_trial(keys, model=args.model))


if __name__ == "__main__":
    main()
