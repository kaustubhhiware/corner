const GA_ID = 'G-PBVB5QC3KN';
const GA_SRC = 'https://www.googletagmanager.com/gtag/js?id=';
/* Analytics only on the web. Offline (file://) has no network. */
if (location.protocol.startsWith('http')) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', GA_ID);
    const s = document.createElement('script');
    s.async = true;
    s.src = `${GA_SRC}${GA_ID}`;
    document.head.append(s);
}

/* TEST:START (pure functions, no DOM) */
const DEMO_LEAD_S = 10;
const TRI_PERIOD = 2;
const GRACE_S = 30;
const DAY_MS = 86400000;
const LOGO_ASPECT = 371 / 840;
const LOGO_COLORS = ['#8fd3e8', '#f08a9c', '#9be3b4', '#ff8a5c', '#f3ecd8','#e8c468'];
/* tx, ty = seconds for one wall-to-wall trip. Chosen so that no near-corner shows in the last 5 minutes before the corner hit.
   The speeds are about 79 and 80 px/s (history-of-memes: about 83 and 86). */
const LAYOUTS = {
    landscape: { logoW: 420, tx: 18.921, ty: 11.212 },
    portrait: { logoW: 420, tx: 8.239, ty: 21.776 },
};
/* The short side of the stage is always STAGE_SHORT. The long side follows the window shape, so the stage has no empty bars
   and the logo hits the real corner of the window. The corner timing does not depend on the stage size. */
const STAGE_SHORT = 1080;
function stageSize(aspect) {
    return aspect < 1
        ? { ...LAYOUTS.portrait, w: STAGE_SHORT, h: Math.round(STAGE_SHORT / aspect) }
        : { ...LAYOUTS.landscape, w: Math.round(STAGE_SHORT * aspect), h: STAGE_SHORT };
}

const mod = (a, n) => ((a % n) + n) % n;
/* Triangle wave: 0 to 1 and back, one full period per TRI_PERIOD */
const tri01 = p => { const m = mod(p, TRI_PERIOD); return m <= 1 ? m : TRI_PERIOD - m; };

/* dt = seconds since the corner hit (negative before it). At dt = 0 the logo sits in the bottom-right corner. */
function logoState(dt, L) {
    const logoH = L.logoW * LOGO_ASPECT;
    const rx = L.w - L.logoW;
    const ry = L.h - logoH;
    return {
        x: rx * (1 - tri01(dt / L.tx)),
        y: ry * (1 - tri01(dt / L.ty)),
        walls: Math.floor(dt / L.tx) + Math.floor(dt / L.ty),
        logoH,
    };
}

/* The next 1 January 00:00 in local time. All of 1 January keeps that day's midnight as the target. */
function realTarget(now) {
    const y = new Date(now).getFullYear();
    const jan1 = new Date(y, 0, 1).getTime();
    return now < jan1 + DAY_MS ? jan1 : new Date(y + 1, 0, 1).getTime();
}
/* TEST:END */

const MASK_SRC = './images/dvd-logo.png';
const DIGITS = 2;
const BURST_BASE_RAD = Math.atan2(-1, -1);
const MODE_DEMO = 'demo';
const MODE_REAL = 'real';
const MS_PER_S = 1000;
const TWO_PI = Math.PI * 2;
const HNY_MS = 8000;
const RAIN_MS = 2200;
const MAX_RES = 2;
const STAR_COUNT = 70;
const STAR_SEED = 7;
const STAR_SIZES = [3, 3, 4, 6];
const STAR_ALPHA = [0.15, 0.5];
const STAR_COLOR = '#f3ecd8';
const SECONDS = { d: 86400, h: 3600, m: 60, s: 1 };
const LABEL_DEMO = 'Demo: new year in';
const LABEL_REAL = 'New year in';
const LABEL_DONE = 'Happy New Year';
/* Confetti: same feel as the corner page of history-of-memes */
const CONFETTI_COLORS = LOGO_COLORS;
const BURST_COUNT = 200;
const RAIN_COUNT = 160;
const GRAVITY = 900;
const DRAG = 0.55;
const SPREAD_RAD = 1.3;
const BURST_SPEED = [350, 1500];
const CONFETTI_LIFE_S = 4;
const MAX_FRAME_S = 0.05;
const VY_DRAG_SHARE = 0.5;
const OFFSCREEN_PX = 40;
const PRNG_STEP = 0x6d2b79f5;
const UINT32 = 4294967296;
const PIECE_W = [10, 22];
const PIECE_H = [6, 12];
const PIECE_SPIN = 9;
const RAIN_VX = 80;
const RAIN_VY = [100, 320];
const RAIN_TOP = -20;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);
const stage = $('#stage');
const hud = $('.hud');
const hudLabel = $('.hud-label');
const hudYear = $('.year');
const hny = $('.hny');
const modeButtons = document.querySelectorAll('.mode');
const nums = Object.fromEntries([...document.querySelectorAll('.num')].map(n => [n.dataset.unit, n]));
const canvases = { stars: $('.stars-canvas'), logo: $('.logo-canvas'), confetti: $('.confetti-canvas') };
const ctx = Object.fromEntries(Object.entries(canvases).map(([k, c]) => [k, c.getContext('2d')]));

