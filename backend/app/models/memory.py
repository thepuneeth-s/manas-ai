from pydantic import BaseModel, Field


class Memory(BaseModel):
    id: str
    user_id: str
    content: str
    tags: list[str] = Field(default_factory=list)
