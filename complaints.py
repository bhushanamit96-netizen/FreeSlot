"""Pydantic v2 schemas for FreeSlot's two-way complaint & dispute management system."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.entities import ComplaintStatus

RESIDENT_COMPLAINT_CATEGORIES = (
    "Poor Work Quality",
    "Incomplete Work",
    "Unprofessional Behaviour",
    "Worker Did Not Arrive",
    "Miscommunication",
    "Other",
)

WORKER_COMPLAINT_CATEGORIES = (
    "Payment Dispute",
    "Unprofessional Behaviour",
    "False Booking",
    "Misconduct",
    "Miscommunication",
    "Other",
)


class ComplaintStatusHistoryOut(BaseModel):
    id: int
    old_status: str | None = None
    new_status: str
    note: str | None = None
    created_at: datetime


class ComplaintBookingSummary(BaseModel):
    id: int
    service_name: str
    duration_minutes: int
    status: str
    created_at: datetime


class ComplaintPublicOut(BaseModel):
    """Complainant-safe schema — strictly NEVER includes internal_admin_notes."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    society_id: int
    assigned_admin_id: int | None = None
    assigned_admin_name: str = ""
    complainant_id: int
    complainant_name: str
    complainant_role: str
    complainant_flat: str = ""
    reported_user_id: int | None = None
    reported_user_name: str = ""
    reported_user_role: str = ""
    booking_id: int | None = None
    booking: ComplaintBookingSummary | None = None
    category: str
    title: str
    description: str
    has_evidence: bool = False
    status: ComplaintStatus
    admin_response: str | None = None
    resolution_reason: str | None = None
    created_at: datetime
    updated_at: datetime | None = None
    resolved_at: datetime | None = None
    status_history: list[ComplaintStatusHistoryOut] = Field(default_factory=list)


class ComplaintAdminOut(ComplaintPublicOut):
    """Admin-only schema — extends public view with confidential internal_admin_notes."""

    internal_admin_notes: str | None = None


class ComplaintAdminUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal[
        "SUBMITTED",
        "UNDER_REVIEW",
        "WAITING_FOR_RESPONSE",
        "RESOLVED",
        "REJECTED",
    ] | None = None
    admin_response: str | None = Field(default=None, max_length=2000)
    internal_admin_notes: str | None = Field(default=None, max_length=2000)
    resolution_reason: str | None = Field(default=None, max_length=1000)
