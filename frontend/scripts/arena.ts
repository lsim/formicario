// Headless battle runner for testing ants against each other.
//
// Usage (from frontend/):
//   yarn arena --ants MyAnt,SunMyre,borg --battles 20
//   yarn arena --ants MyAnt,SunMyre --battles 20 --mode duel
//
// Options:
//   --ants a,b,c     Ant ids (file names in ../ants without .js). First is the "subject".
//   --battles n      Number of battles (default 12)
//   --mode m         "ffa": all ants in every battle (default)
//                    "duel": subject vs each opponent separately, n battles each
//                    "solo": each ant alone on the same maps (compares economies; runs --turns)
//   --seed n         Base seed (default 1). Battle i uses seed + i.
//   --jobs n         Parallel worker processes (default: CPU count - 1)
//   --map a-b        Map size range (default 128-256, like the app's defaults)
//   --turns n        Timeout turn (default 20000, half time at half of it)
//   --verbose        Print one line per battle
//   --trace n        Print each team's ants/bases every n turns (to stderr)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const antsDir = join(here, '..', '..', 'ants');

type Opts = {
  ants: string[];
  battles: number;
  mode: 'ffa' | 'duel' | 'solo';
  seed: number;
  jobs: number;
  map: [number, number];
  turns: number;
  verbose: boolean;
  trace: number;
};

type BattleJob = { ants: string[]; seed: number };

type BattleResult = {
  seed: number;
  ants: string[];
  winner: string;
  turns: number;
  reason: string;
  mapWidth: number;
  mapHeight: number;
  scores: Record<
    string,
    {
      ants: number;
      bases: number;
      points: number;
      born: number;
      kill: number;
      killed: number;
      captured: number;
      lost: number;
    }
  >;
  disqualified: string[];
  ms: number;
};

function parseArgs(argv: string[]): Opts {
  const opts: Opts = {
    ants: [],
    battles: 12,
    mode: 'ffa',
    seed: 1,
    jobs: Math.max(1, availableParallelism() - 1),
    map: [128, 256],
    turns: 20000,
    verbose: false,
    trace: 0,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--ants') opts.ants = next().split(',');
    else if (a === '--battles') opts.battles = Number(next());
    else if (a === '--mode') opts.mode = next() as Opts['mode'];
    else if (a === '--seed') opts.seed = Number(next());
    else if (a === '--jobs') opts.jobs = Number(next());
    else if (a === '--map') opts.map = next().split('-').map(Number) as [number, number];
    else if (a === '--turns') opts.turns = Number(next());
    else if (a === '--verbose') opts.verbose = true;
    else if (a === '--trace') opts.trace = Number(next());
    else if (a === '--') continue;
    else throw new Error(`Unknown option ${a}`);
  }
  if (opts.ants.length < 2 && opts.mode !== 'solo')
    throw new Error('Need at least two ants (--ants a,b)');
  return opts;
}

// ---------------------------------------------------------------------------
// Worker: runs the battles it is given and prints results as JSON lines
// ---------------------------------------------------------------------------

