# Footright Voting

Footright Voting is an MVP demo for a Nigeria-focused voting and election-operations experience. It includes a voter portal, an admin console, receipt tracking, self-service validation, import tooling, live tallies, and investigation workflows backed by a lightweight local server.

## Run Locally

```powershell
cd C:\Users\moses\Documents\footright-voting-app
npm.cmd run start
```

Then open `http://127.0.0.1:5173`.

## Demo Credentials

- User: `voter@footright.demo` / `vote123`
- Admin: `admin@footright.demo` / `admin123`

## Project Structure

- `src/`: React UI
- `server/`: Local API and data pipeline
- `data/`: Persistent demo data
- `dist/`: Built frontend assets served by the backend

## Notes

- The app is currently an MVP demo, not a production election system.
- The local `data/store.json` file is ignored by Git so your demo data stays machine-local by default.
