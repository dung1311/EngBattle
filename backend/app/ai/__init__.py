"""AI Module for EngBattle: Multi-key rotation, Exam Generation, and Translation Evaluation."""

from .key_pool import gemini_key_pool
from .client import gemini_client

__all__ = ["gemini_key_pool", "gemini_client"]
