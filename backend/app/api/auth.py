import secrets
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, user_roles
from app.api.serializers import user_out
from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models import CustomerProfile, OtpChallenge, PasswordResetToken, User, UserRole, Wishlist
from app.services.helpers import assign_role, generate_otp, hash_otp, utcnow
from app.services.notify import send_email, send_sms

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterIn(BaseModel):
    full_name: str
    email: str
    phone: str | None = None
    password: str = Field(min_length=8)
    role: str = "customer"


class LoginIn(BaseModel):
    email: str
    password: str


class OtpRequestIn(BaseModel):
    phone: str


class OtpVerifyIn(BaseModel):
    phone: str
    code: str
    full_name: str | None = None


class GoogleIn(BaseModel):
    id_token: str | None = None
    email: str | None = None
    full_name: str | None = None


class ForgotIn(BaseModel):
    email: str


class ResetIn(BaseModel):
    token: str
    password: str = Field(min_length=8)


class RefreshIn(BaseModel):
    refresh_token: str


def tokens_for(user: User) -> dict:
    roles = user_roles(user)
    return {
        "access_token": create_access_token(user.id, roles),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
        "user": user_out(user),
    }


def ensure_customer(db: Session, user: User) -> None:
    assign_role(db, user, "customer")
    if not user.customer_profile:
        db.add(CustomerProfile(user_id=user.id, referral_code=secrets.token_hex(4).upper()))
    if not db.query(Wishlist).filter(Wishlist.user_id == user.id).first():
        db.add(Wishlist(user_id=user.id))


@router.post("/register")
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    if payload.role not in {"customer", "restaurant", "delivery_partner"}:
        raise HTTPException(400, "Invalid role")
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(400, "Email already registered")
    if payload.phone and db.query(User).filter(User.phone == payload.phone).first():
        raise HTTPException(400, "Phone already registered")
    user = User(
        email=payload.email.lower(),
        phone=payload.phone,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        email_verified=False,
    )
    db.add(user)
    db.flush()
    if payload.role == "customer":
        ensure_customer(db, user)
    else:
        assign_role(db, user, payload.role)
        if payload.role == "customer":
            ensure_customer(db, user)
    db.commit()
    db.refresh(user)
    user = db.query(User).options(joinedload(User.roles).joinedload(UserRole.role)).filter(User.id == user.id).one()
    send_email(user.email, "Welcome to PlateRoute", "Your account is ready.")
    return tokens_for(user)


@router.post("/login")
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.roles).joinedload(UserRole.role), joinedload(User.customer_profile))
        .filter(User.email == payload.email.lower(), User.deleted_at.is_(None))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Invalid credentials")
    if user.is_suspended or not user.is_active:
        raise HTTPException(403, "Account suspended")
    user.last_login_at = utcnow()
    db.commit()
    return tokens_for(user)


@router.post("/otp/request")
def request_otp(payload: OtpRequestIn, db: Session = Depends(get_db)):
    code = generate_otp()
    challenge = OtpChallenge(
        phone=payload.phone,
        code_hash=hash_otp(code),
        expires_at=utcnow() + timedelta(minutes=10),
    )
    db.add(challenge)
    db.commit()
    sms = send_sms(payload.phone, f"Your PlateRoute OTP is {code}")
    response = {"sent": True, "expires_in": 600, "fallback": sms.get("fallback", False)}
    if sms.get("fallback") and settings.local_dev_fallback:
        response["dev_otp"] = code
        response["label"] = "LOCAL/DEV OTP fallback — SMS provider keys are not configured"
    return response


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyIn, db: Session = Depends(get_db)):
    challenge = (
        db.query(OtpChallenge)
        .filter(OtpChallenge.phone == payload.phone, OtpChallenge.consumed_at.is_(None))
        .order_by(OtpChallenge.created_at.desc())
        .first()
    )
    if not challenge or challenge.expires_at < utcnow():
        raise HTTPException(400, "OTP expired or missing")
    challenge.attempts += 1
    if challenge.attempts > 5 or challenge.code_hash != hash_otp(payload.code):
        db.commit()
        raise HTTPException(400, "Invalid OTP")
    challenge.consumed_at = utcnow()
    user = (
        db.query(User)
        .options(joinedload(User.roles).joinedload(UserRole.role), joinedload(User.customer_profile))
        .filter(User.phone == payload.phone, User.deleted_at.is_(None))
        .first()
    )
    if not user:
        user = User(phone=payload.phone, full_name=payload.full_name or "Customer", phone_verified=True)
        db.add(user)
        db.flush()
        ensure_customer(db, user)
    else:
        user.phone_verified = True
    user.last_login_at = utcnow()
    db.commit()
    user = db.query(User).options(joinedload(User.roles).joinedload(UserRole.role)).filter(User.id == user.id).one()
    return tokens_for(user)


