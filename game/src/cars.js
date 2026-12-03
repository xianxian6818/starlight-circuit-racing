// cars.js — 赛车：三辆可选玩家赛车、对手 AI 与街机物理。
// 物理是街机式：沿车头方向加速，弯道提前刹车有奖励，漂移会掉速但转向更快。

import { centerlineHeading, curvatureAhead, nearestCenterlineIndex, TRACK } from './track.js';

// 三辆玩家赛车：数值不同，开起来感觉不同。
export const PLAYER_CARS = [
  { id: 'fox', name: '烈焰狐', color: '#ff5a3c', accent: '#ffd23f', topSpeed: 470, accel: 300, grip: 2.9, desc: '均衡全能，上手首选' },
  { id: 'falcon', name: '疾风隼', color: '#2ec4ff', accent: '#ffffff', topSpeed: 430, accel: 380, grip: 3.2, desc: '起步最快，弯道灵活，极速稍低' },
  { id: 'bull', name: '重甲牛', color: '#9b59d0', accent: '#ff9ff3', topSpeed: 520, accel: 240, grip: 2.5, desc: '直道之王，起步慢，刹车要更早' },
];

// 三名对手：颜色与车身剪影各不相同。
export const RIVALS = [
  { name: '寒冰鲨', color: '#1f8fff', topSpeed: 462, accel: 285, grip: 2.8, offset: -26 },
  { name: '翠竹鹿', color: '#27c46b', topSpeed: 440, accel: 330, grip: 3.0, offset: 24 },
  { name: '紫电豹', color: '#f368e0', topSpeed: 478, accel: 270, grip: 2.7, offset: 0 },
];

export function makeCar(def, x, y, angle) {
  return {
    ...def,
    x, y, angle,
    speed: 0,
    drift: 0,          // 漂移量：>0 表示正在漂移
    offTrack: false,
    lap: 1,
    collideCooldown: 0, // 碰撞冷却（秒）：冷却期内只推开位置，不再扣速度，防止反复撞锁死
    nextGate: 1,       // 下一个要通过的检查点（0 号门是起跑线）
    progress: 0,       // 本圈已通过的中心线采样点数（用于排名）
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    smoke: 0,
  };
}

// 玩家物理：输入 {up, down, left, right, drift}，dt 秒。
export function stepPlayerCar(car, input, dt, centerline) {
  car.collideCooldown = Math.max(0, (car.collideCooldown || 0) - dt);
  const onRoad = !car.offTrack;
  const maxSpeed = car.topSpeed * (onRoad ? 1 : 0.45);
  if (input.up) car.speed += car.accel * (onRoad ? 1 : 0.4) * dt;
  if (input.down) car.speed -= (car.speed > 0 ? 520 : 260) * dt; // 刹车 / 倒车
  if (!input.up && !input.down) car.speed -= Math.sign(car.speed) * 60 * dt; // 滑行阻力
  if (input.down && car.speed < -150) car.speed = -150;
  if (car.speed > maxSpeed) car.speed = maxSpeed;
  if (Math.abs(car.speed) < 4 && !input.up && !input.down) car.speed = 0;

  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const drifting = input.drift && Math.abs(car.speed) > 180;
  const steerRate = car.grip * (drifting ? 1.45 : 1) * speedFactor * (car.speed < 0 ? -1 : 1);
  car.angle += steer * steerRate * dt;
  car.drift = drifting ? Math.min(1, car.drift + dt * 3) : Math.max(0, car.drift - dt * 4);
  if (drifting) car.speed -= 70 * dt; // 漂移掉速，换更快的过弯角度

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  const near = nearestCenterlineIndex(centerline, car.x, car.y);
  car.offTrack = near.distance > TRACK.roadHalfWidth + 6;
  car.progress = near.index;
  car.smoke = (drifting || car.offTrack) && Math.abs(car.speed) > 120 ? 1 : 0;
  return near;
}