async function runWorker(opts: Opts, jobs: BattleJob[]) {
  // Battle.ts logs on construction and on termination; keep stdout clean for results
  const realLog = console.log;
  console.log = () => {};
  console.debug = () => {};
  (globalThis as unknown as { postMessage: () => void }).postMessage = () => {};
  // safe-eval.ts shadows the worker's globals, which it finds on `self`. vite-node adds
  // globals like 'vite:server-context' that aren't valid parameter names, so filter them.
  const self: Record<string, unknown> = {};
  for (const key of Object.keys(globalThis)) {
    if (/^[A-Za-z_$][\w$]*$/.test(key)) self[key] = undefined;
  }
  (globalThis as unknown as { self: object }).self = self;

  const { Battle, produceBattleArgs } = await import('@/Battle.ts');
  const { instantiateParticipant } = await import('@/Game.ts');
  const { getRNG } = await import('@/prng.ts');

  const funcs = new Map<string, ReturnType<typeof instantiateParticipant>>();
  const funcFor = (id: string) => {
    if (!funcs.has(id)) {
      funcs.set(id, instantiateParticipant(readFileSync(join(antsDir, `${id}.js`), 'utf8')));
    }
    return funcs.get(id)!;
  };

  for (const job of jobs) {
    const start = Date.now();
    const rng = getRNG(job.seed);
    const args = produceBattleArgs(
      {
        statusInterval: -1,
        mapWidth: opts.map,
        mapHeight: opts.map,
        newFoodSpace: [10, 20],
        newFoodMin: [10, 30],
        newFoodDiff: [5, 20],
        // A solo battle ends at half time, so push it to the end
        halfTimeTurn: job.ants.length === 1 ? opts.turns : Math.floor(opts.turns / 2),
        halfTimePercent: 60,
        startAnts: [15, 40],
        timeOutTurn: opts.turns,
        winPercent: 75,
        numBattles: 1,
        numBattleTeams: job.ants.length,
        seed: job.seed,
        teams: [],
        fillers: [],
      },
      rng,
    );
    // Rotate who gets the centre base position (team 0) so no ant is favoured
    const rot = job.seed % job.ants.length;
    const order = job.ants.slice(rot).concat(job.ants.slice(0, rot));
    const battle = new Battle(
      args,
      order.map((id) => ({ id, func: funcFor(id) })),
      job.seed,
      0,
      job.seed,
    );

    // Count base captures per team
    const captured = new Array(order.length + 1).fill(0);
    const lost = new Array(order.length + 1).fill(0);
    const internals = battle as unknown as { captureBase: (a: number, d: number) => void };
    const captureBase = internals.captureBase.bind(battle);
    internals.captureBase = (attacker: number, defender: number) => {
      captured[attacker]++;
      lost[defender]++;
      captureBase(attacker, defender);
    };

    // Drive the battle synchronously (Battle.run() sleeps between turns for the UI)
    let reason = 'not-terminated';
    while (reason === 'not-terminated') {
      battle.doTurn();
      reason = battle.checkTermination();
      if (opts.trace && battle.currentTurn % opts.trace === 0) {
        const parts = battle.teams.map(
          (t) => `${t.id}=${t.numAnts}/${t.numBases}b/${t.numBorn}born`,
        );
        // Role histogram for ants whose brains have a numeric `role` field
        // (and their average distance from home, if the brain tracks x/y)
        const roles: Record<string, { n: number; d: number }> = {};
        for (const ant of battle.ants) {
          if (ant.alive && typeof ant.brain?.role === 'number') {
            const k = `${battle.teams[ant.team - 1].id}:${ant.brain.role}${ant.brain.carry ? 'c' : ''}${ant.brain.guard ? 'g' : ''}`;
            roles[k] ??= { n: 0, d: 0 };
            roles[k].n++;
            roles[k].d += Math.abs(ant.brain.x ?? 0) + Math.abs(ant.brain.y ?? 0);
          }
        }
        const roleText = Object.entries(roles)
          .map(([k, v]) => `${k}=${v.n}@${(v.d / v.n).toFixed(0)}`)
          .join(' ');
        // Debug counters an ant keeps in its queen's brain (`dbg` object), if any
        const dbg = battle.ants.find((a) => a.alive && a.brain?.role === 1 && a.brain?.dbg)?.brain
          .dbg;
        if (dbg) process.stderr.write(`  dbg ${JSON.stringify(dbg)}\n`);
        process.stderr.write(
          `seed ${job.seed} t${battle.currentTurn} food=${battle.numFood} ${parts.join(' ')} ${roleText}\n`,
        );
      }
    }
    // Make generateBattleSummary see the reason
    (battle as unknown as { terminationReason: string }).terminationReason = reason;
    const summary = battle.generateBattleSummary();

    const scores: BattleResult['scores'] = {};
    battle.teams.forEach((t, i) => {
      scores[t.id] = {
        captured: captured[i + 1],
        lost: lost[i + 1],
        ants: t.numAnts,
        bases: t.numBases,
        points: t.numAnts + 75 * t.numBases,
        born: t.numBorn,
        kill: t.kill,
        killed: t.killed,
      };
    });
    const result: BattleResult = {
      seed: job.seed,
      ants: job.ants,
      winner: summary.winner,
      turns: battle.currentTurn,
      reason,
      mapWidth: args.mapWidth,
      mapHeight: args.mapHeight,
      scores,
      disqualified: battle.disqualifiedTeams.map((d) => `${d.teamId}: ${d.reason}`),
      ms: Date.now() - start,
    };
    realLog(JSON.stringify(result));
  }
}

// ---------------------------------------------------------------------------
// Coordinator: splits battles across worker processes and summarises
// ---------------------------------------------------------------------------

function planJobs(opts: Opts): BattleJob[] {
  const jobs: BattleJob[] = [];
  if (opts.mode === 'solo') {
    for (const ant of opts.ants) {
      for (let i = 0; i < opts.battles; i++) jobs.push({ ants: [ant], seed: opts.seed + i });
    }
  } else if (opts.mode === 'ffa') {
    for (let i = 0; i < opts.battles; i++) jobs.push({ ants: opts.ants, seed: opts.seed + i });
  } else {
    const [subject, ...opponents] = opts.ants;
    for (const opp of opponents) {
      for (let i = 0; i < opts.battles; i++) {
        jobs.push({ ants: [subject, opp], seed: opts.seed + i });
      }
    }
  }
  return jobs;
}

