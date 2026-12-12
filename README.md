<img src="/images/ants-magnifier.png" alt="Three old ant factions duking it out" style="" />

# Formicario

This ancient programming game was popularized by the myrekrig.dk community in Aarhus, Denmark in the late 20th century. 

This project aims to recreate the game using modern web technologies. 

## The name

`Formicario` is a play on the word `Formicarium` (ant vivarium) with a nod to the excellent game Factorio.

## The game

**Formicario** is a programming game, i.e., a competition where each participant writes a program, after which the programs play against each other. The background story is as follows:

A series of mutually hostile ant colonies are established simultaneously on the surface of a torus (i.e., on a rectangular area where opposite sides meet each other). Scattered across this torus, there are piles of food that the ants can collect and bring back to their base, whereby new ants are born. Inevitably, violent confrontations arise between the different ant races in their struggle for survival and conquest...

The purpose of the game is, in other words, to program an ant algorithm that can most efficiently manage food collection, communication between the ants, as well as protection against and combat with the hostile ant teams.

## The rules

Available in [English](Gospel/english/Rules.md) and the original [Danish](Gospel/original/Regler.md).

The original C programming guide is also available in [English](Gospel/english/OriginalProgrammingGuide.md) and the original [Danish](Gospel/original/OriginalProgrammingGuide.md).

Note that the syntax looks slightly different in javascript. But there are lots of examples available in the **ants** folder for inspiration. Ranging from the banal to the downright mystical.

## The history

Myrekrig had its heyday around 2000. It was developed by Aske Simon Christensen and received updates while he was still at the computer science department at Aarhus University. Lots of nerd cred befell those who managed to top the charts on http://myrekrig.dk in those days.

## Development

The project has two parts:

- `frontend/`: the Vue 3 game and editor (Vite, TypeScript). Battles run
  entirely in the browser.
- `backend/`: a small Deno server for accounts, publishing teams and rankings,
  storing its data in Deno KV.

### Setup

Tool versions (Node, Deno, Yarn, just) are pinned in `mise.toml`. With
[mise](https://mise.jdx.dev) installed, run from the repo root:

```sh
mise install
just setup
```

`mise.toml` also provides a dev-only `JWT_ROOT_SECRET` for the backend. Put any
real secrets (such as `RESEND_API_KEY` for login emails) in `mise.local.toml`,
which is gitignored.

Before running the backend for the first time, generate the hashes of the
built-in teams:

```sh
cd backend && deno task build-built-in-hashes
```

### Common tasks

Run these from the repo root with [just](https://just.systems) (`just` on its
own lists all recipes):

| Command | What it does |
| --- | --- |
| `just dev` | Runs the backend (port 8088) and frontend (http://localhost:4243) together |
| `just backend` / `just frontend` | Runs one of them |
| `just test` | Runs the backend and frontend tests |
| `just check` | Type-checks, lints and checks formatting for both parts |
| `just build` | Production build of the frontend |
| `just docker-up` | Builds and runs the backend container locally |

The frontend talks to the backend address in `frontend/.env`. In development,
`frontend/.env.local` (gitignored) overrides it to point at the local backend:

```sh
VITE_SSL_BACKEND=false
VITE_BACKEND_HOST=localhost:8088
```

## Deployment

The frontend is published to GitHub Pages by `.github/workflows/ci.yml`. The
backend is built as a Docker image by `.github/workflows/backend-image.yml` and
runs on a self-hosted server. See [backend/README.md](backend/README.md) for the
server setup.
