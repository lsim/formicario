# List available recipes
default:
    @just --list

# Install tools and dependencies
setup:
    mise install
    cd frontend && yarn install

# Run backend and frontend together (Ctrl-C stops both)
[parallel]
dev: backend frontend

# Run the Deno backend on :8088 with file watching
backend:
    cd backend && deno task dev

# Run the Vite dev server on :4243
frontend:
    cd frontend && yarn dev

# Run all tests once
test: test-backend test-frontend

test-backend:
    cd backend && deno test --unstable-kv --allow-net --allow-env --allow-read

test-frontend:
    cd frontend && yarn vitest run

# Type-check and lint everything
check:
    cd frontend && yarn type-check && yarn lint
    cd backend && deno check src/ test/ && deno lint && deno fmt --check

# Production build of the frontend
build:
    cd frontend && yarn build

# Build the backend Docker image
docker-build:
    docker compose build

# Run the backend container in the background (reads secrets from ./.env)
docker-up:
    docker compose up -d --build
