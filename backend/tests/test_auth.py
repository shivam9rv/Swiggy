from tests.conftest import auth, login


def test_login_and_me(client):
    token = login(client, "customer@example.com")
    me = client.get("/api/v1/auth/me", headers=auth(token))
    assert me.status_code == 200
    assert "customer" in me.json()["roles"]


def test_otp_fallback(client):
    req = client.post("/api/v1/auth/otp/request", json={"phone": "9000000003"})
    assert req.status_code == 200
    body = req.json()
    assert body["fallback"] is True
    assert "LOCAL/DEV" in body["label"]
    verify = client.post("/api/v1/auth/otp/verify", json={"phone": "9000000003", "code": body["dev_otp"]})
    assert verify.status_code == 200
    assert verify.json()["access_token"]


def test_google_fallback(client):
    res = client.post("/api/v1/auth/google", json={"email": "guser@example.com", "full_name": "G User"})
    assert res.status_code == 200
    assert res.json()["fallback"] is True


def test_rbac_admin_only(client, customer_token):
    res = client.get("/api/v1/admin/overview", headers=auth(customer_token))
    assert res.status_code == 403
