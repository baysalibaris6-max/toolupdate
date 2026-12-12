import type { ScenePalette, SceneVisualType, VideoScene, VisualStyle } from '../types/video';
import { drawAnimeStoryScene } from './animeScenes';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 245, g: 158, b: 11 };
  }
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = clamp01(ratio);
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getStyleTokens(style: VisualStyle, palette: ScenePalette) {
  const is2D = style === 'anime2d' || style === 'ink2d' || style === 'vector2d';
  const isInk = style === 'ink2d';
  const isAnime = style === 'anime2d';
  const isIso = style === 'isometric3d';
  const isClay = style === 'clay3d';
  const isObsidian = style === 'obsidian3d';

  const secondary = isInk
    ? '#F59E0B'
    : isAnime
      ? '#FDE68A'
      : isIso
        ? '#818CF8'
        : isClay
          ? '#FBBF24'
          : isObsidian
            ? '#38BDF8'
            : '#FB7185';

  const tertiary = isInk
    ? '#10B981'
    : isAnime
      ? '#FB7185'
      : isIso
        ? '#2DD4BF'
        : isClay
          ? '#A78BFA'
          : isObsidian
            ? '#E2E8F0'
            : '#FBBF24';

  const strokeColor = isInk ? '#18181B' : isAnime ? '#120E18' : 'rgba(255,255,255,0.28)';

  return {
    is2D,
    is3D: !is2D,
    isInk,
    isComic: isAnime,
    isAnime,
    isIso,
    isClay,
    isObsidian,
    accent: palette.accent,
    secondary,
    tertiary,
    text: palette.text,
    strokeColor,
  };
}

type StyleTokens = ReturnType<typeof getStyleTokens>;

