import math
import json
import os
import re
import uuid
from typing import Optional
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import aiomysql
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from database import get_db
from dependencies import get_current_user
from models.media import MediaDetail, MediaSummary, PaginatedMedia

router = APIRouter()

ADMIN_EMAIL = "admin@mail.com"
TMDB_BASE_URL = "https://api.themoviedb.org/3"
TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500"


class AdminMediaCreate(BaseModel):
    title: str
    media_type: str = Field(..., pattern="^(movie|tv|anime)$")
    release_date: Optional[str] = None
    synopsis: Optional[str] = None
    poster_url: Optional[str] = None
    genres: list[str] = []
    runtime: Optional[int] = None
    box_office: Optional[float] = None
    total_seasons: Optional[int] = None
    tv_status: Optional[str] = None
    source_material: Optional[str] = None
    total_episodes: Optional[int] = None


class AdminFetchRequest(BaseModel):
    imdb_link: str
    media_type: Optional[str] = Field(None, pattern="^(movie|tv|anime)$")


def _require_admin(current_user: dict) -> None:
    if current_user.get("email", "").lower() != ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Admin access required")


def _read_dotenv_value(path: str, key: str) -> str:
    try:
        with open(path, encoding="utf-8") as file:
            for line in file:
                clean = line.strip()
                if clean.startswith(f"{key}="):
                    return clean.split("=", 1)[1].strip()
    except OSError:
        return ""
    return ""


def _tmdb_api_key() -> str:
    return (
        os.getenv("TMDB_API_KEY")
        or _read_dotenv_value(os.path.join(os.path.dirname(__file__), "..", ".env"), "TMDB_API_KEY")
        or _read_dotenv_value(os.path.join(os.path.dirname(__file__), "..", "..", "database", ".env"), "TMDB_API_KEY")
    )


