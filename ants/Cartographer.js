/*
 Cartographer - by Claude

 - A queen stays on the base and keeps a table of known food piles. Every ant that comes home
   hands over what it saw and gets its next task from her: the nearest pile that still needs
   workers, a siege of a known enemy base, or a scouting trip.
 - Scouts head for a random point within a radius that grows over time, then sweep sideways in
   a straight line (which sees 3 new squares per step). They come home with one piece of food
   and the size of the pile. Piles where our own ants already work are ignored, so known piles
   are not re-reported.
 - Workers note other piles they pass, and the one taking a pile's last piece reports it gone,
   so the queen never sends more workers than a pile can feed.
 - Fighting: an ant that moves onto a square kills every enemy there, and a standing ant
   usually strikes before an approaching one can. So every ant attacks adjacent enemies (bases
   first), then stands guard for a long while instead of walking on into more enemies.
 - Taking an enemy base: the capturing ant runs home with its location, and the queen besieges
   it with one camper on each neighbouring square, killing whatever appears on the base. Each
   camper serves a limited shift, so the siege can't swallow the army.
*/
function Cartographer(squareData, antInfo) {
  if (!squareData) {
    return {
      brainTemplate: {
        random: 0,
        role: 0, // 0 newborn, 1 queen, 2 scout, 3 worker, 4 returning, 5 raider, 6 camper
        x: 0, // position relative to home base
        y: 0,
        tx: 0, // current target
        ty: 0,
        sx: 0, // where the current leg started (for straight-line walking)
        sy: 0,
        carry: 0,
        legs: 0, // scout: legs left (out, then sweep)
        radius: 0, // scout: sweep length
        guard: 0, // turns left standing guard after a fight
        // Reports carried home to the queen
        rx: 0, // food pile sighting
        ry: 0,
        rn: 0,
        gx: 0, // pile at gx,gy is used up
        gy: 0,
        gone: 0,
        ebx: 0, // captured enemy base
        eby: 0,
        eb: 0,
        // Queen-only state
        turn: 0,
        assigned: 0,
        piles: 0,
        px: new Array(48).fill(0),
        py: new Array(48).fill(0),
        pn: new Array(48).fill(0), // workers still to send
        bases: 0,
        bx: new Array(4).fill(0),
        by: new Array(4).fill(0),
        campUntil: new Array(16).fill(0), // per base, 4 camp posts: turn when the shift ends
      },
      name: 'Cartographer',
      color: '#2E86AB',
      description: 'Queen-coordinated foragers, sweeping scouts, ambushing guards and base sieges',
    };
  }

  const QUEEN = 1,
    SCOUT = 2,
    WORKER = 3,
    RETURN = 4,
    RAIDER = 5,
    CAMPER = 6;
  const MAXPILES = 48,
    MAXBASES = 4;
  // Scouting radius: starts at RADIUS0, grows by 1 every RGROW turns, up to RMAX
  const RADIUS0 = 60,
    RGROW = 15,
    RMAX = 120;
  const GUARDTIME = 1000;
  // After RAIDFROM turns, known enemy bases are besieged by one camper on each neighbouring
  // square, serving CAMPSHIFT turns (a dead camper's post is refilled when its shift ends)
  const RAIDFROM = 300,
    CAMPSHIFT = 600;
  const CAMPX = [1, 0, -1, 0],
    CAMPY = [0, 1, 0, -1];

  const brains = antInfo.brains;
  const me = brains[0];
  const here = squareData[0];

  function abs(a) {
    return a < 0 ? -a : a;
  }

  function rnd(n) {
    let r = me.random | 0;
    r ^= r << 13;
    r ^= r >>> 17;
    r ^= r << 5;
    me.random = r;
    return (r >>> 0) % n | 0;
  }

  function step(dir) {
    if (dir === 1) me.x++;
    else if (dir === 2) me.y++;
    else if (dir === 3) me.x--;
    else if (dir === 4) me.y--;
    return dir;
  }

  // Direction that keeps us closest to the straight line from (sx,sy) to (tx,ty)
  function dirTo(tx, ty) {
    const dx = tx - me.x,
      dy = ty - me.y;
    if (dx === 0 && dy === 0) return 0;
    const ldx = abs(tx - me.sx) || 1,
      ldy = abs(ty - me.sy) || 1;
    // Move along the axis whose remaining share of the leg is largest
    if (dy === 0 || (dx !== 0 && abs(dx) * ldy >= abs(dy) * ldx)) return dx > 0 ? 1 : 3;
    return dy > 0 ? 2 : 4;
  }

  function setTarget(tx, ty) {
    me.tx = tx;
    me.ty = ty;
    me.sx = me.x;
    me.sy = me.y;
  }

  function goHome() {
    if (me.role !== RETURN) {
      me.role = RETURN;
      setTarget(0, 0);
    }
  }

  function findQueen() {
    for (let i = 1; i < here.numAnts; i++) {
      if (brains[i] && brains[i].role === QUEEN) return brains[i];
    }
    return null;
  }

  // Scout towards a random point at Manhattan distance r from (cx,cy), then sweep `sweep` steps
  function scoutTo(r, cx, cy, sweep) {
    const a = rnd(r + 1);
    me.role = SCOUT;
    me.legs = 2;
    me.radius = sweep;
    setTarget(cx + (rnd(2) ? a : -a), cy + (rnd(2) ? r - a : a - r));
  }

  // --- Queen bookkeeping (run by ants visiting the queen) ---

  function dist(q, i) {
    return abs(q.px[i]) + abs(q.py[i]);
  }

  function removePile(q, i) {
    q.piles--;
    q.px[i] = q.px[q.piles];
    q.py[i] = q.py[q.piles];
    q.pn[i] = q.pn[q.piles];
  }

  // n < 0 means the pile is gone
  function addPile(q, x, y, n) {
    for (let i = 0; i < q.piles; i++) {
      if (q.px[i] === x && q.py[i] === y) {
        if (n < 0) removePile(q, i);
        else if (n < q.pn[i]) q.pn[i] = n;
        return;
      }
    }
    if (n <= 0) return;
    // Make room by forgetting the farthest fully assigned pile
    if (q.piles >= MAXPILES) {
      let far = -1;
      for (let i = 0; i < q.piles; i++) {
        if (q.pn[i] <= 0 && (far < 0 || dist(q, i) > dist(q, far))) far = i;
      }
      if (far >= 0) removePile(q, far);
    }
    if (q.piles < MAXPILES) {
      q.px[q.piles] = x;
      q.py[q.piles] = y;
      q.pn[q.piles] = n;
      q.piles++;
    } else {
      // Still full: replace the farthest pile if this one is closer
      let far = 0;
      for (let i = 1; i < q.piles; i++) {
        if (dist(q, i) > dist(q, far)) far = i;
      }
      if (abs(x) + abs(y) < dist(q, far)) {
        q.px[far] = x;
        q.py[far] = y;
        q.pn[far] = n;
      }
    }
  }

  function addBase(q, x, y) {
    for (let i = 0; i < q.bases; i++) {
      if (abs(q.bx[i] - x) + abs(q.by[i] - y) < 3) return;
    }
    if (q.bases < MAXBASES) {
      q.bx[q.bases] = x;
      q.by[q.bases] = y;
      q.bases++;
    }
  }

  function consult(q) {
    // Hand over reports
    if (me.gone) {
      addPile(q, me.gx, me.gy, -1);
      me.gone = 0;
    }
    if (me.rn > 0) {
      addPile(q, me.rx, me.ry, me.rn);
      me.rn = 0;
    }
    if (me.eb) {
      addBase(q, me.ebx, me.eby);
      me.eb = 0;
    }
    me.carry = 0;
    q.assigned++;

    // Man any free camp post around known enemy bases
    if (q.turn > RAIDFROM) {
      for (let i = 0; i < q.bases * 4; i++) {
        if (q.campUntil[i] <= q.turn) {
          const b = (i / 4) | 0;
          // The shift includes the walk there
          q.campUntil[i] = q.turn + CAMPSHIFT + abs(q.bx[b]) + abs(q.by[b]);
          me.role = RAIDER;
          me.legs = CAMPSHIFT;
          setTarget(q.bx[b] + CAMPX[i % 4], q.by[b] + CAMPY[i % 4]);
          return;
        }
      }
    }

    // Nearest pile that still needs workers
    let best = -1;
    for (let i = 0; i < q.piles; i++) {
      if (q.pn[i] > 0 && (best < 0 || dist(q, i) < dist(q, best))) best = i;
    }
    if (best >= 0) {
      me.role = WORKER;
      setTarget(q.px[best], q.py[best]);
      q.pn[best]--;
      return;
    }

    // Otherwise scout: a random point within the current radius, then a sweep as long as it
    let rmax = RADIUS0 + ((q.turn / RGROW) | 0);
    if (rmax > RMAX) rmax = RMAX;
    const rmin = (rmax / 3) | 0;
    scoutTo(rmin + rnd(rmax - rmin + 1), 0, 0, rmax);
  }

  // --- Main ---

  if (me.role === 0) {
    me.x = 0;
    me.y = 0;
    if (!findQueen()) {
      me.role = QUEEN;
      return 0;
    }
    me.role = RETURN; // At home already: consult below
  }

  // Attack adjacent enemies: bases first, then the biggest group
  let attack = 0,
    attackScore = 0;
  for (let d = 1; d <= 4; d++) {
    const s = squareData[d];
    if (s.team !== 0) {
      const score = s.base ? 1000 : s.numAnts;
      if (score > attackScore) {
        attack = d;
        attackScore = score;
      }
    }
  }
  if (attack) {
    if (squareData[attack].base) {
      // Take the base and remember where it is (after the move we stand on it)
      step(attack);
      me.ebx = me.x;
      me.eby = me.y;
      me.eb = 1;
      // Scouts and workers run home with the news; campers keep holding the siege
      if (me.role !== CAMPER && me.role !== QUEEN) {
        me.guard = 0;
        goHome();
      }
      return attack + (me.carry ? 8 : 0);
    }
    if (me.role !== QUEEN && me.role !== CAMPER) me.guard = GUARDTIME;
    return step(attack) + (me.carry ? 8 : 0);
  }

  if (me.role === QUEEN) {
    me.turn++;
    if (me.x !== 0 || me.y !== 0) {
      setTarget(0, 0);
      return step(dirTo(0, 0));
    }
    return 0;
  }

  // At home: deliver reports and get a new task from the queen
  if (me.x === 0 && me.y === 0 && here.base) {
    const q = findQueen();
    if (!q) {
      me.role = QUEEN;
      me.piles = 0;
      me.bases = 0;
      return 0;
    }
    consult(q);
  }

  if (me.role === CAMPER) {
    if (--me.legs <= 0) {
      goHome();
      return step(dirTo(0, 0)) + 8;
    }
    // Back to our post after taking the base: whoever steps onto a base kills everyone there
    if (me.x !== me.tx || me.y !== me.ty) return step(dirTo(me.tx, me.ty));
    return 0;
  }

  // Enemies were just here: stand still, where we get the first strike on anyone who comes close
  if (me.guard > 0) {
    me.guard--;
    return 0;
  }

  // Note an unworked food pile we pass (one report slot)
  if (me.rn === 0 && me.role !== RETURN) {
    for (let d = 1; d <= 4; d++) {
      const s = squareData[d];
      if (s.numFood > 1 && !s.base && s.numAnts === 0) {
        const fx = me.x + (d === 1 ? 1 : d === 3 ? -1 : 0);
        const fy = me.y + (d === 2 ? 1 : d === 4 ? -1 : 0);
        if (me.role !== WORKER || fx !== me.tx || fy !== me.ty) {
          me.rx = fx;
          me.ry = fy;
          me.rn = s.numFood;
          break;
        }
      }
    }
  }

  if (me.role === SCOUT) {
    // Found an unworked pile: take a piece home and report the rest
    if (here.numFood > 0 && !here.base && here.numAnts === 1) {
      me.rx = me.x;
      me.ry = me.y;
      me.rn = here.numFood - 1;
      me.carry = 1;
      goHome();
      return step(dirTo(0, 0)) + 8;
    }
    // Step onto adjacent unworked food
    for (let d = 1; d <= 4; d++) {
      const s = squareData[d];
      if (s.numFood > 0 && !s.base && s.numAnts === 0) return step(d);
    }
    if (me.x === me.tx && me.y === me.ty) {
      if (--me.legs <= 0) {
        goHome();
      } else {
        // Sweep perpendicular to the way we came
        const sw = rnd(2) ? me.radius : -me.radius;
        if (abs(me.x - me.sx) >= abs(me.y - me.sy)) setTarget(me.x, me.y + sw);
        else setTarget(me.x + sw, me.y);
      }
    }
    return step(dirTo(me.tx, me.ty));
  }

  if (me.role === WORKER) {
    if (me.x === me.tx && me.y === me.ty) {
      if (here.numFood > 0) {
        if (here.numFood === 1) {
          // Taking the last piece: tell the queen to forget this pile
          me.gx = me.x;
          me.gy = me.y;
          me.gone = 1;
        }
        me.carry = 1;
        goHome();
        return step(dirTo(0, 0)) + 8;
      }
      // Pile is gone: report it and look around nearby
      me.gx = me.x;
      me.gy = me.y;
      me.gone = 1;
      scoutTo(8 + rnd(10), me.x, me.y, 15);
    }
    return step(dirTo(me.tx, me.ty));
  }

  if (me.role === RAIDER) {
    if (me.x === me.tx && me.y === me.ty) {
      me.role = CAMPER;
      return 0;
    }
    return step(dirTo(me.tx, me.ty));
  }

  // Returning: always drag, so food on the way home is a free delivery
  goHome();
  return step(dirTo(0, 0)) + 8;
}