function runShard(argv: string[], jobs: BattleJob[], onResult: (r: BattleResult) => void) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      join(here, '..', 'node_modules', '.bin', 'vite-node'),
      [fileURLToPath(import.meta.url), '--', ...argv],
      {
        cwd: join(here, '..'),
        env: { ...process.env, ARENA_JOBS: JSON.stringify(jobs) },
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    );
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('{')) onResult(JSON.parse(line));
      }
    });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker exit ${code}`))));
  });
}

function pct(n: number, d: number) {
  return d ? `${((100 * n) / d).toFixed(0)}%`.padStart(4) : '   -';
}

function summarise(opts: Opts, results: BattleResult[]) {
  const groups = new Map<string, BattleResult[]>();
  for (const r of results) {
    const key =
      opts.mode === 'duel'
        ? `${r.ants[0]} vs ${r.ants[1]}`
        : opts.mode === 'solo'
          ? `Solo ${r.ants[0]}`
          : 'Free-for-all';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  for (const [key, rs] of groups) {
    const ids = rs[0].ants;
    console.log(`\n${key} (${rs.length} battles)`);
    console.log(
      `  ${'ant'.padEnd(12)} ${'wins'.padStart(5)} ${'win%'.padStart(5)} ${'avgPts'.padStart(7)} ${'avgBases'.padStart(8)} ${'avgBorn'.padStart(7)} ${'kills'.padStart(6)} ${'deaths'.padStart(6)} ${'capt'.padStart(5)} ${'lost'.padStart(5)}`,
    );
    const rows = ids.map((id) => {
      const wins = rs.filter((r) => r.winner === id).length;
      const avg = (f: (s: BattleResult['scores'][string]) => number) =>
        rs.reduce((a, r) => a + f(r.scores[id]), 0) / rs.length;
      return {
        id,
        wins,
        pts: avg((s) => s.points),
        bases: avg((s) => s.bases),
        born: avg((s) => s.born),
        kill: avg((s) => s.kill),
        killed: avg((s) => s.killed),
        captured: avg((s) => s.captured),
        lost: avg((s) => s.lost),
      };
    });
    rows.sort((a, b) => b.wins - a.wins || b.pts - a.pts);
    for (const row of rows) {
      console.log(
        `  ${row.id.padEnd(12)} ${String(row.wins).padStart(5)} ${pct(row.wins, rs.length).padStart(5)} ${row.pts.toFixed(0).padStart(7)} ${row.bases.toFixed(1).padStart(8)} ${row.born.toFixed(0).padStart(7)} ${row.kill.toFixed(0).padStart(6)} ${row.killed.toFixed(0).padStart(6)} ${row.captured.toFixed(1).padStart(5)} ${row.lost.toFixed(1).padStart(5)}`,
      );
    }
    const draws = rs.filter((r) => r.winner === 'Draw').length;
    const avgTurns = rs.reduce((a, r) => a + r.turns, 0) / rs.length;
    const reasons: Record<string, number> = {};
    rs.forEach((r) => (reasons[r.reason] = (reasons[r.reason] ?? 0) + 1));
    console.log(
      `  draws ${draws}, avg turns ${avgTurns.toFixed(0)}, endings ${Object.entries(reasons)
        .map(([k, v]) => `${k}:${v}`)
        .join(' ')}`,
    );
    const dq = rs.flatMap((r) => r.disqualified);
    if (dq.length) console.log(`  DISQUALIFIED: ${[...new Set(dq)].join('; ')}`);
  }
}

async function main() {
  const argv = process.argv.slice(2).filter((a) => a !== '--');
  const opts = parseArgs(argv);

  if (process.env.ARENA_JOBS) {
    await runWorker(opts, JSON.parse(process.env.ARENA_JOBS));
    return;
  }

  const jobs = planJobs(opts);
  const shards: BattleJob[][] = Array.from({ length: Math.min(opts.jobs, jobs.length) }, () => []);
  jobs.forEach((j, i) => shards[i % shards.length].push(j));

  const results: BattleResult[] = [];
  const start = Date.now();
  await Promise.all(
    shards.map((shard) =>
      runShard(argv, shard, (r) => {
        results.push(r);
        if (opts.verbose) {
          const pts = r.ants.map((id) => `${id}=${r.scores[id].points}`).join(' ');
          console.log(
            `seed ${String(r.seed).padStart(4)} ${r.mapWidth}x${r.mapHeight} ${String(r.turns).padStart(5)}t ${r.reason.padEnd(20)} winner ${r.winner.padEnd(10)} ${pts} (${(r.ms / 1000).toFixed(1)}s)`,
          );
        } else {
          process.stderr.write('.');
        }
      }),
    ),
  );
  if (!opts.verbose) process.stderr.write('\n');
  summarise(opts, results);
  console.log(`\n${results.length} battles in ${((Date.now() - start) / 1000).toFixed(0)}s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
