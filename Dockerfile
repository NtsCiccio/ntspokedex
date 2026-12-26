# Always runs on the builder's own architecture instead of emulating the target. The output fits
# both: the only native module, better-sqlite3, ships its binaries for every platform.
FROM --platform=$BUILDPLATFORM node:24-bookworm AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build && pnpm --dir server build
# only the server's production dependencies: installing in the workspace would ship the client's too
RUN pnpm --filter ntspokedex-server deploy --prod --legacy /out
RUN mkdir /data

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/pokedex.sqlite \
    BACKUP_DIR=/data/backups \
    WEB_DIR=/app/web
WORKDIR /app/server
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/server/drizzle ./drizzle
COPY --from=build /app/dist /app/web
COPY --from=build --chown=node:node /data /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/index.js"]
