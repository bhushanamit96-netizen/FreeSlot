"""Pydantic v2 request and response schemas with strict role protection."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer

from app.models.entities import ApprovalStatus, BookingStatus, ComplaintStatus, UserRole


class StrictModel(BaseModel):
    """Reject unexpected fields so callers cannot inject role/approval_status."""

    model_config = ConfigDict(extra="forbid")


class RegisterRequest(StrictModel):
    """Public registration allows ONLY RESIDENT or WORKER — never ADMIN."""

    role: Literal["RESIDENT", "WORKER"]
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=10, max_length=24)
    password: str = Field(min_length=8, max_length=128)
    society_code: str = Field(min_length=2, max_length=40)

    tower: str | None = Field(default=None, max_length=40)
    flat_number: str | None = Field(default=None, max_length=40)

    primary_service: str | None = Field(default=None, max_length=80)
    hourly_rate: int | None = Field(default=None, ge=50, le=5000)


class LoginRequest(StrictModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone: str
    role: UserRole
    approval_status: ApprovalStatus
    society_id: int
    society_code: str
    society_name: str
    tower: str | None = None
    flat_number: str | None = None
    bio: str | None = None
    hourly_rate: int | None = None
    services: list[str] = Field(default_factory=list)
    is_available: bool = False
    available_until: datetime | None = None
    preferred_language: str = "en"


class LanguagePreferenceRequest(StrictModel):
    language: Literal["en", "hi", "te"]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    redirect_to: str
    user: UserSummary


class ApprovalUpdateRequest(StrictModel):
    """Updates ONLY approval_status; role is strictly absent and immutable."""

    approval_status: Literal["APPROVED", "REJECTED"]


class WorkerAvailabilityRequest(StrictModel):
    is_available: bool
    duration_minutes: int | None = Field(default=60, ge=15, le=480)


class WorkerProfileUpdateRequest(StrictModel):
    services: list[str] = Field(min_length=1, max_length=12)
    hourly_rate: int = Field(ge=50, le=5000)
    phone: str = Field(min_length=10, max_length=24)
    bio: str | None = Field(default=None, max_length=500)


class BookingCreateRequest(StrictModel):
    worker_id: int
    service_name: str = Field(min_length=2, max_length=80)
    duration_minutes: int = Field(default=60, ge=15, le=480)
    notes: str | None = Field(default=None, max_length=500)


class BookingDecisionRequest(StrictModel):
    status: Literal["ACCEPTED", "REJECTED"]


class CategoryCreateRequest(StrictModel):
    name: str = Field(min_length=2, max_length=80)


class WorkerPublicCard(BaseModel):
    id: int
    full_name: str
    services: list[str]
    hourly_rate: int | None
    bio: str | None
    effective_status: str
    is_available: bool
    is_booked: bool
    available_until: datetime | None
    remaining_seconds: int
    booking_ends_at: datetime | None = None
    booking_remaining_seconds: int = 0
    average_rating: float | None = None
    review_count: int = 0
    approval_status: ApprovalStatus


class RatingCreateRequest(StrictModel):
    stars: int = Field(ge=1, le=5)
    review: str | None = Field(default=None, max_length=500)


class RatingOut(BaseModel):
    id: int
    booking_id: int
    worker_id: int
    resident_id: int
    stars: int
    review: str | None = None
    created_at: datetime
    worker_average_rating: float | None = None
    worker_review_count: int = 0


class BookingOut(BaseModel):
    id: int
    service_name: str
    duration_minutes: int
    notes: str | None
    status: BookingStatus
    resident_id: int
    resident_name: str
    resident_flat: str
    worker_id: int
    worker_name: str
    worker_phone: str | None = None
    resident_phone: str | None = None
    created_at: datetime
    expires_at: datetime | None = None
    started_at: datetime | None = None
    scheduled_end_at: datetime | None = None
    server_time: datetime | None = None
    waiting_remaining_seconds: int = 0
    has_rating: bool = False
    rating_stars: int | None = None
    rating_review: str | None = None
    has_paid: bool = False
    payment_status: str | None = None
    payment_transaction_id: str | None = None
    service_amount: float | None = None
    platform_fee: float | None = None
    total_amount: float | None = None

    @field_serializer("created_at", "expires_at", "started_at", "scheduled_end_at", "server_time")
    def _serialize_utc(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        aware = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        return aware.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class CategoryOut(BaseModel):
    id: int
    name: str
    is_active: bool


class ComplaintOut(BaseModel):
    id: int
    reporter_name: str
    reporter_flat: str
    subject: str
    detail: str
    status: ComplaintStatus
    created_at: datetime


class ActivityLogOut(BaseModel):
    id: int
    action: str
    summary: str
    actor_user_id: int | None
    created_at: datetime
