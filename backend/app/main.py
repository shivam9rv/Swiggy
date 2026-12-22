import os
import threading
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import admin, auth, catalog, customer, delivery, restaurant, ws
from app.core.config import settings
from app.db.session import engine
from app.models import Base
from app.seed import seed_if_empty

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = settings.api_prefix
app.include_router(catalog.router, prefix=prefix)
app.include_router(auth.router, prefix=prefix)
app.include_router(customer.router, prefix=prefix)
app.include_router(restaurant.router, prefix=prefix)
app.include_router(delivery.router, prefix=prefix)
app.include_router(admin.router, prefix=prefix)
app.include_router(ws.router)

os.makedirs(settings.upload_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.upload_dir), name="uploads")


def _run_inline_jobs() -> None:
    from app.workers.tasks import mark_delayed_orders

    while True:
        try:
            mark_delayed_orders()
        except Exception as exc:
            print(f"[inline jobs] delayed-order check failed: {exc}")
        time.sleep(60)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    if settings.seed_on_startup:
        seed_if_empty()
    if settings.inline_jobs:
        threading.Thread(target=_run_inline_jobs, name="inline-jobs", daemon=True).start()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {"name": settings.app_name, "docs": "/docs"}
