from tests.conftest import auth


def test_launch_city_is_ahmedabad(client):
    cities = client.get("/api/v1/cities").json()
    assert cities
    assert cities[0]["name"] == "Ahmedabad"
    assert cities[0]["state"] == "Gujarat"


def test_admin_revenue_totals_match(client, admin_token):
    overview = client.get("/api/v1/admin/overview", headers=auth(admin_token)).json()
    finance = client.get("/api/v1/admin/finance", headers=auth(admin_token)).json()
    analytics = client.get("/api/v1/admin/analytics", headers=auth(admin_token)).json()
    assert overview["total_revenue"] == finance["platform_revenue"] == analytics["revenue_reports"] == analytics["platform_revenue"]
    assert overview["gmv"] == finance["gmv"] == analytics["gmv"]
    csv_report = client.get("/api/v1/admin/reports/revenue.csv", headers=auth(admin_token))
    pdf_report = client.get("/api/v1/admin/reports/revenue.pdf", headers=auth(admin_token))
    assert csv_report.status_code == 200
    assert finance["platform_revenue"] in csv_report.text
    assert pdf_report.status_code == 200
    for kind in ["orders", "customers", "restaurants", "delivery", "payments", "refunds"]:
        assert client.get(f"/api/v1/admin/reports/{kind}.csv", headers=auth(admin_token)).status_code == 200
        assert client.get(f"/api/v1/admin/reports/{kind}.pdf", headers=auth(admin_token)).status_code == 200


def test_delivered_cod_payment_status_matches(client, customer_token, restaurant_token, partner_token, admin_token):
    restaurants = client.get("/api/v1/restaurants").json()
    saffron = next(r for r in restaurants if r["name"] == "Saffron Kitchen")
    item = client.get(f"/api/v1/restaurants/{saffron['id']}").json()["menu"][0]
    client.post("/api/v1/cart/items", headers=auth(customer_token), json={"food_item_id": item["id"], "quantity": 1, "replace_cart": True})
    addresses = client.get("/api/v1/addresses", headers=auth(customer_token)).json()
    checkout = client.post(
        "/api/v1/checkout",
        headers=auth(customer_token),
        json={"address_id": addresses[0]["id"], "payment_method": "cod"},
    )
    order = checkout.json()["order"]
    client.post(f"/api/v1/restaurant/orders/{order['id']}/accept", headers=auth(restaurant_token), json={"prep_minutes": 15})
    client.post(f"/api/v1/restaurant/orders/{order['id']}/preparing", headers=auth(restaurant_token))
    client.post(f"/api/v1/restaurant/orders/{order['id']}/ready", headers=auth(restaurant_token))
    requests = client.get("/api/v1/delivery/requests", headers=auth(partner_token)).json()
    assignment = next(r for r in requests if r["order"]["id"] == order["id"])
    aid = assignment["assignment_id"]
    client.post(f"/api/v1/delivery/assignments/{aid}/accept", headers=auth(partner_token))
    client.post(f"/api/v1/delivery/assignments/{aid}/arrived", headers=auth(partner_token))
    client.post(f"/api/v1/delivery/assignments/{aid}/pickup", headers=auth(partner_token))
    client.post(f"/api/v1/delivery/assignments/{aid}/deliver", headers=auth(partner_token))
    customer_order = client.get(f"/api/v1/orders/{order['id']}", headers=auth(customer_token)).json()
    admin_orders = client.get("/api/v1/admin/orders", headers=auth(admin_token)).json()
    admin_order = next(o for o in admin_orders if o["id"] == order["id"])
    payments = client.get(f"/api/v1/admin/orders/{order['id']}/payments", headers=auth(admin_token)).json()
    assert customer_order["payment_status"] == "paid"
    assert admin_order["payment_status"] == "paid"
    assert payments[0]["status"] == "paid"
    finance = client.get("/api/v1/admin/finance", headers=auth(admin_token)).json()
    restaurant_finance = client.get("/api/v1/restaurant/finance", headers=auth(restaurant_token)).json()
    partner_earnings = client.get("/api/v1/delivery/earnings", headers=auth(partner_token)).json()
    assert finance["settlements"]
    assert finance["payouts"]
    assert restaurant_finance["settlements"]
    assert partner_earnings["payouts"]
    assert finance["settlements"][0]["net_payout"] == restaurant_finance["settlements"][0]["net_payout"]
    assert finance["payouts"][0]["amount"] == partner_earnings["payouts"][0]["amount"]
    cancel = client.post(f"/api/v1/admin/orders/{order['id']}/cancel?reason=Admin", headers=auth(admin_token))
    assert cancel.status_code == 400
