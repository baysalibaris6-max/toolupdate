import type { AspectRatio, ScenePalette, VideoProject, VideoScene, VisualStyle } from '../types/video';
import { drawAnimatedSceneVisual } from './motionScenes';

export type LoadedMediaMap = Map<string, HTMLImageElement | HTMLVideoElement>;

export function getCanvasDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}

function safeHex(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean}`;
  }
  return fallback;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

export function getStylePaletteFallback(style: VisualStyle): ScenePalette {
  switch (style) {
    case 'ink2d':
      return { bgFrom: '#FAF7F0', bgTo: '#EDE6D6', accent: '#E11D48', text: '#18181B' };
    case 'vector2d':
      return { bgFrom: '#0F172A', bgTo: '#1E293B', accent: '#2DD4BF', text: '#F8FAFC' };
    case 'anime2d':
      return { bgFrom: '#070B19', bgTo: '#1B2D52', accent: '#38BDF8', text: '#F8FAFC' };
    case 'isometric3d':
      return { bgFrom: '#090D16', bgTo: '#111827', accent: '#38BDF8', text: '#F8FAFC' };
    case 'clay3d':
      return { bgFrom: '#1A1625', bgTo: '#261F38', accent: '#FB7185', text: '#FAF5FF' };
    case 'obsidian3d':
    default:
      return { bgFrom: '#05070C', bgTo: '#0F172A', accent: '#F59E0B', text: '#F4F4F5' };
  }
}

function resolveEffectivePalette(
  scenePalette: ScenePalette,
  activeStyle: VisualStyle,
  generatedStyle: VisualStyle,
): ScenePalette {
  if (activeStyle === generatedStyle) {
    const fb = getStylePaletteFallback(activeStyle);
    return {
      bgFrom: safeHex(scenePalette.bgFrom, fb.bgFrom),
      bgTo: safeHex(scenePalette.bgTo, fb.bgTo),
      accent: safeHex(scenePalette.accent, fb.accent),
      text: safeHex(scenePalette.text, fb.text),
    };
  }
  return getStylePaletteFallback(activeStyle);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function loadVideoElement(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.onloadeddata = () => resolve(vid);
    vid.onerror = () => reject(new Error('Failed to load video'));
    vid.src = src;
  });
}

export async function prepareSceneVisuals(
  scenes: VideoScene[],
  _aspectRatio: AspectRatio,
): Promise<LoadedMediaMap> {
  const map: LoadedMediaMap = new Map();

  await Promise.all(
    scenes.map(async (scene) => {
      if (!scene.customMedia) return;
      try {
        if (scene.customMedia.type === 'video') {
          const videoEl = await loadVideoElement(scene.customMedia.url);
          map.set(scene.id, videoEl);
        } else {
          const imgEl = await loadImageElement(scene.customMedia.url);
          map.set(scene.id, imgEl);
        }
      } catch {
        // Fallback to procedural animated scene if custom upload fails
      }
    }),
  );

  return map;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * Math.min(1, Math.max(0, t))) - 1) / 2;
}

function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  width: number,
  height: number,
  scale: number,
  offsetX: number,
  offsetY: number,
) {
  const mw = media instanceof HTMLVideoElement ? media.videoWidth || width : media.naturalWidth || width;
  const mh = media instanceof HTMLVideoElement ? media.videoHeight || height : media.naturalHeight || height;
  if (!mw || !mh) return;

  const baseRatio = Math.max(width / mw, height / mh);
  const drawW = mw * baseRatio * scale;
  const drawH = mh * baseRatio * scale;
  const dx = (width - drawW) / 2 + offsetX;
  const dy = (height - drawH) / 2 + offsetY;

  ctx.drawImage(media, dx, dy, drawW, drawH);
}

function drawStyleTexture(
  ctx: CanvasRenderingContext2D,
  style: VisualStyle,
  width: number,
  height: number,
  accent: string,
  timeSec: number,
) {
  ctx.save();
  if (style === 'ink2d') {
    ctx.fillStyle = 'rgba(24, 24, 27, 0.08)';
    const gap = 36;
    for (let x = gap; x < width; x += gap) {
      for (let y = gap; y < height; y += gap) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = 'rgba(24, 24, 27, 0.16)';
    ctx.lineWidth = 2;
    const inset = width > height ? 28 : 20;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  } else if (style === 'vector2d') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    const step = 44;
    for (let x = 22; x < width; x += step) {
      for (let y = 22; y < height; y += step) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    const inset = width > height ? 34 : 24;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  } else if (style === 'anime2d') {
    // Clean subtle Japanese anime cel vignette & borderless atmospheric frame
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.25,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(5, 8, 18, 0.35)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (style === 'isometric3d') {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = -height; x < width + height; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height * 0.6, height);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - height * 0.6, height);
      ctx.stroke();
    }
  } else if (style === 'clay3d') {
    const driftX = width * (0.45 + Math.sin(timeSec * 0.35) * 0.06);
    const driftY = height * (0.38 + Math.cos(timeSec * 0.28) * 0.05);
    const glow = ctx.createRadialGradient(driftX, driftY, 20, driftX, driftY, Math.max(width, height) * 0.58);
    glow.addColorStop(0, `${accent}26`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  } else {
    const driftX = width * (0.52 + Math.sin(timeSec * 0.4) * 0.07);
    const driftY = height * (0.36 + Math.cos(timeSec * 0.3) * 0.05);
    const glow = ctx.createRadialGradient(driftX, driftY, 10, driftX, driftY, Math.max(width, height) * 0.55);
    glow.addColorStop(0, `${accent}28`);
    glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.06)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

function drawStatBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  localTime: number,
  alpha: number,
  style: VisualStyle,
  accent: string,
  lightCanvas: boolean,
) {
  if (!text.trim()) return;
  const enter = easeOutCubic(Math.min(1, Math.max(0, (localTime - 0.12) / 0.4)));
  if (enter <= 0.01) return;

  const isVertical = height > width;
  const padX = isVertical ? 40 : width === height ? 48 : 60;
  const topY = isVertical ? 112 : 42;
  const slideY = (1 - enter) * 14;

  ctx.save();
  ctx.globalAlpha = alpha * enter;
  ctx.font = `700 ${isVertical ? 20 : 18}px "Outfit", sans-serif`;
  const textW = ctx.measureText(text).width;
  const boxW = textW + 28;
  const boxH = isVertical ? 38 : 36;
  const boxX = isVertical ? padX : width - padX - boxW;
  const boxY = topY + slideY;

  if (style === 'anime2d') {
    ctx.fillStyle = 'rgba(18, 14, 24, 0.85)';
    ctx.beginPath();
    ctx.roundRect(boxX + 3, boxY + 3, boxW, boxH, 10);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 10);
  ctx.fillStyle = lightCanvas ? '#18181B' : 'rgba(15, 23, 42, 0.72)';
  ctx.fill();

  ctx.strokeStyle = style === 'anime2d' ? '#120E18' : accent;
  ctx.lineWidth = style === 'anime2d' ? 2.5 : 1.5;
  ctx.stroke();

  ctx.fillStyle = lightCanvas ? '#FAF7F0' : accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, boxX + 14, boxY + boxH / 2 + 1);
  ctx.restore();
}

function drawSceneLayer(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  localTime: number,
  width: number,
  height: number,
  style: VisualStyle,
  generatedStyle: VisualStyle,
  mediaMap: LoadedMediaMap,
  alpha: number,
  transitionScale: number,
) {
  if (alpha <= 0.005) return;

  const palette = resolveEffectivePalette(scene.palette, style, generatedStyle);

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgFrom);
  grad.addColorStop(1, palette.bgTo);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Style texture layer
  drawStyleTexture(ctx, style, width, height, palette.accent, scene.startTime + localTime);

  // 3. Camera transform for Ken Burns + scene transition scale
  const progress = Math.min(1, Math.max(0, localTime / Math.max(0.1, scene.duration)));
  const eased = easeInOutSine(progress);

  let scale = transitionScale;
  let offsetX = 0;
  let offsetY = 0;

  switch (scene.motion) {
    case 'zoom-in':
      scale *= 1.0 + eased * 0.06;
      break;
    case 'zoom-out':
      scale *= 1.06 - eased * 0.06;
      break;
    case 'pan-left':
      scale *= 1.04;
      offsetX = (0.5 - eased) * (width * 0.03);
      break;
    case 'pan-right':
      scale *= 1.04;
      offsetX = (eased - 0.5) * (width * 0.03);
      break;
    case 'float':
      offsetY = Math.sin(progress * Math.PI * 2) * (height * 0.012);
      break;
  }

  const media = scene.customMedia ? mediaMap.get(scene.id) : undefined;
  if (media) {
    if (media instanceof HTMLVideoElement && media.readyState >= 2) {
      drawCoverImage(ctx, media, width, height, scale, offsetX, offsetY);
    } else if (media instanceof HTMLImageElement) {
      drawCoverImage(ctx, media, width, height, scale, offsetX, offsetY);
    }
  } else {
    ctx.save();
    ctx.translate(width / 2 + offsetX, height / 2 + offsetY);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);
    drawAnimatedSceneVisual(ctx, scene, width, height, localTime, style, palette);
    ctx.restore();
  }

  // 4. Clean chapter headline at top-left with animated accent bar
  const isVertical = height > width;
  const isSquare = height === width;
  const padX = isVertical ? 40 : isSquare ? 48 : 60;
  const padY = isVertical ? 64 : isSquare ? 52 : 52;
  const lightCanvas = !scene.customMedia && isLightHex(palette.bgFrom);
  const headerTextColor = lightCanvas ? '#141413' : '#F4F4F5';
  const indexColor = lightCanvas ? '#BE123C' : palette.accent;

  if (scene.customMedia) {
    const topScrim = ctx.createLinearGradient(0, 0, 0, 150);
    topScrim.addColorStop(0, 'rgba(0,0,0,0.65)');
    topScrim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, 150);
  }

  const entrance = easeOutCubic(Math.min(1, localTime / 0.42));
  const titleOffset = (1 - entrance) * 14;

  ctx.save();
  ctx.globalAlpha = alpha * entrance;
  ctx.font = `600 ${isVertical ? 18 : 16}px "JetBrains Mono", monospace`;
  ctx.fillStyle = indexColor;
  ctx.fillText(`0${scene.index + 1}`, padX, padY + titleOffset);

  ctx.font = `700 ${isVertical ? 30 : 28}px "Outfit", sans-serif`;
  ctx.fillStyle = headerTextColor;
  ctx.fillText(scene.headline, padX + 34, padY + titleOffset);

  // Subtle animated underline under chapter title
  ctx.fillStyle = indexColor;
  ctx.fillRect(padX, padY + 12 + titleOffset, 44 * entrance, 3);
  ctx.restore();

  // 5. Stat callout badge (except when kinetic_stat already showcases it at center)
  if (scene.statCallout && scene.visualType !== 'kinetic_stat') {
    drawStatBadge(ctx, scene.statCallout, width, height, localTime, alpha, style, palette.accent, lightCanvas);
  }

  ctx.restore();
}

function drawSyncedCaptions(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  localTime: number,
  width: number,
  height: number,
) {
  const words = scene.narration.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const isVertical = height > width;
  const spokenDuration = Math.max(0.3, scene.rawAudioDuration / (scene.playbackRate || 1));
  const speechElapsed = localTime - scene.speechOffset;
  const speechProgress = Math.min(1, Math.max(0, speechElapsed / spokenDuration));
  const activeWordIdx = Math.min(words.length - 1, Math.floor(speechProgress * words.length));

  const chunkSize = isVertical ? 5 : 7;
  const chunkIndex = Math.floor(activeWordIdx / chunkSize);
  const chunkStart = chunkIndex * chunkSize;
  const chunkWords = words.slice(chunkStart, chunkStart + chunkSize);

  const scrimH = isVertical ? 260 : 185;
  const scrim = ctx.createLinearGradient(0, height - scrimH, 0, height);
  scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  scrim.addColorStop(0.55, 'rgba(0, 0, 0, 0.64)');
  scrim.addColorStop(1, 'rgba(0, 0, 0, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, height - scrimH, width, scrimH);

  const fontSize = isVertical ? 34 : 32;
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';

  const keywordSet = new Set(
    scene.captionKeywords.map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '')),
  );

  const maxLineWidth = width * (isVertical ? 0.84 : 0.78);
  const lines: Array<Array<{ word: string; globalIdx: number }>> = [[]];

  for (let i = 0; i < chunkWords.length; i++) {
    const item = { word: chunkWords[i], globalIdx: chunkStart + i };
    const currentLine = lines[lines.length - 1];
    const testStr = [...currentLine.map((x) => x.word), item.word].join(' ');
    if (ctx.measureText(testStr).width > maxLineWidth && currentLine.length > 0 && lines.length < 2) {
      lines.push([item]);
    } else {
      currentLine.push(item);
    }
  }

  const lineHeight = fontSize * 1.38;
  const totalBlockHeight = lines.length * lineHeight;
  const bottomAnchor = height - (isVertical ? 115 : 68);
  const startY = bottomAnchor - totalBlockHeight / 2 + lineHeight / 2;

  for (let l = 0; l < lines.length; l++) {
    const line = lines[l];
    const fullLineText = line.map((x) => x.word).join(' ');
    const fullWidth = ctx.measureText(fullLineText).width;
    let cursorX = (width - fullWidth) / 2;
    const y = startY + l * lineHeight;

    for (let wIdx = 0; wIdx < line.length; wIdx++) {
      const { word, globalIdx } = line[wIdx];
      const wordWidth = ctx.measureText(word).width;
      const cleanWord = word.toLowerCase().replace(/[^a-z0-9]/g, '');
      const isCurrent = globalIdx === activeWordIdx && speechElapsed >= 0;
      const isPast = globalIdx < activeWordIdx;
      const isKeyword = keywordSet.has(cleanWord);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 2;

      if (isCurrent) {
        ctx.translate(cursorX + wordWidth / 2, y);
        ctx.scale(1.08, 1.08);
        ctx.fillStyle = '#F59E0B';
        ctx.fillText(word, -wordWidth / 2, 0);
      } else {
        if (isKeyword && isPast) {
          ctx.fillStyle = '#FDE68A';
        } else if (isPast) {
          ctx.fillStyle = '#FFFFFF';
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        }
        ctx.fillText(word, cursorX, y);
      }
      ctx.restore();

      cursorX += ctx.measureText(`${word} `).width;
    }
  }
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  project: VideoProject,
  mediaMap: LoadedMediaMap,
) {
  ctx.clearRect(0, 0, width, height);

  const scenes = project.scenes;
  if (scenes.length === 0) return;

  const clampedTime = Math.min(Math.max(0, timeSec), Math.max(0.01, project.totalDuration));

  let activeIdx = scenes.findIndex(
    (s) => clampedTime >= s.startTime && clampedTime < s.startTime + s.duration,
  );
  if (activeIdx === -1) {
    activeIdx = scenes.length - 1;
  }

  const activeScene = scenes[activeIdx];
  const localTime = Math.max(0, clampedTime - activeScene.startTime);

  const fadeDuration = activeScene.transition === 'flash-cut' ? 0.28 : 0.42;
  if (activeIdx > 0 && localTime < fadeDuration) {
    const prevScene = scenes[activeIdx - 1];
    const prevLocal = clampedTime - prevScene.startTime;
    const progress = easeInOutSine(localTime / fadeDuration);
    const trans = activeScene.transition || 'crossfade';

    if (trans === 'whip-pan') {
      ctx.save();
      ctx.translate(-progress * width * 0.35, 0);
      drawSceneLayer(ctx, prevScene, prevLocal, width, height, project.visualStyle, project.generatedStyle, mediaMap, 1 - progress, 1.02);
      ctx.restore();

      ctx.save();
      ctx.translate((1 - progress) * width * 0.35, 0);
      drawSceneLayer(ctx, activeScene, localTime, width, height, project.visualStyle, project.generatedStyle, mediaMap, progress, 1);
      ctx.restore();
    } else if (trans === 'zoom-punch') {
      drawSceneLayer(ctx, prevScene, prevLocal, width, height, project.visualStyle, project.generatedStyle, mediaMap, 1 - progress, 1 + progress * 0.14);
      drawSceneLayer(ctx, activeScene, localTime, width, height, project.visualStyle, project.generatedStyle, mediaMap, progress, 1.12 - progress * 0.12);
    } else if (trans === 'iris-wipe') {
      drawSceneLayer(ctx, prevScene, prevLocal, width, height, project.visualStyle, project.generatedStyle, mediaMap, 1, 1);
      ctx.save();
      ctx.beginPath();
      const maxR = Math.hypot(width, height) * 0.65;
      ctx.arc(width / 2, height / 2, maxR * progress, 0, Math.PI * 2);
      ctx.clip();
      drawSceneLayer(ctx, activeScene, localTime, width, height, project.visualStyle, project.generatedStyle, mediaMap, 1, 0.98 + progress * 0.02);
      ctx.restore();
    } else if (trans === 'flash-cut') {
      const showNew = progress >= 0.45;
      drawSceneLayer(
        ctx,
        showNew ? activeScene : prevScene,
        showNew ? localTime : prevLocal,
        width,
        height,
        project.visualStyle,
        project.generatedStyle,
        mediaMap,
        1,
        1,
      );
      const flashAlpha = Math.sin(progress * Math.PI) * 0.72;
      ctx.fillStyle = `rgba(255, 250, 240, ${flashAlpha})`;
      ctx.fillRect(0, 0, width, height);
    } else {
      drawSceneLayer(ctx, prevScene, prevLocal, width, height, project.visualStyle, project.generatedStyle, mediaMap, 1, 1 + progress * 0.04);
      drawSceneLayer(ctx, activeScene, localTime, width, height, project.visualStyle, project.generatedStyle, mediaMap, progress, 0.97 + progress * 0.03);
    }
  } else {
    drawSceneLayer(
      ctx,
      activeScene,
      localTime,
      width,
      height,
      project.visualStyle,
      project.generatedStyle,
      mediaMap,
      1,
      1,
    );
  }

  if (project.showCaptions) {
    drawSyncedCaptions(ctx, activeScene, localTime, width, height);
  }

  const globalProgress = Math.min(1, clampedTime / Math.max(0.1, project.totalDuration));
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, width, 3);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, width * globalProgress, 3);
}
