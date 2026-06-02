/** @type {import('next').NextConfig} */
const fs = require('fs');
const path = require('path');
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});
const { withSentryConfig } = require('@sentry/nextjs');

// Detect whether next is hoisted to the workspace root (Vercel/monorepo) or
// installed locally (Docker standalone build). This determines both the tracing
// root and the path prefix used in outputFileTracingIncludes globs.
const workspaceRoot = path.join(__dirname, '..');
const nextHoistedAtRoot = fs.existsSync(path.join(workspaceRoot, 'node_modules', 'next'));
const tracingRoot = nextHoistedAtRoot ? workspaceRoot : __dirname;
const nmPrefix = 'node_modules';
// Vercel manages bundling itself — standalone output and file tracing overrides
// are only needed for Docker/self-hosted builds.
const isVercel = !!process.env.VERCEL;

// Strip any trailing /api path so the rewrite destination becomes
// ${BACKEND_URL}/api/:path* without doubling the /api segment.
const BACKEND_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/api\/?$/, '');

// WebSocket origin — same host as BACKEND_URL but with ws(s):// scheme.
// Required in connect-src so Socket.IO WebSocket connections aren't blocked by CSP.
const SOCKET_ORIGIN = BACKEND_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');

// Build CSP — self-hosted fonts (next/font) mean no Google Fonts CDN needed.
// 'unsafe-inline' for styles is required by Tailwind CSS class injection.
// 'unsafe-eval' is required by Next.js in development only.
const isDev = process.env.NODE_ENV !== 'production';

const cspDirectives = [
  "default-src 'self'",
  // Scripts: self + Stripe + PayPal + Vercel analytics
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://js.stripe.com https://www.paypal.com https://www.sandbox.paypal.com https://va.vercel-scripts.com https://web.squarecdn.com https://sandbox.web.squarecdn.com https://js.squareup.com https://sandbox.js.squareup.com https://www.youtube.com https://s.ytimg.com https://player.vimeo.com https://f.vimeocdn.com`,
  // Styles: self + inline (Tailwind / emotion)
  "style-src 'self' 'unsafe-inline' https://*.squarecdn.com",
  // Images: self + data URIs (inline images, QR codes) + Supabase Storage
  "img-src 'self' data: blob: https://*.supabase.co https://www.paypalobjects.com https://*.squarecdn.com https://i.ytimg.com https://*.vimeocdn.com",
  // Fonts: self only (next/font self-hosts all fonts)
  "font-src 'self' https://*.squarecdn.com https://d1g145x70srn7h.cloudfront.net data:",
  // XHR / fetch + WebSocket: self + backend API (http and ws) + Stripe + PayPal + Vercel + Sentry
  `connect-src 'self' ${BACKEND_URL} ${SOCKET_ORIGIN} https://*.supabase.co https://api.stripe.com https://www.paypal.com https://www.sandbox.paypal.com https://va.vercel-scripts.com https://*.ingest.sentry.io https://*.squareup.com https://*.squarecdn.com https://pci-connect.squareup.com https://pci-connect.squareupsandbox.com https://www.youtube.com https://player.vimeo.com https://*.vimeocdn.com`,
  // iframes: Stripe payment elements + PayPal checkout + training video embeds (YouTube/Vimeo)
  "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://www.paypal.com https://www.sandbox.paypal.com https://*.squarecdn.com https://*.squareup.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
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

const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  // standalone output bundles all required files for Docker/self-hosted serving.
  // Disabled on Vercel: Vercel manages its own bundling and standalone mode
  // causes "Cannot find module next/dist/compiled/next-server/server.runtime.prod.js"
  // because Vercel's noop.js wrapper can't resolve next from the tracing root.
  ...(!isVercel && { output: 'standalone' }),
  experimental: {
    ...(!isVercel && {
      // Root the file tracer at wherever `next` actually lives.
      outputFileTracingRoot: tracingRoot,
      // Explicitly include packages Next.js loads dynamically at runtime.
      outputFileTracingIncludes: {
        '/**': [
          `${nmPrefix}/next/dist/compiled/next-server/**`,
          `${nmPrefix}/styled-jsx/**`,
        ],
      },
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
    }),
  },
  async redirects() {
    return [
      { source: '/workflows', destination: '/automations', permanent: true },
      { source: '/workflows/:path*', destination: '/automations/:path*', permanent: true },
      { source: '/landing', destination: '/', permanent: true },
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
