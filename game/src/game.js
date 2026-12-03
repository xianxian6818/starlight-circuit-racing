// game.js — 星驰赛道主循环：开始菜单、倒计时、比赛、暂停与结算。
// 玩法：3 圈竞速，4 辆车同场；按顺序通过 8 个检查点才算一圈，防抄近道。

import { TRACK, sampleCenterline, nearestCenterlineIndex, centerlineHeading, curvatureAhead, buildCheckpoints, drawTrack, buildDecorations } from './track.js';
import { PLAYER_CARS, RIVALS, makeCar, stepPlayerCar, stepRivalCar, collideCars, rankCars, drawCar } from './cars.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const mctx = minimap.getContext('2d');
const audio = createAudio();

const centerline = sampleCenterline(TRACK.controlPoints);
const N = centerline.length;
const gates = buildCheckpoints(centerline, 8);
const decorations = buildDecorations(centerline);
const $ = (id) => document.getElementById(id);

const state = {
  screen: 'menu', // menu | countdown | racing | paused | finished
  carDef: PLAYER_CARS[0],
  cars: [],
  player: null,
  raceTime: 0,
  countdownT: 0,
  lastCountdownStep: 4,
  particles: [],
  shake: 0,
  toast: '',
  toastT: 0,
  fx: 0,       // 加速特效强度（0–1，平滑淡入淡出，不跳变）
  fxTime: 0,   // 特效时钟（秒），驱动边缘速度线的向外流动
  frozen: false, // 截图模式：画面定格
  demo: false,   // 自动驾驶演示
  finishedAt: 0,
  bestTime: loadBest(),
};

const input = { up: false, down: false, left: false, right: false, drift: false };

function loadBest() {
  try { return Number(localStorage.getItem('starlight-best') || 0) || 0; } catch { return 0; }
}
function saveBest(ms) {
  try { localStorage.setItem('starlight-best', String(ms)); } catch { /* 忽略 */ }
}