def _fetch_json(url: str) -> dict:
    req = Request(url, headers={"User-Agent": "MediaHiveAdmin/1.0"})
    with urlopen(req, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def _poster_url(path: str | None) -> str | None:
    return f"{TMDB_IMAGE_BASE_URL}{path}" if path else None


def _extract_imdb_id(value: str) -> str:
    match = re.search(r"tt\d{7,}", value)
    if not match:
        raise HTTPException(status_code=400, detail="Enter a valid IMDb title link or tt id")
    return match.group(0)

# ── shared SQL helpers ─────────────────────────────────────────────────────

_TYPE_EXPR = """
    CASE
        WHEN mo.media_id IS NOT NULL THEN 'movie'
        WHEN tv.media_id IS NOT NULL THEN 'tv'
        WHEN an.media_id IS NOT NULL THEN 'anime'
        ELSE 'unknown'
    END
"""

_BASE_FROM = """
    FROM Media_Content mc
    LEFT JOIN Movie     mo ON mc.media_id = mo.media_id
    LEFT JOIN TV_Series tv ON mc.media_id = tv.media_id
    LEFT JOIN Anime     an ON mc.media_id = an.media_id
    LEFT JOIN Genre      g ON mc.media_id =  g.media_id
"""


async def _fetch_genres(cur, media_id: str) -> list[str]:
    await cur.execute("SELECT type FROM Genre WHERE media_id = %s ORDER BY type", (media_id,))
    rows = await cur.fetchall()
    return [r["type"] for r in rows]


async def _fetch_tags(cur, media_id: str) -> list[str]:
    await cur.execute("SELECT tag_name FROM Movie_Tag WHERE media_id = %s", (media_id,))
    rows = await cur.fetchall()
    return [r["tag_name"] for r in rows]


# ── GET /media ─────────────────────────────────────────────────────────────

@router.get("", response_model=PaginatedMedia)
async def list_media(
    type: Optional[str] = Query(None, description="movie | tv | anime"),
    genre: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort: str = Query("rating", description="rating | title | release_date"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: aiomysql.Connection = Depends(get_db),
):
    offset = (page - 1) * limit
    where: list[str] = ["1=1"]
    params: list = []

    if type == "movie":
        where.append("mo.media_id IS NOT NULL")
    elif type == "tv":
        where.append("tv.media_id IS NOT NULL")
    elif type == "anime":
        where.append("an.media_id IS NOT NULL")

    if genre:
        where.append("mc.media_id IN (SELECT media_id FROM Genre WHERE type = %s)")
        params.append(genre)

    if search:
        terms = [term for term in search.strip().split() if term]
        for term in terms:
            where.append(
                """
                (
                    mc.title LIKE %s
                    OR mc.synopsis LIKE %s
                    OR EXISTS (
                        SELECT 1
                        FROM Genre sg
                        WHERE sg.media_id = mc.media_id
                          AND sg.type LIKE %s
                    )
                )
                """
            )
            like = f"%{term}%"
            params.extend([like, like, like])

    where_sql = " AND ".join(where)

    order_map = {
        "rating":       "mc.average_rating DESC",
        "title":        "mc.title ASC",
        "release_date": "mc.release_date DESC",
    }
    order_sql = order_map.get(sort, "mc.average_rating DESC")

    count_sql = f"""
        SELECT COUNT(DISTINCT mc.media_id) AS total
        {_BASE_FROM}
        WHERE {where_sql}
    """

    data_sql = f"""
        SELECT
            mc.media_id, mc.title, mc.release_date, mc.average_rating, mc.poster_url,
            {_TYPE_EXPR} AS media_type,
            COALESCE(GROUP_CONCAT(DISTINCT g.type ORDER BY g.type SEPARATOR ','), '') AS genres
        {_BASE_FROM}
        WHERE {where_sql}
        GROUP BY mc.media_id, mc.title, mc.release_date, mc.average_rating, mc.poster_url
        ORDER BY {order_sql}
        LIMIT %s OFFSET %s
    """

    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(count_sql, params)
        total = (await cur.fetchone())["total"]

        await cur.execute(data_sql, params + [limit, offset])
        rows = await cur.fetchall()

    items = [
        MediaSummary(
            media_id=row["media_id"],
            title=row["title"],
            release_date=row["release_date"],
            average_rating=row["average_rating"],
            media_type=row["media_type"],
            genres=row["genres"].split(",") if row["genres"] else [],
            poster_url=row["poster_url"],
        )
        for row in rows
    ]

    return PaginatedMedia(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=math.ceil(total / limit) if total > 0 else 0,
    )


# ── GET /media/movies ──────────────────────────────────────────────────────

@router.get("/movies", response_model=PaginatedMedia)
async def list_movies(
    genre: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: aiomysql.Connection = Depends(get_db),
):
    return await list_media(type="movie", genre=genre, search=search,
                            sort="rating", page=page, limit=limit, db=db)


# ── GET /media/tv ──────────────────────────────────────────────────────────

@router.get("/tv", response_model=PaginatedMedia)
async def list_tv(
    genre: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: aiomysql.Connection = Depends(get_db),
):
    return await list_media(type="tv", genre=genre, search=search,
                            sort="rating", page=page, limit=limit, db=db)


# ── GET /media/anime ───────────────────────────────────────────────────────

@router.get("/anime", response_model=PaginatedMedia)
async def list_anime(
    genre: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: aiomysql.Connection = Depends(get_db),
):
    return await list_media(type="anime", genre=genre, search=search,
                            sort="rating", page=page, limit=limit, db=db)


@router.post("/admin/fetch-imdb")
async def admin_fetch_imdb(
    body: AdminFetchRequest,
    current_user: dict = Depends(get_current_user),
):
    _require_admin(current_user)

    api_key = _tmdb_api_key()
    if not api_key:
        raise HTTPException(status_code=500, detail="TMDB_API_KEY is not configured")

    imdb_id = _extract_imdb_id(body.imdb_link)
    url = (
        f"{TMDB_BASE_URL}/find/{imdb_id}?"
        + urlencode({"api_key": api_key, "external_source": "imdb_id", "language": "en-US"})
    )

    try:
        data = _fetch_json(url)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not fetch IMDb data: {exc}") from exc

    result = None
    media_type = body.media_type
    if media_type == "movie":
        result = (data.get("movie_results") or [None])[0]
    elif media_type in {"tv", "anime"}:
        result = (data.get("tv_results") or [None])[0]
    else:
        movie = (data.get("movie_results") or [None])[0]
        tv = (data.get("tv_results") or [None])[0]
        if movie:
            result = movie
            media_type = "movie"
        elif tv:
            result = tv
            media_type = "tv"

    if not result:
        raise HTTPException(status_code=404, detail="No matching movie or TV record found for this IMDb title")

    return {
        "title": result.get("title") or result.get("name") or "",
        "media_type": media_type or "movie",
        "release_date": result.get("release_date") or result.get("first_air_date"),
        "synopsis": result.get("overview") or "",
        "poster_url": _poster_url(result.get("poster_path")),
        "genres": [],
    }


@router.post("/admin", response_model=MediaDetail, status_code=201)
async def admin_create_media(
    body: AdminMediaCreate,
    current_user: dict = Depends(get_current_user),
    db: aiomysql.Connection = Depends(get_db),
):
    _require_admin(current_user)

    media_id = str(uuid.uuid4())
    genres = [genre.strip() for genre in body.genres if genre.strip()]

    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            INSERT INTO Media_Content (media_id, title, release_date, synopsis, poster_url)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (media_id, body.title, body.release_date, body.synopsis, body.poster_url),
        )

        if body.media_type == "movie":
            await cur.execute(
                "INSERT INTO Movie (media_id, runtime, box_office) VALUES (%s, %s, %s)",
                (media_id, body.runtime, body.box_office),
            )
        elif body.media_type == "tv":
            await cur.execute(
                "INSERT INTO TV_Series (media_id, total_seasons, status) VALUES (%s, %s, %s)",
                (media_id, body.total_seasons, body.tv_status),
            )
        else:
            await cur.execute(
                "INSERT INTO Anime (media_id, source_material, total_episodes) VALUES (%s, %s, %s)",
                (media_id, body.source_material, body.total_episodes),
            )

        for genre in genres:
            await cur.execute(
                "INSERT IGNORE INTO Genre (media_id, type) VALUES (%s, %s)",
                (media_id, genre),
            )

        await db.commit()

    return await get_media(media_id, db)


# ── GET /media/{media_id} ──────────────────────────────────────────────────

@router.get("/{media_id}", response_model=MediaDetail)
async def get_media(media_id: str, db: aiomysql.Connection = Depends(get_db)):
    sql = f"""
        SELECT
            mc.media_id, mc.title, mc.release_date, mc.synopsis, mc.average_rating, mc.poster_url,
            {_TYPE_EXPR} AS media_type,
            mo.runtime, mo.box_office,
            tv.total_seasons, tv.status AS tv_status,
            an.source_material, an.total_episodes
        {_BASE_FROM}
        WHERE mc.media_id = %s
        GROUP BY mc.media_id
    """

    async with db.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(sql, (media_id,))
        row = await cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Media not found")

        genres = await _fetch_genres(cur, media_id)
        tags = await _fetch_tags(cur, media_id) if row["media_type"] == "movie" else []

    return MediaDetail(
        media_id=row["media_id"],
        title=row["title"],
        release_date=row["release_date"],
        synopsis=row["synopsis"],
        average_rating=row["average_rating"],
        media_type=row["media_type"],
        genres=genres,
        poster_url=row["poster_url"],
        runtime=row["runtime"],
        box_office=row["box_office"],
        tags=tags,
        total_seasons=row["total_seasons"],
        tv_status=row["tv_status"],
        source_material=row["source_material"],
        total_episodes=row["total_episodes"],
    )
