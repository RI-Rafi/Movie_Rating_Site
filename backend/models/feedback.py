from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class FeedbackCreate(BaseModel):
    subject: str = Field(..., min_length=1, max_length=255)
    body: str = Field(..., min_length=1)


class FeedbackReply(BaseModel):
    reply: str = Field(..., min_length=1)


class FeedbackMessage(BaseModel):
    feedback_id: str
    user_id: str
    user_name: str
    user_email: str
    subject: str
    body: str
    admin_reply: Optional[str] = None
    status: str
    is_reply_read: bool
    created_at: datetime
    replied_at: Optional[datetime] = None


class FeedbackUnreadCount(BaseModel):
    count: int
