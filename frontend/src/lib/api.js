import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

/**
 * Auth uses httpOnly cookies set by the backend (XSS-safe).
 *
 * CSRF protection uses the double-submit-cookie pattern:
 *   - Backend sets a JS-readable `csrf_token` cookie on login/register.
 *   - Frontend reads that cookie and echoes it back via `X-CSRF-Token`
 *     on every state-changing request.
 *   - Backend's CSRFMiddleware rejects POST/PUT/PATCH/DELETE if the
 *     header and cookie don't match.
 */
function getCookie(name) {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : null;
}

const STATE_CHANGING = new Set(["post", "put", "patch", "delete"]);

const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const method = (config.method || "get").toLowerCase();
  if (STATE_CHANGING.has(method)) {
    const csrf = getCookie("csrf_token");
    if (csrf) {
      config.headers = config.headers || {};
      config.headers["X-CSRF-Token"] = csrf;
    }
  }
  return config;
});

export default api;

export function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).filter(Boolean).join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

/** Helper for fetch() callers (PDF downloads etc.) — adds CSRF header. */
export function csrfHeaders() {
  const csrf = getCookie("csrf_token");
  return csrf ? { "X-CSRF-Token": csrf } : {};
}
