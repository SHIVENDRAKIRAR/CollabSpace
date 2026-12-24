@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 first. & pause & exit /b 1)
where pnpm >nul 2>&1 || (echo Install pnpm with npm install -g pnpm@11.25.0 & pause & exit /b 1)
call pnpm install --frozen-lockfile || (pause & exit /b 1)
echo Open http://localhost:4173 when the server is ready. Press Ctrl+C to stop.
call pnpm dev
pause
