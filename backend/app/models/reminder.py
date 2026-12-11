from pydantic import BaseModel
from typing import Optional


class Reminder(BaseModel):
    id: str
    user_id: str
    title: str
    due_at: Optional[str] = None