// Reusable style-aware primitive: rounded card / block (adapts cleanly between 2D & 3D styles)
function drawStyledPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  tokens: StyleTokens,
) {
  ctx.save();
  if (tokens.isComic) {
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.roundRect(x + 7, y + 7, w, h, radius);
    ctx.fill();
  } else if (tokens.is3D) {
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = tokens.isClay ? 24 : 18;
    ctx.shadowOffsetY = 12;
  }

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);

  if (tokens.isObsidian) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.5, rgba(fill, 0.22));
    grad.addColorStop(1, 'rgba(15,23,42,0.55)');
    ctx.fillStyle = grad;
  } else if (tokens.isClay) {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, mixHex(fill, '#FFFFFF', 0.22));
    grad.addColorStop(1, mixHex(fill, '#0F0A1A', 0.25));
    ctx.fillStyle = grad;
  } else if (tokens.isInk) {
    ctx.fillStyle = rgba(fill, 0.2);
  } else {
    ctx.fillStyle = fill;
  }
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (tokens.isInk) {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, Math.max(2, radius - 1));
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(24,24,27,0.45)';
    ctx.stroke();
  } else if (tokens.isComic) {
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (tokens.isObsidian) {
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else if (tokens.isIso) {
    ctx.strokeStyle = rgba('#FFFFFF', 0.22);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (tokens.isClay) {
    ctx.strokeStyle = rgba('#FFFFFF', 0.3);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

// Reusable style-aware sphere / node / orb
function drawStyledOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  tokens: StyleTokens,
) {
  ctx.save();
  if (tokens.isComic) {
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(cx + 4, cy + 4, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (tokens.is3D) {
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = r * 0.65;
    ctx.shadowOffsetY = r * 0.3;
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);

  if (tokens.is3D) {
    const grad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.34, r * 0.08, cx, cy, r);
    grad.addColorStop(0, mixHex(color, '#FFFFFF', tokens.isObsidian ? 0.65 : 0.45));
    grad.addColorStop(0.55, color);
    grad.addColorStop(1, mixHex(color, '#05070C', tokens.isClay ? 0.42 : 0.62));
    ctx.fillStyle = grad;
  } else if (tokens.isInk) {
    ctx.fillStyle = mixHex(color, '#FAF7F0', 0.28);
  } else {
    ctx.fillStyle = color;
  }
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (tokens.isClay || tokens.isObsidian) {
    // Crisp specular shine
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.3, cy - r * 0.32, r * 0.24, r * 0.13, -0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  if (tokens.isInk) {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = Math.max(2.2, r * 0.14);
    ctx.stroke();
  } else if (tokens.isComic) {
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = Math.max(2.8, r * 0.16);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.32, cy - r * 0.32, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (tokens.isObsidian) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  ctx.restore();
}

// True 3D isometric column/box (used heavily in isometric3d and adapted cleanly for 2D bars)
function drawIsoColumn(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  halfW: number,
  depth: number,
  height: number,
  color: string,
  tokens: StyleTokens,
) {
  const h = Math.max(4, height);
  const topY = baseY - h;

  ctx.save();
  // Cast ground shadow for 3D styles
  if (tokens.is3D) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(cx + halfW * 0.25, baseY + depth * 0.55, halfW * 1.15, depth * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - halfW, topY);
  ctx.lineTo(cx, topY + depth);
  ctx.lineTo(cx, baseY + depth);
  ctx.lineTo(cx - halfW, baseY);
  ctx.closePath();
  ctx.fillStyle = mixHex(color, '#090D16', 0.25);
  ctx.fill();
  if (tokens.isInk || tokens.isComic) {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Right face
  ctx.beginPath();
  ctx.moveTo(cx, topY + depth);
  ctx.lineTo(cx + halfW, topY);
  ctx.lineTo(cx + halfW, baseY);
  ctx.lineTo(cx, baseY + depth);
  ctx.closePath();
  ctx.fillStyle = mixHex(color, '#05070C', 0.48);
  ctx.fill();
  if (tokens.isInk || tokens.isComic) {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Top lit face
  ctx.beginPath();
  ctx.moveTo(cx, topY - depth);
  ctx.lineTo(cx + halfW, topY);
  ctx.lineTo(cx, topY + depth);
  ctx.lineTo(cx - halfW, topY);
  ctx.closePath();
  ctx.fillStyle = mixHex(color, '#FFFFFF', 0.26);
  ctx.fill();
  if (tokens.isInk || tokens.isComic) {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (tokens.isObsidian || tokens.isIso) {
    ctx.strokeStyle = 'rgba(255,255,255,0.36)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawAmbientParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  tokens: StyleTokens,
) {
  ctx.save();
  const count = 14;
  for (let i = 0; i < count; i++) {
    const seed = i * 1.6180339;
    const px = ((Math.sin(seed * 7.3) * 0.5 + 0.5) * width + t * (8 + (i % 4) * 5)) % (width + 40) - 20;
    const py =
      ((Math.cos(seed * 4.7) * 0.5 + 0.5) * height - t * (10 + (i % 3) * 6) + height * 10) %
      (height + 40) -
      20;
    const size = 4 + (i % 4) * 3.5;
    const pulse = 0.22 + 0.16 * Math.sin(t * 2.1 + seed * 3);

    if (tokens.isInk) {
      ctx.strokeStyle = rgba('#18181B', pulse * 0.55);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (i % 2 === 0) {
        ctx.arc(px, py, size * 0.75, 0, Math.PI * 2);
      } else {
        ctx.moveTo(px - size, py);
        ctx.lineTo(px + size, py);
        ctx.moveTo(px, py - size);
        ctx.lineTo(px, py + size);
      }
      ctx.stroke();
    } else if (tokens.isComic) {
      ctx.fillStyle = rgba(i % 2 === 0 ? tokens.accent : tokens.secondary, pulse * 0.7);
      ctx.beginPath();
      ctx.arc(px, py, size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    } else if (tokens.isIso) {
      ctx.strokeStyle = rgba(tokens.accent, pulse * 0.65);
      ctx.lineWidth = 1.3;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 0.4 + seed);
      ctx.strokeRect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4);
      ctx.restore();
    } else {
      const glow = ctx.createRadialGradient(px, py, 0, px, py, size * 2.1);
      glow.addColorStop(0, rgba(i % 2 === 0 ? tokens.accent : tokens.secondary, pulse * 0.85));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, size * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// 1. BRAIN / NEURAL NETWORK
function drawBrainNetwork(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const spread = u * 0.34 * scale;

  const nodes = [
    { x: 0, y: 0, r: u * 0.072, c: tokens.accent },
    { x: -0.9, y: -0.58, r: u * 0.044, c: tokens.secondary },
    { x: 0.92, y: -0.52, r: u * 0.046, c: tokens.tertiary },
    { x: -1.05, y: 0.28, r: u * 0.04, c: tokens.tertiary },
    { x: 1.0, y: 0.34, r: u * 0.042, c: tokens.secondary },
    { x: -0.45, y: 0.88, r: u * 0.045, c: tokens.accent },
    { x: 0.48, y: 0.85, r: u * 0.04, c: tokens.secondary },
    { x: 0, y: -0.95, r: u * 0.042, c: tokens.accent },
  ].map((n, i) => ({
    px: cx + n.x * spread + Math.sin(t * 1.4 + i * 1.2) * (u * 0.012),
    py: cy + n.y * spread + Math.cos(t * 1.2 + i * 1.7) * (u * 0.012),
    r: n.r * (1 + 0.08 * Math.sin(t * 3 + i)),
    c: n.c,
  }));

  const edges: Array<[number, number]> = [
    [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7],
    [1, 7], [7, 2], [1, 3], [2, 4], [3, 5], [5, 6], [6, 4],
  ];

  // Outer aura ring
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? 'rgba(24,24,27,0.16)' : rgba(tokens.accent, 0.2);
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.39 * scale, t * 0.25, t * 0.25 + Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Synaptic connections + traveling light packets
  edges.forEach(([aIdx, bIdx], idx) => {
    const a = nodes[aIdx];
    const b = nodes[bIdx];
    const mx = (a.px + b.px) / 2;
    const my = (a.py + b.py) / 2 - u * 0.04;

    ctx.save();
    ctx.strokeStyle = tokens.isInk
      ? 'rgba(24,24,27,0.55)'
      : tokens.isComic
        ? '#09090B'
        : rgba(tokens.secondary, 0.42);
    ctx.lineWidth = tokens.isComic ? 4 : 2.4;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.quadraticCurveTo(mx, my, b.px, b.py);
    ctx.stroke();

    // Signal pulse traveling along edge
    const p = (t * 0.65 + idx * 0.19) % 1;
    const inv = 1 - p;
    const qx = inv * inv * a.px + 2 * inv * p * mx + p * p * b.px;
    const qy = inv * inv * a.py + 2 * inv * p * my + p * p * b.py;

    ctx.fillStyle = tokens.isInk ? tokens.accent : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(qx, qy, u * 0.012, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Render nodes
  nodes.forEach((n) => drawStyledOrb(ctx, n.px, n.py, n.r, n.c, tokens));
}

// 2. CLOCK & TIMELINE
function drawClockTimeline(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const radius = u * 0.25 * scale;

  // Outer housing
  drawStyledOrb(ctx, cx, cy - u * 0.04, radius * 1.08, tokens.isInk ? '#FAF7F0' : '#1E293B', tokens);

  // Inner dial
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy - u * 0.04, radius * 0.9, 0, Math.PI * 2);
  ctx.fillStyle = tokens.isInk ? '#FAF7F0' : 'rgba(9,13,22,0.75)';
  ctx.fill();

  // Animated progress arc
  const sweepAngle = (t * 0.9) % (Math.PI * 2);
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = u * 0.025;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy - u * 0.04, radius * 0.78, -Math.PI / 2, -Math.PI / 2 + sweepAngle);
  ctx.stroke();

  // Tick marks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = radius * 0.66;
    const r2 = radius * (i % 3 === 0 ? 0.54 : 0.6);
    ctx.strokeStyle = tokens.isInk ? '#18181B' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy - u * 0.04 + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy - u * 0.04 + Math.sin(a) * r2);
    ctx.stroke();
  }

  // Hands
  const minuteA = -Math.PI / 2 + t * 1.1;
  const hourA = -Math.PI / 2 + t * 0.22;

  ctx.strokeStyle = tokens.isInk ? '#18181B' : '#FFFFFF';
  ctx.lineWidth = u * 0.018;
  ctx.beginPath();
  ctx.moveTo(cx, cy - u * 0.04);
  ctx.lineTo(cx + Math.cos(hourA) * radius * 0.42, cy - u * 0.04 + Math.sin(hourA) * radius * 0.42);
  ctx.stroke();

  ctx.strokeStyle = tokens.secondary;
  ctx.lineWidth = u * 0.012;
  ctx.beginPath();
  ctx.moveTo(cx, cy - u * 0.04);
  ctx.lineTo(cx + Math.cos(minuteA) * radius * 0.62, cy - u * 0.04 + Math.sin(minuteA) * radius * 0.62);
  ctx.stroke();
  ctx.restore();

  drawStyledOrb(ctx, cx, cy - u * 0.04, u * 0.025, tokens.accent, tokens);

  // Timeline bar underneath
  const barW = u * 0.72;
  const barY = cy + u * 0.3;
  const barX = cx - barW / 2;
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? '#18181B' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(barX, barY);
  ctx.lineTo(barX + barW, barY);
  ctx.stroke();

  const progress = clamp01(0.15 + ((t * 0.16) % 0.85));
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(barX, barY);
  ctx.lineTo(barX + barW * progress, barY);
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < 4; i++) {
    const px = barX + (barW * i) / 3;
    const active = progress >= i / 3 - 0.05;
    drawStyledOrb(ctx, px, barY, active ? u * 0.024 : u * 0.016, active ? tokens.accent : tokens.secondary, tokens);
  }
}

// 3. GROWTH CHART / COMPOUNDING PROGRESS
function drawGrowthChart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const barCount = 5;
  const baseLineY = cy + u * 0.25;
  const spacing = u * 0.135;
  const startX = cx - ((barCount - 1) * spacing) / 2;
  const heights = [0.14, 0.21, 0.29, 0.4, 0.54];
  const colors = [tokens.secondary, tokens.secondary, tokens.tertiary, tokens.accent, tokens.accent];

  // Floor baseline
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? '#18181B' : 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - u * 0.38, baseLineY + u * 0.02);
  ctx.lineTo(cx + u * 0.38, baseLineY + u * 0.02);
  ctx.stroke();
  ctx.restore();

  const points: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < barCount; i++) {
    const localEnter = easeOutBack(clamp01((enter * 1.4) - i * 0.12));
    const breathe = 1 + 0.04 * Math.sin(t * 2.4 - i * 0.7);
    const h = u * heights[i] * localEnter * breathe;
    const bx = startX + i * spacing;

    if (tokens.is3D) {
      drawIsoColumn(ctx, bx, baseLineY, u * 0.046, u * 0.024, h, colors[i], tokens);
      points.push({ x: bx, y: baseLineY - h - u * 0.05 });
    } else {
      const w = u * 0.082;
      drawStyledPanel(ctx, bx - w / 2, baseLineY - h, w, h, 8, colors[i], tokens);
      points.push({ x: bx, y: baseLineY - h - u * 0.045 });
    }
  }

  // Smooth ascending trend curve + glowing arrow tip
  if (points.length >= 2) {
    ctx.save();
    ctx.strokeStyle = tokens.isInk ? '#18181B' : '#FFFFFF';
    ctx.lineWidth = tokens.isComic ? 5 : 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      ctx.quadraticCurveTo(midX, prev.y, curr.x, curr.y);
    }
    ctx.stroke();

    const last = points[points.length - 1];
    const bob = Math.sin(t * 3.5) * (u * 0.01);
    drawStyledOrb(ctx, last.x, last.y + bob, u * 0.028, tokens.accent, tokens);
    ctx.restore();
  }
}

// 4. EARTH / PLANET ORBIT
function drawEarthOrbit(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const planetR = u * 0.19 * scale;

  // Starfield / orbital ticks
  ctx.save();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.15;
    const dist = u * (0.34 + (i % 2) * 0.05);
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist * 0.65;
    ctx.fillStyle = tokens.isInk ? 'rgba(24,24,27,0.4)' : 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(sx, sy, u * 0.008, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Back half of orbit ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.28);
  ctx.strokeStyle = tokens.isInk ? 'rgba(24,24,27,0.4)' : rgba(tokens.accent, 0.45);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, u * 0.34 * scale, u * 0.11 * scale, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Planet body
  drawStyledOrb(ctx, cx, cy, planetR, tokens.secondary, tokens);

  // Rotating continent bands clipped inside planet
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, planetR * 0.96, 0, Math.PI * 2);
  ctx.clip();

  const shift = ((t * 32) % (planetR * 2.4)) - planetR * 1.2;
  ctx.fillStyle = tokens.isInk ? rgba(tokens.tertiary, 0.7) : rgba(tokens.tertiary, 0.52);
  ctx.beginPath();
  ctx.ellipse(cx + shift - planetR * 0.35, cy - planetR * 0.25, planetR * 0.42, planetR * 0.22, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + shift + planetR * 0.5, cy + planetR * 0.28, planetR * 0.36, planetR * 0.26, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Front half of orbit ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.28);
  ctx.strokeStyle = tokens.isInk ? '#18181B' : tokens.accent;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, u * 0.34 * scale, u * 0.11 * scale, 0, 0, Math.PI);
  ctx.stroke();

  // Orbiting satellite / moon
  const moonA = t * 1.35;
  const mx = Math.cos(moonA) * (u * 0.34 * scale);
  const my = Math.sin(moonA) * (u * 0.11 * scale);
  drawStyledOrb(ctx, mx, my, u * 0.036, tokens.accent, tokens);
  ctx.restore();
}

// 5. ANIMATED CHARACTER IN ACTION (Adapts across 2D sketch/vector/comic and 3D clay/iso/obsidian)
function drawCharacterAction(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const stride = Math.sin(t * 5.2);
  const bob = Math.abs(Math.cos(t * 5.2)) * u * 0.025;
  const groundY = cy + u * 0.28;

  // Moving ground horizon & speed ticks
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? '#18181B' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - u * 0.42, groundY);
  ctx.lineTo(cx + u * 0.42, groundY);
  ctx.stroke();

  for (let i = 0; i < 5; i++) {
    const tx = cx + u * 0.38 - (((t * 110 + i * 75) % (u * 0.78)));
    ctx.strokeStyle = tokens.isInk ? 'rgba(24,24,27,0.35)' : rgba(tokens.accent, 0.45);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(tx, groundY + u * 0.03);
    ctx.lineTo(tx - u * 0.04, groundY + u * 0.03);
    ctx.stroke();
  }
  ctx.restore();

  // Floor shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 4, u * 0.12 * (1 - bob / (u * 0.12)), u * 0.022, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const px = cx;
  const hipY = groundY - u * 0.22 * scale - bob;
  const shoulderY = hipY - u * 0.19 * scale;
  const headY = shoulderY - u * 0.095 * scale;

  const drawLimb = (x1: number, y1: number, x2: number, y2: number, lw: number, color: string) => {
    ctx.save();
    ctx.lineCap = 'round';
    if (tokens.isComic || tokens.isInk) {
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = lw + 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.strokeStyle = tokens.isInk ? '#18181B' : color;
    ctx.lineWidth = tokens.isInk ? lw * 0.65 : lw;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };

  // Back leg & back arm
  drawLimb(
    px,
    hipY,
    px - stride * u * 0.11,
    groundY - Math.max(0, -stride) * u * 0.04,
    u * 0.036,
    mixHex(tokens.secondary, '#090D16', 0.3),
  );
  drawLimb(
    px,
    shoulderY + u * 0.02,
    px + stride * u * 0.11,
    shoulderY + u * 0.12,
    u * 0.028,
    mixHex(tokens.accent, '#090D16', 0.25),
  );

  // Torso
  if (tokens.isInk) {
    drawLimb(px, shoulderY, px, hipY, u * 0.03, '#18181B');
  } else {
    drawStyledPanel(
      ctx,
      px - u * 0.058 * scale,
      shoulderY - u * 0.01,
      u * 0.116 * scale,
      u * 0.21 * scale,
      u * 0.05,
      tokens.accent,
      tokens,
    );
  }

  // Head
  drawStyledOrb(ctx, px + u * 0.01, headY, u * 0.072 * scale, tokens.isInk ? '#FAF7F0' : tokens.secondary, tokens);

  // Front leg & raised creative arm
  drawLimb(
    px,
    hipY,
    px + stride * u * 0.12,
    groundY - Math.max(0, stride) * u * 0.04,
    u * 0.038,
    tokens.secondary,
  );
  drawLimb(
    px,
    shoulderY + u * 0.02,
    px - stride * u * 0.1 + u * 0.06,
    shoulderY - u * 0.06,
    u * 0.03,
    tokens.tertiary,
  );

  // Floating glowing idea sparks trailing behind/above character
  for (let i = 0; i < 3; i++) {
    const sparkT = (t * 0.8 + i * 0.33) % 1;
    const sx = px + u * 0.14 + Math.sin(t * 2 + i) * u * 0.04;
    const sy = headY - sparkT * u * 0.2;
    ctx.save();
    ctx.globalAlpha *= 1 - sparkT;
    drawStyledOrb(ctx, sx, sy, u * 0.022 * (1 - sparkT * 0.4), tokens.accent, tokens);
    ctx.restore();
  }
}

// 6. DEVICE & APP WORKFLOW
function drawDeviceWorkflow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const w = u * 0.68 * scale;
  const h = u * 0.46 * scale;
  const x = cx - w / 2;
  const y = cy - h / 2 + Math.sin(t * 1.8) * (u * 0.01);

  // Main studio screen card
  drawStyledPanel(ctx, x, y, w, h, 18, tokens.isInk ? '#FAF7F0' : '#1E293B', tokens);

  // Top browser dots
  for (let i = 0; i < 3; i++) {
    drawStyledOrb(
      ctx,
      x + u * 0.045 + i * u * 0.028,
      y + u * 0.038,
      u * 0.008,
      i === 0 ? tokens.accent : i === 1 ? tokens.secondary : tokens.tertiary,
      tokens,
    );
  }

  // Animated progress / timeline bars inside screen
  const rowW = w * 0.56;
  for (let r = 0; r < 3; r++) {
    const ry = y + u * (0.1 + r * 0.072);
    const rx = x + u * 0.045;
    const fillRatio = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.9 - r * 0.9));

    ctx.save();
    ctx.fillStyle = tokens.isInk ? 'rgba(24,24,27,0.1)' : 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.roundRect(rx, ry, rowW, u * 0.034, 6);
    ctx.fill();

    ctx.fillStyle = r === 0 ? tokens.accent : r === 1 ? tokens.secondary : tokens.tertiary;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rowW * fillRatio, u * 0.034, 6);
    ctx.fill();
    ctx.restore();
  }

  // Animated equalizer bars on right half
  const eqX = x + w * 0.67;
  const eqY = y + h * 0.72;
  for (let b = 0; b < 6; b++) {
    const bh = u * (0.045 + 0.085 * (0.5 + 0.5 * Math.sin(t * 5.5 + b * 0.85)));
    ctx.save();
    ctx.fillStyle = b % 2 === 0 ? tokens.accent : tokens.secondary;
    ctx.beginPath();
    ctx.roundRect(eqX + b * u * 0.028, eqY - bh, u * 0.016, bh, 4);
    ctx.fill();
    ctx.restore();
  }

  // Floating pop-out accent card
  const floatOffset = Math.cos(t * 2.2) * (u * 0.014);
  drawStyledPanel(
    ctx,
    x + w * 0.62,
    y - u * 0.055 + floatOffset,
    u * 0.28 * scale,
    u * 0.14 * scale,
    12,
    tokens.accent,
    tokens,
  );
}

