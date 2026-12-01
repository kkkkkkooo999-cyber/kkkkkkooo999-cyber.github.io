/* Gyrelight — original HTML5 game. Zero dependencies. */
(() => {
'use strict';
const TAU = Math.PI * 2;
const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d');

// ---------------- i18n ----------------
const STR = {
  en: { play:'Play', daily:'Daily Run', trails:'Trails', sub:'Orbit the core. Catch light. Dodge shards.',
    tapM:'Tap to reverse', tapD:'Click / Space to reverse  ·  ← → also work', tut2:'Catch gold motes · avoid red shards',
    tut3:'Slip through the gap in the wall!', paused:'Paused', resume:'Resume', menu:'Menu', retry:'Retry',
    over:'Run Over', best:'Best', newBest:'NEW BEST!', score:'Score', motes:'Motes', phase:'Phase', combo:'Max combo',
    cont:'▶ Continue (ad)', need:'{n} motes', close:'Close!', thread:'Threaded!', dailyBest:'Daily best',
    sndOn:'Sound: On', sndOff:'Sound: Off', lang:'中文', back:'Back', total:'Total motes', dailyTag:'DAILY' },
  zh: { play:'開始', daily:'每日挑戰', trails:'光軌', sub:'繞著核心飛行，收集光點，閃避碎片。',
    tapM:'點一下反轉方向', tapD:'點擊 / 空白鍵反轉 · ← → 也可以', tut2:'吃金色光點 · 躲紅色碎片',
    tut3:'從光牆的缺口穿過去！', paused:'暫停', resume:'繼續', menu:'主選單', retry:'再來一局',
    over:'本局結束', best:'最高分', newBest:'新紀錄！', score:'分數', motes:'光點', phase:'階段', combo:'最高連擊',
    cont:'▶ 復活（看廣告）', need:'需 {n} 光點', close:'好險！', thread:'穿過！', dailyBest:'今日最佳',
    sndOn:'音效：開', sndOff:'音效：關', lang:'English', back:'返回', total:'累積光點', dailyTag:'每日' }
};
const T = k => (STR[save.lang] || STR.en)[k] || k;

// ---------------- storage ----------------
const KEY = 'gyrelight_v1';
let sdk = null; // CrazyGames SDK when available
const defSave = { best:0, total:0, trail:0, muted:false, lang:(navigator.language||'en').toLowerCase().startsWith('zh')?'zh':'en', tut:0, daily:{d:'',s:0} };
let save = Object.assign({}, defSave);
function loadSave(){
  try {
    const raw = sdk ? sdk.data.getItem(KEY) : localStorage.getItem(KEY);
    if (raw) save = Object.assign({}, defSave, JSON.parse(raw));
  } catch (e) {}
}
function writeSave(){
  try { const s = JSON.stringify(save); sdk ? sdk.data.setItem(KEY, s) : localStorage.setItem(KEY, s); } catch (e) {}
}

// ---------------- SDK wrapper (graceful) ----------------
let isMobile = matchMedia('(pointer:coarse)').matches;
let sdkMuted = false, playing = false;
async function initSDK(){
  const C = window.CrazyGames && window.CrazyGames.SDK;
  if (!C) return;
  try {
    await Promise.race([C.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))]);
    if (C.environment === 'disabled') return;
    sdk = C;
    try { const dt = C.user && C.user.systemInfo && C.user.systemInfo.device && C.user.systemInfo.device.type; if (dt) isMobile = dt !== 'desktop'; } catch (e) {}
    // local preview only: systemInfo is desktop even in mobile viewports
    if (C.environment === 'local' && matchMedia('(pointer:coarse)').matches) isMobile = true;
    try { sdkMuted = !!(C.game.settings && C.game.settings.muteAudio);
      C.game.addSettingsChangeListener(s => { sdkMuted = !!s.muteAudio; applyVolume(); }); } catch (e) {}
  } catch (e) { sdk = null; console.info('[Gyrelight] SDK unavailable, running standalone'); }
}
const sdkCall = fn => { if (!sdk) return; try { const r = fn(sdk); if (r && r.catch) r.catch(() => {}); } catch (e) {} };
let lastGpCall = -1e9, gpTimer = null, gpSent = false;
function syncGp(){
  if (gpTimer) return;
  const wait = Math.max(0, 1000 - (performance.now() - lastGpCall));
  const go = () => {
    gpTimer = null;
    if (playing === gpSent) return;
    lastGpCall = performance.now();
    gpSent = playing;
    if (playing) sdkCall(s => s.game.gameplayStart());
    else sdkCall(s => s.game.gameplayStop());
  };
  if (wait === 0) go();
  else gpTimer = setTimeout(go, wait);
}
function gpStart(){ if (!playing) { playing = true; syncGp(); } }
function gpStop(){ if (playing) { playing = false; syncGp(); } }
let adActive = false, mutedBeforeAd = false;
function requestAd(type, onDone){ // onDone(success)
  if (!sdk) { onDone(false); return; }
  mutedBeforeAd = save.muted;
  let fin = false; const end = ok => {
    if (fin) return; fin = true; adActive = false;
    save.muted = mutedBeforeAd; applyVolume(); refreshText(); onDone(ok);
  };
  try {
    sdk.ad.requestAd(type, {
      adStarted: () => { adActive = true; applyVolume(); },
      adFinished: () => end(true),
      adError: () => end(false)
    });
  } catch (e) { end(false); }
}
function toggleMute(){
  if (adActive) return;
  save.muted = !save.muted; writeSave(); applyVolume(); refreshText();
}

