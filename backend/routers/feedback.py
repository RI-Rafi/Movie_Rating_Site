import uuid

import aiomysql
from fastapi import APIRouter, Depends, HTTPException, status

from database import get_db
from dependencies import get_current_user
from models.feedback import FeedbackCreate, FeedbackMessage, FeedbackReply, FeedbackUnreadCount

router = APIRouter()

ADMIN_EMAIL = "admin@mail.com"


def _is_admin(user: dict) -> bool:
    return user.get("email", "").lower() == ADMIN_EMAIL


def _require_admin(user: dict) -> None:
    if not _is_admin(user):
        raise HTTPException(status_code=403, detail="Admin access required")


async def _feedback_row(cur, feedback_id: str):
    await cur.execute(
        """
        SELECT
            fm.feedback_id,
            fm.user_id,
            CONCAT(u.FName, ' ', u.LName) AS user_name,
            u.email AS user_email,
            fm.subject,
            fm.body,
            fm.admin_reply,
            fm.status,
            fm.is_reply_read,
            fm.created_at,
            fm.replied_at
        FROM Feedback_Message fm
        JOIN User u ON fm.user_id = u.user_id
        WHERE fm.feedback_id = %s
        """,
        (feedback_id,),
    )
    return await cur.fetchone()


@router.post("", response_model=FeedbackMessage, status_code=status.HTTP_201_CREATED)
async def create_feedback(
    body: FeedbackCreate,
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    feedback_id = str(uuid.uuid4())
    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            INSERT INTO Feedback_Message (feedback_id, user_id, subject, body)
            VALUES (%s, %s, %s, %s)
            """,
            (feedback_id, current_user["user_id"], body.subject.strip(), body.body.strip()),
        )
        await db.commit()
        row = await _feedback_row(cur, feedback_id)
    return FeedbackMessage(**row)


@router.get("/mine", response_model=list[FeedbackMessage])
async def get_my_feedback(
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            SELECT
                fm.feedback_id,
                fm.user_id,
                CONCAT(u.FName, ' ', u.LName) AS user_name,
                u.email AS user_email,
                fm.subject,
                fm.body,
                fm.admin_reply,
                fm.status,
                fm.is_reply_read,
                fm.created_at,
                fm.replied_at
            FROM Feedback_Message fm
            JOIN User u ON fm.user_id = u.user_id
            WHERE fm.user_id = %s
            ORDER BY fm.created_at DESC
            """,
            (current_user["user_id"],),
        )
        rows = await cur.fetchall()
    return [FeedbackMessage(**row) for row in rows]


@router.get("/unread-count", response_model=FeedbackUnreadCount)
async def get_unread_reply_count(
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    if _is_admin(current_user):
        return FeedbackUnreadCount(count=0)

    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            SELECT COUNT(*) AS count
            FROM Feedback_Message
            WHERE user_id = %s
              AND admin_reply IS NOT NULL
              AND is_reply_read = FALSE
            """,
            (current_user["user_id"],),
        )
        row = await cur.fetchone()
    return FeedbackUnreadCount(count=row["count"])


@router.patch("/{feedback_id}/read", response_model=FeedbackMessage)
async def mark_reply_read(
    feedback_id: str,
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    async with db.cursor(aiomysql.DictCursor) as cur:
        row = await _feedback_row(cur, feedback_id)
        if not row:
            raise HTTPException(status_code=404, detail="Feedback not found")
        if row["user_id"] != current_user["user_id"]:
            raise HTTPException(status_code=403, detail="Not your feedback")

        await cur.execute(
            "UPDATE Feedback_Message SET is_reply_read = TRUE WHERE feedback_id = %s",
            (feedback_id,),
        )
        await db.commit()
        row = await _feedback_row(cur, feedback_id)
    return FeedbackMessage(**row)


@router.get("/admin", response_model=list[FeedbackMessage])
async def admin_get_feedback(
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    _require_admin(current_user)
    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            SELECT
                fm.feedback_id,
                fm.user_id,
                CONCAT(u.FName, ' ', u.LName) AS user_name,
                u.email AS user_email,
                fm.subject,
                fm.body,
                fm.admin_reply,
                fm.status,
                fm.is_reply_read,
                fm.created_at,
                fm.replied_at
            FROM Feedback_Message fm
            JOIN User u ON fm.user_id = u.user_id
            ORDER BY fm.created_at DESC
            """
        )
        rows = await cur.fetchall()
    return [FeedbackMessage(**row) for row in rows]


@router.post("/admin/{feedback_id}/reply", response_model=FeedbackMessage)
async def admin_reply_feedback(
    feedback_id: str,
    body: FeedbackReply,
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    _require_admin(current_user)
    async with db.cursor(aiomysql.DictCursor) as cur:
        row = await _feedback_row(cur, feedback_id)
        if not row:
            raise HTTPException(status_code=404, detail="Feedback not found")

        await cur.execute(
            """
            UPDATE Feedback_Message
            SET admin_reply = %s,
                status = 'replied',
                is_reply_read = FALSE,
                replied_at = CURRENT_TIMESTAMP
            WHERE feedback_id = %s
            """,
            (body.reply.strip(), feedback_id),
        )
        await db.commit()
        row = await _feedback_row(cur, feedback_id)
    return FeedbackMessage(**row)
