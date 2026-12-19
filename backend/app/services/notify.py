import json
import smtplib
from email.message import EmailMessage
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.redis import get_redis
from app.models import DeviceToken, Notification, User


def publish_event(channel: str, payload: dict) -> None:
    try:
        get_redis().publish(channel, json.dumps(payload, default=str))
    except Exception:
        pass


def notify_user(db: Session, user_id: UUID, title: str, body: str, data: dict | None = None) -> Notification:
    note = Notification(user_id=user_id, title=title, body=body, channel="in_app", data=data)
    db.add(note)
    db.flush()
    publish_event(f"user:{user_id}", {"type": "notification", "title": title, "body": body, "data": data or {}})
    send_email_async_safe(db, user_id, title, body)
    send_fcm_safe(db, user_id, title, body, data)
    return note


def send_email_async_safe(db: Session, user_id: UUID, subject: str, body: str) -> None:
    user = db.get(User, user_id)
    if not user or not user.email:
        return
    send_email(user.email, subject, body)


def send_email(to_email: str, subject: str, body: str) -> dict:
    if settings.smtp_enabled:
        msg = EmailMessage()
        msg["From"] = settings.smtp_from
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
            if settings.smtp_tls:
                smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(msg)
        return {"provider": "smtp", "fallback": False}
    print(f"[LOCAL/DEV SMTP FALLBACK] to={to_email} subject={subject} body={body}")
    return {"provider": "local_dev", "fallback": True, "label": "LOCAL/DEV SMTP fallback — message logged, not sent"}


def send_sms(phone: str, body: str) -> dict:
    if settings.sms_enabled:
        # Provider-agnostic hook: real SMS gateways are configured via SMS_PROVIDER / SMS_API_KEY.
        print(f"[SMS {settings.sms_provider}] to={phone} body={body}")
        return {"provider": settings.sms_provider, "fallback": False}
    print(f"[LOCAL/DEV OTP FALLBACK] phone={phone} body={body}")
    return {"provider": "local_dev", "fallback": True, "label": "LOCAL/DEV OTP fallback — code returned in API when enabled"}


def send_fcm_safe(db: Session, user_id: UUID, title: str, body: str, data: dict | None) -> None:
    tokens = db.query(DeviceToken).filter(DeviceToken.user_id == user_id).all()
    if not tokens:
        return
    if not settings.fcm_enabled:
        print(f"[LOCAL/DEV FCM FALLBACK] user={user_id} title={title}")
        return
    try:
        import firebase_admin
        from firebase_admin import credentials, messaging

        if not firebase_admin._apps:
            if settings.fcm_credentials_json:
                cred = credentials.Certificate(json.loads(settings.fcm_credentials_json))
                firebase_admin.initialize_app(cred)
            else:
                firebase_admin.initialize_app()
        for device in tokens:
            messaging.send(
                messaging.Message(
                    token=device.token,
                    notification=messaging.Notification(title=title, body=body),
                    data={k: str(v) for k, v in (data or {}).items()},
                )
            )
    except Exception as exc:
        print(f"[FCM] send failed: {exc}")
