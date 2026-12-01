/** Sessions are carried by HttpOnly cookies, never URLs or browser storage. */
export function rememberAqSession(_token: string) { /* Cookie set by the server. */ }
export function getAqSessionToken(): string | null { return null; }
export function clearAqSession() { /* Server logout clears the cookie. */ }
export async function aqFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(input, { ...init, headers, credentials: "same-origin" });
}