// ---------------- audio (WebAudio synth) ----------------
let ac = null, master = null;
function ensureAudio(){
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); master = ac.createGain(); master.connect(ac.destination); applyVolume();
  }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
}
function applyVolume(){ if (master) master.gain.value = (save.muted || sdkMuted || adActive) ? 0 : 0.5; }
function tone(f, dur, type='sine', vol=0.3, slide=0, delay=0){
  if (!ac || !master) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f*slide), t+dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t+0.01); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+0.02);
}
function noise(dur, vol=0.4){
  if (!ac || !master) return;
  const n = Math.floor(ac.sampleRate*dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i=0;i<n;i++) d[i] = (Math.random()*2-1) * (1-i/n);
  const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
  f.type='lowpass'; f.frequency.value=900; s.buffer=b; g.gain.value=vol; s.connect(f); f.connect(g); g.connect(master); s.start();
}
const SCALE = [0,2,4,7,9,12,14,16,19,21,24];
const sfx = {
  mote: c => { const st = SCALE[Math.min(c, SCALE.length-1)]; tone(523.25*Math.pow(2, st/12), 0.14, 'triangle', 0.25); },
  flip: () => tone(220, 0.05, 'square', 0.05, 1.6),
  near: () => tone(1200, 0.08, 'sine', 0.12, 0.6),
  wall: () => { tone(660,0.1,'triangle',0.2); tone(990,0.14,'triangle',0.18,1,0.06); },
  phase: () => { [0,4,7,12].forEach((s,i)=>tone(392*Math.pow(2,s/12),0.25,'sine',0.16,1,i*0.07)); },
  die: () => { noise(0.5, 0.5); tone(180, 0.6, 'sawtooth', 0.2, 0.3); },
  ui: () => tone(740, 0.06, 'sine', 0.12)
};
const buzz = ms => { if (isMobile && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };
const unlockAudio = () => { if (ac && ac.state !== 'running') ac.resume().catch(()=>{}); };
document.addEventListener('touchend', unlockAudio); document.addEventListener('click', unlockAudio);

// ---------------- visuals ----------------
const TRAILS = [
  { name:{en:'Ember', zh:'餘燼'}, need:0, c:['#ffb347','#ff6a3d'] },
  { name:{en:'Tide', zh:'潮汐'}, need:60, c:['#7ad7ff','#3d7bff'] },
  { name:{en:'Moss', zh:'苔光'}, need:180, c:['#b6ff7a','#2fc48a'] },
  { name:{en:'Dusk', zh:'暮色'}, need:400, c:['#e3a6ff','#8a4dff'] },
  { name:{en:'Prism', zh:'稜光'}, need:800, c:null }
];
const trailName = t => (t.name && t.name[save.lang]) || (t.name && t.name.en) || t.name;
const glowCache = {};
function glow(color, size){
  const k = color+size; if (glowCache[k]) return glowCache[k];
  const c = document.createElement('canvas'); c.width = c.height = size*2; const g = c.getContext('2d');
  const gr = g.createRadialGradient(size,size,0,size,size,size);
  gr.addColorStop(0, color); gr.addColorStop(0.25, color+'aa'); gr.addColorStop(1, color+'00');
  g.fillStyle = gr; g.fillRect(0,0,size*2,size*2); return (glowCache[k] = c);
}
let W=0, H=0, DPR=1, cx=0, cy=0, R=100;
let stars = [];
function resize(){
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W*DPR); cv.height = Math.round(H*DPR);
  ctx.setTransform(DPR,0,0,DPR,0,0);
  cx = W/2; cy = H/2 + Math.min(20, H*0.03);
  R = Math.min(W, H) * (W < H ? 0.40 : 0.34);
  stars = []; for (let i=0;i<90;i++) stars.push({ a:Math.random()*TAU, d:Math.random()*Math.hypot(W,H)*0.6, s:Math.random()*1.4+0.3, t:Math.random()*TAU });
}
window.addEventListener('resize', resize);

