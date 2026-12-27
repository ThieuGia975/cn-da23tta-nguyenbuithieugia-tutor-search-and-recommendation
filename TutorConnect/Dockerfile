FROM node:22-bookworm-slim AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-bookworm-slim AS backend
WORKDIR /build/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 STATIC_DIR=/app/frontend
WORKDIR /app
COPY --from=backend --chown=node:node /build/backend/node_modules /app/node_modules
COPY --from=backend --chown=node:node /build/backend/package.json /app/package.json
COPY --from=backend --chown=node:node /build/backend/dist /app/dist
COPY --from=frontend --chown=node:node /build/frontend/dist /app/frontend
RUN install -d -m 0700 -o node -g node /app/private-objects
USER node
EXPOSE 3000
CMD ["node","dist/server.js"]
