# Jana Car Service

A working demo of **Jana Car Service** (upgraded to brief `VAIS/DEV-29-12/2026-001`), a driver-on-demand platform in India where car owners hire verified drivers for their own cars.

## Design System & Responsiveness

- **Palette**: Ink Navy (`#14213D`), Plate Yellow (`#F4B400`), Canvas (`#F6F7F9`), Surface (`#FFFFFF`), Success (`#1E7F4F`), Danger (`#B3261E`)
- **Typography**: `IBM Plex Sans` (`16px` body, `tabular-nums` for currency) & `IBM Plex Mono` number-plate styling for vehicle registrations and OTPs
- **Responsive Breakpoints**:
  - `360–767px`: Single column, bottom navigation + sticky CTA (Customer/Driver); drawer menu + stacked cards (Admin)
  - `768–1023px`: Two-column layouts where useful (Customer/Driver); collapsed icon sidebar (Admin)
  - `1024px+`: Top navigation with `1200px` max width (Customer/Driver); full sidebar + full tables (Admin)

## Tech Stack

- **Frontend:** React, TypeScript (strict), Vite, React Router, TanStack Query, Tailwind CSS, Leaflet + OpenStreetMap, Recharts, `qrcode.react`, Zod + React Hook Form
- **Backend:** Node.js, Express, TypeScript (strict), Mongoose (MongoDB single-node replica set), Zod, JWT (`httpOnly` cookie), bcrypt, Multer, Helmet, `express-rate-limit`
- **Payments & SMS:** Razorpay Orders, HMAC-verified `/api/v1/webhooks/razorpay` (with `PAYMENT_PROVIDER=mock` for offline demos), Mobile OTP login (`SMS_PROVIDER=mock` disabled in production)
- **Tests:** Vitest + Supertest

## Setup & Running Locally

### 1. Environment Variables

Copy the example env files inside `server/` and `client/`:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Key flags for local demos:
- `PAYMENT_PROVIDER=mock` (set to `razorpay` with `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` for Razorpay test mode)
- `SMS_PROVIDER=mock` (displays demo OTP on login & cash collection; blocked in `NODE_ENV=production`)
- `WHATSAPP_PROVIDER=mock` (writes to `whatsapp_logs` collection)

### 2. Start MongoDB (Single-Node Replica Set)

```bash
docker compose up -d
```

Or ensure local `mongod` runs on `127.0.0.1:27017` with `--replSet rs0`.

### 3. Install & Seed

```bash
cd server && npm install && npm run seed
cd ../client && npm install
```

### Demo Logins

| Role     | Login Method      | Credentials                           |
| -------- | ----------------- | ------------------------------------- |
| Admin    | Email + Password  | `admin@janacar.demo` / `Admin@123`    |
| Driver   | Email + Password  | `driver1@janacar.demo` / `Driver@123` |
| Customer | Mobile OTP        | `9700000201` (Demo OTP shown on screen) |
| Customer | Email + Password  | `customer1@janacar.demo` / `Customer@123` |

### 4. Run Dev Servers

```bash
# Terminal 1 (API on :5000)
cd server && npm run dev

# Terminal 2 (Client on :5173)
cd client && npm run dev
```

## Verification Commands

```bash
# Server
cd server
npm run typecheck
npm run lint
npm test

# Client
cd client
npm run typecheck
npm run lint
npm run build
```
