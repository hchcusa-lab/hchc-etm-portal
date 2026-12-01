/**
 * Shared HTTP policy for the API, Vite Preview and the published portal.
 * Do not use a meta CSP: it cannot protect framing or non-HTML responses.
 */
export function securityHeaders({ development = false } = {}) {
  const clerk = "https://*.clerk.accounts.dev https://*.clerk.com";
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    `frame-ancestors 'self'${development ? " https://replit.com https://*.replit.com https://*.replit.dev" : ""}`,
    "form-action 'self'",
    // Vite's React refresh preamble and Replit's development instrumentation
    // require inline scripts. The published build has no such exception.
    `script-src 'self' ${clerk} https://challenges.cloudflare.com https://www.youtube.com https://s.ytimg.com${development ? " 'unsafe-inline' https://replit.com https://replitcdn.com" : ""}`,
    // Clerk and the existing React components use runtime inline styles.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: https://img.clerk.com https://images.clerk.dev ${clerk} https://i.ytimg.com`,
    `connect-src 'self' ${clerk} https://clerk-telemetry.com https://challenges.cloudflare.com${development ? " https://replit.com wss://*.replit.dev ws://localhost:*" : ""}`,
    `frame-src 'self' ${clerk} https://accounts.google.com https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com`,
    "media-src 'self' blob:",
    // Clerk creates local blob workers for its session/browser checks.
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(development ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  return {
    "content-security-policy": csp,
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "x-dns-prefetch-control": "off",
    "x-permitted-cross-domain-policies": "none",
    // X-Frame-Options cannot allow the cross-origin Replit Preview iframe.
    ...(development ? {} : {
      "x-frame-options": "SAMEORIGIN",
      // Do not include subdomains: HCHC has separately managed services.
      "strict-transport-security": "max-age=31536000",
    }),
  };
}
