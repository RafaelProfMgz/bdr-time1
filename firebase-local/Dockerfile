FROM node:25-bookworm-slim

RUN npm install --global firebase-tools@15.36.0 \
    && mkdir /app /dados \
    && chown node:node /app /dados
WORKDIR /app
COPY firebase.json .
USER node
ENV CI=true

CMD ["firebase", "emulators:start", "--only", "auth", "--project", "demo-traco", "--import", "/dados/auth", "--export-on-exit"]