let L;
let mode = MODE_DEMO;
let t0Ms = 0;
let celebrated = false;
let frozenDt = 0;
let hudKey = '';
let hnyTimer = 0;
let confetti = [];
let rainUntil = 0;
let rainAcc = 0;
let lastTs = 0;

/* Logo: one tinted copy of the mask per color. Tinting with the canvas keeps it working from file://. */
const tinted = [];
const mask = new Image();
mask.onload = () => LOGO_COLORS.forEach(color => {
    const c = document.createElement('canvas');
    c.width = mask.naturalWidth;
    c.height = mask.naturalHeight;
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, 0, 0);
    tinted.push(c);
});
mask.src = MASK_SRC;

const rnd = (a, b) => a + Math.random() * (b - a);

function mulberry32(seed) {
    let a = seed;
    return () => {
        a = (a + PRNG_STEP) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / UINT32;
    };
}

function drawStars() {
    const rand = mulberry32(STAR_SEED);
    const g = ctx.stars;
    g.clearRect(0, 0, L.w, L.h);
    g.fillStyle = STAR_COLOR;
    for (let i = 0; i < STAR_COUNT; i++) {
        const size = STAR_SIZES[Math.floor(rand() * STAR_SIZES.length)];
        g.globalAlpha = STAR_ALPHA[0] + rand() * (STAR_ALPHA[1] - STAR_ALPHA[0]);
        g.beginPath();
        g.arc(rand() * L.w, rand() * L.h, size / 2, 0, TWO_PI);
        g.fill();
    }
    g.globalAlpha = 1;
}

/* Portrait windows get a tall stage. Drawing code works in stage pixels. */
function layout() {
    const portrait = innerHeight > innerWidth;
    L = stageSize(innerWidth / innerHeight);
    document.documentElement.classList.toggle('portrait', portrait);
    const fit = Math.min(innerWidth / L.w, innerHeight / L.h);
    stage.style.width = `${L.w}px`;
    stage.style.height = `${L.h}px`;
    stage.style.transform = `translate(${(innerWidth - L.w * fit) / 2}px, ${(innerHeight - L.h * fit) / 2}px) scale(${fit})`;
    const res = Math.min(fit * devicePixelRatio, MAX_RES);
    Object.entries(canvases).forEach(([k, c]) => {
        c.width = Math.round(L.w * res);
        c.height = Math.round(L.h * res);
        ctx[k].setTransform(res, 0, 0, res, 0, 0);
    });
    drawStars();
}

function setMode(next) {
    mode = next;
    const now = Date.now();
    t0Ms = mode === MODE_DEMO ? now + DEMO_LEAD_S * MS_PER_S : realTarget(now);
    celebrated = now >= t0Ms;
    frozenDt = (now - t0Ms) / MS_PER_S;
    confetti = [];
    rainUntil = 0;
    rainAcc = 0;
    clearTimeout(hnyTimer);
    hny.classList.remove('show');
    hudKey = '';
    modeButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
}

modeButtons.forEach(b => b.addEventListener('click', () => {
    /* Demo always restarts. Real time only switches. */
    if (b.dataset.mode === MODE_DEMO || mode !== MODE_REAL) setMode(b.dataset.mode);
    if (REDUCED) frame(performance.now());
}));

