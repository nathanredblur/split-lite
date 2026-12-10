# Split Lite: the server (server/) with the web app (the Expo web export of mobile/) at /.

# The web export is plain files, the same for every platform: build it once, natively, instead of
# under QEMU for each one.
FROM --platform=$BUILDPLATFORM node:22.22.3-trixie-slim AS web

WORKDIR /build
# mobile/ has no packageManager field: use the pnpm that server/ pins.
RUN corepack enable && corepack prepare pnpm@10.32.0 --activate

# The app imports shared code and Prisma's generated types from server/.
COPY server/package.json server/pnpm-lock.yaml server/prisma.config.ts server/tsconfig.json server/
COPY server/prisma server/prisma
RUN cd server && pnpm install --frozen-lockfile

COPY mobile/package.json mobile/pnpm-lock.yaml mobile/.npmrc mobile/
RUN cd mobile && pnpm install --frozen-lockfile

COPY server/src server/src
COPY mobile mobile
RUN cd mobile && npx expo export --platform web --output-dir /build/web

FROM node:22.22.3-trixie-slim

WORKDIR /app
RUN corepack enable

COPY server/package.json server/pnpm-lock.yaml server/prisma.config.ts server/tsconfig.json ./
COPY server/prisma ./prisma
RUN pnpm install --frozen-lockfile --prod

COPY server/src ./src
COPY --from=web /build/web ./web

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_URL=file:/app/data/split-lite.db
ENV WEB_DIR=/app/web
VOLUME /app/data
EXPOSE 3000

CMD ["pnpm", "start"]
