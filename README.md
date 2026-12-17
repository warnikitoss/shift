# ShiftFlow Backend

MVP backend for the ShiftFlow shift-scheduling project.

## Features
- FastAPI REST API with Swagger at `/docs`
- PostgreSQL (Docker Compose) or SQLite for local development
- Manager and employee accounts with JWT authentication
- Employee, shift and availability management
- Manual assignment validation (availability, overlap, weekly maximum, capacity)
- Automatic weekly scheduling using Google OR-Tools CP-SAT
- Draft schedule preview and publication
- Weekly workload statistics

## Quick start (Docker)
1. Copy `.env.example` to `.env` and replace `SECRET_KEY` with a long random value.
2. Run `docker compose up --build`.
3. In another terminal create the initial manager:
   `docker compose exec api python -m app.bootstrap`
4. Open `http://localhost:8000/docs`.

## Quick start (local Python)
Python 3.11 or 3.12 is recommended.
1. Create a virtual environment and activate it.
2. Install: `pip install -r requirements.txt`
3. For quick local testing, leave `DATABASE_URL` unset (SQLite is used by default).
4. Create a manager: `python -m app.bootstrap`
5. Run: `uvicorn app.main:app --reload`
6. Open `http://127.0.0.1:8000/docs`.

For PostgreSQL locally, set `DATABASE_URL` to
`postgresql+psycopg://user:password@localhost:5432/database`.

## First-time setup
The first manager account is created through `python -m app.bootstrap`.
Public registration creates employee-role accounts only. A manager can create additional managers through `POST /api/auth/users/manager`.

## API overview

All protected routes require:
`Authorization: Bearer <access_token>`

### Authentication
- `POST /api/auth/register` — create employee account
- `POST /api/auth/login` — obtain JWT; body `{ "email": "...", "password": "..." }`
- `GET /api/auth/me` — current account
- `POST /api/auth/users/manager` — manager creates another manager

### Employees (manager unless noted)
- `GET /api/employees` — managers see all; employees see their linked profile
- `POST /api/employees`
- `GET /api/employees/{id}` — employee can see own profile
- `PATCH /api/employees/{id}`
- `DELETE /api/employees/{id}`

### Availability
- `GET /api/employees/{id}/availability`
- `PUT /api/employees/{id}/availability` — replaces all weekly intervals for that employee
- `DELETE /api/availability/{availability_id}`

Weekday numbering: Monday=0, Tuesday=1, ..., Sunday=6.
Availability intervals must cover the entire shift. Overnight intervals are not supported in this MVP.

### Shifts and assignments
- `GET /api/shifts?start_date=2026-12-14&end_date=2026-12-20`
- `POST /api/shifts`
- `PATCH /api/shifts/{id}`
- `DELETE /api/shifts/{id}`
- `GET /api/shifts/{id}/assignments`
- `POST /api/shifts/{id}/assignments` body `{ "employee_id": 1 }`
- `DELETE /api/shifts/{id}/assignments/{employee_id}`

### Scheduling
- `POST /api/schedules/generate` body:
  `{ "week_start": "2026-12-14", "replace_existing_generated": true }`
- `GET /api/schedules/{schedule_id}` — managers see drafts; employees only published schedules
- `POST /api/schedules/{schedule_id}/publish`

The `week_start` field may be any date; the API normalizes it to Monday.
Manual assignments are preserved during generation. Generated assignments may be replaced when `replace_existing_generated=true`.
The optimizer treats shift staffing, position requirements, availability, overlapping shifts and weekly maximum hours as hard constraints. It minimizes uncovered places first and deviations from target weekly hours second. If no target is set, a default target of up to 20 hours is used as a fairness preference.

### Statistics
- `GET /api/stats/weekly?week_start=2026-12-14`

## Frontend integration
Default CORS origins include `http://localhost:3000` and `http://localhost:5173`.
The FE1 interface lives in `frontend/` and uses JavaScript modules with Vite. With the API running, use Node.js 20.19 or later on the 20.x line, or Node.js 22.12 or later:

```sh
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. The app uses `http://localhost:8000` by default. To use a different backend, set `VITE_API_BASE_URL` in `frontend/.env.local` and include the frontend origin in the backend's `CORS_ORIGINS`. Run `npm test` for frontend tests and `npm run build` to build `frontend/dist`.

Use the bootstrapped manager account to manage employee records and availability. Public registration creates an employee account. The manager links that account to its employee record using the account ID shown in the employee's dashboard. The employee can then manage their own availability and view the assignments returned by the shifts API.

## MVP limitations / follow-up work
- No organization/tenant separation: this is a single-organization student MVP.
- Shifts crossing midnight are not supported.
- Availability is a repeating weekly pattern, not date-specific exceptions.
- No refresh tokens, password reset, email verification or audit log.
- The manager bootstrap command is intentionally used for the first privileged account.
- Run database migrations (Alembic) before production; `create_all` is used for easy MVP startup.
- Add integration tests and review access-control assumptions before deployment.
