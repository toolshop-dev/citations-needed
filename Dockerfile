FROM node:24-alpine AS web-build
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# web/vite.config.ts imports ../server/src; server/package.json supplies the "type": "module" those files need.
COPY server/package.json /src/server/package.json
COPY server/src /src/server/src
RUN npm run build

FROM node:24-alpine AS server-build
WORKDIR /src/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=server-build /src/server/package.json ./
COPY --from=server-build /src/server/node_modules ./node_modules
COPY --from=server-build /src/server/dist ./dist
COPY --from=server-build /src/server/drizzle ./drizzle
COPY --from=web-build /src/web/dist /app/web/dist
USER node
EXPOSE 3000
# Migrations run in the compose "migrate" service, not on every start. See compose.yaml.
CMD ["node", "dist/index.js"]
