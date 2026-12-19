from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Order, Payment, Refund
from app.services.helpers import hmac_sha256, money


LOCAL_DEV_SECRET = "local-dev-payment-secret"


def create_payment_intent(db: Session, order: Order) -> Payment:
    amount = money(order.total_amount)
    if order.payment_method == "cod":
        payment = Payment(
            order_id=order.id,
            user_id=order.customer_id,
            provider="cod",
            method="cod",
            amount=amount,
            status="cod_pending",
            provider_order_id=f"cod_{order.order_number}",
        )
        db.add(payment)
        db.flush()
        return payment

    if settings.razorpay_enabled:
        payload = {
            "amount": int(amount * 100),
            "currency": "INR",
            "receipt": order.order_number,
            "payment_capture": 1,
        }
        with httpx.Client(timeout=20) as client:
            resp = client.post(
                "https://api.razorpay.com/v1/orders",
                json=payload,
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
            )
        if resp.status_code >= 400:
            raise HTTPException(502, "Razorpay order creation failed")
        data = resp.json()
        payment = Payment(
            order_id=order.id,
            user_id=order.customer_id,
            provider="razorpay",
            method=order.payment_method,
            amount=amount,
            status="created",
            provider_order_id=data["id"],
            raw_payload=data,
        )
        db.add(payment)
        db.flush()
        return payment

    if not settings.local_dev_fallback:
        raise HTTPException(503, "Payment provider is not configured")

    local_order_id = f"local_order_{uuid4().hex[:16]}"
    payment = Payment(
        order_id=order.id,
        user_id=order.customer_id,
        provider="local_dev",
        method=order.payment_method,
        amount=amount,
        status="created",
        provider_order_id=local_order_id,
        raw_payload={"fallback": True, "label": "LOCAL/DEV payment fallback — not a real charge"},
    )
    db.add(payment)
    db.flush()
    return payment


def checkout_payload(payment: Payment) -> dict:
    if payment.provider == "razorpay":
        return {
            "provider": "razorpay",
            "key_id": settings.razorpay_key_id,
            "order_id": payment.provider_order_id,
            "amount": int(money(payment.amount) * 100),
            "currency": "INR",
            "fallback": False,
        }
    if payment.provider == "cod":
        return {"provider": "cod", "fallback": False, "order_id": payment.provider_order_id}
    return {
        "provider": "local_dev",
        "fallback": True,
        "label": "LOCAL/DEV payment fallback — Razorpay keys are not configured",
        "order_id": payment.provider_order_id,
        "amount": str(payment.amount),
        "currency": "INR",
    }


def verify_payment(
    db: Session,
    payment: Payment,
    provider_payment_id: str,
    signature: str,
) -> Payment:
    if payment.status == "paid":
        return payment
    if payment.provider == "cod":
        raise HTTPException(400, "COD payments are confirmed on delivery")

    if payment.provider == "razorpay":
        expected = hmac_sha256(settings.razorpay_key_secret, f"{payment.provider_order_id}|{provider_payment_id}")
        if expected != signature:
            payment.status = "failed"
            payment.failure_reason = "Invalid Razorpay signature"
            db.flush()
            raise HTTPException(400, "Payment signature verification failed")
        with httpx.Client(timeout=20) as client:
            resp = client.get(
                f"https://api.razorpay.com/v1/payments/{provider_payment_id}",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
            )
        if resp.status_code >= 400:
            raise HTTPException(502, "Unable to fetch Razorpay payment status")
        data = resp.json()
        if data.get("status") not in {"captured", "authorized"}:
            payment.status = "failed"
            payment.failure_reason = f"Razorpay status {data.get('status')}"
            db.flush()
            raise HTTPException(400, "Payment was not captured")
        if int(data.get("amount", 0)) != int(money(payment.amount) * 100):
            raise HTTPException(400, "Payment amount mismatch")
        payment.raw_payload = data
    elif payment.provider == "local_dev":
        expected = hmac_sha256(LOCAL_DEV_SECRET, f"{payment.provider_order_id}|{provider_payment_id}")
        if expected != signature:
            payment.status = "failed"
            payment.failure_reason = "Invalid local/dev signature"
            db.flush()
            raise HTTPException(400, "Payment signature verification failed")
    else:
        raise HTTPException(400, "Unknown payment provider")

    payment.provider_payment_id = provider_payment_id
    payment.provider_signature = signature
    payment.status = "paid"
    payment.verified_at = datetime.now(timezone.utc)
    db.flush()
    return payment


def local_dev_complete(payment: Payment) -> dict:
    """Server-side helper used by the labeled local checkout page. Never called from a trust-the-client path without verify."""
    payment_id = f"local_pay_{uuid4().hex[:16]}"
    signature = hmac_sha256(LOCAL_DEV_SECRET, f"{payment.provider_order_id}|{payment_id}")
    return {"provider_payment_id": payment_id, "signature": signature}


def refund_payment(db: Session, payment: Payment, amount: Decimal, reason: str) -> Refund:
    refund = Refund(payment_id=payment.id, order_id=payment.order_id, amount=money(amount), reason=reason, status="pending")
    db.add(refund)
    db.flush()
    if payment.provider == "razorpay" and payment.provider_payment_id and settings.razorpay_enabled:
        with httpx.Client(timeout=20) as client:
            resp = client.post(
                f"https://api.razorpay.com/v1/payments/{payment.provider_payment_id}/refund",
                json={"amount": int(money(amount) * 100)},
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
            )
        if resp.status_code >= 400:
            refund.status = "failed"
            db.flush()
            raise HTTPException(502, "Razorpay refund failed")
        refund.provider_refund_id = resp.json().get("id")
        refund.status = "processed"
        refund.processed_at = datetime.now(timezone.utc)
    else:
        refund.provider_refund_id = f"local_rfnd_{uuid4().hex[:12]}"
        refund.status = "processed"
        refund.processed_at = datetime.now(timezone.utc)
        refund.reason = (reason or "") + " [LOCAL/DEV refund fallback]"
    payment.status = "refunded"
    db.flush()
    return refund
