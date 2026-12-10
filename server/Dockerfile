FROM node:22.22.3-trixie-slim

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile --prod

COPY src ./src

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_URL=file:/app/data/split-lite.db
VOLUME /app/data
EXPOSE 3000

CMD ["pnpm", "start"]
