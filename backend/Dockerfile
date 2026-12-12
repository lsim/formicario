# Build from the repo root: docker build -f backend/Dockerfile .
# (the built-in team hashes are generated from ../ants)
FROM denoland/deno:2.9.8

RUN mkdir /data && chown deno:deno /data
USER deno

WORKDIR /app/backend
COPY --chown=deno:deno backend/deno.json backend/deno.lock ./
RUN deno install --frozen

COPY --chown=deno:deno ants /app/ants
COPY --chown=deno:deno backend/ ./
RUN deno task build-built-in-hashes && deno cache --frozen src/main.ts

ENV KV_PATH=/data/formicario.sqlite3
VOLUME /data
EXPOSE 8088

CMD ["deno", "run", "--frozen", "--unstable-kv", "--allow-net", "--allow-env", "--allow-read", "--allow-write=/data", "src/main.ts"]
