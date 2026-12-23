# PlateRoute mobile

Expo (React Native) customer app for the PlateRoute website in this repo. It talks to the existing FastAPI backend and covers the same customer flows as the Next.js site: browse, menu, cart, checkout, orders, and login/signup.

Restaurant, delivery, and admin dashboards stay on the website.

## Choice

This app uses **Expo SDK 58** with Expo Router. Expo was chosen because the task allows it, it runs on iOS, Android, and web from one codebase, and it does not require committing native `ios/` or `android/` folders.

## Run the backend first

From the repo root:

```bash
cp .env.example .env
docker compose up --build
```

Or start the API locally as described in the root README. The API should be reachable at `http://localhost:8000`.

Demo customer: `customer@example.com` / `DemoPass123!`  
OTP mobile: `9000000003`

## Point the app at the API

The website reads `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). The mobile app uses the same origin with Expo's public env prefix:

```bash
cd mobile
cp .env.example .env
```

| Where the app runs | `EXPO_PUBLIC_API_URL` | `EXPO_PUBLIC_WS_URL` |
| --- | --- | --- |
| Expo web, iOS simulator | `http://localhost:8000` | `ws://localhost:8000` |
| Android emulator | `http://10.0.2.2:8000` | `ws://10.0.2.2:8000` |
| Physical phone | `http://<computer-lan-ip>:8000` | `ws://<computer-lan-ip>:8000` |
| Render / hosted API | `https://<api-host>` | `wss://<api-host>` |

Restart Expo after changing `.env`.

If you open the app in a browser (`npm run web`), add that origin to backend `CORS_ORIGINS`. Defaults include `http://localhost:8081` and `http://127.0.0.1:8081`. Native iOS and Android builds call the API directly and do not use browser CORS.

## Start the app

```bash
cd mobile
npm install
npx expo start
```

Then press `w` for web, or open Expo Go / a simulator.

```bash
npm run web
npm run android
npm run ios
```

## Screens

- Home: city, search, location, banners, cuisines, restaurant rows, trending dishes
- Restaurants: search, cuisine and filter chips, matching dishes
- Restaurant menu: variants, addons, quantity, notes, favourites, one-restaurant cart rule
- Cart: quantity, coupon `WELCOME50`, instructions, price breakdown
- Checkout: saved/new address, COD and online methods, LOCAL/DEV payment fallback
- Orders: history, reorder, live tracking, cancel, maps fallback
- Auth: email login, OTP, Google LOCAL/DEV fallback, register, forgot/reset password
- Profile: addresses, rewards, reviews, wishlist, payments, coupons, notifications, tickets