// 对手 AI：沿中心线行驶，目标点在前方；弯道越急刹得越早；落后时略微加速（胶皮筋）。
export function stepRivalCar(car, dt, centerline, playerTotalProgress) {
  car.collideCooldown = Math.max(0, (car.collideCooldown || 0) - dt);
  const near = nearestCenterlineIndex(centerline, car.x, car.y);
  const targetIndex = (near.index + 14) % centerline.length;
  const target = centerline[targetIndex];
  // 横向偏移：每辆车走不同的行车线
  const heading = centerlineHeading(centerline, targetIndex);
  const tx = target[0] + Math.cos(heading + Math.PI / 2) * car.offset;
  const ty = target[1] + Math.sin(heading + Math.PI / 2) * car.offset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  car.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff * 5 * dt));

  // 弯道限速：前方弯越急，目标速度越低
  const curve = curvatureAhead(centerline, near.index, 20);
  let targetSpeed = car.topSpeed * (curve > 0.9 ? 0.52 : curve > 0.55 ? 0.72 : 1);
  // 胶皮筋：落后玩家时快一点，领先时慢一点，整场保持胶着（用累计进度比较，不受跨圈影响）
  const behind = playerTotalProgress - (car.totalProgress || 0);
  if (behind > 60) targetSpeed *= 1.08;
  else if (behind < -60) targetSpeed *= 0.94;
  if (car.speed < targetSpeed) car.speed += car.accel * dt;
  else car.speed -= 420 * dt;
  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
  car.progress = near.index;
  car.drift = curve > 0.9 && car.speed > 260 ? 0.7 : 0;
  return near;
}

// 两车相撞：轻碰轻罚，绝不粘住。
// 位置上一定推开（玩家推得少、对手推得多，对手不能把玩家顶住）；
// 速度上只扣 2%（原来是两车速度取平均再扣 8%，快车一次撞掉三分之一）；
// 撞完 0.4 秒冷却：冷却期内只推开位置、不再扣速度、不再触发音效/震屏，
// 所以两车并排时不会每帧反复扣速、挣脱不开。返回 true 仅表示这是一次
// 需要音效/火花的“硬碰”，冷却期内的软接触返回 false。
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = 32;
  if (dist === 0 || dist >= minDist) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  // 位置分离：多推开 3px 缓冲，保证下一帧不再重叠；玩家权重小、对手权重大
  const push = (minDist - dist) / 2 + 3;
  const aWeight = a.isPlayer ? 0.3 : 0.7;
  const bWeight = b.isPlayer ? 0.3 : 0.7;
  const totalW = aWeight + bWeight;
  a.x -= nx * push * 2 * (aWeight / totalW);
  a.y -= ny * push * 2 * (aWeight / totalW);
  b.x += nx * push * 2 * (bWeight / totalW);
  b.y += ny * push * 2 * (bWeight / totalW);
  // 冷却期内：只分离，不扣速
  if ((a.collideCooldown || 0) > 0 || (b.collideCooldown || 0) > 0) return false;
  // 轻罚：各自只保留 98% 的速度，不取平均；玩家再轻一点（99%）
  a.speed *= a.isPlayer ? 0.99 : 0.98;
  b.speed *= b.isPlayer ? 0.99 : 0.98;
  a.collideCooldown = 0.4;
  b.collideCooldown = 0.4;
  return true;
}

// 按名次排序：完赛者按完赛时间先后，未完赛者按累计进度。
export function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return (b.totalProgress || 0) - (a.totalProgress || 0);
  });
}

// 画一辆车：车身剪影 + 车顶 + 车号色块，漂移时带烟。
export function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const w = 40;
  const h = 22;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
  // 车身
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2 - 8, -h / 2);
  ctx.lineTo(-w / 2 + 6, -h / 2);
  ctx.lineTo(-w / 2, 0);
  ctx.lineTo(-w / 2 + 6, h / 2);
  ctx.lineTo(w / 2 - 8, h / 2);
  ctx.closePath();
  ctx.fill();
  // 车顶与车窗
  ctx.fillStyle = car.accent;
  ctx.fillRect(-6, -h / 2 + 3, 14, h - 6);
  ctx.fillStyle = '#1c2733';
  ctx.fillRect(2, -h / 2 + 4, 8, h - 8);
  // 车头灯
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(w / 2 - 3, -h / 2 + 2, 3, 4);
  ctx.fillRect(w / 2 - 3, h / 2 - 6, 3, 4);
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);
  }
  ctx.restore();
}
