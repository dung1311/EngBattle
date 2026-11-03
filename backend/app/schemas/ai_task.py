from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AITaskStatus = Literal["queued", "running", "succeeded", "failed"]


class AITaskError(BaseModel):
    """Error of a failed AI task, mirroring the HTTP error the synchronous endpoint would return."""

    status_code: int = Field(..., description="HTTP status code describing the failure")
    detail: str = Field(..., description="User-facing error message")


class AITaskResponse(BaseModel):
    """Public state of an AI task polled by the client."""

    task_id: str = Field(..., description="Task identifier")
    kind: str = Field(..., description="Task kind")
    status: AITaskStatus = Field(..., description="Task status")
    result: Optional[Any] = Field(default=None, description="Task result when succeeded")
    error: Optional[AITaskError] = Field(default=None, description="Task error when failed")


class AITaskRecord(AITaskResponse):
    """AI task stored in Redis, including its owner and the parameters of its handler."""

    owner_id: str = Field(..., description="Identifier of the user who submitted the task")
    params: dict[str, Any] = Field(default_factory=dict, description="Handler parameters")

    def to_response(self) -> AITaskResponse:
        """
        Build the public state of the task.

        Returns:
            The task state without owner and parameters.
        """
        return AITaskResponse(
            task_id=self.task_id, kind=self.kind, status=self.status, result=self.result, error=self.error
        )