function renderHud(dt, done) {
    const left = done ? 0 : Math.ceil(-dt);
    const key = `${done}|${left}|${mode}`;
    if (key === hudKey) return;
    hudKey = key;
    hud.classList.toggle('done', done);
    hudLabel.textContent = done ? LABEL_DONE : mode === MODE_DEMO ? LABEL_DEMO : LABEL_REAL;
    hudYear.textContent = new Date(realTarget(Date.now())).getFullYear();
    let rest = left;
    for (const u of Object.keys(SECONDS)) {
        nums[u].textContent = String(Math.floor(rest / SECONDS[u])).padStart(DIGITS, '0');
        rest %= SECONDS[u];
    }
}

function drawLogo(dt) {
    const g = ctx.logo;
    g.clearRect(0, 0, L.w, L.h);
    const s = logoState(dt, L);
    const img = tinted[mod(s.walls, LOGO_COLORS.length)];
    if (img) g.drawImage(img, s.x, s.y, L.logoW, s.logoH);
}

function piece(x, y, vx, vy) {
    confetti.push({ x, y, vx, vy, rot: rnd(0, TWO_PI), vr: rnd(-PIECE_SPIN, PIECE_SPIN), w: rnd(...PIECE_W), h: rnd(...PIECE_H), c: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], life: CONFETTI_LIFE_S });
}

/* Aim into the stage from the bottom-right corner */
function burst(x, y) {
    const base = BURST_BASE_RAD;
    for (let i = 0; i < BURST_COUNT; i++) {
        const a = base + rnd(-SPREAD_RAD, SPREAD_RAD), sp = rnd(...BURST_SPEED);
        piece(x, y, Math.cos(a) * sp, Math.sin(a) * sp);
    }
}

function stepConfetti(ts) {
    const dt = lastTs ? Math.min((ts - lastTs) / MS_PER_S, MAX_FRAME_S) : 0;
    lastTs = ts;
    if (ts < rainUntil) {
        rainAcc += (RAIN_COUNT * dt * MS_PER_S) / RAIN_MS;
        const n = Math.floor(rainAcc);
        rainAcc -= n;
        for (let i = 0; i < n; i++) piece(rnd(0, L.w), RAIN_TOP, rnd(-RAIN_VX, RAIN_VX), rnd(...RAIN_VY));
    }
    const g = ctx.confetti;
    g.clearRect(0, 0, L.w, L.h);
    confetti = confetti.filter(p => p.life > 0 && p.y < L.h + OFFSCREEN_PX);
    confetti.forEach(p => {
        p.vy += GRAVITY * dt;
        p.vx -= p.vx * DRAG * dt;
        p.vy -= p.vy * DRAG * dt * VY_DRAG_SHARE;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
        g.save();
        g.globalAlpha = Math.max(0, Math.min(1, p.life));
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.c;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
    });
}

function celebrate(ts) {
    hny.classList.add('show');
    hnyTimer = setTimeout(() => hny.classList.remove('show'), HNY_MS);
    if (REDUCED) return;
    const s = logoState(0, L);
    burst(s.x + L.logoW / 2, s.y + s.logoH / 2);
    rainUntil = ts + RAIN_MS;
}

function frame(ts) {
    const now = Date.now();
    if (mode === MODE_REAL && realTarget(now) !== t0Ms) setMode(MODE_REAL);
    const dt = (now - t0Ms) / MS_PER_S;
    const done = dt >= 0;
    /* The clock fires the celebration, not the wall hits. A background tab can wake up late, so it plays within GRACE_S. */
    if (done && !celebrated) {
        celebrated = true;
        if (dt <= GRACE_S) celebrate(ts);
    }
    drawLogo(REDUCED ? (done ? 0 : frozenDt) : dt);
    renderHud(dt, done);
    stepConfetti(ts);
    if (!REDUCED) requestAnimationFrame(frame);
}

addEventListener('resize', () => {
    layout();
    if (REDUCED) frame(performance.now());
});
layout();
setMode(MODE_DEMO);
if (REDUCED) setInterval(() => frame(performance.now()), MS_PER_S);
else requestAnimationFrame(frame);