// 时间统一用“秒”：raceTime、lapStart、bestLap 都是秒。
function fmtTime(seconds) {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const tenths = Math.floor((total % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

function showToast(text, seconds = 2) {
  state.toast = text;
  state.toastT = seconds;
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
}

// 发车格：起跑线前一字排开，玩家在最后一位，超车是乐趣的一部分。
function setupRace() {
  state.cars = [];
  state.raceTime = 0;
  state.particles = [];
  state.finishedAt = 0;
  const startIndex = N - 14;
  // 发车格：对手在前，玩家在最后一位，超车是乐趣的一部分。
  const spots = [
    ...RIVALS.map((r) => ({ def: r, name: r.name, isPlayer: false })),
    { def: state.carDef, name: '你', isPlayer: true },
  ];
  spots.forEach((spot, i) => {
    const idx = (startIndex - i * 6 + N) % N;
    const [x, y] = centerline[idx];
    const heading = centerlineHeading(centerline, idx);
    const px = x + Math.cos(heading + Math.PI / 2) * (i % 2 === 0 ? -26 : 26);
    const py = y + Math.sin(heading + Math.PI / 2) * (i % 2 === 0 ? -26 : 26);
    const car = makeCar(spot.def, px, py, heading);
    car.name = spot.name;
    car.isPlayer = spot.isPlayer;
    car.nextGate = 1;
    car.awaitingFinish = false;
    car.totalProgress = 0;
    state.cars.push(car);
    if (spot.isPlayer) state.player = car;
  });
}

function startCountdown() {
  setupRace();
  state.screen = 'countdown';
  state.countdownT = 3.2;
  state.lastCountdownStep = 4;
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('countdown').classList.remove('hidden');
  updateHud();
}

// 检查点推进：按顺序通过 8 个门，回到起跑线才算一圈。
function advanceGates(car, raceTime) {
  const near = nearestCenterlineIndex(centerline, car.x, car.y);
  const expected = gates[car.nextGate];
  let d = (near.index - expected + N) % N;
  if (d > N - 8) d = d - N;
  if (Math.abs(d) < 9) {
    car.nextGate++;
    if (car.nextGate >= gates.length) {
      car.nextGate = 0;
      car.awaitingFinish = true;
    }
    if (car.isPlayer) audio.checkpointBeep();
  }
  if (car.awaitingFinish && near.index < 14 && near.index >= 0) {
    // 回到起跑线：一圈完成
    car.awaitingFinish = false;
    car.nextGate = 1;
    const lapTime = raceTime - car.lapStart;
    car.lapStart = raceTime;
    car.lastLap = lapTime;
    if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap++;
    if (car.isPlayer) {
      audio.lapBeep();
      if (car.lap > TRACK.laps) {
        car.finished = true;
        car.finishTime = raceTime;
        finishRace();
      } else if (car.lap === TRACK.laps) {
        showToast('最后一圈！加油！');
      } else {
        showToast(`第 ${car.lap} 圈`);
      }
    } else if (car.lap > TRACK.laps && !car.finished) {
      car.finished = true;
      car.finishTime = raceTime;
    }
  }
  car.totalProgress = (car.lap - 1) * N + near.index;
}

function finishRace() {
  state.screen = 'finished';
  state.finishedAt = state.raceTime;
  $('toast').classList.add('hidden');
  audio.fanfare();
  const ranked = rankCars(state.cars);
  const place = ranked.indexOf(state.player) + 1;
  if (state.player.finishTime && (!state.bestTime || state.player.finishTime < state.bestTime)) {
    state.bestTime = state.player.finishTime;
    saveBest(state.bestTime);
  }
  $('result-title').textContent = place === 1 ? '🏆 冠军！星环之王！' : `第 ${place} 名完赛`;
  $('result-time').textContent = `总用时 ${fmtTime(state.player.finishTime)} · 最快单圈 ${fmtTime(state.player.bestLap || 0)}`;
  $('result-best').textContent = state.bestTime ? `历史最佳：${fmtTime(state.bestTime)}` : '';
  const rows = ranked.map((c, i) => {
    const t = c.finished ? fmtTime(c.finishTime) : `第 ${c.lap} 圈`;
    return `<div class="result-row"><span>${i + 1}. ${c.name}</span><span>${t}</span></div>`;
  }).join('');
  $('result-rows').innerHTML = rows;
  $('results').classList.remove('hidden');
  $('countdown').classList.add('hidden');
}

// 自动驾驶：瞄准前方目标点，急弯提前松油刹车；目标点放远一点，少抄近道出界。
function autopilotInput(car) {
  const near = nearestCenterlineIndex(centerline, car.x, car.y);
  const targetIndex = (near.index + 20) % N;
  const target = centerline[targetIndex];
  const want = Math.atan2(target[1] - car.y, target[0] - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const curve = curvatureAhead(centerline, near.index, 24);
  const brake = curve > 0.7 && car.speed > 320;
  return {
    up: !brake,
    down: brake,
    left: diff < -0.08,
    right: diff > 0.08,
    drift: curve > 0.9 && car.speed > 260,
  };
}

function spawnParticles(car, dt) {
  if (car.smoke && Math.random() < 0.7) {
    state.particles.push({
      x: car.x - Math.cos(car.angle) * 18 + (Math.random() - 0.5) * 10,
      y: car.y - Math.sin(car.angle) * 18 + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30,
      life: 0.6,
      maxLife: 0.6,
      size: 8 + Math.random() * 8,
      color: car.offTrack ? '#c9a86a' : '#dddddd',
    });
  }
}

function step(dt) {
  if (state.screen === 'countdown') {
    state.countdownT -= dt;
    const stepNum = Math.ceil(state.countdownT);
    if (stepNum !== state.lastCountdownStep && stepNum >= 0) {
      state.lastCountdownStep = stepNum;
      const lights = document.querySelectorAll('#countdown .light');
      lights.forEach((el, i) => el.classList.toggle('on', i < 3 - stepNum));
      if (stepNum > 0) { audio.countdownBeep(false); $('countdown-num').textContent = String(stepNum); }
      else { audio.countdownBeep(true); $('countdown-num').textContent = 'GO!'; }
    }
    if (state.countdownT <= 0) {
      state.screen = 'racing';
      $('countdown').classList.add('hidden');
      state.cars.forEach((c) => { c.lapStart = 0; });
      showToast('出发！');
    }
    return;
  }
  if (state.screen !== 'racing') return;
  state.raceTime += dt;

  const playerInput = state.demo ? autopilotInput(state.player) : input;
  stepPlayerCar(state.player, playerInput, dt, centerline);
  advanceGates(state.player, state.raceTime);
  for (const car of state.cars) {
    if (car.isPlayer) continue;
    stepRivalCar(car, dt, centerline, state.player.totalProgress);
    advanceGates(car, state.raceTime);
  }
  // 碰撞
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) {
      if (collideCars(state.cars[i], state.cars[j])) {
        if (state.cars[i].isPlayer || state.cars[j].isPlayer) {
          audio.crashBeep();
          state.shake = 0.25;
          for (let k = 0; k < 8; k++) {
            state.particles.push({
              x: (state.cars[i].x + state.cars[j].x) / 2, y: (state.cars[i].y + state.cars[j].y) / 2,
              vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220,
              life: 0.3, maxLife: 0.3, size: 3, color: '#ffd23f',
            });
          }
        }
      }
    }
  }
  for (const car of state.cars) spawnParticles(car, dt);
  state.particles = state.particles.filter((p) => {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    return p.life > 0;
  });
  if (state.shake > 0) state.shake -= dt;
  if (state.toastT > 0) {
    state.toastT -= dt;
    if (state.toastT <= 0) $('toast').classList.add('hidden');
  }
  // 加速特效强度：速度比低于 45% 时为 0，45%→95% 平滑爬到 1；
  // 淡入快一点（2.5/s）、淡出慢一点（1.8/s），绝不硬开关。
  const speedRatioFx = Math.abs(state.player.speed) / state.player.topSpeed;
  const tFx = Math.max(0, Math.min(1, (speedRatioFx - 0.45) / 0.5));
  const targetFx = tFx * tFx * (3 - 2 * tFx); // smoothstep
  const fxRate = targetFx > state.fx ? 2.5 : 1.8;
  state.fx += (targetFx - state.fx) * Math.min(1, dt * fxRate);
  if (state.fx < 0.001) state.fx = 0;
  const speedRatio = speedRatioFx;
  audio.update(speedRatio, state.player.drift > 0.3, true);
  updateHud();
}

// 仪表盘换算：物理速度是 px/s（极速 430–520），直接当 km/h 显示会到 423，
// 看着假。只换算“显示值”，物理、圈速、音效一概不动：
// 520 px/s（重甲牛极速）→ 195 km/h，470（烈焰狐）→ 176，430（疾风隼）→ 161，
// 直道巡航约 150–170，弯道约 90–120，起步 0–60，和真实赛车仪表一致。
const KMH_PER_UNIT = 195 / 520;

function updateHud() {
  const p = state.player;
  if (!p) return;
  const ranked = rankCars(state.cars);
  const place = ranked.indexOf(p) + 1;
  $('hud-lap').textContent = `圈数 ${Math.min(p.lap, TRACK.laps)}/${TRACK.laps}`;
  $('hud-pos').textContent = `第 ${place} 名`;
  $('hud-speed').textContent = `${Math.round(Math.abs(p.speed) * KMH_PER_UNIT)} km/h`;
  $('hud-time').textContent = fmtTime(state.raceTime);
  $('hud-best').textContent = p.bestLap ? `最快 ${fmtTime(p.bestLap)}` : '最快 --:--.-';
  $('hud-offtrack').classList.toggle('hidden', !p.offTrack);
  const lapProgress = ((p.totalProgress % N) / N) * 100;
  $('lap-progress').style.width = `${lapProgress}%`;
}

function drawMinimap() {
  const w = minimap.width;
  const h = minimap.height;
  mctx.clearRect(0, 0, w, h);
  mctx.fillStyle = 'rgba(0,0,0,0.45)';
  mctx.fillRect(0, 0, w, h);
  const sx = w / 2400;
  const sy = h / 1600;
  mctx.strokeStyle = '#9aa0a8';
  mctx.lineWidth = 5;
  mctx.beginPath();
  centerline.forEach(([x, y], i) => { if (i === 0) mctx.moveTo(x * sx, y * sy); else mctx.lineTo(x * sx, y * sy); });
  mctx.closePath();
  mctx.stroke();
  for (const car of state.cars) {
    mctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    mctx.beginPath();
    mctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    mctx.fill();
  }
}

// 高级加速特效（替代原来全屏随机白线）：
// 只在画面边缘出现，中心赛道、车辆、HUD 完全不受遮挡；强度用平滑后的
// state.fx（0–1）驱动，淡入淡出，无硬开关、无全屏色块、无白闪。
// 三层，全部很克制：① 边缘暗角随速度加深 ② 边缘放射速度线向外流动
// ③ 镜头轻微拉远（FOV 拉伸感），且用平滑强度驱动、不抖动。
function drawSpeedFx(w, h, fx, fxTime) {
  if (fx < 0.03) return;
  const cx = w / 2;
  const cy = h / 2;
  const outerR = Math.hypot(w, h) / 2;
  // ① 柔和暗角：中心完全透明，只在边缘慢慢变暗，最高 0.30
  const vg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.42, cx, cy, outerR);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(0.68, 'rgba(0,0,0,0)');
  vg.addColorStop(1, `rgba(0,0,0,${(0.30 * fx).toFixed(3)})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  // ② 边缘放射速度线：16 条，角度按黄金角均匀分布，只出现在
  // 距中心 62% 以外的边缘环带，并随时间向外流动、首尾淡出。
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const angle = i * 2.399963 + 0.7; // 黄金角，均匀不扎堆
    const phase = (fxTime * 0.85 + i * 0.137) % 1; // 0→1 向外流动
    const rFrac = 0.62 + phase * 0.38; // 只在边缘环带
    const r1 = rFrac * outerR;
    const len = 14 + fx * 38;
    const alpha = fx * 0.30 * (1 - phase) * Math.min(1, phase * 6 + 0.15);
    if (alpha < 0.01) continue;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + c * r1, cy + s * r1);
    ctx.lineTo(cx + c * (r1 + len), cy + s * (r1 + len));
    ctx.stroke();
  }
  ctx.restore();
}

function render() {
  const w = canvas.width;
  const h = canvas.height;
  const p = state.player;
  if (!p) return;
  // 镜头随速度轻微拉远：0.94 → 0.87，用平滑强度驱动，无跳变
  const scale = 0.94 - state.fx * 0.07;
  let camX = p.x;
  let camY = p.y;
  if (state.shake > 0) {
    camX += (Math.random() - 0.5) * 10 * state.shake;
    camY += (Math.random() - 0.5) * 10 * state.shake;
  }
  drawTrack(ctx, centerline, decorations, { camX, camY, scale, width: w, height: h });
  ctx.save();
  ctx.translate(w / 2 - camX * scale, h / 2 - camY * scale);
  ctx.scale(scale, scale);
  // 粒子（烟与火花）
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * 0.7;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (1.6 - pt.life / pt.maxLife), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const car of state.cars) drawCar(ctx, car, car.isPlayer);
  ctx.restore();
  // 加速特效：边缘暗角 + 边缘放射速度线（画在世界层之上、HUD 之下，
  // HUD 是 DOM 元素，本来就盖在 canvas 上面，不会被遮住）
  if (state.screen === 'racing') drawSpeedFx(w, h, state.fx, state.fxTime);
  drawMinimap();
}

// ---- 截图模式：?shot=start|cover|corner|finish ----
// 无头浏览器直接打开带参数的地址即可定格到对应画面，用于制作参赛截图。
function applyShotMode() {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (params.get('demo') === '1') state.demo = true;
  if (!shot) return;
  state.frozen = true;
  audio.setMuted(true);
  if (shot === 'start') {
    setupRace();
    state.screen = 'countdown';
    state.countdownT = 2.4;
    state.lastCountdownStep = 2;
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('countdown').classList.remove('hidden');
    $('countdown-num').textContent = '2';
    document.querySelectorAll('#countdown .light').forEach((el, i) => el.classList.toggle('on', i < 1));
    updateHud();
    return;
  }
  setupRace();
  state.screen = 'racing';
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  // 快进模拟：用自动驾驶跑一段，让画面进入比赛状态
  const dt = 1 / 60;
  if (shot === 'corner') {
    // 一直跑到发夹弯（中心线采样点 88–140 一带）再定格，带漂移烟
    for (let i = 0; i < 20 * 60; i++) {
      state.raceTime += dt;
      stepPlayerCar(state.player, autopilotInput(state.player), dt, centerline);
      advanceGates(state.player, state.raceTime);
      for (const car of state.cars) {
        if (car.isPlayer) continue;
        stepRivalCar(car, dt, centerline, state.player.totalProgress);
        advanceGates(car, state.raceTime);
      }
      const idx = nearestCenterlineIndex(centerline, state.player.x, state.player.y).index;
      if (idx >= 88 && idx <= 140) break;
    }
  } else {
    const seconds = shot === 'finish' ? 60 : 13;
    for (let i = 0; i < seconds * 60; i++) {
      state.raceTime += dt;
      stepPlayerCar(state.player, autopilotInput(state.player), dt, centerline);
      advanceGates(state.player, state.raceTime);
      for (const car of state.cars) {
        if (car.isPlayer) continue;
        stepRivalCar(car, dt, centerline, state.player.totalProgress);
        advanceGates(car, state.raceTime);
      }
      if (state.screen === 'finished') break;
    }
  }
  if (shot === 'corner') {
    // 发夹弯漂移：给玩家补一点烟
    state.player.drift = 1;
    for (let k = 0; k < 10; k++) {
      state.particles.push({
        x: state.player.x - Math.cos(state.player.angle) * 18 + (Math.random() - 0.5) * 24,
        y: state.player.y - Math.sin(state.player.angle) * 18 + (Math.random() - 0.5) * 24,
        vx: 0, vy: 0, life: 0.55, maxLife: 0.6, size: 12, color: '#dddddd',
      });
    }
  }
  updateHud();
}

// ---- 输入 ----
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
};
window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { input[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyP' && (state.screen === 'racing' || state.screen === 'paused')) togglePause();
  if (e.code === 'KeyR' && state.screen !== 'menu') startCountdown();
  if (e.code === 'Enter' && state.screen === 'menu') startCountdown();
  if (e.code === 'Enter' && state.screen === 'finished') startCountdown();
});
window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code]) input[KEYMAP[e.code]] = false;
});
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

function togglePause() {
  if (state.screen === 'racing') {
    state.screen = 'paused';
    $('pause').classList.remove('hidden');
  } else if (state.screen === 'paused') {
    state.screen = 'racing';
    $('pause').classList.add('hidden');
  }
}

function bindHold(id, key) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); input[key] = true; audio.unlock(); };
  const off = (e) => { e.preventDefault(); input[key] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindHold('btn-left', 'left');
bindHold('btn-right', 'right');
bindHold('btn-gas', 'up');
bindHold('btn-brake', 'down');
bindHold('btn-drift', 'drift');

$('start-btn').addEventListener('click', () => { audio.unlock(); startCountdown(); });
$('restart-btn').addEventListener('click', () => startCountdown());
$('resume-btn').addEventListener('click', () => togglePause());
$('quit-btn').addEventListener('click', () => {
  state.screen = 'menu';
  $('pause').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('menu').classList.remove('hidden');
});
$('mute-btn').addEventListener('click', () => {
  audio.setMuted(!audio.isMuted());
  $('mute-btn').textContent = audio.isMuted() ? '🔇 已静音' : '🔊 音效开';
});
$('demo-btn').addEventListener('click', () => {
  state.demo = !state.demo;
  $('demo-btn').textContent = state.demo ? '🤖 自动驾驶：开' : '🤖 自动驾驶演示';
});

// 选车卡片
document.querySelectorAll('.car-card').forEach((card) => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.car-card').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    state.carDef = PLAYER_CARS.find((c) => c.id === card.dataset.car);
  });
});

// ---- 尺寸与主循环 ----
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

if (state.bestTime) $('best-line').textContent = `历史最佳总用时：${fmtTime(state.bestTime)}`;

applyShotMode();
if (state.screen === 'menu' && !state.frozen) {
  // 菜单背景：摆一辆车在起跑线上，画面不空
  setupRace();
  state.screen = 'menu';
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.fxTime += dt; // 特效时钟一直走，边缘速度线才能持续向外流动
  if (!state.frozen) step(dt);
  else if (state.screen === 'racing') updateHud();
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
