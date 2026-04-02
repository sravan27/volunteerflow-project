FROM node:24-alpine

# Run as non-root for reduced attack surface
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Install dependencies before copying source so layer is cached between code-only changes
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Copy application source (node_modules and .env excluded via .dockerignore)
COPY src ./src

# Correct ownership
RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 3001

# Liveness probe: Express responds on /health within 5 s
# Uses node instead of wget — wget is not available in node:alpine images.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "src/index.js"]