// ---------------- RNG ----------------
function mulberry(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a>>>15, 1|a); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14)>>>0)/4294967296; }; }
const todayKey = () => { const d = new Date(); return d.getFullYear()*10000 + (d.getMonth()+1)*100 + d.getDate(); };
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ---------------- game state ----------------
let state = 'menu', run = null, last = 0, menuT = 0;
const CORE = 0.16;
function newRun(daily){
  const seed = daily ? todayKey() : (Math.random()*1e9)|0;
  run = { daily, rng: mulberry(seed), score:0, combo:0, maxCombo:0, motes:0, level:1, t:0, dir:1, ang:-Math.PI/2,
    objs:[], parts:[], texts:[], q:[], spawnT:1.0, trail:[], shake:0, flash:0, kick:0, cont:false, inv:0,
    dyingT:0, banner:0, tut: save.tut < 1 ? 1 : 0, tutT:0, wallSeen:false, flips:0 };
}
const speed = () => Math.min(1.0, 0.5 + 0.045*(run.level-1));
const omega = () => Math.min(3.3, 2.3 + 0.09*(run.level-1));
const rnd = (a, b) => a + run.rng()*(b-a);
function spawn(type, a, extra){ run.objs.push(Object.assign({ type, a:(a%TAU+TAU)%TAU, r:CORE, v:speed(), done:false, minD:9, got:false }, extra||{})); run.kick = 1; }
function later(dt, fn){ run.q.push({ t:dt, fn }); }

const PATTERNS = {
  mote(){ spawn('mote', run.ang + run.dir*rnd(0.4, 2.4)*(run.rng()<0.75?1:-1)); return 0.9; },
  shard(){ spawn('shard', rnd(0, TAU)); return 0.8; },
  aim(){ const travel = (1-CORE)/speed(); spawn('shard', run.ang + run.dir*omega()*travel); spawn('mote', run.ang - run.dir*rnd(0.6,1.2)); return 1.0; },
  trio(){ const b = rnd(0,TAU), s = rnd(0.42,0.55); for (let i=0;i<3;i++) spawn('shard', b+i*s); return 1.0; },
  chain(){ const b = run.ang + run.dir*rnd(0.8,2), s = run.rng()<0.5?1:-1; for (let i=0;i<5;i++) later(i*0.16, () => spawn('mote', b + s*i*0.22)); return 1.4; },
  wall(){ const travel = (1-CORE)/speed(); const reach = omega()*travel*0.6; const g = run.ang + rnd(-reach, reach);
    const w = Math.max(0.8, 1.35 - 0.04*run.level); spawn('wall', g, { w }); spawn('mote', g); return 1.8; },
  spiral(){ const b = rnd(0,TAU), s = run.rng()<0.5?1:-1; for (let i=0;i<7;i++) later(i*0.13, () => spawn('shard', b + s*i*0.62)); return 1.7; },
  cross(){ const b = rnd(0,TAU); for (let k=0;k<4;k++) spawn('shard', b + k*Math.PI/2); later(0.35, () => spawn('mote', b + Math.PI/4 + (run.rng()<0.5?0:Math.PI))); return 1.3; }
};
function pickPattern(){
  const L = run.level, pool = [['mote',5],['shard',3]];
  if (L>=2) pool.push(['chain',2],['trio',2]);
  if (L>=3) pool.push(['wall',2],['aim',2]);
  if (L>=4) pool.push(['spiral',1.5]);
  if (L>=5) pool.push(['cross',1.5]);
  if (L>=7) pool.push(['wall',1],['spiral',1]);
  let tot = pool.reduce((s,p)=>s+p[1],0), x = run.rng()*tot;
  for (const [n,w] of pool) { if ((x -= w) <= 0) return n; }
  return 'mote';
}
function director(dt){
  for (let i=run.q.length-1;i>=0;i--) { const it = run.q[i]; it.t -= dt; if (it.t <= 0) { run.q.splice(i,1); it.fn(); } }
  run.spawnT -= dt; if (run.spawnT > 0) return;
  // first-run tutorial: motes only, then gentle shards
  if (run.tut && run.t < 7) { run.spawnT = PATTERNS.mote()*1.1; return; }
  if (run.tut && run.t < 12) { run.spawnT = (run.rng()<0.5 ? PATTERNS.mote() : PATTERNS.shard())*1.15; return; }
  const p = pickPattern();
  if (p === 'wall' && !run.wallSeen) { run.wallSeen = true; if (save.tut < 2) run.tutWall = 3; }
  const base = PATTERNS[p]();
  run.spawnT = base * Math.max(0.42, 1 - 0.055*(run.level-1));
}
let lastFlip = -1e9;
function canFlip(){ const now = performance.now(); if (now - lastFlip < 100) return false; lastFlip = now; return true; }
function flip(){ if (state !== 'play' || !run || run.dyingT) return; if (!canFlip()) return; run.dir *= -1; run.flips++; sfx.flip(); }
function setDir(d){ if (state !== 'play' || !run || run.dyingT) return; if (run.dir === d) return; if (!canFlip()) return; run.dir = d; run.flips++; sfx.flip(); }

