// Browser requests to the application's own host are same-origin, including
// loopback aliases, LAN addresses, and the backend's production static site.
export function isAllowedOrigin(request, configuredOrigins) {
  const origin = request.headers.origin;
  if (!origin || configuredOrigins.includes(origin)) return true;
  try {
    const url = new URL(origin);
    const protocol = request.socket?.encrypted ? 'https:' : 'http:';
    return url.origin === origin && url.protocol === protocol && url.host === request.headers.host;
  } catch { return false; }
}
