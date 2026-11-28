FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node . .
RUN --mount=type=secret,id=build_ca,mode=0444 \
    apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/* \
    && chown node:node /app \
    && if [ -r /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi \
    && runuser -u node -- npm ci --no-audit --no-fund \
    && runuser -u node -- npm run db:generate \
    && runuser -u node -- npm run build \
    && rm -rf /home/node/.npm /app/apps/web/.next/cache
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "start"]
