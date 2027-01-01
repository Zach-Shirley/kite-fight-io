// Kite Fight.io — a single-player .io arena against bots. No build step, no dependencies.
// Each kite trails a string behind it. Fly your kite across a rival's string to cut it:
// near their kite, they are cut loose; further back, you snip the end off.
'use strict';

(() => {
  const KEY = 'kite-fight-io';
  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);

  // ---------- Tunables ----------
  const ARENA = 1700; // radius of the round sky
  const BOTS = 24;
  const ROUND_SECONDS = 180;
  const SPEED = 175;
  const BOOST_SPEED = 300;
  const BOOST_COST = 26; // string per second
  const TURN = 3.4; // radians per second
  const STEP = 7; // distance between stored string points
  const START_LEN = 150;
  const MIN_LEN = 70;
  const STREAK_GAIN = 16;
  const STREAKS = 150;
  const SAFE_SECONDS = 3; // nobody can be cut right after the round starts
  const KILL_ZONE = 0.22; // crossing this much of a string (from the kite) cuts the kite loose

  // Ribbons: every kite wears one. Cut a kite loose and it drifts down; whoever catches it ties its ribbon on.
  const RIBBONS = [
    { icon: '⚡', name: 'Swift', tell: 'you fly faster', c: '#ffd21f' },
    { icon: '🛡️', name: 'Strong', tell: 'less of your string is deadly', c: '#4f8dff' },
    { icon: '🧲', name: 'Magnet', tell: 'wind comes to you from further off', c: '#ff5fa2' },
    { icon: '🌀', name: 'Nimble', tell: 'you turn tighter', c: '#2fd08a' },
  ];
  const MAX_RIBBON = 3; // of each kind
  const EASY_ROUNDS = 3; // a new player starts this many rounds with a ribbon on, so the first mistake isn't the end
  const LOOSE_SECONDS = 14; // how long a cut kite drifts before it is gone
  const zoneOf = (k) => Math.max(45, k.len * KILL_ZONE) * (1 - 0.22 * k.bows[1]); // the deadly stretch of a string
  const speedOf = (k) => 1 + 0.07 * k.bows[0];
  const reachOf = (k) => 26 + 20 * k.bows[2];
  const turnOf = (k) => TURN * (1 + 0.22 * k.bows[3]);

  // Three skies, one rule each. Blue Sky is the first game, and keeps its old saved best.
  const SKIES = [
    { id: '', name: 'Blue Sky', line: 'Calm and open', go: 'Longest string after 3 minutes wins.' },
    { id: '-rivers', name: 'Wind Rivers', line: 'Ride the fast wind', go: 'Rivers of wind carry you fast and hold the most string. Rivals want it too.' },
    { id: '-storm', name: 'Storm Front', line: 'The sky closes in', go: 'Stay in the calm: the storm closes in and burns your string.' },
  ];
  const RIVERS = [{ r: 620, dir: 1 }, { r: 1230, dir: -1 }]; // rings of wind, one each way round
  const RIVER_HALF = 95, RIVER_FLOW = 150;
  const STORM_FROM = 10, STORM_TO = 160, STORM_END = 450; // seconds, seconds, last calm radius
  const STORM_BURN = 24; // string per second outside the calm

  const COLORS = ['#ff5a4d', '#ffb02e', '#35c46a', '#9b6bff', '#ff6fb5', '#12b5c9', '#f5e04a', '#ff8a3d', '#5d7bff', '#3fd1a0', '#e0457b', '#8fd14f'];
  const NAMES = ['Gale', 'Zephyr', 'Squall', 'Breezy', 'Updraft', 'Mistral', 'Sirocco', 'Tailwind', 'Gusty', 'Nimbus', 'Cirrus', 'Drift', 'Whirl', 'Skylark', 'Swift', 'Kestrel', 'Windy', 'Loft', 'Soar', 'Thermal', 'Flutter', 'Ribbon', 'Dart', 'Swoop', 'Halo', 'Vane', 'Pennant', 'Streamer'];

  // ---------- State ----------
  let W = 0, H = 0, DPR = 1;
  let kites = [], loose = [], strayT = 0, streaks = [], puffs = [], clouds = [];
  let player = null;
  let running = false, paused = false, timeLeft = ROUND_SECONDS, elapsed = 0;
  let steer = { x: 1, y: 0 }, boosting = false;
  let last = 0, boardTimer = 0, toastTimer = 0, endTimer = 0;
  // Storage can be blocked (private windows, strict settings); the game then plays on without saving.
  const load = (k) => { try { return localStorage.getItem(KEY + k); } catch { return null; } };
  const save = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch { /* storage blocked */ } };
  let sky = Math.max(0, SKIES.findIndex((s) => s.id === (load('-sky') || '')));
  const bestOf = (i) => Number(load('-best' + SKIES[i].id) || 0);
  let best = bestOf(sky);
  let calm = ARENA; // how far out the sky is safe; only the storm shrinks it
  let muted = load('-muted') === '1';

  const rand = (a, b) => a + Math.random() * (b - a);
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

  // ---------- Sound (synthesised; nothing is loaded) ----------
  let audio = null;
  function beep(freq, ms, type = 'sine', gain = 0.05, slide = 0) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + ms / 1000);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + ms / 1000 + 0.02);
    } catch (e) { /* no audio on this device */ }
  }

  // ---------- Setup ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
  }

  function spawnPoint() {
    const a = rand(0, Math.PI * 2);
    let r = Math.sqrt(Math.random()) * Math.max(calm - 200, calm * 0.8);
    if (sky === 1 && Math.random() < 0.5) { const q = RIVERS[Math.random() < 0.35 ? 0 : 1]; r = q.r + rand(-0.8, 0.8) * RIVER_HALF; }
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }

  function makeKite(i, isPlayer) {
    const a = (i / (BOTS + 1)) * Math.PI * 2 + rand(-0.1, 0.1);
    const r = isPlayer ? 0 : rand(500, ARENA - 250);
    const k = {
      id: i, isPlayer,
      name: isPlayer ? 'You' : NAMES[i % NAMES.length],
      color: isPlayer ? '#ff5a4d' : COLORS[1 + (i % (COLORS.length - 1))],
      x: Math.cos(a) * r, y: Math.sin(a) * r,
      px: 0, py: 0,
      ang: rand(0, Math.PI * 2),
      len: START_LEN, cuts: 0, alive: true, boost: false,
      trail: [],
      kind: i % RIBBONS.length, bows: [0, 0, 0, 0], tied: [], spared: 0,
      // bot brain
      think: rand(0, 0.4), tx: 0, ty: 0, mood: Math.random(), wob: rand(0, 6),
    };
    k.px = k.x; k.py = k.y;
    k.trail.push({ x: k.x, y: k.y });
    return k;
  }

  function addStreak(x, y) {
    const p = x === undefined ? spawnPoint() : { x, y };
    streaks.push({ x: p.x, y: p.y, a: rand(-0.5, 0.5), t: rand(0, 6) });
  }

  // A kite on the loose: it drifts on the wind until somebody catches it.
  function setLoose(x, y, kind, color, life = LOOSE_SECONDS) {
    const a = rand(0, 6.28);
    loose.push({ x, y, vx: Math.cos(a) * 26, vy: Math.sin(a) * 26, kind, color, t: life, life, sway: rand(0, 6) });
  }
  function strayKite(x, y) {
    const p = x === undefined ? spawnPoint() : { x, y };
    setLoose(p.x, p.y, Math.floor(Math.random() * RIBBONS.length), COLORS[Math.floor(Math.random() * COLORS.length)], 30);
  }
  function tie(k, d) {
    const r = RIBBONS[d.kind], full = k.bows[d.kind] >= MAX_RIBBON;
    if (full) k.len += 60; // no room for more of this one: string instead
    else { k.bows[d.kind]++; k.tied.push(d.kind); }
    if (k.isPlayer) {
      toast(full ? `${r.icon} ${r.name} is full: +60 string` : `${r.icon} ${r.name}: ${r.tell}`, 2.6);
      [660, 880, 1175].forEach((f, i) => setTimeout(() => beep(f, 130, 'triangle', 0.06), i * 70));
      caught = true;
      paintBows();
    }
  }

  function newRound() {
    calm = ARENA;
    best = bestOf(sky);
    stormTold = false;
    kites = [];
    loose = [];
    strayT = 5;
    caught = boosted = false;
    streaks = [];
    puffs = [];
    player = makeKite(0, true);
    if (rounds < EASY_ROUNDS) { player.bows[1] = 1; player.tied.push(1); toast(`First rounds: a ${RIBBONS[1].icon} ${RIBBONS[1].name} ribbon saves you once`, 3.4); }
    kites.push(player);
    for (let i = 1; i <= BOTS; i++) kites.push(makeKite(i, false));
    for (let i = 0; i < STREAKS; i++) addStreak();
    strayKite(Math.cos(player.ang) * 330, Math.sin(player.ang) * 330); // one to catch right away
    strayKite();
    strayKite();
    paintBows();
    timeLeft = ROUND_SECONDS;
    elapsed = 0;
    running = true;
    paused = false;
    $('pause').hidden = true;
    boosting = false;
    $('start').hidden = true;
    clearTimeout(endTimer); // a quick Enter must not get the last round's end card
    $('end').hidden = true;
    last = performance.now();
    updateBoard();
  }

  // ---------- Geometry ----------
  // Do segments a-b and c-d cross?
  function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
    const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    if ((d1 > 0) === (d2 > 0)) return false;
    const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    return (d3 > 0) !== (d4 > 0);
  }

  function trimTrail(k) {
    const max = Math.max(2, Math.ceil(k.len / STEP));
    if (k.trail.length > max) k.trail.length = max;
  }

  // ---------- Bots ----------
  function think(k) {
    k.think = rand(0.18, 0.4);
    const edge = Math.hypot(k.x, k.y);
    if (edge > calm - Math.min(260, calm * 0.2)) { k.tx = k.x * 0.3; k.ty = k.y * 0.3; k.boost = false; return; }

    // Danger: a rival's kite close to the part of my string that would cut me loose.
    let flee = null;
    const danger = Math.min(k.trail.length - 1, Math.ceil(zoneOf(k) / STEP));
    for (const o of kites) {
      if (o === k || !o.alive) continue;
      if (dist2(o.x, o.y, k.x, k.y) > 260 * 260) continue;
      const mid = k.trail[Math.min(danger, k.trail.length - 1) >> 1];
      if (mid && dist2(o.x, o.y, mid.x, mid.y) < 150 * 150) { flee = o; break; }
    }
    if (flee && k.mood < 0.85) {
      // Turn hard so the vulnerable part of the string swings away, and run.
      k.tx = k.x + (k.x - flee.x) * 3 + Math.cos(k.ang) * 200;
      k.ty = k.y + (k.y - flee.y) * 3 + Math.sin(k.ang) * 200;
      k.boost = k.len > 140;
      return;
    }

    // A kite on the loose nearby is worth a detour.
    if (k.mood > 0.25) {
      let prize = null, ld = 430 * 430;
      for (const d of loose) { const q = dist2(d.x, d.y, k.x, k.y); if (q < ld && d.t > 1.5) { ld = q; prize = d; } }
      if (prize) { k.tx = prize.x; k.ty = prize.y; k.boost = false; return; }
    }

    // Attack: aim just behind a nearby rival's kite, where a crossing cuts them loose.
    if (elapsed > SAFE_SECONDS && k.mood > 0.3) {
      let prey = null, pd = 340 * 340;
      for (const o of kites) {
        if (o === k || !o.alive || o.trail.length < 6) continue;
        const d = dist2(o.x, o.y, k.x, k.y);
        if (d < pd) { pd = d; prey = o; }
      }
      if (prey && Math.random() < 0.1 + k.mood * 0.22) {
        const p = prey.trail[Math.min(prey.trail.length - 1, 4 + Math.floor(Math.random() * 5))];
        k.tx = p.x + (p.x - k.x) * 0.6;
        k.ty = p.y + (p.y - k.y) * 0.6;
        k.boost = pd < 220 * 220 && k.len > 130 && Math.random() < 0.5;
        return;
      }
    }

    // Otherwise drift toward the nearest wind streak.
    let bestS = null, bd = 520 * 520;
    for (const s of streaks) {
      const d = dist2(s.x, s.y, k.x, k.y);
      if (d < bd) { bd = d; bestS = s; }
    }
    k.boost = false;
    if (bestS) { k.tx = bestS.x; k.ty = bestS.y; }
    else { const p = spawnPoint(); k.tx = p.x; k.ty = p.y; }
  }

  // ---------- Simulation ----------
  let stormTold = false;
  const riverAt = (r) => sky === 1 ? RIVERS.find((q) => Math.abs(r - q.r) < RIVER_HALF) : undefined;
  const inStorm = (k) => sky === 2 && Math.hypot(k.x, k.y) > calm;
  function cutLoose(victim, by) {
    victim.alive = false;
    setLoose(victim.x, victim.y, victim.kind, victim.color);
    for (let i = 0; i < victim.trail.length; i += 4) addStreak(victim.trail[i].x + rand(-10, 10), victim.trail[i].y + rand(-10, 10));
    for (let i = 0; i < 14; i++) puffs.push({ x: victim.x, y: victim.y, vx: rand(-120, 120), vy: rand(-160, 40), t: 0, c: victim.color });
    by.len += 30 + victim.len * 0.15;
    by.cuts++;
    if (by.isPlayer) { toast(`Cut loose: ${victim.name}. Catch the kite! ${RIBBONS[victim.kind].icon}`); beep(660, 160, 'triangle', 0.07, 990); }
    else if (victim.isPlayer) beep(240, 500, 'sawtooth', 0.07, 60);
  }

  // A deadly cut on a kite with a ribbon: the ribbon goes instead, and anyone can catch it.
  function spare(victim, at, by) {
    const kind = victim.tied.pop(), r = RIBBONS[kind];
    victim.bows[kind]--;
    victim.spared = 2;
    const p = victim.trail[Math.min(at, victim.trail.length - 1)];
    setLoose(p.x, p.y, kind, victim.color);
    snip(victim, Math.max(at, 6), by);
    if (victim.isPlayer) { toast(`${by.name} cut you! Your ${r.icon} ${r.name} ribbon saved you`, 2.6); paintBows(); }
    else if (by.isPlayer) toast(`${victim.name} lost a ribbon. Catch it! ${r.icon}`, 2.2);
  }

  function snip(victim, at, by) {
    for (let i = at; i < victim.trail.length; i += 5) addStreak(victim.trail[i].x, victim.trail[i].y);
    const lost = victim.len - at * STEP;
    victim.trail.length = Math.max(2, at);
    victim.len = Math.max(MIN_LEN * 0.6, at * STEP);
    by.len += 8 + lost * 0.1;
    if (by.isPlayer) { toast('Snipped ' + victim.name); beep(520, 90, 'triangle', 0.05, 700); }
    else if (victim.isPlayer) { toast(by.name + ' snipped your string'); beep(300, 140, 'square', 0.04, 200); }
  }

  function step(dt) {
    elapsed += dt;
    timeLeft -= dt;
    if (sky === 2) {
      calm = ARENA + (STORM_END - ARENA) * Math.max(0, Math.min(1, (elapsed - STORM_FROM) / (STORM_TO - STORM_FROM)));
      if (!stormTold && elapsed > STORM_FROM) { stormTold = true; toast('⛈️ The storm is closing in!', 2.6); beep(90, 700, 'sawtooth', 0.05, 45); }
    }

    for (const k of kites) {
      if (!k.alive) continue;
      if (k.spared > 0) k.spared -= dt;
      let want;
      if (k.isPlayer) {
        want = Math.atan2(steer.y, steer.x);
        k.boost = boosting && k.len > MIN_LEN;
        if (k.boost && elapsed > 5) boosted = true;
      } else {
        k.think -= dt;
        if (k.think <= 0) think(k);
        k.wob += dt * 2;
        want = Math.atan2(k.ty - k.y, k.tx - k.x) + Math.sin(k.wob) * 0.12;
        if (k.len <= MIN_LEN + 10) k.boost = false;
      }
      let d = want - k.ang;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const maxTurn = turnOf(k) * dt;
      k.ang += Math.max(-maxTurn, Math.min(maxTurn, d));

      const v = (k.boost ? BOOST_SPEED : SPEED) * speedOf(k);
      if (k.boost) k.len = Math.max(MIN_LEN, k.len - BOOST_COST * dt);
      k.px = k.x; k.py = k.y;
      k.x += Math.cos(k.ang) * v * dt;
      k.y += Math.sin(k.ang) * v * dt;
      // A river of wind carries whoever is in it, for free.
      const from = Math.hypot(k.x, k.y), river = riverAt(from);
      if (river && from > 1) { const f = (RIVER_FLOW * river.dir * dt) / from, x = k.x; k.x -= k.y * f; k.y += x * f; }
      if (inStorm(k)) { k.len = Math.max(MIN_LEN, k.len - STORM_BURN * dt); trimTrail(k); }
      // The sky is round: the rim holds kites in.
      const r = Math.hypot(k.x, k.y);
      if (r > ARENA) { k.x *= ARENA / r; k.y *= ARENA / r; }

      const head = k.trail[0];
      if (dist2(k.x, k.y, head.x, head.y) >= STEP * STEP) {
        k.trail.unshift({ x: k.x, y: k.y });
        trimTrail(k);
      }

      // Wind streaks.
      const reach = reachOf(k) * reachOf(k);
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        if (dist2(s.x, s.y, k.x, k.y) < reach) {
          streaks.splice(i, 1);
          k.len += STREAK_GAIN;
          if (k.isPlayer) beep(880 + Math.random() * 200, 60, 'sine', 0.035);
        }
      }
    }
    while (streaks.length < STREAKS) addStreak();

    // Kites on the loose: they drift, and the first kite to touch one ties its ribbon on.
    for (let i = loose.length - 1; i >= 0; i--) {
      const d = loose[i];
      d.t -= dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (Math.hypot(d.x, d.y) > ARENA - 60) { d.vx = -d.x * 0.02; d.vy = -d.y * 0.02; }
      let who = null, wd = 40 * 40;
      if (d.life - d.t > 0.35) for (const k of kites) { if (!k.alive) continue; const q = dist2(k.x, k.y, d.x, d.y); if (q < wd) { wd = q; who = k; } }
      if (who) tie(who, d);
      if (who || d.t <= 0) loose.splice(i, 1);
    }
    strayT -= dt;
    if (strayT <= 0) { strayT = 5; if (loose.length < 3) strayKite(); }

    // Cuts: a kite that crosses another kite's string this frame cuts it there.
    if (elapsed > SAFE_SECONDS) {
      for (const a of kites) {
        if (!a.alive) continue;
        for (const b of kites) {
          if (b === a || !b.alive || b.spared > 0 || b.trail.length < 3) continue;
          // Quick reject: is A anywhere near B's string?
          const reach = b.len + 40;
          if (dist2(a.x, a.y, b.x, b.y) > reach * reach) continue;
          const t = b.trail;
          for (let i = 1; i < t.length - 1; i++) {
            if (crosses(a.px, a.py, a.x, a.y, t[i].x, t[i].y, t[i + 1].x, t[i + 1].y)) {
              if (i * STEP < zoneOf(b)) { if (b.tied.length) spare(b, i, a); else cutLoose(b, a); }
              else snip(b, i, a);
              break;
            }
          }
        }
      }
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt;
      if (p.t > 1.2) puffs.splice(i, 1);
    }

    const alive = kites.filter((k) => k.alive);
    if (!player.alive) return finish(false, 'Your string was cut near the kite.');
    if (alive.length === 1) return finish(true, 'You are the last kite flying.');
    if (timeLeft <= 0) {
      const top = alive.slice().sort((x, y) => y.len - x.len)[0];
      return finish(top === player, top === player ? 'Time is up and your string is the longest.' : 'Time is up. ' + top.name + ' had the longest string.');
    }
  }

  function finish(won, text) {
    running = false;
    rounds++; save('-rounds', String(rounds));
    paintTip();
    const rank = kites.filter((k) => k.alive && k.len > player.len).length + 1;
    const score = Math.round(player.len);
    const newBest = score > best;
    if (newBest) { best = score; save('-best' + SKIES[sky].id, String(best)); }
    paintSkies();
    $('endTitle').textContent = won ? 'You win!' : player.alive ? 'Round over' : 'Cut loose';
    $('endText').textContent = `${text} String ${score}, ${player.cuts} cut${player.cuts === 1 ? '' : 's'}${player.alive && kites.filter((k) => k.alive).length > 1 ? `, rank ${rank} of ${kites.filter((k) => k.alive).length} still flying` : ''}.`;
    $('endBest').textContent = `${newBest ? 'New best' : 'Best'} in ${SKIES[sky].name}: ${best}`;
    if (won) [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 220, 'triangle', 0.06), i * 130));
    endTimer = setTimeout(() => { $('end').hidden = false; }, won ? 500 : 900);
  }

  // ---------- HUD ----------
  let caught = false; // has the player caught a kite this round?
  let boosted = false; // and used the boost?
  function paintBows() {
    $('bows').innerHTML = RIBBONS.map((r, i) => `<div class="${player.bows[i] ? 'on' : ''}" style="--c:${r.c}"><i>${r.icon}</i><span>${r.name}</span><b>${[0, 1, 2].map((n) => `<u${n < player.bows[i] ? ' class="f"' : ''}></u>`).join('')}</b></div>`).join('');
  }
  // The sky picker, on the start card and the end card: a small picture of each sky.
  const PICS = [
    '<circle cx="30" cy="22" r="7"/><circle cx="40" cy="19" r="9"/><circle cx="50" cy="23" r="7"/><circle cx="66" cy="38" r="5"/><circle cx="74" cy="36" r="7"/>',
    '<g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M8 18q21-14 42 0t42 0"/><path d="M8 38q21-14 42 0t42 0"/></g>',
    '<path fill="#33415f" fill-rule="evenodd" d="M0 0h100v54H0zM50 7a20 20 0 1 0 .1 0z"/><path fill="#ffd21f" d="M16 10l-9 18h7l-4 16 12-21h-8l7-13zM88 10l-9 18h7l-4 16 12-21h-8l7-13z"/>',
  ];
  function paintSkies() {
    const html = SKIES.map((s, i) => `<button type="button" data-sky="${i}" class="${i === sky ? 'on' : ''}" aria-pressed="${i === sky}"><svg viewBox="0 0 100 54" aria-hidden="true" fill="#fff">${PICS[i]}</svg><b>${s.name}</b><span>${s.line}</span></button>`).join('');
    $('skies').innerHTML = html; $('skies2').innerHTML = html;
    $('goal').textContent = $('goal2').textContent = SKIES[sky].go;
    const b = bestOf(sky);
    $('best').textContent = b ? `Best in ${SKIES[sky].name}: ${b}` : '';
  }
  function pickSky(i) { if (running || !SKIES[i]) return; sky = i; save('-sky', SKIES[i].id); paintSkies(); }
  // Short tips while you fly your first two rounds.
  let rounds = Number(load('-rounds') || 0);
  function paintTip() {
    const touch = matchMedia('(hover: none)').matches;
    let tip = '';
    if (running && player.alive && inStorm(player)) tip = '⛈️ The storm is burning your string! Fly back to the calm.';
    else if (running && player.alive && sky === 1 && !best && elapsed < 9) tip = 'Fly into the pale river: it carries you fast, for free.';
    else if (running && player.alive && rounds < 2) {
      if (elapsed < 5) tip = touch ? 'Drag anywhere to steer. Fly through the white wind to grow your string.' : 'Point with the mouse to steer. Fly through the white wind to grow your string.';
      else if (!caught && elapsed < 24) tip = 'Catch a loose kite: its ribbon gives a power and saves you from one cut.';
      else if (player.cuts < 1 && elapsed < 45) tip = 'Fly across the thick white part of a rival string to cut that kite loose. Guard your own!';
      else if (!boosted && elapsed < 60) tip = touch ? 'Hold BOOST to fly faster. It burns string.' : 'Hold the mouse button or Space to fly faster. It burns string.';
    }
    $('tip').textContent = tip;
    $('tip').hidden = !tip;
  }
  function toast(text, seconds = 1.6) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    toastTimer = seconds;
  }

  function updateBoard() {
    const alive = kites.filter((k) => k.alive).sort((a, b) => b.len - a.len);
    const top = alive.slice(0, 6);
    if (player.alive && !top.includes(player)) top[5] = player;
    $('rows').innerHTML = top.map((k) => `<li class="${k.isPlayer ? 'me' : ''}"><span>${alive.indexOf(k) + 1}. ${k.name}</span><span>${Math.round(k.len)}</span></li>`).join('');
    $('len').textContent = Math.round(player.len);
    $('cuts').textContent = player.cuts;
    const t = Math.max(0, Math.ceil(timeLeft));
    $('time').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    $('left').textContent = alive.length + ' kites';
    paintTip();
  }

  // ---------- Drawing ----------
  function drawKite(k, s) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.ang + Math.PI / 2);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, -3); ctx.lineTo(0, 22); ctx.lineTo(-13, -3); ctx.closePath();
    ctx.fillStyle = k.color;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, -3); ctx.lineTo(0, -3); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(0, 22); ctx.moveTo(-13, -3); ctx.lineTo(13, -3);
    ctx.stroke();
    if (k.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -20); ctx.lineTo(13, -3); ctx.lineTo(0, 22); ctx.lineTo(-13, -3); ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2a74d0'); g.addColorStop(0.6, '#6db4ee'); g.addColorStop(1, '#cfe9fb');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const cam = player || { x: 0, y: 0 };
    const zoom = Math.max(0.7, Math.min(1, Math.min(W, H) / 620));

    // Clouds drift behind everything, slower than the kites (parallax).
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (const c of clouds) {
      const x = ((c.x - cam.x * 0.3 + now * 0.004 * c.v) % 2400 + 2400) % 2400 - 400;
      const y = ((c.y - cam.y * 0.3) % 1800 + 1800) % 1800 - 300;
      for (const [dx, dy, r] of c.b) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill(); }
    }

    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);

    // Rivers of wind: a pale band with arrows streaming along it.
    if (sky === 1) for (const q of RIVERS) {
      ctx.strokeStyle = 'rgba(255,255,255,0.26)'; ctx.lineWidth = RIVER_HALF * 2;
      ctx.beginPath(); ctx.arc(0, 0, q.r, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      const n = Math.round(q.r / 22);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (q.dir * flowT * RIVER_FLOW) / q.r, rr = q.r + ((i % 3) - 1) * 52, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (Math.abs(x - cam.x) > W / 2 / zoom + 40 || Math.abs(y - cam.y) > H / 2 / zoom + 40) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + (q.dir * Math.PI) / 2);
        ctx.beginPath(); ctx.moveTo(-8, -10); ctx.lineTo(5, 0); ctx.lineTo(-8, 10); ctx.stroke(); ctx.restore();
      }
    }
    // The storm: dark outside the calm, with a bright edge.
    if (sky === 2) {
      ctx.fillStyle = 'rgba(32,38,66,0.62)';
      ctx.beginPath(); ctx.arc(0, 0, ARENA + 1600, 0, Math.PI * 2); ctx.closePath(); ctx.moveTo(calm, 0); ctx.arc(0, 0, calm, 0, Math.PI * 2); ctx.fill('evenodd');
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(0, 0, calm, 0, 7); ctx.stroke();
    }

    // The rim of the sky.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 6;
    ctx.setLineDash([26, 18]);
    ctx.beginPath(); ctx.arc(0, 0, ARENA + 16, 0, 7); ctx.stroke();
    ctx.setLineDash([]);

    // Wind streaks.
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.5;
    const halfW = W / 2 / zoom + 60, halfH = H / 2 / zoom + 60;
    for (const s of streaks) {
      if (Math.abs(s.x - cam.x) > halfW || Math.abs(s.y - cam.y) > halfH) continue;
      const w = Math.sin(now / 300 + s.t) * 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.moveTo(s.x - 11, s.y + w);
      ctx.quadraticCurveTo(s.x, s.y - 7 - w, s.x + 11, s.y + w * 0.5);
      ctx.stroke();
    }

    // Strings, then kites on top.
    for (const k of kites) {
      if (!k.alive || k.trail.length < 2) continue;
      const t = k.trail;
      const zone = zoneOf(k) / STEP;
      // The part near the kite that cuts it loose has a thick white edge, so you know where to aim.
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#fff';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(k.x, k.y);
      for (let i = 0; i < Math.min(t.length, zone); i++) ctx.lineTo(t[i].x, t[i].y);
      ctx.stroke();
      ctx.lineWidth = k.isPlayer ? 3.2 : 2.4;
      ctx.strokeStyle = k.color;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(k.x, k.y);
      for (let i = 0; i < t.length; i++) ctx.lineTo(t[i].x, t[i].y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // The ribbons it has tied on, one bow each, just behind the kite.
      for (let i = 0; i < k.tied.length; i++) {
        const q = t[4 + i * 3];
        if (!q) break;
        const n = t[3 + i * 3], a = Math.atan2(n.y - q.y, n.x - q.x) + Math.PI / 2, s = k.isPlayer ? 9 : 7;
        ctx.fillStyle = RIBBONS[k.tied[i]].c;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s, -s * 0.6); ctx.lineTo(s, s * 0.6); ctx.closePath(); ctx.moveTo(0, 0); ctx.lineTo(-s, -s * 0.6); ctx.lineTo(-s, s * 0.6); ctx.closePath();
        ctx.fill(); ctx.stroke(); ctx.restore();
      }
      // A bow at the end of the string.
      const e = t[t.length - 1];
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.arc(e.x, e.y, 4.5, 0, 7); ctx.fill();
    }
    ctx.textAlign = 'center';
    // Kites on the loose, tumbling, ringed in their ribbon's colour.
    for (const d of loose) {
      if (Math.abs(d.x - cam.x) > halfW + 40 || Math.abs(d.y - cam.y) > halfH + 40) continue;
      const r = RIBBONS[d.kind], left = d.t / d.life;
      ctx.globalAlpha = d.t < 3 ? 0.45 + 0.55 * Math.abs(Math.sin(d.t * 5)) : 1;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(d.x, d.y, 36, 0, 7); ctx.fill();
      ctx.strokeStyle = r.c; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(d.x, d.y, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke();
      drawKite({ x: d.x, y: d.y, ang: -Math.PI / 2 + Math.sin(now / 420 + d.sway) * 0.7, color: d.color }, 1);
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.fillStyle = '#12304f';
      ctx.strokeText(`${r.icon} ${r.name}`, d.x, d.y + 56); ctx.fillText(`${r.icon} ${r.name}`, d.x, d.y + 56);
      ctx.globalAlpha = 1;
    }
    ctx.font = '700 13px system-ui, sans-serif';
    for (const k of kites) {
      if (!k.alive) continue;
      drawKite(k, k.isPlayer ? 1.15 : 1);
      ctx.fillStyle = 'rgba(10,40,80,0.85)';
      const label = k.isPlayer ? k.name : `${RIBBONS[k.kind].icon} ${k.name}`;
      if (inStorm(k)) { ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 4; ctx.strokeText(label, k.x, k.y - 30); }
      ctx.fillText(label, k.x, k.y - 30);
    }
    for (const p of puffs) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / 1.2);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
    ctx.globalAlpha = 1;

    // Shield ring while nobody can be cut.
    if (running && player.alive && player.spared > 0) {
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(player.x, player.y, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * player.spared); ctx.stroke();
    }
    if (running && elapsed < SAFE_SECONDS && player.alive) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(player.x, player.y, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - elapsed / SAFE_SECONDS)); ctx.stroke();
    }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // An arrow to the nearest loose kite you can't see.
    if (running && player.alive) {
      let near = null, nd = 1500 * 1500;
      for (const d of loose) { const q = dist2(d.x, d.y, player.x, player.y); if (q < nd) { nd = q; near = d; } }
      if (near) {
        const dx = (near.x - cam.x) * zoom, dy = (near.y - cam.y) * zoom;
        if (Math.abs(dx) > W / 2 - 20 || Math.abs(dy) > H / 2 - 20) {
          const a = Math.atan2(dy, dx), R = Math.min(W, H) * 0.3, x = W / 2 + Math.cos(a) * R, y = H / 2 + Math.sin(a) * R, r = RIBBONS[near.kind];
          ctx.fillStyle = r.c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
          ctx.save(); ctx.translate(x, y); ctx.rotate(a);
          ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(14, -11); ctx.lineTo(14, 11); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
          ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = r.c; ctx.stroke();
          ctx.font = '16px system-ui, sans-serif'; ctx.fillStyle = '#12304f'; ctx.fillText(r.icon, x, y + 6);
        }
      }
    }
    // Minimap.
    // The touch joystick, shown where the finger is steering from.
    if (stick && running) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(stick.ox, stick.oy, 56, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(stick.x, stick.y, 20, 0, 7); ctx.fill();
    }
    const mr = Math.min(52, W * 0.11), mx = W - mr - 12, my = H - mr - 14 - (matchMedia('(hover: none)').matches ? 104 : 0);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
    if (sky === 1) for (const q of RIVERS) { ctx.strokeStyle = 'rgba(47,127,214,0.45)'; ctx.lineWidth = (RIVER_HALF * 2 * mr) / ARENA; ctx.beginPath(); ctx.arc(mx, my, (q.r / ARENA) * mr, 0, 7); ctx.stroke(); }
    if (sky === 2) { ctx.fillStyle = 'rgba(32,38,66,0.6)'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.closePath(); ctx.moveTo(mx + (calm / ARENA) * mr, my); ctx.arc(mx, my, (calm / ARENA) * mr, 0, Math.PI * 2); ctx.fill('evenodd'); }
    for (const d of loose) { ctx.fillStyle = RIBBONS[d.kind].c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(mx + (d.x / ARENA) * mr, my + (d.y / ARENA) * mr, 3.5, 0, 7); ctx.fill(); ctx.stroke(); }
    for (const k of kites) {
      if (!k.alive) continue;
      ctx.fillStyle = k.isPlayer ? '#ff2a1a' : 'rgba(18,48,79,0.75)';
      ctx.beginPath(); ctx.arc(mx + (k.x / ARENA) * mr, my + (k.y / ARENA) * mr, k.isPlayer ? 3.5 : 2, 0, 7); ctx.fill();
    }
  }

  // ---------- Loop ----------
  let flowT = 0; // moves the arrows in the rivers
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) flowT += dt;
    if (running && !paused) {
      step(dt);
      boardTimer -= dt;
      if (boardTimer <= 0) { boardTimer = 0.25; updateBoard(); }
    }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
    draw(now);
  }

  // ---------- Input ----------
  function aim(clientX, clientY) {
    const dx = clientX - W / 2, dy = clientY - H / 2;
    if (dx * dx + dy * dy > 64) { steer.x = dx; steer.y = dy; }
  }
  // Mouse: the kite flies toward the pointer. Touch: drag anywhere like a joystick, so a thumb
  // resting at the bottom of the screen can still steer in every direction.
  let stick = null; // { id, ox, oy, x, y } while a finger is steering
  const dragSteer = (e) => {
    stick.x = e.clientX; stick.y = e.clientY;
    let dx = stick.x - stick.ox, dy = stick.y - stick.oy;
    const d = Math.hypot(dx, dy);
    if (d > 10) { steer.x = dx; steer.y = dy; }
    // The origin trails the finger, so reversing direction never needs a long drag back.
    if (d > 56) { stick.ox = stick.x - (dx / d) * 56; stick.oy = stick.y - (dy / d) * 56; }
  };
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return aim(e.clientX, e.clientY);
    if (stick && e.pointerId === stick.id) dragSteer(e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') { aim(e.clientX, e.clientY); boosting = true; return; }
    if (!stick) stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
  });
  const endStick = (e) => { if (stick && e.pointerId === stick.id) stick = null; };
  window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') boosting = false; else endStick(e); });
  window.addEventListener('pointercancel', endStick);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { boosting = boostKey = true; e.preventDefault(); }
    if (e.code === 'Enter' && !running && !e.target.closest?.('[data-sky]')) newRound(); // on a sky, Enter picks it
    if ((e.code === 'Escape' || e.code === 'KeyP') && running && !e.repeat) { if (paused) resume(); else pause(); }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') boosting = boostKey = false; });
  // On a computer, a round pauses when the window loses focus or the cursor leaves it (say, onto
  // another monitor), and when full screen ends. A click on Resume carries on.
  function pause() { if (!running || paused) return; paused = true; boosting = false; stick = null; $('pause').hidden = false; }
  function resume() { if (!paused) return; paused = false; $('pause').hidden = true; $('resume').blur(); }
  const hasMouse = matchMedia('(any-pointer: fine)').matches;
  const pauseAway = () => { if (hasMouse) pause(); };
  window.addEventListener('blur', () => { boosting = false; pauseAway(); });
  // the cursor leaving pauses only after a full second outside (brushing the window edge or tab bar doesn't), and never while steering by keyboard
  let awayT = 0, boostKey = false;
  const stopAway = () => { window.clearTimeout(awayT); awayT = 0; };
  const keySteer = () => false;
  document.documentElement.addEventListener('mouseleave', () => { stopAway(); if (hasMouse && !keySteer()) awayT = window.setTimeout(() => { awayT = 0; if (!keySteer()) pauseAway(); }, 1000); });
  document.documentElement.addEventListener('mouseenter', (e) => { stopAway(); if (e.buttons === 0) boosting = boostKey; });
  window.addEventListener('mousemove', (e) => { if (awayT && e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight) stopAway(); });
  window.addEventListener('blur', stopAway);
  $('resume').addEventListener('click', resume);
  const fsBtns = [...document.querySelectorAll('.fs-btn')];
  const paintFs = () => { for (const b of fsBtns) { b.hidden = !document.fullscreenEnabled; b.textContent = document.fullscreenElement ? '⛶ Leave full screen' : '⛶ Full screen'; } };
  for (const b of fsBtns) b.addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); b.blur(); });
  document.addEventListener('fullscreenchange', () => { paintFs(); if (!document.fullscreenElement) pause(); });
  paintFs();
  const boostBtn = $('boost');
  const setBoost = (on) => (e) => { e.preventDefault(); boosting = on; boostBtn.classList.toggle('on', on); };
  boostBtn.addEventListener('pointerdown', setBoost(true));
  boostBtn.addEventListener('pointerup', setBoost(false));
  boostBtn.addEventListener('pointercancel', setBoost(false));
  boostBtn.addEventListener('pointerleave', setBoost(false));
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  const muteBtn = $('mute');
  const showMute = () => { muteBtn.textContent = muted ? '🔇' : '🔊'; };
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    save('-muted', muted ? '1' : '0');
    showMute();
    beep(600, 80);
  });
  showMute();

  $('play').addEventListener('click', newRound);
  $('again').addEventListener('click', newRound);
  for (const id of ['skies', 'skies2']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-sky]'); if (!b) return; pickSky(Number(b.dataset.sky)); if (e.detail === 0) $(id).children[sky].focus(); });
  paintSkies();

  // ---------- Boot ----------
  window.addEventListener('resize', resize);
  resize();
  for (let i = 0; i < 14; i++) {
    clouds.push({ x: rand(0, 2400), y: rand(0, 1800), v: rand(0.5, 1.5), b: Array.from({ length: 4 }, (_, j) => [j * 34 + rand(-8, 8), rand(-10, 10), rand(26, 44)]) });
  }
  // A quiet demo sky behind the start screen.
  player = makeKite(0, true);
  kites = [player];
  for (let i = 1; i <= BOTS; i++) kites.push(makeKite(i, false));
  for (let i = 0; i < STREAKS; i++) addStreak();
  // Test hook used by automated checks; harmless in play. `tick` advances the round without drawing,
  // so a scripted pilot can fly whole rounds faster than real time.
  window.__kite = {
    get state() { return { running, paused, timeLeft, elapsed, alive: kites.filter((k) => k.alive).length, len: player.len, cuts: player.cuts, playerAlive: player.alive }; },
    kites: () => kites,
    streaks: () => streaks,
    loose: () => loose,
    pickSky, get calm() { return calm; }, get sky() { return sky; },
    aim: (dx, dy, boost) => { steer.x = dx; steer.y = dy; boosting = !!boost; },
    tick: (dt) => { if (running) step(dt); },
  };
  requestAnimationFrame((t) => { last = t; frame(t); });
})();
