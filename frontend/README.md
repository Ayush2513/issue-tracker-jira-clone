# TeamFlow issue tracker

TeamFlow is a MERN issue tracker with member and admin accounts, issue permissions, workflow statuses, filtering, pagination, activity history, and live updates.

## Requirements

- Node.js and npm
- A MongoDB database, either local MongoDB or MongoDB Atlas

## Configure the backend

Open a PowerShell terminal from the project root and run:

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env` and set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, and the admin account values. Use your Atlas connection string for `MONGODB_URI` if MongoDB is not running locally. Set a unique password of at least eight characters for `ADMIN_PASSWORD`.

Install the backend packages and create the admin account:

```powershell
npm.cmd install
npm.cmd run seed:admin
```

Start the API and Socket.IO server:

```powershell
npm.cmd run dev
```

Keep this terminal open. The backend runs at `http://localhost:5000`.

## Start the frontend

Open a second PowerShell terminal from the project root:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

## Sign in

- Member accounts can be created at `http://localhost:5173/register`.
- The seeded administrator signs in at `http://localhost:5173/admin/login` with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`.
- Members can edit issues they created or are assigned to. Admins can edit any issue, and only admins can delete issues.

If a port is already in use, that server may already be running. Stop the existing process before starting another copy.
