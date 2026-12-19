from datetime import datetime, timezone

from app.db.session import SessionLocal
from app.models import Order
from app.services.notify import notify_user, send_email
from app.workers.celery_app import celery_app


@celery_app.task(name="app.workers.tasks.send_email_task")
def send_email_task(to_email: str, subject: str, body: str) -> dict:
    return send_email(to_email, subject, body)


@celery_app.task(name="app.workers.tasks.mark_delayed_orders")
def mark_delayed_orders() -> int:
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        open_statuses = [
            "restaurant_notified",
            "accepted",
            "preparing",
            "ready_for_pickup",
            "partner_assigned",
            "partner_at_restaurant",
            "picked_up",
            "out_for_delivery",
        ]
        orders = (
            db.query(Order)
            .filter(Order.status.in_(open_statuses), Order.delayed.is_(False), Order.estimated_delivery_at.is_not(None))
            .all()
        )
        count = 0
        for order in orders:
            if order.estimated_delivery_at and order.estimated_delivery_at < now:
                order.delayed = True
                notify_user(db, order.customer_id, "Order delayed", f"Order {order.order_number} is running late")
                count += 1
        db.commit()
        return count
    finally:
        db.close()
