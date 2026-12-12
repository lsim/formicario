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

On every push to `main` that touches the backend, the
`.github/workflows/backend-image.yml` workflow tests the backend, builds
`backend/Dockerfile` and pushes it to `ghcr.io/lsim/formicario-backend` (tagged
`latest` and with the commit SHA). The server polls for new images with a
systemd timer and restarts the container when one appears.

One-time server setup:

1. Clone the repo to `/opt/formicario` (or edit `WorkingDirectory` in
   `deploy/formicario-update.service`)
2. Create `.env` in the repo root with `JWT_ROOT_SECRET=...` and (optionally,
   for login emails) `RESEND_API_KEY=...`
3. Install and start the update timer:
   ```sh
   sudo cp deploy/formicario-update.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now formicario-update.timer
   ```
   The first run pulls the image and starts the container. Check it with
   `systemctl list-timers formicario-update` and
   `journalctl -u formicario-update`.

The image on ghcr.io is private when first pushed. Either make the package
public in its GitHub package settings, or run `docker login ghcr.io` on the
server with a token that has the `read:packages` scope.

The container listens on `127.0.0.1:8088` and stores its Deno KV database in the
`kv-data` volume. Put a TLS reverse proxy in front of it that also forwards
WebSocket upgrades (for `/subscribe`), and point `VITE_BACKEND_HOST` in
`frontend/.env` at its domain.

To build and run the image locally instead, use `just docker-up`.

## TODO
