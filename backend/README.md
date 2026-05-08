# ParkFlow Backend

Node.js, Express, and SQLite foundation for the parking-system project.

## Run Locally

```bash
cd parking-system/backend
npm install
npm run db:seed
npm run dev
```

The backend runs on `http://localhost:3001` by default.

## Scripts

- `npm start` starts the Express server.
- `npm run dev` starts the server with Node watch mode.
- `npm run db:seed` creates the SQLite database and inserts seed data when needed.
- `npm run db:reset` clears and recreates seeded data.

## Endpoints

- `GET /api/health`
- `GET /api/slots`
- `GET /api/activity-logs`
- `GET /api/state`
- `POST /api/entries`
- `POST /api/exits`
- `POST /api/reset-demo-data`

The current frontend is not connected to this backend yet.

## Default Admin

- Username: `admin`
- Password: `admin123`
