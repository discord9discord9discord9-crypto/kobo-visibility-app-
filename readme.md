# Kobo-Compatible Live Dashboard

This project keeps a persistent, logged-in headless browser session (Playwright) to capture a secure dashboard and serve Kobo-optimized screenshots over HTTPS. The Kobo front-end is a static HTML page with a meta-refresh tag—no JavaScript required—so any Kobo e-ink device can poll `/latest.png` for near-live updates.

## Features

- Persistent Chromium session using a Playwright user data directory so Google Auth/2FA is required only once.
- Configurable capture interval (default 5s) with automatic session refresh and retry logic.
- Screenshot preprocessing via Sharp: optional crop, resize to 758×1024, grayscale conversion, and PNG/WebP compression.
- Static Kobo page (`public/index.html`) that uses `<meta http-equiv="refresh">` instead of JavaScript.
- Express server serves both the static HTML and the latest screenshot, with optional HTTP basic auth and `/healthz` telemetry.

## Prerequisites

- Node.js 18+ (Playwright + Sharp requirement)
- A server reachable by your Kobo device (HTTPS recommended via reverse proxy)
- First-time manual access to the dashboard for completing Google Auth/2FA

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   Copy `.env.example` to `.env` and adjust at least `TARGET_URL`, `SCREENSHOT_INTERVAL_MS`, and `LOGIN_CHECK_SELECTOR` (a selector that appears only when authenticated, e.g., `#portfolio-root`).
   ```bash
   cp .env.example .env
   ```
3. **Initial manual login**
   Run the login helper, which opens a non-headless Chromium window tied to the persistent user data directory. Complete Google Auth/2FA once, then close the process.
   ```bash
   npm run login
   ```
   Repeat whenever Google invalidates the stored session.
4. **Start the capture server**
   ```bash
   npm start
   ```
   The server listens on `PORT` (default `3000`). `/latest.png` holds the newest Kobo-optimized screenshot, `/healthz` exposes status, and `/` renders the Kobo HTML shell.
5. **Secure access**
   - Set `BASIC_AUTH_USER`/`BASIC_AUTH_PASS` to gate both the HTML shell and `/latest.png`.
   - Put the service behind an HTTPS reverse proxy (Caddy, Nginx, Cloudflare Tunnel, etc.).
   - Keep `.env` and the Playwright `USER_DATA_DIR` on the server only.
6. **Point the Kobo**
   - On the Kobo browser, open `https://your-server/index.html`.
   - Match the Kobo refresh cadence to `SCREENSHOT_INTERVAL_MS` (both default to 5 seconds). The meta-refresh reloads the static page and re-requests `/latest.png` without JavaScript.

## Configuration Highlights

| Variable | Purpose |
| --- | --- |
| `TARGET_URL` | The authenticated dashboard or trading platform page. |
| `LOGIN_CHECK_SELECTOR` | CSS selector that confirms a logged-in state. Used to detect expired sessions. |
| `SCREENSHOT_INTERVAL_MS` | Capture cadence in milliseconds (e.g., `5000`). |
| `SCREENSHOT_FORMAT` | `png` (default) or `webp` for smaller files. |
| `CROP_TOP`/`CROP_BOTTOM` | Pixels shaved off before resizing; use to remove nav bars/footers. |
| `KOBO_WIDTH`/`KOBO_HEIGHT` | Final render size (defaults to Kobo Libra/Clara portrait resolution 758×1024). |
| `NAVIGATION_REFRESH_MS` | Forces a full page reload on the set interval to keep the session fresh. |

## Kobo Front-End (no JavaScript)

`public/index.html` contains:

```html
<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="refresh" content="5">
</head>
<body>
  <img src="/latest.png" alt="Trading Dashboard">
</body>
</html>
```

Keep any styling minimal and monochrome to reduce flashing on e-ink panels.

## Optional Enhancements

- **Change detection**: run diffing on sequential screenshots and highlight changed regions before pushing to Kobo.
- **Region-based capture**: adapt `CROP_*` or add custom selectors to screenshot only key widgets, reducing refresh area.
- **Dynamic intervals**: increase `SCREENSHOT_INTERVAL_MS` during low market hours to cut load/bandwidth.
- **External alerting**: extend `/healthz` or integrate with Prometheus to confirm the browser stays logged in.

## Troubleshooting

- If `/healthz` reports `captureOk: false` with a login error, rerun `npm run login` to refresh the Google session.
- Sharp compilation issues usually mean missing system libraries; install build tools (`apt install build-essential libvips`). Playwright downloads Chromium automatically the first time `npm install` runs.
- For production, run the server via a process manager (systemd, PM2, or Docker) and persist the `USER_DATA_DIR` volume.
