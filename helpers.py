"""Shared domain helpers and the single authoritative worker availability engine."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, update
from sqlalchemy.orm import Session

from app.models.entities import ActivityLog, Booking, BookingStatus, Rating, Society, User
from app.schemas.auth import UserSummary


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def parse_services(csv_value: str | None) -> list[str]:
    if not csv_value:
        return []
    return [part.strip() for part in csv_value.split(",") if part.strip()]


def remaining_seconds_for_worker(worker: User, now: datetime | None = None) -> int:
    """Manual availability window remaining seconds (ignores active bookings)."""
    if not worker.is_available or worker.available_until is None:
        return 0
    current = now or utcnow()
    until = ensure_aware(worker.available_until)
    delta = int((until - current).total_seconds())
    return max(0, delta)


def waiting_remaining_seconds_for_booking(booking: Booking, now: datetime | None = None) -> int:
    """Authoritative remaining seconds for a WAITING booking request using server UTC time."""
    if booking.status != BookingStatus.WAITING or booking.expires_at is None:
        return 0
    current = now or utcnow()
    exp = ensure_aware(booking.expires_at)
    if exp is None:
        return 0
    delta = (exp - current).total_seconds()
    return max(0, int(round(delta)) if delta > 299 else int(delta))


def booking_window_bounds(booking: Booking) -> tuple[datetime, datetime]:
    """Return timezone-aware (start, end) for an ACCEPTED booking (supports legacy rows)."""
    start = ensure_aware(booking.started_at) or ensure_aware(booking.updated_at) or ensure_aware(booking.created_at) or utcnow()
    end = ensure_aware(booking.scheduled_end_at) or (start + timedelta(minutes=booking.duration_minutes or 60))
    return start, end


def get_active_accepted_booking(db: Session, worker: User, now: datetime | None = None) -> Booking | None:
    """Return the worker's currently active ACCEPTED booking (end time in the future), if any."""
    current = now or utcnow()
    accepted = (
        db.query(Booking)
        .filter(
            Booking.society_id == worker.society_id,
            Booking.worker_id == worker.id,
            Booking.status == BookingStatus.ACCEPTED,
        )
        .order_by(Booking.scheduled_end_at.desc(), Booking.id.desc())
        .all()
    )
    for b in accepted:
        _start, end = booking_window_bounds(b)
        if end > current:
            return b
    return None


def compute_worker_effective_availability(db: Session, worker: User, now: datetime | None = None) -> dict:
    """Single authoritative calculation of a worker's effective availability.

    Status rules:
    - BOOKED: Worker has an active ACCEPTED booking whose window has not ended.
    - AVAILABLE: No active booking AND manual availability is enabled and unexpired.
    - NOT_AVAILABLE: No active booking AND manual availability is disabled or expired.
    """
    current = now or utcnow()
    manual_rem = remaining_seconds_for_worker(worker, current)
    manual_active = manual_rem > 0
    active_booking = get_active_accepted_booking(db, worker, current)

    if active_booking is not None:
        b_start, b_end = booking_window_bounds(active_booking)
        b_rem = max(0, int((b_end - current).total_seconds()))
        return {
            "worker_id": worker.id,
            "effective_status": "BOOKED",
            "is_available": False,
            "is_booked": True,
            "manual_is_available": manual_active,
            "remaining_seconds": manual_rem,
            "available_until": ensure_aware(worker.available_until).isoformat() if (manual_active and worker.available_until) else None,
            "active_booking_id": active_booking.id,
            "booking_started_at": b_start.isoformat(),
            "booking_ends_at": b_end.isoformat(),
            "booking_remaining_seconds": b_rem,
        }

    effective_status = "AVAILABLE" if manual_active else "NOT_AVAILABLE"
    return {
        "worker_id": worker.id,
        "effective_status": effective_status,
        "is_available": manual_active,
        "is_booked": False,
        "manual_is_available": manual_active,
        "remaining_seconds": manual_rem,
        "available_until": ensure_aware(worker.available_until).isoformat() if (manual_active and worker.available_until) else None,
        "active_booking_id": None,
        "booking_started_at": None,
        "booking_ends_at": None,
        "booking_remaining_seconds": 0,
    }


def expire_stale_availability(db: Session, society_id: int | None = None) -> None:
    """Automatically mark manual availability off once available_until has passed."""
    now = utcnow()
    query = db.query(User).filter(User.is_available.is_(True), User.available_until.is_not(None))
    if society_id is not None:
        query = query.filter(User.society_id == society_id)

    changed = False
    for worker in query.all():
        until = ensure_aware(worker.available_until)
        if until is not None and until <= now:
            worker.is_available = False
            worker.available_until = None
            changed = True
    if changed:
        db.commit()


def expire_stale_bookings(db: Session, society_id: int | None = None) -> list[Booking]:
    """Conditionally transition expired WAITING bookings to TIMEOUT atomically."""
    now = utcnow()
    query = db.query(Booking).filter(
        Booking.status == BookingStatus.WAITING,
        Booking.expires_at.is_not(None),
    )
    if society_id is not None:
        query = query.filter(Booking.society_id == society_id)

    expired: list[Booking] = []
    for booking in query.all():
        exp = ensure_aware(booking.expires_at)
        if exp is None or exp > now:
            continue
        res = db.execute(
            update(Booking)
            .where(Booking.id == booking.id, Booking.status == BookingStatus.WAITING)
            .values(status=BookingStatus.TIMEOUT, updated_at=now)
        )
        if res.rowcount == 1:
            booking.status = BookingStatus.TIMEOUT
            booking.updated_at = now
            log_activity(
                db,
                society_id=booking.society_id,
                actor_user_id=None,
                action="BOOKING_TIMEOUT",
                summary=f"Booking #{booking.id} moved to TIMEOUT after unanswered window.",
            )
            expired.append(booking)
    if expired:
        db.commit()
    return expired


def build_user_summary(user: User, society: Society) -> UserSummary:
    return UserSummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        approval_status=user.approval_status,
        society_id=society.id,
        society_code=society.code,
        society_name=society.name,
        tower=user.tower,
        flat_number=user.flat_number,
        bio=user.bio,
        hourly_rate=user.hourly_rate,
        services=parse_services(user.services_csv),
        is_available=user.is_available,
        available_until=user.available_until,
        preferred_language=(getattr(user, "preferred_language", None) or "en"),
    )


def get_worker_rating_stats(db: Session, worker_id: int) -> dict:
    """Authoritative average rating & total review count computed from ratings table."""
    avg_val, count_val = (
        db.query(func.avg(Rating.stars), func.count(Rating.id))
        .filter(Rating.worker_id == worker_id)
        .one()
    )
    count = int(count_val or 0)
    return {
        "average_rating": round(float(avg_val), 1) if (avg_val is not None and count > 0) else None,
        "review_count": count,
    }


def log_activity(db: Session, *, society_id: int, actor_user_id: int | None, action: str, summary: str) -> None:
    db.add(
        ActivityLog(
            society_id=society_id,
            actor_user_id=actor_user_id,
            action=action,
            summary=summary[:255],
        )
    )
