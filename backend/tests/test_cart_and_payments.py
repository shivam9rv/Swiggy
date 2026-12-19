from tests.conftest import auth


def _first_item(client, restaurant_index=0):
    restaurants = client.get("/api/v1/restaurants").json()
    detail = client.get(f"/api/v1/restaurants/{restaurants[restaurant_index]['id']}").json()
    return restaurants[restaurant_index], detail["menu"][0]


def test_one_restaurant_cart(client, customer_token):
    r1, item1 = _first_item(client, 0)
    r2, item2 = _first_item(client, 1)
    add1 = client.post("/api/v1/cart/items", headers=auth(customer_token), json={"food_item_id": item1["id"], "quantity": 1})
    assert add1.status_code == 200
    add2 = client.post("/api/v1/cart/items", headers=auth(customer_token), json={"food_item_id": item2["id"], "quantity": 1})
    assert add2.status_code == 409
    replace = client.post(
        "/api/v1/cart/items",
        headers=auth(customer_token),
        json={"food_item_id": item2["id"], "quantity": 1, "replace_cart": True},
    )
    assert replace.status_code == 200
    assert replace.json()["restaurant_id"] == r2["id"]
    assert r1["id"] != r2["id"]


def test_frontend_success_is_not_trusted(client, customer_token):
    _, item = _first_item(client, 0)
    client.post("/api/v1/cart/items", headers=auth(customer_token), json={"food_item_id": item["id"], "quantity": 2, "replace_cart": True})
    addresses = client.get("/api/v1/addresses", headers=auth(customer_token)).json()
    checkout = client.post(
        "/api/v1/checkout",
        headers=auth(customer_token),
        json={"address_id": addresses[0]["id"], "payment_method": "upi"},
    )
    assert checkout.status_code == 200, checkout.text
    payment_id = checkout.json()["payment_id"]
    order_id = checkout.json()["order"]["id"]
    fake = client.post(
        "/api/v1/payments/verify",
        headers=auth(customer_token),
        json={
            "payment_id": payment_id,
            "provider_payment_id": "pay_fake",
            "signature": "not-a-real-signature",
            "frontend_success": True,
        },
    )
    assert fake.status_code == 400
    order = client.get(f"/api/v1/orders/{order_id}", headers=auth(customer_token)).json()
    assert order["payment_status"] != "paid"
    assert order["status"] == "payment_failed"


def test_local_payment_verified_on_server(client, customer_token):
    _, item = _first_item(client, 0)
    client.post("/api/v1/cart/items", headers=auth(customer_token), json={"food_item_id": item["id"], "quantity": 2, "replace_cart": True})
    addresses = client.get("/api/v1/addresses", headers=auth(customer_token)).json()
    checkout = client.post(
        "/api/v1/checkout",
        headers=auth(customer_token),
        json={"address_id": addresses[0]["id"], "payment_method": "card"},
    )
    assert checkout.status_code == 200, checkout.text
    assert checkout.json()["payment"]["fallback"] is True
    verified = client.post(f"/api/v1/payments/{checkout.json()['payment_id']}/local-complete", headers=auth(customer_token))
    assert verified.status_code == 200, verified.text
    assert verified.json()["order"]["payment_status"] == "paid"
    assert verified.json()["order"]["status"] == "restaurant_notified"
