FROM node:26-bookworm-slim AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# O Node 25+ não traz o corepack: instalado na versão fixa para respeitar o packageManager.
RUN npm install --global corepack@0.36.0 && corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
# Sem porta e sem healthcheck HTTP: o processo termina com código diferente de zero quando falha.
ENTRYPOINT ["node", "dist/main.js"]
CMD ["--intervalo", "5"]