// 7. CITY / ARCHITECTURE / FOUNDATIONS
function drawCityArchitecture(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const baseY = cy + u * 0.25;
  const buildings = [
    { dx: -0.26, h: 0.22, c: tokens.secondary },
    { dx: -0.13, h: 0.34, c: tokens.tertiary },
    { dx: 0.0, h: 0.48, c: tokens.accent },
    { dx: 0.13, h: 0.3, c: tokens.secondary },
    { dx: 0.26, h: 0.2, c: tokens.tertiary },
  ];

  // Underground roots/foundation lines pulsing beneath ground line
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? 'rgba(24,24,27,0.35)' : rgba(tokens.accent, 0.38);
  ctx.lineWidth = 2.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * u * 0.07, baseY + u * 0.02);
    ctx.quadraticCurveTo(
      cx + i * u * 0.11,
      baseY + u * 0.08,
      cx + i * u * 0.15 + Math.sin(t * 2 + i) * 6,
      baseY + u * 0.12,
    );
    ctx.stroke();
  }
  ctx.restore();

  buildings.forEach((b, i) => {
    const grow = easeOutBack(clamp01(enter * 1.35 - i * 0.09));
    const bx = cx + b.dx * u;
    const bh = b.h * u * grow;

    if (tokens.is3D) {
      drawIsoColumn(ctx, bx, baseY, u * 0.052, u * 0.026, bh, b.c, tokens);
    } else {
      const bw = u * 0.1;
      drawStyledPanel(ctx, bx - bw / 2, baseY - bh, bw, bh, 8, b.c, tokens);
      // Lit windows
      ctx.save();
      const rows = Math.max(2, Math.floor(bh / (u * 0.065)));
      for (let r = 0; r < rows; r++) {
        const lit = Math.sin(t * 2.5 + i + r * 1.4) > -0.2;
        ctx.fillStyle = lit
          ? tokens.isInk
            ? '#FAF7F0'
            : 'rgba(255,255,255,0.8)'
          : 'rgba(0,0,0,0.22)';
        ctx.fillRect(bx - bw * 0.25, baseY - bh + u * 0.03 + r * u * 0.055, bw * 0.5, u * 0.022);
      }
      ctx.restore();
    }
  });
}

