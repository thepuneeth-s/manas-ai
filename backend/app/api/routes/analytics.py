from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class AnalyticsResponse(BaseModel):
    total_memories: int
    total_reminders: int


@router.get('/', response_model=AnalyticsResponse)
def analytics() -> AnalyticsResponse:
    return AnalyticsResponse(total_memories=0, total_reminders=0)
