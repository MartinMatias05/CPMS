// The Vite proxy forwards the browser Origin unchanged. Accept only explicitly
// configured origins and exact loopback aliases in local development.
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
export function allowedOrigins(cfg) {
  const origins = new Set([cfg.origin]);
  const frontend = new URL(cfg.origin);
  const local = !cfg.production && loopback.has(frontend.hostname) && ['localhost','127.0.0.1','::1'].includes(cfg.HOST);
  if (local) {
    for (const host of loopback) {
      origins.add(`${frontend.protocol}//${host}${frontend.port ? ':' + frontend.port : ''}`);
      // Swagger is served by Express itself, not just via Vite.
      if (cfg.docs && Number.isInteger(cfg.PORT)) origins.add(`http://${host}:${cfg.PORT}`);
    }
  }
  return origins;
}
export function verifyMutation({origin, fetchSite, verification, json}, origins) {
  if (fetchSite === 'cross-site' || (origin !== undefined && !origins.has(origin))) {
    return {status:403,error:'Cross-origin request rejected.'};
  }
  // Non-browser API clients (e.g. curl) may omit Origin, but still must send
  // the custom header. Browser cross-origin scripts cannot send it without CORS.
  if (verification !== '1') return {status:403,error:'Request verification header is required.'};
  if (!json) return {status:415,error:'Expected application/json.'};
  return null;
}
