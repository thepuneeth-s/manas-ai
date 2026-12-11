from pydantic import BaseModel
from typing import Optional


class ReminderCreate(BaseModel):
    title: str
    due_at: Optional[str] = None
