import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg2://foodapp:foodapp@localhost:5432/foodapp_test")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("SEED_ON_STARTUP", "false")
os.environ.setdefault("LOCAL_DEV_FALLBACK", "true")

from app.core.config import get_settings

get_settings.cache_clear()

from app.db.session import get_db
from app.main import app
from app.models import Base
from app.seed import seed_if_empty

TEST_URL = os.environ["DATABASE_URL"]
engine = create_engine(TEST_URL, future=True)
TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


@pytest.fixture(scope="session", autouse=True)
def setup_db():
    with engine.connect() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
        conn.commit()
    Base.metadata.create_all(bind=engine)
    db = TestingSession()
    seed_if_empty(db)
    db.close()
    yield


@pytest.fixture
def db():
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    def override():
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def login(client: TestClient, email: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": "DemoPass123!"})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


@pytest.fixture
def customer_token(client):
    return login(client, "customer@example.com")


@pytest.fixture
def restaurant_token(client):
    return login(client, "restaurant@example.com")


@pytest.fixture
def partner_token(client):
    return login(client, "partner@example.com")


@pytest.fixture
def admin_token(client):
    return login(client, "admin@example.com")


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}