@router.post("/google")
def google_login(payload: GoogleIn, db: Session = Depends(get_db)):
    email = None
    name = None
    sub = None
    fallback = False
    if settings.google_login_enabled:
        if not payload.id_token:
            raise HTTPException(400, "Google ID token required")
        info = id_token.verify_oauth2_token(payload.id_token, google_requests.Request(), settings.google_client_id)
        email = info.get("email")
        name = info.get("name")
        sub = info.get("sub")
    else:
        if not settings.local_dev_fallback:
            raise HTTPException(503, "Google login is not configured")
        if not payload.email:
            raise HTTPException(400, "LOCAL/DEV Google fallback requires an email")
        email = payload.email.lower()
        name = payload.full_name or email.split("@")[0]
        sub = f"local-dev-{email}"
        fallback = True
    user = (
        db.query(User)
        .options(joinedload(User.roles).joinedload(UserRole.role), joinedload(User.customer_profile))
        .filter((User.google_sub == sub) | (User.email == email))
        .first()
    )
    if not user:
        user = User(email=email, full_name=name or "Google User", google_sub=sub, email_verified=True)
        db.add(user)
        db.flush()
        ensure_customer(db, user)
    else:
        user.google_sub = sub
        user.email_verified = True
    db.commit()
    user = db.query(User).options(joinedload(User.roles).joinedload(UserRole.role)).filter(User.id == user.id).one()
    data = tokens_for(user)
    data["fallback"] = fallback
    if fallback:
        data["label"] = "LOCAL/DEV Google login fallback — GOOGLE_CLIENT_ID is not configured"
    return data


@router.post("/forgot-password")
def forgot_password(payload: ForgotIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    response = {"sent": True}
    if not user:
        return response
    raw = secrets.token_urlsafe(24)
    db.add(PasswordResetToken(user_id=user.id, token_hash=hash_otp(raw), expires_at=utcnow() + timedelta(hours=1)))
    db.commit()
    result = send_email(user.email, "Reset your PlateRoute password", f"Reset token: {raw}")
    if result.get("fallback") and settings.local_dev_fallback:
        response["dev_reset_token"] = raw
        response["label"] = "LOCAL/DEV SMTP fallback — reset token returned because SMTP is not configured"
    return response


@router.post("/reset-password")
def reset_password(payload: ResetIn, db: Session = Depends(get_db)):
    row = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == hash_otp(payload.token), PasswordResetToken.consumed_at.is_(None))
        .first()
    )
    if not row or row.expires_at < utcnow():
        raise HTTPException(400, "Invalid or expired token")
    user = db.get(User, row.user_id)
    user.password_hash = hash_password(payload.password)
    row.consumed_at = utcnow()
    db.commit()
    return {"reset": True}


@router.post("/refresh")
def refresh(payload: RefreshIn, db: Session = Depends(get_db)):
    try:
        data = decode_token(payload.refresh_token)
    except ValueError:
        raise HTTPException(401, "Invalid refresh token")
    if data.get("type") != "refresh":
        raise HTTPException(401, "Invalid token type")
    user = db.query(User).options(joinedload(User.roles).joinedload(UserRole.role)).filter(User.id == UUID(data["sub"])).first()
    if not user:
        raise HTTPException(401, "User not found")
    return tokens_for(user)


@router.post("/logout")
def logout(user: User = Depends(get_current_user)):
    return {"logged_out": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_out(user)
