# Nutrigram

Nutrigram is an e-commerce web application for flours, seeds, and natural food products. Customers can browse products, manage a cart, and place orders finalized via WhatsApp, while the store owner manages orders, inventory, and customers through an admin portal.

## Technology Stack

- **Frontend:** Next.js (App Router), React, TypeScript, ESLint
- **Backend:** Node.js 20+, Express (ES Modules), Mongoose, Helmet, Cookie Parser
- **Database & Media (Planned):** MongoDB Atlas, Cloudinary
- **Hosting (Planned):** Vercel (separate frontend and backend projects)

## Repository Structure

```text
nutrigram/
├── frontend/               # Next.js App Router application (TypeScript)
│   ├── public/
│   ├── src/app/
│   ├── .env.example
│   ├── next.config.mjs
│   ├── package.json
│   └── tsconfig.json
├── backend/                # Express API server (ES Modules)
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── app.js
│   │   └── index.js
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── docs/
│   └── architecture.md
├── .gitignore
├── package.json
└── README.md
```

## Prerequisites

- **Node.js:** v20.0.0 or newer
- **npm:** v10+ (bundled with Node.js)

## Installation

Install dependencies for the root workspace, frontend, and backend:

```bash
npm run install:all
```

Or install each package independently:

```bash
npm install
npm --prefix frontend install
npm --prefix backend install
```

## Environment Configuration

Copy the example environment files and fill in your values (never commit `.env` files):

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

- `frontend/.env.example` – Sets `BACKEND_URL` for Next.js server-side `/api/:path*` rewrites (`http://localhost:4000` locally, or the deployed backend URL in production). All browser API calls use same-domain `/api/*` paths with first-party cookies (no CORS).
- `backend/.env.example` – Placeholders for `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `TOTP_ENCRYPTION_KEY`, `CLOUDINARY_URL`, `OWNER_WHATSAPP_NUMBER`, and `ADMIN_IDENTIFIER`.

## Local Development

Run both frontend and backend concurrently from the repository root:

```bash
npm run dev
```

Or run them independently:

```bash
# Frontend (http://localhost:3000)
npm run dev:frontend

# Backend (http://localhost:4000)
npm run dev:backend
```

### Additional Scripts

```bash
npm run build:frontend   # Production build for Next.js frontend
npm run lint:frontend    # Run ESLint on frontend
npm run start:backend    # Start backend without watch mode
```

## Backend Health Check

Once the backend is running, verify the API is operational:

```text
GET http://localhost:4000/api/health
# Or through the Next.js rewrite when frontend is running:
GET http://localhost:3000/api/health
```

Expected response (`200 OK`):

```json
{
  "status": "ok",
  "service": "nutrigram-api",
  "database": "disconnected",
  "timestamp": "2026-12-12T18:30:00.000Z"
}
```

## Documentation

See [docs/architecture.md](docs/architecture.md) for the initial architecture and planned deployment setup.

## Screenshots

### Landing Page & Hero Showcase
![Nutrigram Landing Page and Hero Showcase](image.png)

### Storefront Pantry Shelf (`/store`)
![Nutrigram Pantry Shelf Storefront](image-1.png)

### Interactive Product Detail Showcase
![Nutrigram Product Detail Showcase](image-2.png)

### Unified TOTP Authentication (`/auth`)
![Nutrigram Unified Login and Signup](image-4.png)

### Admin Portal & Analytics Dashboard (`/admin`)
![Nutrigram Admin Portal Dashboard](image-3.png)
