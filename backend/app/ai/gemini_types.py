"""Pydantic models for the Gemini REST `models.generateContent` request and response bodies."""

from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

JSON_MIME_TYPE = "APPLICATION_JSON"
JSON_SCHEMA_DROPPED_KEYWORDS = frozenset({"title", "default"})


class GeminiModel(BaseModel):
    """Base model serializing field names as camelCase and ignoring unknown response fields."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class InlineData(GeminiModel):
    """Base64-encoded media bytes embedded in a request part."""

    mime_type: str
    data: str


class Part(GeminiModel):
    """A single content part holding either text or inline media."""

    text: Optional[str] = None
    inline_data: Optional[InlineData] = None


class Content(GeminiModel):
    """A message made of ordered parts."""

    role: Optional[str] = None
    parts: list[Part] = Field(default_factory=list)


class TextResponseFormat(GeminiModel):
    """Structured text output format with a JSON Schema."""

    mime_type: str = JSON_MIME_TYPE
    json_schema: dict[str, Any] = Field(alias="schema")


class ResponseFormat(GeminiModel):
    """Output format configuration of a generation request."""

    text: TextResponseFormat


class ThinkingConfig(GeminiModel):
    """Thinking options of a request for Gemini 3 and later models."""

    thinking_level: str


class GenerationConfig(GeminiModel):
    """Generation options of a request."""

    temperature: Optional[float] = None
    thinking_config: Optional[ThinkingConfig] = None
    response_format: Optional[ResponseFormat] = None


class GenerateContentRequest(GeminiModel):
    """Request body of `models.generateContent`."""

    contents: list[Content]
    system_instruction: Optional[Content] = None
    generation_config: Optional[GenerationConfig] = None

    def to_payload(self) -> dict[str, Any]:
        """
        Serialize the request into the REST JSON payload.

        Returns:
            Dictionary with camelCase keys and unset optional fields omitted.
        """
        return self.model_dump(by_alias=True, exclude_none=True)


class Candidate(GeminiModel):
    """A generated response candidate."""

    content: Optional[Content] = None
    finish_reason: Optional[str] = None


class PromptFeedback(GeminiModel):
    """Content-filter feedback on the prompt."""

    block_reason: Optional[str] = None


class UsageMetadata(GeminiModel):
    """Token usage of a request."""

    prompt_token_count: Optional[int] = None
    candidates_token_count: Optional[int] = None
    thoughts_token_count: Optional[int] = None
    cached_content_token_count: Optional[int] = None
    total_token_count: Optional[int] = None


class GenerateContentResponse(GeminiModel):
    """Response body of `models.generateContent`."""

    candidates: list[Candidate] = Field(default_factory=list)
    prompt_feedback: Optional[PromptFeedback] = None
    usage_metadata: Optional[UsageMetadata] = None
    model_version: Optional[str] = None
    response_id: Optional[str] = None


def build_response_json_schema(model: type[BaseModel]) -> dict[str, Any]:
    """
    Build a self-contained JSON Schema for a Pydantic model in the subset accepted by Gemini structured output.

    `$ref` references are inlined from `$defs`, nullable `anyOf` unions become `type` arrays, and
    `title`/`default` keywords are removed.

    Parameters:
        model: Pydantic model (or RootModel) describing the expected output.

    Returns:
        JSON Schema dictionary.
    """
    raw_schema = model.model_json_schema()
    definitions = raw_schema.pop("$defs", {})

    def normalize(node: Any) -> Any:
        if isinstance(node, list):
            return [normalize(item) for item in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return normalize(definitions[node["$ref"].split("/")[-1]])

        result: dict[str, Any] = {}
        for key, value in node.items():
            if key in JSON_SCHEMA_DROPPED_KEYWORDS:
                continue
            if key == "properties":
                result[key] = {name: normalize(prop) for name, prop in value.items()}
            elif key == "anyOf" and len(value) == 2 and {"type": "null"} in value:
                non_null = normalize(next(option for option in value if option != {"type": "null"}))
                result.update({**non_null, "type": [non_null["type"], "null"]})
            else:
                result[key] = normalize(value)
        return result

    return normalize(raw_schema)
