"""FreeSlot FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api.v1 import admin, auth, complaints, payments, resident, worker, ws
from app.core.config import get_settings
from app.core.database import Base, get_engine, get_session_factory
from app.models import entities as _entities  # noqa: F401 — ensure Rating & all tables registered
from app.services.helpers import expire_stale_bookings
from app.websocket.manager import manager


def _normalize_legacy_booking_statuses() -> None:
    """Idempotently ensure new tables, columns, and normalized statuses exist without deleting data."""
    try:
        engine = get_engine()
        Base.metadata.create_all(bind=engine)
        dialect = engine.dialect.name
        with engine.begin() as conn:
            conn.execute(text("UPDATE bookings SET status = 'WAITING' WHERE status = 'PENDING'"))
            conn.execute(text("UPDATE bookings SET status = 'TIMEOUT' WHERE status = 'TIMED_OUT'"))
            conn.execute(text("UPDATE complaints SET status = 'SUBMITTED' WHERE status = 'OPEN'"))

            if dialect == "sqlite":
                b_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(bookings)"))}
                if "started_at" not in b_cols:
                    conn.execute(text("ALTER TABLE bookings ADD COLUMN started_at DATETIME"))
                if "scheduled_end_at" not in b_cols:
                    conn.execute(text("ALTER TABLE bookings ADD COLUMN scheduled_end_at DATETIME"))

                u_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(users)"))}
                if "preferred_language" not in u_cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN preferred_language VARCHAR(8) NOT NULL DEFAULT 'en'"))

                c_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(complaints)"))}
                complaint_alters = {
                    "assigned_admin_id": "INTEGER",
                    "complainant_id": "INTEGER",
                    "complainant_role": "VARCHAR(16)",
                    "reported_user_id": "INTEGER",
                    "booking_id": "INTEGER",
                    "category": "VARCHAR(80) NOT NULL DEFAULT 'Other'",
                    "title": "VARCHAR(160)",
                    "description": "TEXT",
                    "evidence_path": "VARCHAR(255)",
                    "admin_response": "TEXT",
                    "internal_admin_notes": "TEXT",
                    "resolution_reason": "TEXT",
                    "updated_at": "DATETIME",
                    "resolved_at": "DATETIME",
                }
                for col, col_type in complaint_alters.items():
                    if col not in c_cols:
                        conn.execute(text(f"ALTER TABLE complaints ADD COLUMN {col} {col_type}"))

            elif dialect == "mysql":
                b_cols = {
                    row[0]
                    for row in conn.execute(
                        text(
                            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'"
                        )
                    )
                }
                if "started_at" not in b_cols:
                    conn.execute(text("ALTER TABLE bookings ADD COLUMN started_at DATETIME NULL"))
                if "scheduled_end_at" not in b_cols:
                    conn.execute(text("ALTER TABLE bookings ADD COLUMN scheduled_end_at DATETIME NULL"))

                u_cols = {
                    row[0]
                    for row in conn.execute(
                        text(
                            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'"
                        )
                    )
                }
                if "preferred_language" not in u_cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN preferred_language VARCHAR(8) NOT NULL DEFAULT 'en'"))

                c_cols = {
                    row[0]
                    for row in conn.execute(
                        text(
                            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                            "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'complaints'"
                        )
                    )
                }
                mysql_alters = {
                    "assigned_admin_id": "INT NULL",
                    "complainant_id": "INT NULL",
                    "complainant_role": "VARCHAR(16) NULL",
                    "reported_user_id": "INT NULL",
                    "booking_id": "INT NULL",
                    "category": "VARCHAR(80) NOT NULL DEFAULT 'Other'",
                    "title": "VARCHAR(160) NULL",
                    "description": "TEXT NULL",
                    "evidence_path": "VARCHAR(255) NULL",
                    "admin_response": "TEXT NULL",
                    "internal_admin_notes": "TEXT NULL",
                    "resolution_reason": "TEXT NULL",
                    "updated_at": "DATETIME NULL",
                    "resolved_at": "DATETIME NULL",
                }
                for col, col_type in mysql_alters.items():
                    if col not in c_cols:
                        conn.execute(text(f"ALTER TABLE complaints ADD COLUMN {col} {col_type}"))

            conn.execute(
                text(
                    "UPDATE complaints SET complainant_id = reporter_id "
                    "WHERE complainant_id IS NULL"
                )
            )
            conn.execute(
                text(
                    "UPDATE complaints SET complainant_role = COALESCE("
                    "(SELECT role FROM users WHERE users.id = complaints.reporter_id), 'RESIDENT') "
                    "WHERE complainant_role IS NULL"
                )
            )
            conn.execute(
                text(
                    "UPDATE complaints SET assigned_admin_id = ("
                    "SELECT id FROM users WHERE users.society_id = complaints.society_id "
                    "AND users.role = 'ADMIN' AND users.is_active = 1 LIMIT 1"
                    ") WHERE assigned_admin_id IS NULL"
                )
            )
            conn.execute(text("UPDATE complaints SET title = subject WHERE title IS NULL"))
            conn.execute(text("UPDATE complaints SET description = detail WHERE description IS NULL"))
            conn.execute(text("UPDATE complaints SET updated_at = created_at WHERE updated_at IS NULL"))
            conn.execute(
                text(
                    "INSERT INTO complaint_status_history (complaint_id, changed_by_user_id, old_status, new_status, note, created_at) "
                    "SELECT c.id, c.reporter_id, NULL, c.status, 'Legacy complaint migrated.', c.created_at "
                    "FROM complaints c "
                    "WHERE NOT EXISTS (SELECT 1 FROM complaint_status_history h WHERE h.complaint_id = c.id)"
                )
            )
    except SQLAlchemyError:
        pass


async def _booking_timeout_sweeper() -> None:
    """Periodically flip expired WAITING bookings to TIMEOUT and notify both dashboards live."""
    while True:
        await asyncio.sleep(5)
        try:
            db = get_session_factory()()
            try:
                expired = expire_stale_bookings(db)
                notifications = [
                    (b.id, b.resident_id, b.worker_id, b.society_id, b.status.value) for b in expired
                ]
            finally:
                db.close()

            for b_id, res_id, wrk_id, soc_id, status_val in notifications:
                payload = {"id": b_id, "status": status_val, "waiting_remaining_seconds": 0}
                await manager.send_to_user(res_id, "booking.updated", payload)
                await manager.send_to_user(wrk_id, "booking.updated", payload)
                await manager.broadcast_to_society_role(soc_id, "ADMIN", "booking.updated", payload)
        except Exception:
            pass


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    _normalize_legacy_booking_statuses()
    sweeper = asyncio.create_task(_booking_timeout_sweeper())
    try:
        yield
    finally:
        sweeper.cancel()
        with suppress(asyncio.CancelledError):
            await sweeper


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        description="FreeSlot multi-society household helper availability and booking API.",
        version="1.0.0",
        lifespan=_lifespan,
    )

    @app.exception_handler(SQLAlchemyError)
    async def database_exception_handler(_request: Request, _exc: SQLAlchemyError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Database connection failed. Please try again later."},
        )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    prefix = settings.api_v1_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(resident.router, prefix=prefix)
    app.include_router(worker.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(complaints.router, prefix=prefix)
    app.include_router(payments.router, prefix=prefix)
    app.include_router(ws.router, prefix=prefix)

    @app.get(f"{prefix}/health", tags=["system"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": settings.app_name}

    return app


app = create_app()