// 8. KINETIC STATISTIC CENTERPIECE
function drawKineticStat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  scene: VideoScene,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const statText = (scene.statCallout && scene.statCallout.trim()) || scene.headline;

  // Rotating concentric rings
  for (let i = 0; i < 3; i++) {
    const r = u * (0.21 + i * 0.075) * scale;
    ctx.save();
    ctx.strokeStyle = tokens.isInk
      ? rgba('#18181B', 0.25 - i * 0.05)
      : rgba(i === 0 ? tokens.accent : tokens.secondary, 0.45 - i * 0.1);
    ctx.lineWidth = 3;
    ctx.setLineDash([28 + i * 12, 16 + i * 8]);
    ctx.beginPath();
    const dir = i % 2 === 0 ? 1 : -1;
    ctx.arc(cx, cy, r, t * 0.6 * dir, t * 0.6 * dir + Math.PI * 1.65);
    ctx.stroke();
    ctx.restore();
  }

  // Center badge card
  const boxW = Math.min(u * 0.9, Math.max(u * 0.56, statText.length * u * 0.062));
  const boxH = u * 0.25;
  drawStyledPanel(
    ctx,
    cx - (boxW * scale) / 2,
    cy - (boxH * scale) / 2,
    boxW * scale,
    boxH * scale,
    22,
    tokens.isInk ? '#FAF7F0' : '#131824',
    tokens,
  );

  // Oversized kinetic stat typography
  ctx.save();
  const fontSize = Math.round(u * (statText.length > 12 ? 0.075 : 0.105) * scale);
  ctx.font = `800 ${Math.max(22, fontSize)}px "Outfit", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tokens.isInk ? '#18181B' : tokens.accent;
  ctx.fillText(statText, cx, cy);
  ctx.restore();
}

// 9. WAVE FLOW (Audio / Fluid / Calm Energy)
function drawWaveFlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const w = u * 0.85 * easeOutCubic(enter);
  const startX = cx - w / 2;
  const colors = [tokens.secondary, tokens.tertiary, tokens.accent];

  for (let layer = 0; layer < 3; layer++) {
    ctx.save();
    ctx.strokeStyle = tokens.isInk && layer === 0 ? '#18181B' : colors[layer];
    ctx.lineWidth = tokens.isComic ? 6 : 4.5 - layer * 0.6;
    ctx.beginPath();
    const steps = 48;
    for (let s = 0; s <= steps; s++) {
      const ratio = s / steps;
      const x = startX + ratio * w;
      const envelope = Math.sin(ratio * Math.PI);
      const y =
        cy +
        Math.sin(ratio * 7 - t * (2.6 + layer * 0.5) + layer * 1.4) * (u * 0.11 * envelope) +
        (layer - 1) * u * 0.055;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Riding energy orbs along main wave
  for (let i = 0; i < 4; i++) {
    const ratio = (0.15 + ((t * 0.22 + i * 0.24) % 0.78));
    const x = startX + ratio * w;
    const envelope = Math.sin(ratio * Math.PI);
    const y = cy + Math.sin(ratio * 7 - t * 3.6 + 2.8) * (u * 0.11 * envelope) + u * 0.055;
    drawStyledOrb(ctx, x, y, u * 0.028, tokens.accent, tokens);
  }
}

// 10. ROCKET BREAKTHROUGH
function drawRocketBreakthrough(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const launch = easeOutBack(enter);
  const hover = Math.sin(t * 4.5) * u * 0.015;

  // Barrier bars splitting open as rocket rises
  for (let i = 0; i < 3; i++) {
    const split = easeOutCubic(clamp01(enter * 1.3 - i * 0.15)) * u * 0.12;
    const by = cy + u * (0.15 - i * 0.11);
    const barW = u * 0.18;
    drawStyledPanel(ctx, cx - barW - split - u * 0.04, by, barW, u * 0.028, 6, tokens.secondary, tokens);
    drawStyledPanel(ctx, cx + split + u * 0.04, by, barW, u * 0.028, 6, tokens.secondary, tokens);
  }

  // Rocket group angled slightly upward
  ctx.save();
  ctx.translate(cx, cy + (1 - launch) * u * 0.28 + hover);

  // Exhaust flame particles
  for (let p = 0; p < 5; p++) {
    const pt = (t * 2.8 + p * 0.2) % 1;
    const fy = u * 0.13 + pt * u * 0.17;
    const fx = Math.sin(p * 1.9 + t * 8) * u * 0.022;
    ctx.save();
    ctx.globalAlpha *= 1 - pt;
    drawStyledOrb(ctx, fx, fy, u * 0.03 * (1 - pt * 0.5), p % 2 === 0 ? tokens.accent : tokens.tertiary, tokens);
    ctx.restore();
  }

  // Fins
  ctx.fillStyle = tokens.accent;
  ctx.beginPath();
  ctx.moveTo(-u * 0.05, u * 0.04);
  ctx.lineTo(-u * 0.11, u * 0.12);
  ctx.lineTo(-u * 0.04, u * 0.1);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(u * 0.05, u * 0.04);
  ctx.lineTo(u * 0.11, u * 0.12);
  ctx.lineTo(u * 0.04, u * 0.1);
  ctx.closePath();
  ctx.fill();

  // Rocket fuselage
  drawStyledPanel(ctx, -u * 0.055, -u * 0.14, u * 0.11, u * 0.24, u * 0.055, tokens.isInk ? '#FAF7F0' : '#F8FAFC', tokens);
  // Window
  drawStyledOrb(ctx, 0, -u * 0.03, u * 0.028, tokens.secondary, tokens);
  ctx.restore();
}

// 11. BALANCE COMPARE
function drawBalanceCompare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);
  const tilt = Math.sin(t * 2.1) * 0.16 * (1 - clamp01(enter * 0.35) * 0.3);
  const beamW = u * 0.56 * scale;

  // Fulcrum triangle
  ctx.save();
  ctx.fillStyle = tokens.isInk ? '#18181B' : tokens.secondary;
  ctx.beginPath();
  ctx.moveTo(cx, cy + u * 0.04);
  ctx.lineTo(cx - u * 0.06, cy + u * 0.24);
  ctx.lineTo(cx + u * 0.06, cy + u * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Tilting beam
  const lx = cx - Math.cos(tilt) * (beamW / 2);
  const ly = cy + u * 0.03 - Math.sin(tilt) * (beamW / 2);
  const rx = cx + Math.cos(tilt) * (beamW / 2);
  const ry = cy + u * 0.03 + Math.sin(tilt) * (beamW / 2);

  ctx.save();
  ctx.strokeStyle = tokens.isInk ? '#18181B' : '#E2E8F0';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(rx, ry);
  ctx.stroke();
  ctx.restore();

  drawStyledOrb(ctx, cx, cy + u * 0.03, u * 0.028, tokens.accent, tokens);

  // Left & Right weighted payloads
  drawStyledPanel(ctx, lx - u * 0.09, ly - u * 0.16, u * 0.18, u * 0.13, 12, tokens.tertiary, tokens);
  drawStyledOrb(ctx, rx, ry - u * 0.09, u * 0.075, tokens.accent, tokens);
}

// 12. FOCUS TARGET
function drawFocusTarget(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  t: number,
  enter: number,
  tokens: StyleTokens,
) {
  const scale = easeOutBack(enter);

  // Expanding radar ping ring
  const ping = (t * 0.65) % 1;
  ctx.save();
  ctx.globalAlpha *= 1 - ping;
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, u * (0.08 + ping * 0.34), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Outer reticle ring
  ctx.save();
  ctx.strokeStyle = tokens.isInk ? '#18181B' : rgba(tokens.secondary, 0.7);
  ctx.lineWidth = 4;
  ctx.setLineDash([u * 0.08, u * 0.04]);
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.27 * scale, t * 0.7, t * 0.7 + Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Middle ring
  drawStyledOrb(ctx, cx, cy, u * 0.17 * scale, tokens.isInk ? '#FAF7F0' : '#1E293B', tokens);
  // Inner bullseye
  drawStyledOrb(
    ctx,
    cx,
    cy,
    u * 0.075 * scale * (1 + 0.08 * Math.sin(t * 4)),
    tokens.accent,
    tokens,
  );
}

const NARRATIVE_ENVIRONMENTS = new Set<SceneVisualType>([
  'island_shore',
  'ocean_ship',
  'anime_forest',
  'moonlit_ridge',
  'battlefield_clash',
  'mystery_ruins',
  'flashback_memory',
  'storm_tempest',
  'dark_abyss',
  'aerial_skyscape',
  'campfire_dawn',
  'character_closeup',
  'mentor_spirit',
  'storm_resolve',
  'tokyo_night',
  'walled_city',
]);

export function drawAnimatedSceneVisual(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  width: number,
  height: number,
  localTime: number,
  visualStyle: VisualStyle,
  palette: ScenePalette,
) {
  const vType: SceneVisualType = scene.visualType || 'moonlit_ridge';

  if (NARRATIVE_ENVIRONMENTS.has(vType)) {
    drawAnimeStoryScene(ctx, scene, width, height, localTime, palette);
    return;
  }

  const tokens = getStyleTokens(visualStyle, palette);
  const globalTime = scene.startTime + localTime;

  // Ambient drifting motes in background
  drawAmbientParticles(ctx, width, height, globalTime, tokens);

  // Center stage safe zone (between header and bottom captions)
  const isVertical = height > width;
  const cx = width * 0.5;
  const cy = isVertical ? height * 0.5 : height * 0.51;
  const u = Math.min(width, height) * (isVertical ? 0.92 : 0.88);
  const enter = clamp01(localTime / 0.55);

  switch (vType) {
    case 'brain_network':
      drawBrainNetwork(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'clock_timeline':
      drawClockTimeline(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'growth_chart':
      drawGrowthChart(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'earth_orbit':
      drawEarthOrbit(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'character_action':
      drawCharacterAction(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'device_workflow':
      drawDeviceWorkflow(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'city_architecture':
      drawCityArchitecture(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'kinetic_stat':
      drawKineticStat(ctx, cx, cy, u, globalTime, enter, scene, tokens);
      break;
    case 'wave_flow':
      drawWaveFlow(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'rocket_breakthrough':
      drawRocketBreakthrough(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'balance_compare':
      drawBalanceCompare(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
    case 'focus_target':
    default:
      drawFocusTarget(ctx, cx, cy, u, globalTime, enter, tokens);
      break;
  }
}
