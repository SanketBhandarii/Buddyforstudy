# Living Book — single Cloud Run service: API + pipeline + built web app.
FROM node:24-slim AS build
RUN npm install -g pnpm@9.4.0
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/scene/package.json packages/scene/
COPY packages/sdk/package.json packages/sdk/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY spikes/tracking/package.json spikes/tracking/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY packages ./packages
COPY apps ./apps
# the SDK first: its script-tag bundle (v1.js) and package tarball are served at /sdk/
RUN pnpm --filter @living-textbook/sdk build && pnpm --filter @living-book/web build && pnpm --filter @living-book/server build

FROM node:24-slim
RUN npm install -g pnpm@9.4.0
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/scene/package.json packages/scene/
COPY packages/sdk/package.json packages/sdk/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY spikes/tracking/package.json spikes/tracking/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @living-book/server... \
 && cd node_modules/.pnpm/sharp*/node_modules/sharp && npm run install --silent 2>/dev/null || true
RUN cd apps/server && pnpm exec playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/packages/sdk/dist ./packages/sdk/dist
COPY packages/scene/src ./packages/scene/src
COPY apps/server/assets ./apps/server/assets
COPY data/library ./data/library
WORKDIR /app/apps/server
ENV PORT=8080 WEB_DIST=/app/apps/web/dist SDK_DIST=/app/packages/sdk/dist LIBRARY_DIR=/app/data/library DATA_DIR=/tmp/unfold-data STORE=local
EXPOSE 8080
CMD ["node", "dist/index.mjs"]
