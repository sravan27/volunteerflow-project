/** @type {import('next').NextConfig} */
const path = require('path');
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});
const { withSentryConfig } = require('@sentry/nextjs');

// Build CSP — self-hosted fonts (next/font) mean no Google Fonts CDN needed.
// 'unsafe-inline' for styles is required by Tailwind CSS class injection.
// 'unsafe-eval' is required by Next.js in development only.
const isDev = process.env.NODE_ENV !== 'production';

// Extract the backend origin so direct cross-origin API calls are allowed.
// NEXT_PUBLIC_API_URL may include a path (e.g. https://api.example.com/api),
// so we extract just the origin portion.
const _rawApiUrl = process.env.NEXT_PUBLIC_API_URL || '';
let _apiOrigin = '';
try { _apiOrigin = _rawApiUrl ? new URL(_rawApiUrl).origin : ''; } catch {}
// Only add if it's a real different origin (not localhost 'null' or same-origin).
const _extraConnectSrc = (_apiOrigin && _apiOrigin !== 'null') ? ` ${_apiOrigin}` : '';

const cspDirectives = [
  "default-src 'self'",
  // Scripts: self + Stripe + PayPal + Vercel analytics
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://js.stripe.com https://www.paypal.com https://www.sandbox.paypal.com https://va.vercel-scripts.com`,
  // Styles: self + inline (Tailwind / emotion)
  "style-src 'self' 'unsafe-inline'",
  // Images: self + data URIs (inline images, QR codes) + Supabase Storage
  "img-src 'self' data: blob: https://*.supabase.co",
  // Fonts: self only (next/font self-hosts all fonts)
  "font-src 'self'",
  // XHR / fetch: self + backend API origin + Stripe + PayPal + Vercel + Sentry
  `connect-src 'self'${_extraConnectSrc} https://api.stripe.com https://www.paypal.com https://www.sandbox.paypal.com https://va.vercel-scripts.com https://o0.ingest.sentry.io`,
  // iframes: Stripe payment elements + PayPal checkout
  "frame-src https://js.stripe.com https://hooks.stripe.com https://www.paypal.com https://www.sandbox.paypal.com",
  // Never allow plugins
  "object-src 'none'",
  // Prevent base tag hijacking
  "base-uri 'self'",
  // Disallow form submissions to third parties
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
  {
    key: 'X-Frame-Options',
    value: 'SAMEORIGIN',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'Content-Security-Policy',
    value: cspDirectives,
  },
];

// Strip any trailing /api path so the rewrite destination becomes
// ${BACKEND_URL}/api/:path* without doubling the /api segment.
const BACKEND_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/api\/?$/, '');

const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  experimental: {
    outputFileTracingRoot: path.join(__dirname),
    outputFileTracingExcludes: {
      '*': [
        'node_modules/@swc/core-linux-x64-gnu/**',
        'node_modules/@swc/core-linux-x64-musl/**',
        'node_modules/@swc/core-darwin-x64/**',
        'node_modules/@swc/core-darwin-arm64/**',
        'node_modules/esbuild/**',
        'node_modules/webpack/**',
        'node_modules/rollup/**',
        'node_modules/terser/**',
      ],
    },
  },
  async redirects() {
    return [
      { source: '/workflows', destination: '/automations', permanent: true },
      { source: '/workflows/:path*', destination: '/automations/:path*', permanent: true },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${BACKEND_URL}/api/:path*`,
      },
    ];
  },
  headers: async () => [
    {
      // Apply security headers to all routes
      source: '/(.*)',
      headers: securityHeaders,
    },
    {
      // Allow /embed/* pages to be embedded in third-party iframes
      source: '/embed/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'ALLOWALL' },
        { key: 'Content-Security-Policy', value: "frame-ancestors *" },
      ],
    },
  ],
  // Prevent the Next.js version from being exposed in response headers
  poweredByHeader: false,
};

const baseConfig = withBundleAnalyzer(nextConfig);

// Sentry is opt-in: only active when NEXT_PUBLIC_SENTRY_DSN is set.
// When the DSN is absent (CI, local dev without Sentry) the build proceeds normally.
module.exports = process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(baseConfig, {
      silent: true,           // suppress Sentry CLI output in CI
      hideSourceMaps: true,   // don't expose source maps in production bundle
      widenClientFileUpload: true,
      disableLogger: true,
    })
  : baseConfig;