function burst(x, y, col, n, spd, life){
  for (let i=0;i<n;i++) { const a = Math.random()*TAU, s = spd*(0.3+Math.random()); run.parts.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, life, max:life, col, sz:2+Math.random()*2.5 }); }
}
function popText(x, y, txt, col){ run.texts.push({ x, y, txt, col, life:0.9 }); }
const polar = (a, r) => [cx + Math.cos(a)*r*R, cy + Math.sin(a)*r*R];
const trailCol = (i) => { const t = TRAILS[save.trail]; if (t.c) return t.c[i]; return `hsl(${(performance.now()/8 + i*60)%360},100%,65%)`; };

function die(){
  if (run.inv > 0 || run.dyingT) return;
  const [px, py] = polar(run.ang, 1);
  run.dyingT = 1.0; run.shake = 14; run.flash = 1; sfx.die(); buzz([40,30,80]);
  burst(px, py, '#ffffff', 30, 260, 0.9); burst(px, py, trailCol(0), 30, 180, 1.1);
  gpStop();
}
function update(dt){
  run.t += dt;
  const nl = 1 + Math.floor(run.t / 14);
  if (nl > run.level) { run.level = nl; run.banner = 1.6; sfx.phase(); }
  if (run.tut && run.t > 14) { run.tut = 0; if (save.tut < 1) { save.tut = 1; writeSave(); } }
  run.ang = (run.ang + run.dir*omega()*dt + TAU) % TAU;
  run.inv = Math.max(0, run.inv - dt);
  const [px, py] = polar(run.ang, 1);
  run.trail.unshift([px, py]); if (run.trail.length > 16) run.trail.pop();
  director(dt);
  const pr = Math.max(8, R*0.055);
  for (const o of run.objs) {
    const prev = o.r; o.r += o.v*dt;
    if (o.done) continue;
    if (o.type === 'wall') {
      if (prev < 1 && o.r >= 1) {
        o.done = true;
        const d = Math.abs(angDiff(run.ang, o.a));
        if (d > o.w/2 - (pr/R)*0.6) die();
        else { run.score += 5; sfx.wall(); popText(px, py-24, T('thread')+' +5', '#e3a6ff'); burst(px, py, '#e3a6ff', 14, 140, 0.5);
          if (run.tutWall) { run.tutWall = 0; save.tut = 2; writeSave(); } }
      }
      continue;
    }
    const d = Math.abs(angDiff(o.a, run.ang)) * R;
    if (Math.abs(o.r - 1) < 0.07) {
      o.minD = Math.min(o.minD, d);
      const hitR = pr + (o.type === 'mote' ? R*0.05 : R*0.03);
      if (d < hitR) {
        if (o.type === 'mote') {
          o.done = o.got = true; run.combo++; run.maxCombo = Math.max(run.maxCombo, run.combo); run.motes++;
          const pts = Math.min(10, 1 + Math.floor(run.combo/5)); run.score += pts;
          const [ox, oy] = polar(o.a, o.r); burst(ox, oy, '#ffd36b', 12, 150, 0.5); popText(ox, oy-18, '+'+pts, '#ffd36b');
          sfx.mote(run.combo % 11); buzz(10);
        } else { o.done = true; die(); }
      }
    } else if (o.r > 1.07) {
      o.done = true;
      if (o.type === 'mote') { if (run.combo >= 3) popText(px, py-20, '×0', '#8890b8'); run.combo = 0; }
      else if (o.minD < pr*2.6 && !run.dyingT) { run.score += 2; sfx.near(); popText(px, py-22, T('close')+' +2', '#ff9a9a'); }
    }
  }
  run.objs = run.objs.filter(o => o.r < 1.9);
}
function updateFx(dt){
  for (const p of run.parts) { p.x += p.vx*dt; p.y += p.vy*dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt; }
  run.parts = run.parts.filter(p => p.life > 0);
  for (const t of run.texts) { t.y -= 40*dt; t.life -= dt; }
  run.texts = run.texts.filter(t => t.life > 0);
  run.shake *= Math.pow(0.02, dt); run.flash = Math.max(0, run.flash - dt*2.5); run.kick = Math.max(0, run.kick - dt*4); run.banner = Math.max(0, run.banner - dt);
}

