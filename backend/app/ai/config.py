"""AI Configuration constants and defaults."""

DEFAULT_MODEL_NAME = "gemini-3.5-flash-lite"
DEFAULT_TEMPERATURE_EVAL = 0.2
DEFAULT_TEMPERATURE_GEN = 0.7
DEFAULT_COOLDOWN_SECONDS = 60
API_REQUEST_TIMEOUT = 90.0
AI_SETTINGS_DB_KEY = "ai_settings"
GEMINI_CONFIG_VERSION_KEY = "gemini:config_version"
GEMINI_KEY_COOLDOWN_PREFIX = "gemini:key_cooldown:"
GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
AI_EXAM_DIFFICULTY_PATTERN = r"^(A2|B1|B2|C1|C2)$"
AI_EXAM_MIN_SENTENCES = 3
AI_EXAM_MAX_SENTENCES = 20
