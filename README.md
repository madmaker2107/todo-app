# Todo App — Local Setup

Quick steps to run this project locally on Windows.

Prerequisites
- Node.js 16+ (Node 18 recommended)
- npm (bundled with Node)

Install and run
```powershell
cd "c:\Users\ADMIN\Desktop\projects\todo-app"
npm install
npm start
```

The app will be available at http://localhost:3000

Environment
- `SESSION_SECRET` (optional for development; required in production)
- `PORT` (optional, defaults to 3000)

Set env vars in PowerShell before starting (production example):
```powershell
$env:SESSION_SECRET = "your-long-random-secret"
$env:NODE_ENV = "production"
$env:PORT = "3000"
npm start
```

Database
- The app uses SQLite and will create a `data/` directory with `app.sqlite` automatically.

Windows build notes
- `better-sqlite3` may require build tools if a prebuilt binary isn't available. If `npm install` fails with `better-sqlite3` build errors, install the required tools:

```powershell
npm install --global --production windows-build-tools
```

or ensure you have a recent Node.js installer that includes the necessary build toolchain.

If you want, I can: run a quick verification checklist, or add a `.env` loader to the project.
