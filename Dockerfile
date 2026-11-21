# syntax=docker/dockerfile:1
#
# Single image for Render: the Next.js web app (public, on $PORT) and the NestJS
# API (private, 127.0.0.1:4000) run side by side. The browser only ever talks to
# Next.js, whose /api/v1 proxy forwards the shop's hostname to the API - so the
# API, which trusts that forwarded hostname, is never reachable from outside.
#
# Build args (Render passes service env vars of the same name automatically):
#   PLATFORM_HOST, PLATFORM_ROOT_DOMAIN, PLATFORM_NAME
# They are baked into the web app at build time; changing them needs a rebuild.

FROM node:22-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------- API
FROM base AS backend-build
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npx prisma generate && npm run build

# ---------------------------------------------------------------- web app
FROM base AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ARG PLATFORM_HOST
ARG PLATFORM_ROOT_DOMAIN
ARG PLATFORM_NAME=GoodsChit
ENV NEXT_PUBLIC_PLATFORM_HOST=$PLATFORM_HOST \
    NEXT_PUBLIC_PLATFORM_ROOT_DOMAIN=$PLATFORM_ROOT_DOMAIN \
    NEXT_PUBLIC_PLATFORM_NAME=$PLATFORM_NAME \
    NEXT_TELEMETRY_DISABLED=1
RUN if [ -z "$PLATFORM_HOST" ] || [ -z "$PLATFORM_ROOT_DOMAIN" ]; then \
      echo "PLATFORM_HOST and PLATFORM_ROOT_DOMAIN must be set (build args / Render env vars)" >&2; exit 1; \
    fi \
 && npm run build

# ---------------------------------------------------------------- runtime
FROM base AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    BACKEND_URL=http://127.0.0.1:4000
WORKDIR /app

# API: compiled code + node_modules (keeps the Prisma CLI for `migrate deploy` at start-up).
COPY --from=backend-build /app/backend/package.json ./backend/package.json
COPY --from=backend-build /app/backend/node_modules ./backend/node_modules
COPY --from=backend-build /app/backend/dist ./backend/dist
COPY --from=backend-build /app/backend/prisma ./backend/prisma

# Web app: Next.js standalone server + static assets.
COPY --from=frontend-build /app/frontend/.next/standalone ./frontend/
COPY --from=frontend-build /app/frontend/.next/static ./frontend/.next/static

COPY docker/start.sh ./start.sh
RUN sed -i 's/\r$//' ./start.sh && chmod +x ./start.sh

USER node
EXPOSE 10000
CMD ["./start.sh"]
