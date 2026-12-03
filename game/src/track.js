// track.js — 星环赛道：赛道形状、几何查询与赛道绘制。
// 赛道是一条闭合样条中心线；圈速、 checkpoints 与出界判定都以它为准。

export const TRACK = {
  name: '星环赛道',
  laps: 3,
  roadHalfWidth: 58,
  // 闭合控制点（世界坐标，2400 x 1600）。顺时针：底部大直道（起跑线在直道中段，
  // 前后都是直道，转弯在远处）→ 右侧大半径发夹弯 → 中部 S 弯 → 左上大回环 → 左侧直道回起点。
  // 起点 0 号点 [600,1200] 在底部直道上：前一点 [420,1130] 到起点是约 22° 的缓转，
  // 起点到下一段是 0° 直线，起跑/冲线不再是一个急转弯。
  controlPoints: [
    [600, 1200], [1100, 1200], [1700, 1200], [2050, 1130],
    [2190, 950], [2140, 720], [1950, 600], [1680, 660],
    [1480, 860], [1250, 940], [1050, 780], [820, 600],
    [560, 580], [380, 720], [330, 950], [420, 1130],
  ],
};

// Catmull-Rom 闭合样条采样，返回沿赛道均匀的中心线点列。
export function sampleCenterline(points, subdivisionsPerSegment = 24) {
  const pts = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < subdivisionsPerSegment; j++) {
      const t = j / subdivisionsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      pts.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return pts;
}

// 找到中心线上离 (x, y) 最近的采样点下标与距离。
export function nearestCenterlineIndex(centerline, x, y) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < centerline.length; i++) {
    const dx = centerline[i][0] - x;
    const dy = centerline[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestDist) };
}

// 该采样点处的行进方向（弧度）。
export function centerlineHeading(centerline, index) {
  const a = centerline[index];
  const b = centerline[(index + 1) % centerline.length];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

// 前方弯道曲率：比较前方一段的朝向变化，越大表示弯越急，供 AI 提前刹车。
export function curvatureAhead(centerline, index, lookAhead = 18) {
  const h0 = centerlineHeading(centerline, index);
  const h1 = centerlineHeading(centerline, (index + lookAhead) % centerline.length);
  let d = h1 - h0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

// 赛道检查点：沿中心线均匀取 8 个门，赛车必须按顺序通过，防抄近道。
export function buildCheckpoints(centerline, count = 8) {
  const gates = [];
  for (let i = 0; i < count; i++) {
    gates.push(Math.floor((i * centerline.length) / count));
  }
  return gates;
}

// 画赛道：草地底色、路肩、沥青路面、起跑线、路边装饰。ctx 已平移到相机视角。
export function drawTrack(ctx, centerline, decorations, view) {
  const { camX, camY, scale, width, height } = view;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  // 草地
  ctx.fillStyle = '#3f7d3a';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let gx = -((camX * scale) % 160); gx < width; gx += 160) {
    ctx.fillRect(gx, 0, 40, height);
  }
  ctx.restore();
  ctx.save();
  ctx.translate(width / 2 - camX * scale, height / 2 - camY * scale);
  ctx.scale(scale, scale);

  // 路边装饰：树、岩石、看台（只画视野内的）
  for (const d of decorations) {
    if (Math.abs(d.x - camX) > width / scale || Math.abs(d.y - camY) > height / scale) continue;
    if (d.kind === 'tree') {
      ctx.fillStyle = '#2c6b2a';
      ctx.beginPath(); ctx.arc(d.x, d.y, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a8a37';
      ctx.beginPath(); ctx.arc(d.x - 4, d.y - 4, 10, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'rock') {
      ctx.fillStyle = '#8a8f96';
      ctx.beginPath(); ctx.arc(d.x, d.y, 9, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'stand') {
      ctx.fillStyle = '#e8b64c';
      ctx.fillRect(d.x - 70, d.y - 22, 140, 44);
      ctx.fillStyle = '#c98f2e';
      for (let i = 0; i < 5; i++) ctx.fillRect(d.x - 60 + i * 26, d.y - 18, 18, 36);
    }
  }

  const path = (offset) => {
    ctx.beginPath();
    centerline.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.closePath();
    return offset;
  };

  // 路肩：红白相间，先画一层宽路，再用虚线描边模拟
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = TRACK.roadHalfWidth * 2 + 16;
  path(); ctx.stroke();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = TRACK.roadHalfWidth * 2 + 16;
  ctx.setLineDash([34, 34]);
  path(); ctx.stroke();
  ctx.setLineDash([]);
  // 沥青路面
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = TRACK.roadHalfWidth * 2;
  path(); ctx.stroke();
  // 路面中心虚线
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 30]);
  path(); ctx.stroke();
  ctx.setLineDash([]);

  // 起跑线：黑白格
  const s = centerline[0];
  const heading = centerlineHeading(centerline, 0);
  ctx.save();
  ctx.translate(s[0], s[1]);
  ctx.rotate(heading + Math.PI / 2);
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(c * 14 - 56, r * 7, 14, 7);
    }
  }
  ctx.restore();
  ctx.restore();
}

// 确定性装饰点：只放在离赛道足够远的地方，避免挡路。
export function buildDecorations(centerline, seed = 7) {
  let s = seed;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [];
  for (let i = 0; i < 90; i++) {
    const x = 80 + rand() * 2240;
    const y = 80 + rand() * 1440;
    const { distance } = nearestCenterlineIndex(centerline, x, y);
    if (distance < TRACK.roadHalfWidth + 60) continue;
    out.push({ x, y, kind: rand() < 0.7 ? 'tree' : 'rock' });
  }
  // 起跑直道旁的看台
  out.push({ x: 1050, y: 1330, kind: 'stand' });
  return out;
}
