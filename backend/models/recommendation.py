from datetime import date
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, field_validator


class RecommendCreate(BaseModel):
    receiver_id: str    # user_id2
    media_id: str
    comment: Optional[str] = None

    @field_validator("receiver_id", "media_id")
    @classmethod
    def strip_ids(cls, value: str) -> str:
        return value.strip()

    @field_validator("comment")
    @classmethod
    def strip_comment(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        return value or None


class RecommendationResponse(BaseModel):
    sender_id: str
    sender_name: str
    receiver_id: str
    receiver_name: str
    media_id: str
    media_title: str
    media_type: str
    comment: Optional[str] = None
    release_date: Optional[date] = None
    average_rating: Optional[Decimal] = None
