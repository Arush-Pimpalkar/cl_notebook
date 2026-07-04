# cl-notebook — production image. Next.js "standalone" output (see next.config.ts)
# yields a self-contained server; data (SQLite + uploads) lives on a mounted
# volume at DATA_DIR (/data), so the image itself stays stateless.

# ---- build ----
FROM node:26-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- run ----
FROM node:26-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV DATA_DIR=/data
ENV PORT=3000

# Non-root user owns the data volume.
RUN useradd -m app && mkdir -p /data && chown -R app:app /data
COPY --from=builder --chown=app:app /app/public ./public
COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static

USER app
EXPOSE 3000
VOLUME ["/data"]
CMD ["node", "server.js"]
