/**
 * Returns the API base URL for use in fetch() calls.
 *
 * In the browser: always '/api' — routes through the Next.js rewrite proxy
 * so the httpOnly auth cookie is same-origin and not blocked as third-party.
 *
 * During SSR / local dev without the proxy: uses NEXT_PUBLIC_API_URL.
 */
export const apiBase =
  typeof window !== 'undefined'
    ? '/api'
    : (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');
