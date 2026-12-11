from pydantic import BaseModel, Field


class MemoryCreate(BaseModel):
    content: str
    tags: list[str] = Field(default_factory=list)
