## Tasks

Run from the repo root with [just](https://just.systems) (tools and a dev
`JWT_ROOT_SECRET` come from `mise.toml`):

- `just backend` to start the server on port 8088 (`just dev` also starts the
  frontend)
- `just test-backend` to run tests
- `just check` to type-check, lint and check formatting

Or directly with Deno from this directory:

- `deno task build-built-in-hashes` to generate `src/built-in-hashes.ts` (needed
  once before first run)
- `JWT_ROOT_SECRET="foo bar baz" deno task dev` to start the server
- `deno test --unstable-kv --allow-net --allow-env --allow-read` to run tests
- `deno check src/ test/`, `deno lint` and `deno fmt` to type-check, lint and
  format the code

## Deploy

The backend runs as a Docker container, built from the repo root with
`backend/Dockerfile` and run with `compose.yaml`:

1. Create `.env` in the repo root with `JWT_ROOT_SECRET=...` and (optionally,
   for login emails) `RESEND_API_KEY=...`
2. Run `docker compose up -d --build` (or `just docker-up`)

The container listens on `127.0.0.1:8088` and stores its Deno KV database in the
`kv-data` volume. Put a TLS reverse proxy in front of it that also forwards
WebSocket upgrades (for `/subscribe`), and point `VITE_BACKEND_HOST` in
`frontend/.env` at its domain.

## TODO
