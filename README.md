# PlateRoute

Multi-vendor food delivery platform with four experiences: customer site, restaurant dashboard, delivery partner dashboard, and admin dashboard.

## Stack

- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Zustand, React Hook Form, Zod
- Backend: FastAPI, SQLAlchemy 2, Alembic, PostgreSQL, JWT, RBAC
- Redis, Celery, WebSockets
- Docker Compose

## Run with Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- Customer site: http://localhost:3000
- API docs: http://localhost:8000/docs
- Restaurant dashboard: http://localhost:3000/restaurant
- Delivery dashboard: http://localhost:3000/delivery
- Admin dashboard: http://localhost:3000/admin
- Customer mobile app: see [mobile/README.md](mobile/README.md)

## Demo accounts

Password for every seeded account: `DemoPass123!`

| Role | Email |
| --- | --- |
| Customer | customer@example.com |
| Restaurant | restaurant@example.com |
| Delivery partner | partner@example.com |
| Admin | admin@example.com |
| Support | support@example.com |

Customer mobile for OTP login: `9000000003`

A reviewer can log in as the customer, order from Saffron Kitchen, then accept the order as the restaurant and complete delivery as the partner.

## External keys

These integrations are real when the matching environment variables are set. If a key is empty, the app uses a labeled **LOCAL/DEV** fallback so the flow still runs end to end.

| Feature | Variables |
| --- | --- |
| Razorpay / UPI / cards / net banking | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |
| Google login | `GOOGLE_CLIENT_ID` |
| Google Maps | `GOOGLE_MAPS_API_KEY` |
| Firebase Cloud Messaging | `FCM_CREDENTIALS_JSON` or `FCM_PROJECT_ID` |
| SMTP email | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` |
| OTP SMS | `SMS_PROVIDER`, `SMS_API_KEY` |

Payment success from the browser is never treated as paid. The backend verifies the Razorpay signature and payment status, or the local/dev HMAC signature when keys are absent.

## Tests

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest
```

Playwright customer order path (frontend and API must be running):

```bash
cd e2e
npm install
npx playwright install chromium
npm test
```

## Deploy on Render

The repo includes `render.yaml`. In the Render Dashboard, create a Blueprint from `https://github.com/shivam9rv/Swiggy` and apply it. That creates the website, API, Postgres database, and Redis-compatible Key Value instance.

- Website: the `plateroute-web` service URL
- API docs: the `plateroute-api` service URL plus `/docs`

Render free web services sleep after 15 minutes without traffic, and the first request after that can take about a minute. Free Postgres expires after 30 days.

## Local development without Compose

Start PostgreSQL and Redis, then:

```bash
cd backend
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload --port 8000
celery -A app.workers.celery_app.celery_app worker --loglevel=info
```

```bash
cd frontend
npm install
npm run dev
```

Customer mobile app (Expo). Point it at the same API with `EXPO_PUBLIC_API_URL`, matching the website's `NEXT_PUBLIC_API_URL`:

```bash
cd mobile
cp .env.example .env
npm install
npx expo start
```

Use `http://10.0.2.2:8000` on the Android emulator and your LAN IP on a physical phone. Details are in `mobile/README.md`.
