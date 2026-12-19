from celery import Celery

from app.core.config import settings

celery_app = Celery("plateroute", broker=settings.celery_broker_url, backend=settings.celery_result_backend)
celery_app.conf.timezone = "Asia/Kolkata"
celery_app.conf.beat_schedule = {
    "mark-delayed-orders": {
        "task": "app.workers.tasks.mark_delayed_orders",
        "schedule": 60.0,
    }
}
celery_app.autodiscover_tasks(["app.workers"])
