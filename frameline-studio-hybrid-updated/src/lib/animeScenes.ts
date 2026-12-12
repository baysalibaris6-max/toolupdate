import type {
  AnimeWorld,
  CameraAngle,
  CharacterPose,
  SceneMood,
  ScenePalette,
  SceneVisualType,
  SubjectType,
  VideoScene,
  WeatherEffect,
} from '../types/video';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

const INK = '#120E18';

function drawCelPath(
  ctx: CanvasRenderingContext2D,
  fill: string,
  lineWidth: number,
  stroke = INK,
) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function getMoodSkyColors(
  env: SceneVisualType,
  mood: SceneMood,
  palette: ScenePalette,
  world: AnimeWorld,
): { top: string; mid: string; horizon: string; celOrb: string; orbGlow: string; isNight: boolean } {
  if (env === 'flashback_memory') {
    return {
      top: '#2C2233',
      mid: '#6E4F5E',
      horizon: '#D8A47F',
      celOrb: '#FFF3D6',
      orbGlow: 'rgba(253, 224, 172, 0.45)',
      isNight: false,
    };
  }
  if (world === 'tokyoghoul' && (env === 'tokyo_night' || mood === 'tense' || mood === 'frightening')) {
    return {
      top: '#05040A',
      mid: '#1A0B1E',
      horizon: '#5C1129',
      celOrb: '#EF4444',
      orbGlow: 'rgba(239, 68, 68, 0.42)',
      isNight: true,
    };
  }
  if (env === 'walled_city' || (world === 'aot' && mood !== 'hopeful')) {
    return {
      top: '#18141E',
      mid: '#3F2D33',
      horizon: '#9A4A38',
      celOrb: '#FED7AA',
      orbGlow: 'rgba(249, 115, 22, 0.4)',
      isNight: false,
    };
  }
  if (env === 'island_shore' && mood !== 'tense' && mood !== 'frightening') {
    return {
      top: '#0EA5E9',
      mid: '#38BDF8',
      horizon: '#BAE6FD',
      celOrb: '#FEF9C3',
      orbGlow: 'rgba(254, 240, 138, 0.5)',
      isNight: false,
    };
  }
  if (env === 'campfire_dawn' || mood === 'hopeful') {
    return {
      top: '#17193B',
      mid: '#4C2E5D',
      horizon: '#F59E6C',
      celOrb: '#FDE68A',
      orbGlow: 'rgba(251, 146, 60, 0.6)',
      isNight: false,
    };
  }
  if (env === 'battlefield_clash' || mood === 'epic') {
    return {
      top: '#180D1F',
      mid: '#5B1A33',
      horizon: '#EA580C',
      celOrb: '#FED7AA',
      orbGlow: 'rgba(249, 115, 22, 0.45)',
      isNight: true,
    };
  }
  if (env === 'dark_abyss' || mood === 'frightening') {
    return {
      top: '#04050B',
      mid: '#120C21',
      horizon: '#2C1129',
      celOrb: '#FCA5A5',
      orbGlow: 'rgba(239, 68, 68, 0.32)',
      isNight: true,
    };
  }
  if (env === 'storm_tempest' || env === 'storm_resolve' || mood === 'tense') {
    return {
      top: '#080D1C',
      mid: '#192642',
      horizon: '#314466',
      celOrb: '#E0F2FE',
      orbGlow: 'rgba(125, 211, 252, 0.35)',
      isNight: true,
    };
  }
  if (env === 'mystery_ruins' || mood === 'mysterious') {
    return {
      top: '#0B0A1F',
      mid: '#23194D',
      horizon: '#3B2F6E',
      celOrb: '#DDD6FE',
      orbGlow: 'rgba(167, 139, 250, 0.4)',
      isNight: true,
    };
  }
  if (env === 'aerial_skyscape') {
    return {
      top: '#0369A1',
      mid: '#38BDF8',
      horizon: '#E0F2FE',
      celOrb: '#FFFFFF',
      orbGlow: 'rgba(255, 255, 255, 0.5)',
      isNight: false,
    };
  }
  return {
    top: palette.bgFrom || '#070B19',
    mid: palette.bgTo || '#18294F',
    horizon: '#2B4270',
    celOrb: '#EEF6FF',
    orbGlow: 'rgba(147, 197, 253, 0.42)',
    isNight: true,
  };
}

function drawSkyBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  env: SceneVisualType,
  mood: SceneMood,
  world: AnimeWorld,
  palette: ScenePalette,
  orbPos: { x: number; y: number; r: number } | null,
) {
  const skyColors = getMoodSkyColors(env, mood, palette, world);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, skyColors.top);
  grad.addColorStop(0.58, skyColors.mid);
  grad.addColorStop(1, skyColors.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (skyColors.isNight) {
    ctx.save();
    for (let i = 0; i < 32; i++) {
      const sx = (Math.sin(i * 19.3) * 0.5 + 0.5) * w;
      const sy = (Math.cos(i * 41.7) * 0.5 + 0.5) * h * 0.52;
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.1 + i));
      ctx.fillStyle = `rgba(240, 248, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 3 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (orbPos) {
    ctx.save();
    const halo = ctx.createRadialGradient(
      orbPos.x,
      orbPos.y,
      orbPos.r * 0.4,
      orbPos.x,
      orbPos.y,
      orbPos.r * 3.1,
    );
    halo.addColorStop(0, skyColors.orbGlow);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(orbPos.x, orbPos.y, orbPos.r * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(orbPos.x, orbPos.y, orbPos.r, 0, Math.PI * 2);
    ctx.fillStyle = skyColors.celOrb;
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  const cloudFill = skyColors.isNight
    ? 'rgba(180, 210, 250, 0.13)'
    : env === 'flashback_memory'
      ? 'rgba(255, 232, 200, 0.3)'
      : 'rgba(255, 255, 255, 0.65)';
  for (let c = 0; c < 4; c++) {
    const cx = ((w * (0.15 + c * 0.27) + t * (14 + c * 5)) % (w + 340)) - 170;
    const cy = h * (0.15 + (c % 2) * 0.11);
    const cw = w * 0.21;
    const ch = h * 0.042;
    ctx.fillStyle = cloudFill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.4, cy + ch * 0.22, cw * 0.55, ch * 0.72, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.42, cy + ch * 0.18, cw * 0.5, ch * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeatherAndAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  weather: WeatherEffect,
  accent: string,
) {
  ctx.save();
  if (weather === 'rain' || weather === 'lightning') {
    ctx.strokeStyle = 'rgba(200, 230, 255, 0.38)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 44; i++) {
      const rx = ((i * 67 + t * 240) % (w + 180)) - 90;
      const ry = ((i * 93 + t * 760) % (h + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 34);
      ctx.stroke();
    }
    if (weather === 'lightning') {
      const flash = Math.max(0, Math.sin(t * 3.1) - 0.91) * 11;
      if (flash > 0) {
        ctx.fillStyle = `rgba(224, 242, 254, ${Math.min(0.32, flash * 0.28)})`;
        ctx.fillRect(0, 0, w, h);

        const lx = w * (0.25 + ((Math.floor(t * 2) % 3) * 0.25));
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx - 26, h * 0.18);
        ctx.lineTo(lx + 18, h * 0.34);
        ctx.lineTo(lx - 20, h * 0.56);
        ctx.stroke();
      }
    }
  } else if (weather === 'sakura') {
    for (let i = 0; i < 20; i++) {
      const px = ((i * 89 + t * 55 + Math.sin(t * 1.6 + i) * 35) % (w + 80)) - 40;
      const py = ((i * 61 + t * 48) % (h + 60)) - 30;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 1.4 + i);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 207, 232, 0.85)' : 'rgba(244, 114, 182, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (weather === 'fog' || weather === 'smoke') {
    for (let m = 0; m < 4; m++) {
      const mx = ((w * (0.2 + m * 0.25) + t * (16 + m * 6)) % (w + 380)) - 190;
      const my = h * (0.55 + (m % 2) * 0.16);
      const mistGrad = ctx.createRadialGradient(mx, my, 10, mx, my, w * 0.26);
      mistGrad.addColorStop(
        0,
        weather === 'smoke' ? 'rgba(65, 55, 70, 0.34)' : 'rgba(186, 215, 255, 0.18)',
      );
      mistGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mistGrad;
      ctx.beginPath();
      ctx.arc(mx, my, w * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (weather === 'wind') {
    ctx.strokeStyle = 'rgba(220, 240, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const wx = ((t * (280 + i * 35) + i * 190) % (w + 260)) - 130;
      const wy = h * (0.2 + i * 0.09);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 70, wy - 8, wx + 150, wy + 3);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 16; i++) {
      const px = ((Math.sin(i * 5.7) * 0.5 + 0.5) * w + Math.sin(t + i) * 28 + w) % w;
      const py = ((Math.cos(i * 3.1) * 0.5 + 0.5) * h - t * (22 + (i % 4) * 6) + h * 10) % h;
      const r = 2.5 + (i % 3) * 1.4;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 3.8);
      g.addColorStop(0, '#FFFBEB');
      g.addColorStop(0.45, accent);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// =========================================================================
// CHARACTER RENDERERS (World-adaptive + Dynamic Poses + Transformations)
// =========================================================================

function drawAnimeCubone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  scale: number,
  t: number,
  pose: CharacterPose,
  facing: 1 | -1,
  teary: boolean,
) {
  const isMoving = pose === 'walking' || pose === 'running';
  const speed = pose === 'running' ? 8.5 : 4.8;
  const stride = isMoving ? Math.sin(t * speed) : 0;
  const lean = pose === 'running' ? 0.2 : pose === 'attacking' ? 0.16 : pose === 'kneeling' ? 0.26 : 0;
  const crouchDrop = pose === 'kneeling' ? 18 : 0;
  const breathe = Math.sin(t * 2.5) * 2;
  const isBlinking = (t % 3.3) > 3.14;
  const lw = Math.max(2.1, 3.1 * scale);

  const bodyColor = '#B88352';
  const bodyShadow = '#8A5C38';
  const bellyColor = '#F2E3C4';
  const skullColor = '#F4EFE4';

  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(facing * scale, scale);
  ctx.rotate(lean);

  ctx.fillStyle = 'rgba(8, 10, 20, 0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 44, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(-22, -26 + crouchDrop * 0.5);
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.quadraticCurveTo(-36, -6, -42, 4);
  ctx.quadraticCurveTo(-24, 16, 4, 10);
  ctx.closePath();
  drawCelPath(ctx, bodyShadow, lw);
  ctx.restore();

  ctx.save();
  ctx.translate(-14 - stride * 14, -Math.max(0, -stride) * 7);
  ctx.beginPath();
  ctx.ellipse(0, -6, 15, 10, 0, 0, Math.PI * 2);
  drawCelPath(ctx, bodyShadow, lw);
  ctx.restore();

  ctx.save();
  ctx.translate(0, breathe * 0.6 + crouchDrop);
  ctx.beginPath();
  ctx.ellipse(0, -44, 34, 35, 0, 0, Math.PI * 2);
  drawCelPath(ctx, bodyColor, lw);

  ctx.beginPath();
  ctx.ellipse(11, -38, 19, 24, -0.1, 0, Math.PI * 2);
  drawCelPath(ctx, bellyColor, lw * 0.85);

  ctx.save();
  ctx.translate(12 + stride * 15, -Math.max(0, stride) * 8 - breathe * 0.6 - crouchDrop);
  ctx.beginPath();
  ctx.ellipse(0, -6, 16, 10, 0, 0, Math.PI * 2);
  drawCelPath(ctx, bodyColor, lw);
  ctx.restore();

  ctx.save();
  ctx.translate(2, -90 + breathe * 0.8);
  ctx.rotate(pose === 'gazing-up' ? -0.24 : pose === 'kneeling' ? 0.16 : 0);

  ctx.beginPath();
  ctx.ellipse(10, 4, 24, 21, 0, 0, Math.PI * 2);
  drawCelPath(ctx, bodyShadow, lw * 0.8);

  ctx.save();
  ctx.translate(14, 2);
  if (isBlinking) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-9, 2);
    ctx.quadraticCurveTo(0, 6, 9, 1);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, 9.5, 11, -0.08, 0, Math.PI * 2);
    drawCelPath(ctx, '#FFFFFF', lw * 0.75);
    ctx.beginPath();
    ctx.ellipse(2, 0.5, 6.2, 8.2, -0.05, 0, Math.PI * 2);
    ctx.fillStyle = pose === 'attacking' ? '#7F1D1D' : '#4A1D24';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(2.5, 1, 3.3, 4.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#140B10';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-0.5, -3.5, 2.7, 0, Math.PI * 2);
    ctx.arc(3.5, 3.8, 1.3, 0, Math.PI * 2);
    ctx.fill();
    if (teary) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.beginPath();
      ctx.ellipse(-2, 7.5, 4.5, 2.2, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(-24, -18);
  ctx.lineTo(-42, -34);
  ctx.lineTo(-18, -28);
  ctx.quadraticCurveTo(10, -40, 34, -14);
  ctx.quadraticCurveTo(46, -2, 42, 12);
  ctx.quadraticCurveTo(32, 20, 22, 13);
  ctx.quadraticCurveTo(14, -10, 2, 10);
  ctx.quadraticCurveTo(-8, 22, -24, 15);
  ctx.quadraticCurveTo(-34, 4, -26, -12);
  ctx.lineTo(-36, -18);
  ctx.closePath();
  drawCelPath(ctx, skullColor, lw);

  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(35, 3, 2.1, 1.4, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  const armAngle =
    pose === 'attacking'
      ? -1.4 + Math.sin(t * 7) * 0.25
      : pose === 'gazing-up'
        ? -0.85
        : -0.25 + stride * 0.35;
  ctx.translate(-12, -52);
  ctx.rotate(armAngle);
  ctx.save();
  ctx.translate(22, 6);
  ctx.rotate(0.45);
  ctx.beginPath();
  ctx.roundRect(-6, -48, 12, 62, 5);
  drawCelPath(ctx, skullColor, lw * 0.9);
  ctx.beginPath();
  ctx.arc(-5, -48, 7.5, 0, Math.PI * 2);
  ctx.arc(5, -48, 7.5, 0, Math.PI * 2);
  drawCelPath(ctx, skullColor, lw * 0.85);
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(12, 4, 13, 8.5, 0.15, 0, Math.PI * 2);
  drawCelPath(ctx, bodyColor, lw * 0.9);
  ctx.restore();

  if (pose === 'attacking') {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(36, -65, 58, -1.1, 0.6);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawAnimeMarowak(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  scale: number,
  t: number,
  facing: 1 | -1,
  spiritAura: boolean,
) {
  const breathe = Math.sin(t * 2.1 + 1.1) * 2.5;
  const lw = Math.max(2.1, 3.1 * scale);

  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(facing * scale, scale);

  if (spiritAura) {
    const aura = ctx.createRadialGradient(0, -82, 12, 0, -82, 115);
    aura.addColorStop(0, 'rgba(125, 211, 252, 0.38)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -82, 115, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha *= 0.88 + 0.08 * Math.sin(t * 2.8);
  }

  ctx.beginPath();
  ctx.moveTo(-16, -34);
  ctx.quadraticCurveTo(-58, -28, -74, -56);
  ctx.quadraticCurveTo(-52, -12, -10, -14);
  ctx.closePath();
  drawCelPath(ctx, '#8A5C38', lw);

  ctx.beginPath();
  ctx.ellipse(-12, -16, 13, 18, 0.1, 0, Math.PI * 2);
  drawCelPath(ctx, '#8A5C38', lw);
  ctx.beginPath();
  ctx.ellipse(12, -16, 13, 18, -0.1, 0, Math.PI * 2);
  drawCelPath(ctx, '#B88352', lw);

  ctx.save();
  ctx.translate(0, breathe * 0.6);
  ctx.beginPath();
  ctx.ellipse(0, -64, 28, 42, 0, 0, Math.PI * 2);
  drawCelPath(ctx, '#B88352', lw);
  ctx.beginPath();
  ctx.ellipse(9, -62, 16, 30, -0.06, 0, Math.PI * 2);
  drawCelPath(ctx, '#F2E3C4', lw * 0.8);

  ctx.save();
  ctx.translate(4, -122);
  ctx.beginPath();
  ctx.moveTo(-24, -12);
  ctx.lineTo(-48, -36);
  ctx.lineTo(-14, -24);
  ctx.quadraticCurveTo(18, -32, 46, -2);
  ctx.quadraticCurveTo(32, 14, 16, 10);
  ctx.lineTo(-18, 12);
  ctx.lineTo(-38, -2);
  ctx.closePath();
  drawCelPath(ctx, '#F4EFE4', lw);
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(11, -3.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(16, -68);
  ctx.rotate(0.25);
  ctx.beginPath();
  ctx.roundRect(-5, -55, 10, 96, 4);
  drawCelPath(ctx, '#F4EFE4', lw * 0.85);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/**
 * Draws recognizable cel-shaded characters for One Piece, Tokyo Ghoul, Naruto, Dragon Ball, Attack on Titan, or General Shonen
 */
function drawAnimeHumanHero(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  scale: number,
  t: number,
  world: AnimeWorld,
  pose: CharacterPose,
  facing: 1 | -1,
  isTransformed: boolean,
  accent: string,
) {
  const isMoving = pose === 'walking' || pose === 'running';
  const stride = isMoving ? Math.sin(t * (pose === 'running' ? 8.5 : 4.8)) : 0;
  const lean = pose === 'running' ? 0.24 : pose === 'attacking' ? 0.18 : pose === 'kneeling' ? 0.25 : 0;
  const crouch = pose === 'kneeling' ? 16 : 0;
  const breathe = Math.sin(t * 2.4) * 2;
  const lw = Math.max(2.1, 3 * scale);

  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(facing * scale, scale);
  ctx.rotate(lean);

  // Transformation Aura (DBZ Super Saiyan Golden Ki / Naruto Golden Chakra / Tokyo Ghoul Crimson Kagune / One Piece Haki)
  if (isTransformed || pose === 'attacking') {
    const auraColor =
      world === 'dbz'
        ? 'rgba(250, 204, 21, 0.45)'
        : world === 'tokyoghoul'
          ? 'rgba(220, 38, 38, 0.48)'
          : world === 'naruto'
            ? 'rgba(251, 146, 60, 0.42)'
            : 'rgba(168, 85, 247, 0.35)';

    const aura = ctx.createRadialGradient(0, -80, 12, 0, -80, 118);
    aura.addColorStop(0, auraColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -80, 118, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tokyo Ghoul Crimson Kagune Tentacles when transformed or attacking
  if (world === 'tokyoghoul' && (isTransformed || pose === 'attacking')) {
    for (let k = 0; k < 3; k++) {
      const wave = Math.sin(t * 4.2 + k * 1.3) * 18;
      ctx.beginPath();
      ctx.moveTo(-10, -68 + k * 10);
      ctx.quadraticCurveTo(-55 - k * 15, -95 + wave, -95 - k * 14, -45 - k * 18 + wave);
      ctx.quadraticCurveTo(-52 - k * 10, -72 + wave, -10, -58 + k * 10);
      ctx.closePath();
      drawCelPath(ctx, k % 2 === 0 ? '#991B1B' : '#DC2626', lw * 0.85);
    }
  }

  // Flowing cloak / coat / Survey Corps cape
  const cloakColor =
    world === 'onepiece'
      ? '#DC2626'
      : world === 'aot'
        ? '#15803D'
        : world === 'tokyoghoul'
          ? '#18181B'
          : '#1E293B';
  const capeWave = Math.sin(t * 4.5) * 14;
  ctx.beginPath();
  ctx.moveTo(-8, -96 + breathe + crouch);
  ctx.quadraticCurveTo(-58 + capeWave, -50, -50 + capeWave * 1.1, -8);
  ctx.lineTo(10, -10);
  ctx.lineTo(14, -96 + breathe + crouch);
  ctx.closePath();
  drawCelPath(ctx, cloakColor, lw);

  // Legs
  const pantColor = world === 'dbz' ? '#EA580C' : world === 'naruto' ? '#18181B' : world === 'aot' ? '#E7E5E4' : '#1D4ED8';
  ctx.beginPath();
  ctx.roundRect(-14 - stride * 16, -48 + crouch * 0.5, 12, 48 - crouch * 0.4, 5);
  drawCelPath(ctx, pantColor, lw);
  ctx.beginPath();
  ctx.roundRect(4 + stride * 16, -48 + crouch * 0.5, 12, 48 - crouch * 0.4, 5);
  drawCelPath(ctx, pantColor, lw);

  // Torso outfit per anime world
  const torsoColor =
    world === 'onepiece'
      ? '#EF4444'
      : world === 'naruto'
        ? '#F97316'
        : world === 'dbz'
          ? '#F97316'
          : world === 'aot'
            ? '#78350F'
            : world === 'tokyoghoul'
              ? '#27272A'
              : '#334155';
  ctx.beginPath();
  ctx.roundRect(-14, -98 + breathe + crouch, 28, 52, 8);
  drawCelPath(ctx, torsoColor, lw);

  // Sash / Belt / Blue undershirt (DBZ)
  if (world === 'dbz' || world === 'onepiece') {
    ctx.beginPath();
    ctx.roundRect(-15, -56 + breathe + crouch, 30, 10, 3);
    drawCelPath(ctx, world === 'dbz' ? '#1D4ED8' : '#FACC15', lw * 0.8);
  }

  // Head
  ctx.beginPath();
  ctx.arc(2, -118 + breathe + crouch, 17, 0, Math.PI * 2);
  drawCelPath(ctx, '#F4D5BD', lw);

  // Tokyo Ghoul half-mask & crimson kakugan eye when transformed
  if (world === 'tokyoghoul' && isTransformed) {
    ctx.beginPath();
    ctx.arc(2, -115 + breathe + crouch, 16, 0.1, Math.PI - 0.1);
    ctx.closePath();
    drawCelPath(ctx, '#18181B', lw * 0.9);
    // Glowing red ghoul eye
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.ellipse(9, -120 + breathe + crouch, 4.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(9, -120 + breathe + crouch, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(9, -118 + breathe + crouch, 3, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(8.2, -119.5 + breathe + crouch, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Iconic Anime Hair / Headgear
  if (world === 'onepiece') {
    ctx.beginPath();
    ctx.ellipse(2, -132 + breathe + crouch, 22, 15, -0.08, Math.PI, Math.PI * 2);
    drawCelPath(ctx, '#FACC15', lw);
    ctx.beginPath();
    ctx.roundRect(-18, -135 + breathe + crouch, 40, 6, 2);
    drawCelPath(ctx, '#DC2626', lw * 0.8);
    ctx.beginPath();
    ctx.ellipse(2, -130 + breathe + crouch, 36, 7, -0.06, 0, Math.PI * 2);
    drawCelPath(ctx, '#FDE047', lw);
  } else if (world === 'dbz') {
    const hairColor = isTransformed ? '#FACC15' : '#18181B';
    ctx.beginPath();
    ctx.moveTo(-16, -122 + breathe + crouch);
    ctx.lineTo(-36, -142 + breathe + crouch);
    ctx.lineTo(-14, -144 + breathe + crouch);
    ctx.lineTo(-12, -172 + breathe + crouch);
    ctx.lineTo(6, -148 + breathe + crouch);
    ctx.lineTo(24, -166 + breathe + crouch);
    ctx.lineTo(18, -134 + breathe + crouch);
    ctx.lineTo(30, -132 + breathe + crouch);
    ctx.lineTo(12, -122 + breathe + crouch);
    ctx.closePath();
    drawCelPath(ctx, hairColor, lw);
  } else if (world === 'naruto') {
    const hairColor = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(-16, -120 + breathe + crouch);
    ctx.lineTo(-28, -138 + breathe + crouch);
    ctx.lineTo(-8, -136 + breathe + crouch);
    ctx.lineTo(4, -150 + breathe + crouch);
    ctx.lineTo(22, -130 + breathe + crouch);
    ctx.closePath();
    drawCelPath(ctx, hairColor, lw);
    // Shinobi headband
    ctx.beginPath();
    ctx.roundRect(-14, -130 + breathe + crouch, 32, 7, 2);
    drawCelPath(ctx, '#1E293B', lw * 0.7);
    ctx.beginPath();
    ctx.roundRect(-2, -129 + breathe + crouch, 14, 5, 1);
    drawCelPath(ctx, '#CBD5E1', lw * 0.5);
  } else {
    const hairColor = world === 'tokyoghoul' && isTransformed ? '#F8FAFC' : '#18181B';
    ctx.beginPath();
    ctx.moveTo(-16, -120 + breathe + crouch);
    ctx.lineTo(-26, -136 + breathe + crouch);
    ctx.lineTo(-6, -134 + breathe + crouch);
    ctx.lineTo(8, -148 + breathe + crouch);
    ctx.lineTo(24, -128 + breathe + crouch);
    ctx.quadraticCurveTo(6, -120 + breathe + crouch, -16, -120 + breathe + crouch);
    ctx.closePath();
    drawCelPath(ctx, hairColor, lw);
  }

  // Naruto Rasengan / AOT Dual Blades / Action Slash
  if (world === 'naruto' && (pose === 'attacking' || isTransformed)) {
    const rasGrad = ctx.createRadialGradient(28, -76, 2, 28, -76, 24);
    rasGrad.addColorStop(0, '#FFFFFF');
    rasGrad.addColorStop(0.5, '#38BDF8');
    rasGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = rasGrad;
    ctx.beginPath();
    ctx.arc(28, -76, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (pose === 'attacking') {
    ctx.save();
    ctx.translate(16, -80 + breathe);
    ctx.rotate(-0.6);
    ctx.beginPath();
    ctx.roundRect(-3, -68, 6, 72, 2);
    drawCelPath(ctx, '#E2E8F0', lw * 0.85);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(10, -25, 65, -1.2, 0.5);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function renderCharacterForScene(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  cx: number,
  footY: number,
  scale: number,
  t: number,
  facing: 1 | -1,
  palette: ScenePalette,
) {
  const world: AnimeWorld = scene.animeWorld || 'general';
  const subject: SubjectType = scene.subjectType || 'hero';
  const pose: CharacterPose = scene.characterPose || 'standing';
  const teary = scene.mood === 'melancholy';
  const isTransformed = Boolean(scene.isTransformed);

  if (subject === 'none') return;

  if (subject === 'duo') {
    if (world === 'pokemon') {
      drawAnimeCubone(ctx, cx - 55 * scale, footY, scale * 0.92, t, pose, 1, teary);
      drawAnimeMarowak(ctx, cx + 80 * scale, footY, scale * 0.96, t, -1, true);
    } else {
      drawAnimeHumanHero(ctx, cx - 65 * scale, footY, scale * 0.92, t, world, pose, 1, isTransformed, palette.accent);
      drawAnimeHumanHero(ctx, cx + 75 * scale, footY, scale * 0.95, t, 'shonen', 'facing-off', -1, false, '#FB7185');
    }
    return;
  }

  if (subject === 'marowak') {
    drawAnimeMarowak(ctx, cx, footY, scale, t, facing, scene.mood === 'mysterious' || isTransformed);
    return;
  }

  if (subject === 'cubone' || world === 'pokemon') {
    if (isTransformed) {
      drawAnimeMarowak(ctx, cx, footY, scale, t, facing, false);
    } else {
      drawAnimeCubone(ctx, cx, footY, scale, t, pose, facing, teary);
    }
    return;
  }

  drawAnimeHumanHero(ctx, cx, footY, scale, t, world, pose, facing, isTransformed, palette.accent);
}

// =========================================================================
// DISTINCT BACKGROUNDS (Tokyo Night, Walled City, Ocean Ship, Island, etc.)
// =========================================================================

function drawTokyoNightscape(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  groundY: number,
) {
  // Multi-layered dark skyscrapers with glowing red/cyan Tokyo windows
  const towers = [
    { x: 0.05, tw: 0.14, th: 0.45 },
    { x: 0.21, tw: 0.12, th: 0.58 },
    { x: 0.36, tw: 0.16, th: 0.38 },
    { x: 0.56, tw: 0.15, th: 0.62 },
    { x: 0.74, tw: 0.13, th: 0.48 },
    { x: 0.88, tw: 0.14, th: 0.54 },
  ];

  for (let i = 0; i < towers.length; i++) {
    const b = towers[i];
    const bx = w * b.x;
    const bw = w * b.tw;
    const bh = h * b.th;
    const by = groundY - bh;

    ctx.fillStyle = '#090912';
    ctx.fillRect(bx, by, bw, bh + 20);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bh);

    // Glowing grid windows
    for (let wy = by + 16; wy < groundY - 24; wy += 24) {
      for (let wx = bx + 10; wx < bx + bw - 14; wx += 18) {
        if ((Math.floor(wx + wy + i) % 3) === 0) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 113, 133, 0.42)' : 'rgba(125, 211, 252, 0.32)';
          ctx.fillRect(wx, wy, 8, 12);
        }
      }
    }
  }

  // Rain-slick rooftop foreground ledge
  ctx.fillStyle = '#05050A';
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  // Subtle neon reflection flicker
  const flick = 0.2 + 0.15 * Math.sin(t * 7);
  ctx.fillStyle = `rgba(225, 29, 72, ${flick})`;
  ctx.fillRect(w * 0.15, groundY + 10, w * 0.28, 3);
}

function drawWalledCityAOT(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  groundY: number,
  isTransformed: boolean,
) {
  // Massive towering stone wall across midground
  const wallTop = groundY - h * 0.34;
  ctx.beginPath();
  ctx.rect(0, wallTop, w, h - wallTop);
  drawCelPath(ctx, '#332C30', 3);

  // Vertical stone buttresses
  for (let x = w * 0.1; x < w; x += w * 0.2) {
    ctx.fillStyle = '#251F23';
    ctx.fillRect(x, wallTop, w * 0.04, h - wallTop);
  }

  // Colossal looming silhouette behind the wall if transformed/epic
  if (isTransformed) {
    ctx.save();
    ctx.fillStyle = 'rgba(127, 29, 29, 0.65)';
    ctx.beginPath();
    ctx.arc(w * 0.54, wallTop - h * 0.02, h * 0.16, Math.PI, Math.PI * 2);
    ctx.fill();
    // Glowing eyes peering over wall
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(w * 0.5, wallTop - h * 0.07, 6, 0, Math.PI * 2);
    ctx.arc(w * 0.58, wallTop - h * 0.07, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Rooftop tiles foreground
  ctx.fillStyle = '#1E1A1D';
  ctx.fillRect(0, groundY + h * 0.06, w, h);
}

function drawOceanAndShip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  horizonY: number,
  isStorm: boolean,
) {
  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  seaGrad.addColorStop(0, isStorm ? '#0F2442' : '#0369A1');
  seaGrad.addColorStop(1, isStorm ? '#060E1F' : '#073B66');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  for (let layer = 0; layer < 3; layer++) {
    const wy = horizonY + (layer + 1) * ((h - horizonY) * 0.24);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const waveH = Math.sin(x * 0.02 + t * (2.2 + layer * 0.6) + layer * 2) * (10 + layer * 4);
      ctx.lineTo(x, wy + waveH);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = layer === 0 ? 'rgba(14, 116, 144, 0.65)' : layer === 1 ? 'rgba(8, 72, 114, 0.82)' : '#052240';
    ctx.fill();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const shipX = w * 0.62 + Math.sin(t * 0.7) * 18;
  const shipY = horizonY + (h - horizonY) * 0.28 + Math.sin(t * 2.1) * 9;
  const rock = Math.sin(t * 1.8) * 0.045;
  const s = Math.min(w, h) / 720;

  ctx.save();
  ctx.translate(shipX, shipY);
  ctx.scale(s, s);
  ctx.rotate(rock);

  ctx.beginPath();
  ctx.moveTo(-110, -18);
  ctx.lineTo(125, -24);
  ctx.quadraticCurveTo(102, 26, 70, 32);
  ctx.lineTo(-82, 32);
  ctx.quadraticCurveTo(-105, 16, -110, -18);
  ctx.closePath();
  drawCelPath(ctx, '#6B3F23', 3);

  ctx.beginPath();
  ctx.roundRect(-6, -165, 12, 148, 3);
  drawCelPath(ctx, '#4B2C17', 2.5);

  ctx.beginPath();
  ctx.moveTo(-4, -148);
  ctx.quadraticCurveTo(68, -110, 56, -54);
  ctx.lineTo(-56, -54);
  ctx.quadraticCurveTo(-30, -106, -4, -148);
  ctx.closePath();
  drawCelPath(ctx, '#F8FAFC', 3);

  ctx.beginPath();
  ctx.moveTo(4, -165);
  ctx.quadraticCurveTo(32, -172 + Math.sin(t * 6) * 8, 52, -156 + Math.cos(t * 6) * 6);
  ctx.lineTo(4, -144);
  ctx.closePath();
  drawCelPath(ctx, '#18181B', 2);

  ctx.restore();
}

function drawTropicalIsland(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  horizonY: number,
) {
  const sea = ctx.createLinearGradient(0, horizonY, 0, h);
  sea.addColorStop(0, '#0284C7');
  sea.addColorStop(1, '#0F766E');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  ctx.beginPath();
  ctx.moveTo(w * 0.56, horizonY + 4);
  ctx.quadraticCurveTo(w * 0.72, horizonY - h * 0.19, w * 0.86, horizonY + 4);
  ctx.closePath();
  drawCelPath(ctx, '#1E5F5B', 2.5);

  const sandY = h * 0.74;
  ctx.beginPath();
  ctx.moveTo(0, sandY);
  ctx.quadraticCurveTo(w * 0.32, sandY - h * 0.04, w * 0.65, sandY + h * 0.05);
  ctx.lineTo(w, sandY + h * 0.14);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  drawCelPath(ctx, '#E9C48A', 3);

  const sway = Math.sin(t * 1.9) * 10;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.14, sandY + 20);
  ctx.quadraticCurveTo(w * 0.16, sandY - h * 0.22, w * 0.22 + sway * 0.4, sandY - h * 0.38);
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#78350F';
  ctx.lineCap = 'round';
  ctx.stroke();

  const topX = w * 0.22 + sway * 0.4;
  const topY = sandY - h * 0.38;
  for (let f = 0; f < 5; f++) {
    const a = -Math.PI + (f / 4) * Math.PI * 1.25;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(a) * 58,
      topY + Math.sin(a) * 32 - 20,
      topX + Math.cos(a) * 98 + sway * 0.4,
      topY + Math.sin(a) * 54 + 28,
    );
    ctx.quadraticCurveTo(topX + Math.cos(a) * 44, topY + Math.sin(a) * 20, topX, topY);
    drawCelPath(ctx, '#15803D', 2.2);
  }
  ctx.restore();
}

function drawBattlefieldArena(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  groundY: number,
  accent: string,
) {
  ctx.fillStyle = '#24132B';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w * 0.18, groundY - h * 0.18);
  ctx.lineTo(w * 0.38, groundY - h * 0.06);
  ctx.lineTo(w * 0.65, groundY - h * 0.22);
  ctx.lineTo(w * 0.88, groundY - h * 0.08);
  ctx.lineTo(w, groundY - h * 0.14);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#140B1A';
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, groundY + 18);
  ctx.lineTo(w * 0.44, groundY + 34);
  ctx.lineTo(w * 0.68, groundY + 20);
  ctx.stroke();

  const pulse = (t * 0.9) % 1;
  ctx.save();
  ctx.globalAlpha *= 1 - pulse;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, groundY - h * 0.14, 70 + pulse * 240, 26 + pulse * 85, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  for (let r = 0; r < 8; r++) {
    const rx = (w * (0.12 + r * 0.11) + Math.sin(t + r) * 14);
    const ry = groundY - 30 - ((t * 45 + r * 55) % (h * 0.38));
    ctx.beginPath();
    ctx.roundRect(rx, ry, 10 + (r % 3) * 5, 8 + (r % 2) * 4, 2);
    drawCelPath(ctx, '#3B234A', 2);
  }
}

function drawMysteryRuins(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  groundY: number,
  accent: string,
) {
  const pillars = [
    { x: 0.16, pw: 0.065, ph: 0.44 },
    { x: 0.34, pw: 0.055, ph: 0.34 },
    { x: 0.72, pw: 0.075, ph: 0.48 },
    { x: 0.86, pw: 0.05, ph: 0.3 },
  ];

  for (const p of pillars) {
    const px = w * p.x;
    const pw = w * p.pw;
    const ph = h * p.ph;
    ctx.beginPath();
    ctx.roundRect(px, groundY - ph, pw, ph + 10, 4);
    drawCelPath(ctx, '#1F1B3A', 2.5);

    const glow = 0.45 + 0.55 * Math.sin(t * 2.5 + p.x * 10);
    ctx.fillStyle = accent;
    ctx.globalAlpha *= glow;
    ctx.beginPath();
    ctx.arc(px + pw / 2, groundY - ph * 0.58, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = '#0D0B1C';
  ctx.fillRect(0, groundY, w, h - groundY);
}

function drawAerialSkyscape(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  const landGrad = ctx.createLinearGradient(0, h * 0.42, 0, h);
  landGrad.addColorStop(0, '#0284C7');
  landGrad.addColorStop(0.45, '#0F766E');
  landGrad.addColorStop(1, '#14532D');
  ctx.fillStyle = landGrad;
  ctx.fillRect(0, h * 0.42, w, h * 0.58);

  ctx.strokeStyle = '#7DD3FC';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h);
  ctx.bezierCurveTo(w * 0.4, h * 0.78, w * 0.68, h * 0.64, w * 0.78, h * 0.42);
  ctx.stroke();

  for (let i = 0; i < 6; i++) {
    const cx = ((w * (0.1 + i * 0.22) - t * (28 + i * 6) + w * 2) % (w + 300)) - 150;
    const cy = h * (0.48 + (i % 3) * 0.14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.16, h * 0.06, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 48, cy + 12, w * 0.1, h * 0.045, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52, cy + 10, w * 0.11, h * 0.048, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawAnimeStoryScene(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  w: number,
  h: number,
  localTime: number,
  palette: ScenePalette,
) {
  const t = scene.startTime + localTime;
  const enter = easeOutCubic(clamp01(localTime / 0.55));
  const env: SceneVisualType = scene.visualType || 'moonlit_ridge';
  const world: AnimeWorld = scene.animeWorld || 'general';
  const mood: SceneMood = scene.mood || 'melancholy';
  const angle: CameraAngle = scene.cameraAngle || 'wide';
  const weather: WeatherEffect =
    scene.weatherEffect ||
    (env === 'storm_tempest'
      ? 'lightning'
      : env === 'flashback_memory'
        ? 'sakura'
        : env === 'tokyo_night'
          ? 'rain'
          : env === 'mystery_ruins'
            ? 'fog'
            : 'embers');

  const isVertical = h > w;
  const unit = Math.min(w, h);
  const baseScale = (unit / 680) * (isVertical ? 1.06 : 1.02);

  const trackShift = angle === 'tracking' ? (localTime / Math.max(1, scene.duration) - 0.5) * 44 : 0;
  const slotShift = scene.index % 3 === 0 ? 0.34 : scene.index % 3 === 1 ? 0.64 : 0.48;
  const charX =
    (angle === 'over-shoulder'
      ? w * 0.24
      : angle === 'close-up' || angle === 'extreme-closeup'
        ? w * 0.46
        : w * slotShift) + trackShift;

  const horizonY =
    angle === 'low-hero'
      ? h * 0.78
      : angle === 'aerial'
        ? h * 0.44
        : h * 0.68;

  const charScale =
    angle === 'extreme-closeup'
      ? baseScale * 3.1 * (0.95 + enter * 0.05)
      : angle === 'close-up'
        ? baseScale * 2.25 * (0.94 + enter * 0.06)
        : angle === 'low-hero'
          ? baseScale * 1.32
          : angle === 'aerial'
            ? baseScale * 0.65
            : baseScale * 1.08;

  ctx.save();
  if (angle === 'dutch-action') {
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.06);
    ctx.scale(1.08, 1.08);
    ctx.translate(-w / 2, -h / 2);
  }

  const orbPos =
    env === 'aerial_skyscape'
      ? null
      : env === 'campfire_dawn'
        ? { x: w * 0.62, y: horizonY - h * 0.04, r: unit * 0.13 }
        : { x: w * (scene.index % 2 === 0 ? 0.74 : 0.24), y: h * 0.24, r: unit * 0.13 };

  drawSkyBase(ctx, w, h, t, env, mood, world, palette, orbPos);

  if (env === 'ocean_ship') {
    drawOceanAndShip(ctx, w, h, t, horizonY * 0.88, mood === 'tense' || weather === 'lightning');
    renderCharacterForScene(
      ctx,
      scene,
      w * 0.62 + Math.sin(t * 0.7) * 18,
      horizonY * 0.88 + (h - horizonY * 0.88) * 0.22 + Math.sin(t * 2.1) * 9,
      baseScale * 0.72,
      t,
      1,
      palette,
    );
  } else if (env === 'island_shore') {
    drawTropicalIsland(ctx, w, h, t, horizonY * 0.88);
    renderCharacterForScene(ctx, scene, charX, h * 0.78, charScale, t, scene.index % 2 === 0 ? 1 : -1, palette);
  } else if (env === 'tokyo_night') {
    drawTokyoNightscape(ctx, w, h, t, horizonY + h * 0.08);
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.11, charScale, t, 1, palette);
  } else if (env === 'walled_city') {
    drawWalledCityAOT(ctx, w, h, horizonY + h * 0.05, Boolean(scene.isTransformed));
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.14, charScale, t, 1, palette);
  } else if (env === 'aerial_skyscape') {
    drawAerialSkyscape(ctx, w, h, t);
  } else if (env === 'battlefield_clash' || env === 'storm_resolve') {
    drawBattlefieldArena(ctx, w, h, t, horizonY + h * 0.08, palette.accent);
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.11, charScale, t, 1, palette);
  } else if (env === 'mystery_ruins' || env === 'dark_abyss') {
    drawMysteryRuins(ctx, w, h, t, horizonY + h * 0.08, palette.accent);
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.1, charScale, t, 1, palette);
  } else if (env === 'anime_forest') {
    ctx.fillStyle = '#0C162B';
    for (let i = 0; i < 10; i++) {
      const tx = ((i * (w / 7) - t * 14 + w * 2) % (w + 160)) - 80;
      ctx.fillRect(tx, 0, 26 + (i % 3) * 12, horizonY + h * 0.12);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let b = 0; b < 3; b++) {
      const bx = w * (0.22 + b * 0.28);
      const beam = ctx.createLinearGradient(bx + 70, 0, bx - 90, h * 0.85);
      beam.addColorStop(0, 'rgba(147, 197, 253, 0.18)');
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 110, 0);
      ctx.lineTo(bx - 70, h * 0.88);
      ctx.lineTo(bx - 180, h * 0.88);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#070D19';
    ctx.fillRect(0, horizonY + h * 0.08, w, h);
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.11, charScale, t, 1, palette);
  } else if (env === 'character_closeup' || angle === 'extreme-closeup') {
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, unit * 0.18, w * 0.5, h * 0.5, unit * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5, 8, 18, 0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    renderCharacterForScene(
      ctx,
      scene,
      w * 0.46,
      angle === 'extreme-closeup' ? h * 1.24 : h * 1.06,
      charScale,
      t,
      1,
      palette,
    );
  } else {
    ctx.fillStyle = env === 'flashback_memory' ? '#4B3646' : '#121D38';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, horizonY);
    ctx.lineTo(w * 0.24, horizonY - h * 0.14);
    ctx.lineTo(w * 0.48, horizonY - h * 0.03);
    ctx.lineTo(w * 0.74, horizonY - h * 0.16);
    ctx.lineTo(w, horizonY - h * 0.02);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = env === 'flashback_memory' ? '#2A1D2B' : '#090D19';
    ctx.fillRect(0, horizonY + h * 0.07, w, h);
    renderCharacterForScene(ctx, scene, charX, horizonY + h * 0.1, charScale, t, 1, palette);
  }

  drawWeatherAndAtmosphere(ctx, w, h, t, weather, palette.accent);

  if (env === 'flashback_memory') {
    ctx.fillStyle = 'rgba(217, 159, 108, 0.16)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(18, 12, 20, 0.75)';
    ctx.fillRect(0, 0, w, h * 0.06);
    ctx.fillRect(0, h * 0.94, w, h * 0.06);
  } else if (angle === 'extreme-closeup') {
    ctx.fillStyle = 'rgba(5, 7, 14, 0.88)';
    ctx.fillRect(0, 0, w, h * 0.11);
    ctx.fillRect(0, h * 0.89, w, h * 0.11);
  }

  ctx.restore();
}
