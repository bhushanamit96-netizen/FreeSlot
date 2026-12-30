"""Demonstration-only payment calculation service.

NOTE: Real payment gateway integrations (e.g., Razorpay/Stripe) are intentionally
kept separate from this simulator module for future development. No actual money
is ever collected, authorized, or transferred here.
"""

from __future__ import annotations

import secrets
from decimal import Decimal, ROUND_HALF_UP

from app.models.entities import Booking, User
from app.services.helpers import utcnow

PLATFORM_FEE_RATE = Decimal("0.05")
DEFAULT_HOURLY_RATE = Decimal("250.00")
CURRENCY = "INR"
GATEWAY_NAME = "DEMO_SIMULATOR"


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def compute_booking_payment_breakdown(booking: Booking, worker: User | None) -> dict[str, Decimal | str | bool]:
    """Compute authoritative service price, 5% platform fee, and resident total on the backend.

    Never accepts price or fee overrides from client requests.
    Example: hourly_rate=500, duration=60 min -> service=500.00, fee=25.00, total=525.00.
    """
    hourly = Decimal(str(worker.hourly_rate)) if (worker and worker.hourly_rate and worker.hourly_rate > 0) else DEFAULT_HOURLY_RATE
    minutes = Decimal(str(max(15, int(booking.duration_minutes or 60))))
    service_amount = _money(hourly * (minutes / Decimal("60")))
    platform_fee = _money(service_amount * PLATFORM_FEE_RATE)
    total_amount = _money(service_amount + platform_fee)
    return {
        "service_amount": service_amount,
        "platform_fee_rate": PLATFORM_FEE_RATE,
        "platform_fee": platform_fee,
        "total_amount": total_amount,
        "worker_earnings_amount": service_amount,
        "currency": CURRENCY,
        "is_demo": True,
        "payment_gateway": GATEWAY_NAME,
    }


def generate_demo_transaction_id() -> str:
    stamp = utcnow().strftime("%Y%m%d")
    token = secrets.token_hex(4).upper()
    return f"DEMO-FS-{stamp}-{token}"


class DemoPaymentGateway:
    """Simulated gateway adapter (clearly isolated from future real payment gateways)."""

    @staticmethod
    def simulate(outcome: str) -> tuple[bool, str | None]:
        if outcome == "SUCCESS":
            return True, None
        return False, "Simulated payment failure for demonstration."
