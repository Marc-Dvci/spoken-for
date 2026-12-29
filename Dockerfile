# demo: the site with its example, no keys. app: the same site with your keys, camera and meetings included.
FROM node:22-bookworm-slim AS build
RUN install -d -o node /app
WORKDIR /app
USER node
COPY --chown=node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node . .
RUN npm run build

FROM build AS app
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
USER node
ENV WRANGLER_SEND_METRICS=false
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["sh", "-c", "printf 'SIGN_SPEAK_API_KEY=%s\\nMODEL_API_KEY=%s\\n' \"$SIGN_SPEAK_API_KEY\" \"$MODEL_API_KEY\" > .dev.vars; npx wrangler dev --port 8790 --ip 127.0.0.1 & exec npx vite preview --port 8080 --host 0.0.0.0"]

FROM nginxinc/nginx-unprivileged:1.29-alpine AS demo
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