// ---------------- render ----------------
function drawBg(t, hue){
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W,H)*0.6);
  g.addColorStop(0, `hsl(${hue},45%,12%)`); g.addColorStop(1, '#05060f');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  ctx.fillStyle = '#fff';
  for (const s of stars) { const a = s.a + t*0.01; ctx.globalAlpha = 0.25 + 0.25*Math.sin(t*1.5 + s.t);
    ctx.fillRect(cx + Math.cos(a)*s.d, cy + Math.sin(a)*s.d, s.s, s.s); }
  ctx.globalAlpha = 1;
}
function drawRing(t, kick, hue){
  ctx.strokeStyle = 'rgba(200,210,255,0.16)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(200,210,255,0.08)';
  for (let i=0;i<24;i++) { const a = i/24*TAU + t*0.05; ctx.beginPath(); ctx.moveTo(cx+Math.cos(a)*R*0.96, cy+Math.sin(a)*R*0.96); ctx.lineTo(cx+Math.cos(a)*R*1.04, cy+Math.sin(a)*R*1.04); ctx.stroke(); }
  const cr = R*CORE*(1 + 0.08*Math.sin(t*3) + 0.25*kick), col = `hsl(${hue},90%,70%)`;
  ctx.globalCompositeOperation = 'lighter';
  const gl = glow('#8fb4ff', 64); ctx.drawImage(gl, cx-cr*2.6, cy-cr*2.6, cr*5.2, cr*5.2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = col; ctx.beginPath();
  for (let i=0;i<6;i++) { const a = i/6*TAU + t*0.7; ctx.lineTo(cx+Math.cos(a)*cr, cy+Math.sin(a)*cr); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#05060f'; ctx.beginPath(); ctx.arc(cx, cy, cr*0.45, 0, TAU); ctx.fill();
}
function drawObjs(t){
  for (const o of run.objs) {
    if (o.got) continue;
    const fade = o.r > 1.07 ? Math.max(0, 1 - (o.r-1.07)*2.2) : Math.min(1, (o.r-CORE)*8);
    ctx.globalAlpha = fade;
    if (o.type === 'wall') {
      const near = o.r > 0.7 ? 1 : 0.6;
      ctx.strokeStyle = `rgba(227,120,255,${near})`; ctx.lineWidth = Math.max(4, R*0.035); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, o.r*R, o.a + o.w/2, o.a - o.w/2 + TAU); ctx.stroke();
      continue;
    }
    const [x, y] = polar(o.a, o.r), s = R*(o.type === 'mote' ? 0.045 : 0.05);
    if (o.type === 'mote') {
      ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glow('#ffd36b', 32), x-s*2.5, y-s*2.5, s*5, s*5); ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#fff3c4'; ctx.save(); ctx.translate(x, y); ctx.rotate(t*3 + o.a);
      ctx.beginPath(); ctx.moveTo(0,-s); ctx.lineTo(s*0.7,0); ctx.lineTo(0,s); ctx.lineTo(-s*0.7,0); ctx.closePath(); ctx.fill(); ctx.restore();
    } else {
      ctx.save(); ctx.translate(x, y); ctx.rotate(o.a);
      ctx.fillStyle = '#ff4d5e'; ctx.beginPath(); ctx.moveTo(s*1.5,0); ctx.lineTo(-s*0.9,-s*0.65); ctx.lineTo(-s*0.4,0); ctx.lineTo(-s*0.9,s*0.65); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
function drawPlayer(t){
  if (run.dyingT) return;
  if (run.inv > 0 && Math.floor(t*12)%2) return;
  const pr = Math.max(8, R*0.055), tr = run.trail;
  ctx.globalCompositeOperation = 'lighter';
  for (let i=tr.length-1;i>0;i--) { const k = 1 - i/tr.length; ctx.globalAlpha = k*0.6; ctx.fillStyle = trailCol(i%2);
    ctx.beginPath(); ctx.arc(tr[i][0], tr[i][1], pr*k*0.9, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  const [x, y] = tr[0] || polar(run.ang, 1);
  ctx.drawImage(glow(TRAILS[save.trail].c ? TRAILS[save.trail].c[0] : '#ffffff', 48), x-pr*3, y-pr*3, pr*6, pr*6);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, pr*0.7, 0, TAU); ctx.fill();
  // direction chevron
  const a = run.ang + run.dir*0.16, [ax, ay] = polar(a, 1); ctx.save(); ctx.translate(ax, ay); ctx.rotate(run.ang + run.dir*Math.PI/2);
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.moveTo(pr*0.5,0); ctx.lineTo(-pr*0.3,-pr*0.4); ctx.lineTo(-pr*0.3,pr*0.4); ctx.closePath(); ctx.fill(); ctx.restore();
}
function drawFx(){
  ctx.globalCompositeOperation = 'lighter';
  for (const p of run.parts) { ctx.globalAlpha = p.life/p.max; ctx.fillStyle = p.col; ctx.fillRect(p.x-p.sz/2, p.y-p.sz/2, p.sz, p.sz); }
  ctx.globalCompositeOperation = 'source-over'; ctx.textAlign = 'center';
  for (const t of run.texts) { ctx.globalAlpha = Math.min(1, t.life*2); ctx.fillStyle = t.col; ctx.font = `700 ${Math.round(Math.max(14,R*0.07))}px system-ui,sans-serif`; ctx.fillText(t.txt, t.x, t.y); }
  ctx.globalAlpha = 1;
}
function drawHud(t){
  const top = 18;
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = `800 ${Math.round(Math.max(30, Math.min(W,H)*0.08))}px system-ui,sans-serif`;
  ctx.fillText(run.score, W/2, top + Math.max(30, Math.min(W,H)*0.08));
  ctx.font = `600 ${Math.round(Math.max(13, Math.min(W,H)*0.028))}px system-ui,sans-serif`;
  ctx.fillStyle = 'rgba(220,225,255,0.65)';
  const bestNow = run.daily ? (save.daily.d == todayKey() ? save.daily.s : 0) : save.best;
  ctx.fillText(`${run.daily ? T('dailyTag')+' · ' : ''}${T('best')} ${bestNow}  ·  ${T('phase')} ${run.level}`, W/2, top + Math.max(54, Math.min(W,H)*0.125));
  if (run.combo >= 2) { ctx.fillStyle = '#ffd36b'; ctx.font = `800 ${Math.round(Math.max(16, R*0.09))}px system-ui,sans-serif`; ctx.fillText('×'+run.combo, cx, cy + R*CORE + R*0.22); }
  if (run.banner > 0) { ctx.globalAlpha = Math.min(1, run.banner); ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(Math.max(22,R*0.13))}px system-ui,sans-serif`;
    ctx.fillText(`${T('phase')} ${run.level}`, cx, cy - R*0.45); ctx.globalAlpha = 1; }
  // tutorial hints
  let hint = '';
  if (run.tut && run.t < 7) hint = isMobile ? T('tapM') : T('tapD');
  else if (run.tut && run.t < 13) hint = T('tut2');
  else if (run.tutWall) hint = T('tut3');
  if (hint) { ctx.globalAlpha = 0.6 + 0.4*Math.sin(t*4); ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(Math.max(15,Math.min(W,H)*0.035))}px system-ui,sans-serif`;
    ctx.fillText(hint, W/2, Math.min(H - 30, cy + R + Math.max(46, R*0.25))); ctx.globalAlpha = 1; }
}
function render(t){
  const hue = run ? (220 + run.level*23) % 360 : 230;
  ctx.save();
  if (run && run.shake > 0.3) ctx.translate((Math.random()-.5)*run.shake, (Math.random()-.5)*run.shake);
  drawBg(t, hue);
  drawRing(t, run ? run.kick : 0, hue);
  if (run) { drawObjs(t); drawPlayer(t); drawFx(); }
  else { // menu attract: a lone orbiting spark
    const a = t*1.6, [x,y] = polar(a, 1); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glow('#ffb347',48), x-30, y-30, 60, 60); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(x,y,6,0,TAU); ctx.fill();
  }
  ctx.restore();
  if (run && (state === 'play' || state === 'pause')) drawHud(t);
  if (run && run.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${run.flash*0.5})`; ctx.fillRect(0,0,W,H); }
}

// ---------------- flow / UI ----------------
const ovs = ['menu','trailsOv','pause','over'];
function show(id){ ovs.forEach(o => $(o).classList.toggle('on', o === id)); $('hud').classList.toggle('on', id === null); }
function refreshText(){
  $('mSub').textContent = T('sub'); $('bPlay').textContent = T('play'); $('bDaily').textContent = T('daily'); $('bTrails').textContent = T('trails');
  $('bSnd').textContent = save.muted ? T('sndOff') : T('sndOn'); $('bLang').textContent = T('lang');
  const db = save.daily.d == todayKey() ? save.daily.s : 0;
  $('mBest').textContent = `${T('best')} ${save.best}  ·  ${T('dailyBest')} ${db}  ·  ${T('total')} ${save.total}`;
  $('pTitle').textContent = T('paused'); $('bResume').textContent = T('resume'); $('bPMenu').textContent = T('menu');
  $('oTitle').textContent = T('over'); $('bRetry').textContent = T('retry'); $('bOMenu').textContent = T('menu'); $('bCont').textContent = T('cont');
  $('tTitle').textContent = T('trails'); $('bTBack').textContent = T('back'); $('nb').textContent = T('newBest');
  $('bMute').textContent = save.muted ? '🔇' : '🔊';
  document.documentElement.lang = save.lang === 'zh' ? 'zh-Hant' : 'en';
}
function startRun(daily){
  ensureAudio(); sfx.ui(); newRun(daily); state = 'play'; show(null); gpStart();
}
let runsSinceAd = 0, lastAdAt = 0, overAt = 0;
function endRun(){
  state = 'over'; gpStop();
  const isNew = !run.daily ? run.score > save.best : run.score > (save.daily.d == todayKey() ? save.daily.s : 0);
  if (run.daily) { if (isNew) save.daily = { d: todayKey(), s: run.score }; }
  else if (isNew) save.best = run.score;
  save.total += run.motes; writeSave();
  if (isNew && run.score > 0) sdkCall(s => s.game.happytime());
  $('nb').style.display = isNew && run.score > 0 ? 'block' : 'none';
  $('stats').innerHTML = `<span>${T('score')}</span><b>${run.score}</b><span>${T('best')}</span><b>${run.daily ? save.daily.s : save.best}</b><span>${T('motes')}</span><b>${run.motes}</b><span>${T('combo')}</span><b>${run.maxCombo}</b><span>${T('phase')}</span><b>${run.level}</b>`;
  $('bCont').style.display = (sdk && !run.cont && run.score >= 10) ? '' : 'none';
  show('over'); runsSinceAd++; overAt = performance.now();
}
function goMenu(){ gpStop(); run = null; state = 'menu'; refreshText(); show('menu'); }
function pause(){ if (state !== 'play' || run.dyingT) return; state = 'pause'; gpStop(); show('pause'); }
function resume(){ if (state !== 'pause') return; ensureAudio(); state = 'play'; show(null); gpStart(); last = performance.now(); }
function retry(){
  if (performance.now() - overAt < 1100) return; // avoid accidental instant retry (and SDK gameplayStart throttle)
  // midgame ad between runs: at most every 3rd retry and >= 3 min apart
  const now = performance.now();
  if (sdk && runsSinceAd >= 3 && now - lastAdAt > 180000) { runsSinceAd = 0; lastAdAt = now; requestAd('midgame', () => startRun(run && run.daily)); }
  else startRun(run && run.daily);
}
function cont(){
  requestAd('rewarded', ok => {
    if (!ok) { $('bCont').style.display = 'none'; return; }
    run.cont = true; run.dyingT = 0; run.objs = []; run.q = []; run.inv = 2; run.spawnT = 1.2; run.trail = [];
    state = 'play'; show(null); gpStart(); last = performance.now();
  });
}
function buildTrails(){
  const box = $('trails'); box.innerHTML = '';
  TRAILS.forEach((tr, i) => {
    const d = document.createElement('div'), lock = save.total < tr.need;
    d.className = 'tr' + (i === save.trail ? ' sel' : '') + (lock ? ' lock' : '');
    const bg = tr.c ? `linear-gradient(90deg,${tr.c[0]},${tr.c[1]})` : 'linear-gradient(90deg,#f66,#fd6,#6f9,#6cf,#c6f)';
    d.innerHTML = `<div class="sw" style="background:${bg}"></div>${trailName(tr)}<br><span class="small">${lock ? T('need').replace('{n}', tr.need) : '✓'}</span>`;
    if (!lock) d.onclick = () => { save.trail = i; writeSave(); sfx.ui(); buildTrails(); };
    box.appendChild(d);
  });
}
const click = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); ensureAudio(); fn(); });
click('bPlay', () => startRun(false));
click('bDaily', () => startRun(true));
click('bTrails', () => { sfx.ui(); buildTrails(); show('trailsOv'); });
click('bTBack', () => { sfx.ui(); show('menu'); });
click('bSnd', () => { toggleMute(); if (!adActive) sfx.ui(); });
click('bLang', () => { save.lang = save.lang === 'zh' ? 'en' : 'zh'; writeSave(); refreshText(); sfx.ui(); });
click('bResume', resume); click('bPMenu', goMenu); click('bRetry', retry); click('bOMenu', goMenu); click('bCont', cont);
click('bPause', pause);
click('bMute', () => { toggleMute(); });
['bPause','bMute'].forEach(id => $(id).addEventListener('pointerdown', e => e.stopPropagation()));

cv.addEventListener('pointerdown', e => { e.preventDefault(); ensureAudio(); if (state !== 'play') return; if (e.isPrimary === false) return; flip(); });
window.addEventListener('keydown', e => {
  const k = e.key;
  if ([' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();
  if (state === 'play') {
    if (k === ' ' || k === 'Enter' || k === 'ArrowUp' || k === 'w' || k === 'W') flip();
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') setDir(-1);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') setDir(1);
    else if (k === 'p' || k === 'P' || k === 'Escape') pause();
  } else if (state === 'pause' && (k === 'p' || k === 'P' || k === 'Escape' || k === ' ')) resume();
  else if (state === 'over' && (k === ' ' || k === 'Enter')) retry();
  else if (state === 'menu' && k === 'Enter') startRun(false);
  if (k === 'm' || k === 'M') toggleMute();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', pause);
document.addEventListener('contextmenu', e => e.preventDefault());

// ---------------- loop ----------------
const perf = { frames:0, acc:0, fps:0 };
window.__gyrelight = { perf, get state(){ return state; }, get run(){ return run; }, get sdkEnv(){ return sdk ? sdk.environment : 'none'; }, get isMobile(){ return isMobile; }, get flips(){ return run && run.flips; } };
function frame(now){
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last)/1000 || 0); last = now;
  perf.frames++; perf.acc += dt; if (perf.acc >= 1) { perf.fps = perf.frames/perf.acc; perf.frames = 0; perf.acc = 0; }
  menuT += dt;
  if (run && state === 'play') {
    if (run.dyingT) { run.dyingT -= dt; if (run.dyingT <= 0) { run.dyingT = 0.0001; endRun(); } }
    else update(dt);
  }
  if (run && state !== 'pause') updateFx(run.dyingT ? dt*0.6 : dt);
  render(menuT);
}

(async function boot(){
  resize();
  await initSDK();
  sdkCall(s => s.game.loadingStart());
  loadSave(); refreshText(); applyVolume();
  sdkCall(s => s.game.loadingStop());
  last = performance.now(); requestAnimationFrame(frame);
})();
})();
