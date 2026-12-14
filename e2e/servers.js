// Addresses of the servers that playwright.config.js starts for the E2E run.
// Their own ports, so a running `pnpm dev` (3000 and 4000) is never reused,
// and IPv4 literals, so `localhost` resolving to ::1 cannot split the origins.
export const API_PORT = 4100;
export const WEB_PORT = 3100;
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;
