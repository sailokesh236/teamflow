# TeamFlow — Multi-company task manager

A portfolio-grade starter for a multi-tenant team task management SaaS. The frontend is a responsive React/Vite dashboard. The backend is Django REST Framework with PostgreSQL, JWT authentication, company memberships, role checks, company-scoped endpoints, and activity logging.

## Current implementation

- React dashboard with task search, status filtering, status updates, and create-task modal (demo data/local state).
- Django models: Company, Membership, Team, Project, Task, TaskComment, ActivityLog.
- JWT access/refresh endpoints.
- Company registration and current-user company list.
- Member listing/inviting existing users by email and role changes.
- Company-scoped team, project, task, comment, and activity endpoints.
- Employees can update only tasks assigned to them; managers/admins can create tasks; only admins can manage memberships.
- Cross-company project and assignee checks on task creation/update.

## Run backend

1. Install PostgreSQL and create a database named `teamflow`.
2. In `backend`, create a virtual environment and install dependencies:

   ```bash
   python -m venv .venv
   # Windows: .venv\\Scripts\\activate
   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   copy .env.example .env  # Windows CMD; use cp on macOS/Linux
   ```

3. Edit `.env` with your PostgreSQL credentials and a strong `DJANGO_SECRET_KEY`.
4. Run:

   ```bash
   python manage.py makemigrations core
   python manage.py migrate
   python manage.py createsuperuser
   python manage.py runserver
   ```

API runs at `http://127.0.0.1:8000/api/`.

## Run frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Main API routes

- `POST /api/auth/token/` — obtain JWT using username/password
- `POST /api/auth/refresh/` — refresh JWT
- `POST /api/companies/` — create company; creator becomes Company Admin
- `GET /api/companies/mine/` — list companies current user belongs to
- `/api/companies/{company_id}/members/` — list members; admin can add existing users by email
- `PATCH /api/companies/{company_id}/members/{membership_id}/` — change role (admin only)
- `/api/companies/{company_id}/teams/`
- `/api/companies/{company_id}/projects/`
- `/api/companies/{company_id}/tasks/`
- `PATCH|DELETE /api/companies/{company_id}/tasks/{task_id}/`
- `/api/companies/{company_id}/tasks/{task_id}/comments/`
- `GET /api/companies/{company_id}/activity/`

All protected API calls require `Authorization: Bearer <access_token>`.

## Important production hardening before deployment

This is a functional starter, not yet a production-audited SaaS. Before real users: add registration/email verification/password reset; add automated tests (especially cross-tenant isolation and role matrix); validate team membership/project-team consistency; add pagination and filtering; add immutable audit-log policy and retention; use environment-managed secrets, HTTPS, secure CORS/hosts, backups, monitoring, and database connection pooling. Consider PostgreSQL row-level security as defense in depth. The frontend currently uses demo data and must be wired to the API for a fully integrated product.
