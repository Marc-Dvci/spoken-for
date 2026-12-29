# demo: the site with its example, no keys. app: the same site with your keys, camera and meetings included.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM build AS app
ENV WRANGLER_SEND_METRICS=false
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
RUN chown -R node:node /app
USER node
CMD ["sh", "-c", "printf 'SIGN_SPEAK_API_KEY=%s\\nMODEL_API_KEY=%s\\n' \"$SIGN_SPEAK_API_KEY\" \"$MODEL_API_KEY\" > .dev.vars; npx wrangler dev --port 8790 --ip 127.0.0.1 & exec npx vite preview --port 8080 --host 0.0.0.0"]

FROM build AS demo
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
USER node
CMD ["npx", "vite", "preview", "--port", "8080", "--host", "0.0.0.0"]
