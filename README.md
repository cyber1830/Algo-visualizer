# Restaurant Store Monitoring System

A production-style backend built with **Node.js + Express.js + PostgreSQL** to ingest restaurant monitoring CSV files and generate reports for **uptime/downtime during business hours**.

## Features

- RESTful APIs for:
  - onboarding stores and timezones
  - importing business hours from CSV
  - importing status polling logs from CSV
  - triggering and retrieving uptime/downtime reports
- PostgreSQL schema optimized with indexes for store/time lookups
- Business-hour-aware report generation in store local timezone
- Default behavior: if business hours are missing for a store, it assumes 24x7

## Tech Stack

- Node.js (Express 4)
- PostgreSQL (`pg`)
- CSV ingestion (`csv-parse`)
- Timezone and date-time processing (`luxon`)
- Request validation (`zod`)

## Project Structure

```bash
src/
  app.js
  server.js
  config/db.js
  db/schema.sql
  routes/storeRoutes.js
  services/csvIngestionService.js
  services/reportService.js
  utils/csv.js
scripts/
  init-db.js
```

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env`:
   ```env
   PORT=3000
   DATABASE_URL=postgres://postgres:postgres@localhost:5432/store_monitoring
   DB_SSL=false
   ```
3. Initialize schema:
   ```bash
   npm run db:init
   ```
4. Start API server:
   ```bash
   npm run dev
   ```

## Database Schema

Schema file: `src/db/schema.sql`

Main tables:
- `stores`
- `business_hours`
- `store_status_logs`
- `reports`

## API Endpoints

Base URL: `http://localhost:3000/api/v1`

### 1) Create / update store

`POST /stores`

```json
{
  "store_id": 1,
  "timezone_str": "America/Chicago"
}
```

### 2) Import business hours CSV

`POST /imports/business-hours`

Form-data field: `file`

CSV columns expected:
- `store_id`
- `dayOfWeek` (`0=Sunday ... 6=Saturday`)
- `start_time_local` (`HH:mm:ss`)
- `end_time_local` (`HH:mm:ss`)

### 3) Import store status CSV

`POST /imports/status`

Form-data field: `file`

CSV columns expected:
- `store_id`
- `status` (`active | inactive`)
- `timestamp_utc` (SQL timestamp in UTC)

### 4) Trigger report generation

`POST /reports`

```json
{
  "store_id": 1
}
```

Returns `report_id`.

### 5) Get report by ID

`GET /reports/:reportId`

Returns:
- `uptime_last_hour_minutes`
- `downtime_last_hour_minutes`
- `uptime_last_day_hours`
- `downtime_last_day_hours`
- `uptime_last_week_hours`
- `downtime_last_week_hours`

## Example cURL

```bash
curl -X POST http://localhost:3000/api/v1/stores \
  -H "Content-Type: application/json" \
  -d '{"store_id":1,"timezone_str":"America/Chicago"}'

curl -X POST http://localhost:3000/api/v1/imports/business-hours \
  -F "file=@data/business_hours.csv"

curl -X POST http://localhost:3000/api/v1/imports/status \
  -F "file=@data/store_status.csv"

curl -X POST http://localhost:3000/api/v1/reports \
  -H "Content-Type: application/json" \
  -d '{"store_id":1}'
```

## Notes

- Report generation is persisted in `reports` table with statuses `running/completed/failed`.
- Current implementation calculates report synchronously for a single store per request.
- For scale, you can move report jobs to a queue (BullMQ / SQS / RabbitMQ).
