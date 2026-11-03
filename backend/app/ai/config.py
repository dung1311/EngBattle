"""AI Configuration constants and defaults."""

DEFAULT_MODEL_NAME = "gemini-3.5-flash-lite"
DEFAULT_TEMPERATURE_EVAL = 0.2
DEFAULT_TEMPERATURE_GEN = 0.7
DEFAULT_COOLDOWN_SECONDS = 60
API_REQUEST_TIMEOUT = 90.0
AI_SETTINGS_DB_KEY = "ai_settings"
AI_THINKING_LEVELS: tuple[str, ...] = ("minimal", "low", "medium", "high")
DEFAULT_THINKING_LEVELS: dict[str, str] = {
    "evaluation": "minimal",
    "exam_generation": "minimal",
    "writing_guide_generation": "minimal",
    "writing_grading": "medium",
    "writing_rewrite": "minimal",
    "writing_draft_feedback": "minimal",
}
DEFAULT_ACTION_MODELS: dict[str, str] = {action: DEFAULT_MODEL_NAME for action in DEFAULT_THINKING_LEVELS}
DEFAULT_MODEL_PRICING: dict[str, dict[str, float]] = {
    "gemini-3.5-flash-lite": {"input_per_1m_usd": 0.30, "cached_input_per_1m_usd": 0.03, "output_per_1m_usd": 2.50},
    "gemini-3.6-flash": {"input_per_1m_usd": 0.75, "cached_input_per_1m_usd": 0.075, "output_per_1m_usd": 3.75},
    "gemini-3.8-flash": {"input_per_1m_usd": 0.75, "cached_input_per_1m_usd": 0.075, "output_per_1m_usd": 3.75},
    "gemini-4-argon": {"input_per_1m_usd": 2.00, "cached_input_per_1m_usd": 0.10, "output_per_1m_usd": 10.00},
}
GEMINI_CONFIG_VERSION_KEY = "gemini:config_version"
GEMINI_KEY_COOLDOWN_PREFIX = "gemini:key_cooldown:"
GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
