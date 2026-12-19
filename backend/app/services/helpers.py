import hashlib
import hmac
import secrets
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import AuditLog, PlatformSetting, Role, User, UserRole


def money(value: Decimal | int | float | str) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"))


def setting(db: Session, key: str, default: str) -> str:
    row = db.query(PlatformSetting).filter(PlatformSetting.key == key).first()
    return row.value if row else default


def setting_decimal(db: Session, key: str, default: str) -> Decimal:
    return money(setting(db, key, default))


def assign_role(db: Session, user: User, role_name: str) -> None:
    role = db.query(Role).filter(Role.name == role_name).first()
    if not role:
        raise ValueError(f"Role {role_name} missing")
    exists = db.query(UserRole).filter(UserRole.user_id == user.id, UserRole.role_id == role.id).first()
    if not exists:
        db.add(UserRole(user_id=user.id, role_id=role.id))


def audit(db: Session, actor_id: UUID | None, action: str, entity_type: str, entity_id: str | None = None, details: dict | None = None) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details,
        )
    )


def hash_otp(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def generate_otp() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hmac_sha256(secret: str, message: str) -> str:
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()
