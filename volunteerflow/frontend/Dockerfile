FROM node:24-alpine AS builder

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Install deps before copying source so this layer is cached between code-only changes
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ── Runtime image ──────────────────────────────────────────────────────────────
# next build with output: 'standalone' produces .next/standalone/ which bundles
# everything needed to run the server — no separate npm install required.
FROM node:24-alpine

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Copy the self-contained server bundle
COPY --from=builder /app/.next/standalone ./
# Static assets are not included in standalone; copy them separately
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "server.js"]
