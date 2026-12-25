# syntax=docker/dockerfile:1
# Production image: builds the API and web app; the API serves the SPA on one origin.
FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache openssl tini && addgroup -S lifeos && adduser -S lifeos -G lifeos
ENV NODE_ENV=production WEB_DIST_DIR=/app/web
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @lifeos/api --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/apps/api/prisma apps/api/prisma
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/apps/web/dist web
USER lifeos
EXPOSE 8080
WORKDIR /app/apps/api
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
