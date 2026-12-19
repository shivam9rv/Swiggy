from tests.conftest import auth


def test_cod_order_through_delivery(client, customer_token, restaurant_token, partner_token):
    restaurants = client.get("/api/v1/restaurants").json()
    saffron = next(r for r in restaurants if r["name"] == "Saffron Kitchen")
    detail = client.get(f"/api/v1/restaurants/{saffron['id']}").json()
    item = detail["menu"][0]
    client.post(
        "/api/v1/cart/items",
        headers=auth(customer_token),
        json={"food_item_id": item["id"], "quantity": 2, "replace_cart": True},
    )
    client.post("/api/v1/cart/coupon", headers=auth(customer_token), json={"code": "WELCOME50"})
    addresses = client.get("/api/v1/addresses", headers=auth(customer_token)).json()
    checkout = client.post(
        "/api/v1/checkout",
        headers=auth(customer_token),
        json={"address_id": addresses[0]["id"], "payment_method": "cod", "delivery_instructions": "Call on arrival"},
    )
    assert checkout.status_code == 200, checkout.text
    order = checkout.json()["order"]
    assert order["status"] == "restaurant_notified"

    accept = client.post(
        f"/api/v1/restaurant/orders/{order['id']}/accept",
        headers=auth(restaurant_token),
        json={"prep_minutes": 20},
    )
    assert accept.status_code == 200, accept.text
    assert client.post(f"/api/v1/restaurant/orders/{order['id']}/preparing", headers=auth(restaurant_token)).status_code == 200
    ready = client.post(f"/api/v1/restaurant/orders/{order['id']}/ready", headers=auth(restaurant_token))
    assert ready.status_code == 200, ready.text

    requests = client.get("/api/v1/delivery/requests", headers=auth(partner_token)).json()
    assignment = next(r for r in requests if r["order"]["id"] == order["id"])
    aid = assignment["assignment_id"]
    assert client.post(f"/api/v1/delivery/assignments/{aid}/accept", headers=auth(partner_token)).status_code == 200
    assert client.post(f"/api/v1/delivery/assignments/{aid}/arrived", headers=auth(partner_token)).status_code == 200
    assert client.post(f"/api/v1/delivery/assignments/{aid}/pickup", headers=auth(partner_token)).status_code == 200
    delivered = client.post(f"/api/v1/delivery/assignments/{aid}/deliver", headers=auth(partner_token))
    assert delivered.status_code == 200, delivered.text

    final = client.get(f"/api/v1/orders/{order['id']}", headers=auth(customer_token)).json()
    assert final["status"] == "delivered"
    assert final["payment_status"] == "paid"
    statuses = [t["to_status"] for t in final["timeline"]]
    for expected in [
        "placed",
        "payment_confirmed",
        "restaurant_notified",
        "accepted",
        "preparing",
        "ready_for_pickup",
        "partner_assigned",
        "partner_at_restaurant",
        "picked_up",
        "out_for_delivery",
        "delivered",
    ]:
        assert expected in statuses
