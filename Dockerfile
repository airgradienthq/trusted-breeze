FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY nest-cli.json tsconfig*.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package*.json /app/tsconfig*.json ./
COPY --from=build /app/dist ./dist
# The same image runs the app and Knex's TypeScript CLI (including ts-node).
COPY --from=build /app/node_modules ./node_modules
COPY src/config ./src/config
COPY src/database/contract.ts ./src/database/contract.ts
COPY database/migrations ./database/migrations
COPY knexfile.ts ./
USER node
CMD ["node", "dist/main"]
