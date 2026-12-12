import type { CustomMediaAsset, StoryboardSceneInput, VideoScene } from '../types/video';

export const TARGET_MAX_SECONDS = 60.0;

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function decodeWavBase64(base64: string, audioCtx: BaseAudioContext): Promise<AudioBuffer> {
  const bytes = base64ToUint8Array(base64);
  const copy = bytes.slice().buffer;
  return audioCtx.decodeAudioData(copy);
}

/**
 * Finds exact speech start/end bounds inside a TTS WAV AudioBuffer so leading and
 * trailing dead air is stripped for seamless, natural scene-to-scene pacing.
 */
export function analyzeWavSpeechBounds(buffer: AudioBuffer): {
  trimStart: number;
  trimEnd: number;
  activeDuration: number;
} {
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  if (totalSamples === 0 || sampleRate === 0) {
    return { trimStart: 0, trimEnd: 0, activeDuration: 0 };
  }

  const data = buffer.getChannelData(0);
  const threshold = 0.008; // ~ -42 dBFS

  let firstActive = 0;
  while (firstActive < totalSamples && Math.abs(data[firstActive]) < threshold) {
    firstActive++;
  }

  let lastActive = totalSamples - 1;
  while (lastActive > firstActive && Math.abs(data[lastActive]) < threshold) {
    lastActive--;
  }

  // Fallback if entire buffer is quiet
  if (firstActive >= lastActive) {
    return {
      trimStart: 0,
      trimEnd: buffer.duration,
      activeDuration: buffer.duration,
    };
  }

  // Keep a tiny 20ms pre-roll and 50ms tail so consonants/breaths stay natural
  const padBefore = Math.floor(0.02 * sampleRate);
  const padAfter = Math.floor(0.05 * sampleRate);

  const startSample = Math.max(0, firstActive - padBefore);
  const endSample = Math.min(totalSamples, lastActive + padAfter);

  const trimStart = startSample / sampleRate;
  const trimEnd = endSample / sampleRate;
  const activeDuration = Math.max(0.25, trimEnd - trimStart);

  return { trimStart, trimEnd, activeDuration };
}

export interface SyncedSceneInput extends StoryboardSceneInput {
  audioBase64: string;
  rawAudioDuration: number;
  audioTrimStart?: number;
  audioTrimEnd?: number;
  customMedia?: CustomMediaAsset;
}

export interface AudioSyncResult {
  scenes: VideoScene[];
  totalDuration: number;
  rawSpeechDuration: number;
  globalPlaybackRate: number;
  wasAccelerated: boolean;
  trimmedOverflow: boolean;
}

/**
 * Automatically synchronizes scene voiceover clips to fit cleanly within the 1-minute (60.0s) video limit
 * with minimal, natural sentence-level pauses between scene transitions.
 */
export function syncScenesToOneMinute(rawScenes: SyncedSceneInput[]): AudioSyncResult {
  const count = rawScenes.length;
  if (count === 0) {
    return {
      scenes: [],
      totalDuration: 0,
      rawSpeechDuration: 0,
      globalPlaybackRate: 1,
      wasAccelerated: false,
      trimmedOverflow: false,
    };
  }

  const rawSpeechDuration = rawScenes.reduce((acc, s) => acc + Math.max(0.35, s.rawAudioDuration), 0);

  let playbackRate = 1.0;
  let wasAccelerated = false;
  let trimmedOverflow = false;

  const getSceneTailGap = (s: SyncedSceneInput, isLast: boolean) => {
    if (isLast) return 0.25;
    if (s.voiceEmotion === 'dark' || s.voiceEmotion === 'sad') return 0.20;
    if (s.voiceEmotion === 'mystery') return 0.15;
    return 0.10; // energetic flow for happy / action / epic
  };

  const totalNaturalGaps = rawScenes.reduce(
    (acc, s, idx) => acc + getSceneTailGap(s, idx === count - 1),
    0,
  );
  const tightGap = 0.08;

  if (rawSpeechDuration + totalNaturalGaps <= TARGET_MAX_SECONDS) {
    let cursor = 0;
    const synced: VideoScene[] = rawScenes.map((s, idx) => {
      const speechLen = Math.max(0.35, s.rawAudioDuration);
      const isLast = idx === count - 1;
      const speechOffset = idx === 0 ? 0.05 : 0.02;
      const tailGap = getSceneTailGap(s, isLast);
      const duration = speechLen + speechOffset + tailGap;

      const scene: VideoScene = {
        ...s,
        startTime: cursor,
        duration,
        playbackRate: 1.0,
        speechOffset,
      };
      cursor += duration;
      return scene;
    });

    const totalDuration = Math.min(TARGET_MAX_SECONDS, cursor);
    return {
      scenes: synced,
      totalDuration,
      rawSpeechDuration,
      globalPlaybackRate: 1.0,
      wasAccelerated: false,
      trimmedOverflow: false,
    };
  }

  // Raw speech exceeds 60s: smoothly time-compress speech to fit inside 60.0s with minimal pauses
  const targetSpeechWindow = TARGET_MAX_SECONDS - count * tightGap;
  const neededRate = rawSpeechDuration / Math.max(10, targetSpeechWindow);
  playbackRate = Math.min(1.45, Math.max(1.01, Number(neededRate.toFixed(3))));
  wasAccelerated = true;

  let cursor = 0;
  const synced: VideoScene[] = [];

  for (let i = 0; i < count; i++) {
    const s = rawScenes[i];
    if (cursor >= TARGET_MAX_SECONDS - 0.15) {
      trimmedOverflow = true;
      break;
    }

    const spokenDuration = Math.max(0.35, s.rawAudioDuration) / playbackRate;
    const remaining = TARGET_MAX_SECONDS - cursor;
    const speechOffset = 0.02;
    const idealSlot = spokenDuration + speechOffset + tightGap;

    let slotDuration = idealSlot;
    if (cursor + idealSlot > TARGET_MAX_SECONDS) {
      slotDuration = remaining;
      if (remaining < spokenDuration * 0.9) {
        trimmedOverflow = true;
      }
    }

    synced.push({
      ...s,
      startTime: cursor,
      duration: slotDuration,
      playbackRate,
      speechOffset: Math.min(speechOffset, slotDuration * 0.1),
    });

    cursor += slotDuration;
  }

  return {
    scenes: synced,
    totalDuration: Math.min(TARGET_MAX_SECONDS, cursor),
    rawSpeechDuration,
    globalPlaybackRate: playbackRate,
    wasAccelerated,
    trimmedOverflow,
  };
}

/**
 * Renders the complete mixed audio track (silence-trimmed Gemini voiceover + optional soft ambient pad)
 * into a single stereo AudioBuffer for seamless playback and MP4/WebM export.
 */
export async function renderSyncedAudioBuffer(
  scenes: VideoScene[],
  includeAmbientScore: boolean,
  totalDuration: number,
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const length = Math.max(1, Math.ceil(totalDuration * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;
  compressor.connect(offline.destination);

  for (const scene of scenes) {
    if (!scene.audioBase64) continue;
    const buf = await decodeWavBase64(scene.audioBase64, offline);
    const src = offline.createBufferSource();
    src.buffer = buf;
    const rate = scene.playbackRate || 1.0;
    src.playbackRate.value = rate;

    const trimStart = Math.max(0, Math.min(buf.duration - 0.05, scene.audioTrimStart ?? 0));
    const trimEnd = Math.min(buf.duration, scene.audioTrimEnd ?? buf.duration);
    const trimmedSourceLen = Math.max(0.05, trimEnd - trimStart);

    const playStart = scene.startTime + scene.speechOffset;
    const availableSlot = Math.max(0.05, (scene.duration - scene.speechOffset) * rate);
    const sourcePlayLen = Math.min(trimmedSourceLen, availableSlot);
    const wallPlayLen = sourcePlayLen / rate;

    const voiceGain = offline.createGain();
    voiceGain.gain.setValueAtTime(0.001, playStart);
    voiceGain.gain.linearRampToValueAtTime(1.0, playStart + 0.015);
    const actualEnd = Math.min(totalDuration, playStart + wallPlayLen);
    if (actualEnd > playStart + 0.05) {
      voiceGain.gain.setValueAtTime(1.0, Math.max(playStart + 0.015, actualEnd - 0.03));
      voiceGain.gain.linearRampToValueAtTime(0.001, actualEnd);
    }

    src.connect(voiceGain);
    voiceGain.connect(compressor);
    src.start(playStart, trimStart, sourcePlayLen);
  }

  if (includeAmbientScore && totalDuration > 1) {
    const scoreGain = offline.createGain();
    scoreGain.gain.setValueAtTime(0.0001, 0);
    scoreGain.gain.linearRampToValueAtTime(0.072, 1.0);
    scoreGain.gain.setValueAtTime(0.072, Math.max(1.0, totalDuration - 1.8));
    scoreGain.gain.linearRampToValueAtTime(0.0001, totalDuration);

    const filter = offline.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.7;

    scoreGain.connect(filter);
    filter.connect(compressor);

    const chordSets = {
      epicOrAction: [
        [110.0, 164.81, 220.0, 261.63], // Am cinematic drive
        [87.31, 130.81, 174.61, 220.0], // Fmaj7 brooding tension
        [98.0, 146.83, 196.0, 246.94],  // G dramatic lift
        [82.41, 123.47, 164.81, 246.94], // Em resolve
      ],
      darkOrMystery: [
        [98.0, 116.54, 146.83, 207.65], // Gm(b9) suspense
        [87.31, 103.83, 130.81, 196.0], // Fm9 dark mystery
        [82.41, 123.47, 155.56, 207.65], // Ebsus/dark tension
        [92.50, 138.59, 174.61, 220.0], // F#dim moody pull
      ],
      happyOrHopeful: [
        [130.81, 196.0, 246.94, 329.63], // Cmaj7
        [110.0, 164.81, 220.0, 293.66],  // Am9
        [87.31, 174.61, 220.0, 261.63],  // Fmaj7
        [98.0, 196.0, 246.94, 293.66],   // G6
      ],
      sad: [
        [130.81, 196.0, 233.08, 293.66], // Emotional Cm9
        [103.83, 155.56, 196.0, 246.94], // Abmaj7
        [155.56, 196.0, 233.08, 293.66], // Ebmaj7
        [116.54, 174.61, 220.0, 261.63], // Bbmaj9
      ],
    };

    const stepSec = 3.2;
    for (let t = 0; t < totalDuration; t += stepSec) {
      const activeScene =
        scenes.find((sc) => t >= sc.startTime && t < sc.startTime + sc.duration) || scenes[0];
      const emo = activeScene?.voiceEmotion;
      const mood = activeScene?.mood;
      const isEpicOrAction =
        emo === 'action' || emo === 'epic' || mood === 'epic' || mood === 'tense';
      const isDarkOrMystery =
        emo === 'dark' || emo === 'mystery' || mood === 'frightening' || mood === 'mysterious';
      const isHappy = emo === 'happy' || mood === 'hopeful';

      const activeSet = isEpicOrAction
        ? chordSets.epicOrAction
        : isDarkOrMystery
          ? chordSets.darkOrMystery
          : isHappy
            ? chordSets.happyOrHopeful
            : chordSets.sad;

      const chord = activeSet[Math.floor(t / stepSec) % activeSet.length];
      const segDur = Math.min(stepSec + 0.4, totalDuration - t);
      for (const freq of chord) {
        const oscWarm = offline.createOscillator();
        oscWarm.type = 'sine';
        oscWarm.frequency.value = freq;

        const oscPad = offline.createOscillator();
        oscPad.type = isEpicOrAction ? 'sawtooth' : 'triangle';
        oscPad.frequency.value = freq * 1.003;

        const env = offline.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(isEpicOrAction ? 0.14 : 0.19, t + 0.55);
        env.gain.setValueAtTime(
          isEpicOrAction ? 0.12 : 0.17,
          Math.max(t + 0.55, t + segDur - 0.8),
        );
        env.gain.linearRampToValueAtTime(0.001, t + segDur);

        oscWarm.connect(env);
        oscPad.connect(env);
        env.connect(scoreGain);

        oscWarm.start(t);
        oscWarm.stop(t + segDur);
        oscPad.start(t);
        oscPad.stop(t + segDur);
      }
    }

    // Subtle procedural SFX matched to scene transitions & events
    const noiseLen = Math.floor(sampleRate * 0.45);
    const noiseBuf = offline.createBuffer(1, noiseLen, sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }

    for (const scene of scenes) {
      const tCut = scene.startTime;
      if (scene.index > 0 && tCut + 0.35 < totalDuration) {
        // Soft cinematic transition whoosh
        const whoosh = offline.createBufferSource();
        whoosh.buffer = noiseBuf;
        const bp = offline.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(280, tCut);
        bp.frequency.exponentialRampToValueAtTime(950, tCut + 0.22);
        bp.Q.value = 1.6;
        const wGain = offline.createGain();
        wGain.gain.setValueAtTime(0.001, tCut);
        wGain.gain.linearRampToValueAtTime(0.065, tCut + 0.08);
        wGain.gain.exponentialRampToValueAtTime(0.001, tCut + 0.32);
        whoosh.connect(bp);
        bp.connect(wGain);
        wGain.connect(compressor);
        whoosh.start(tCut);
        whoosh.stop(tCut + 0.35);
      }

      // Event-driven story SFX (battle boom / thunder / flashback chime)
      if (
        (scene.visualType === 'battlefield_clash' ||
          scene.visualType === 'storm_tempest' ||
          scene.visualType === 'storm_resolve') &&
        tCut + 0.6 < totalDuration
      ) {
        const sub = offline.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(95, tCut);
        sub.frequency.exponentialRampToValueAtTime(34, tCut + 0.55);
        const sGain = offline.createGain();
        sGain.gain.setValueAtTime(0.001, tCut);
        sGain.gain.linearRampToValueAtTime(0.18, tCut + 0.03);
        sGain.gain.exponentialRampToValueAtTime(0.001, tCut + 0.6);
        sub.connect(sGain);
        sGain.connect(compressor);
        sub.start(tCut);
        sub.stop(tCut + 0.62);
      } else if (
        (scene.visualType === 'flashback_memory' || scene.visualType === 'mentor_spirit') &&
        tCut + 0.9 < totalDuration
      ) {
        const chime = offline.createOscillator();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(880, tCut + 0.05);
        const cGain = offline.createGain();
        cGain.gain.setValueAtTime(0.001, tCut + 0.05);
        cGain.gain.linearRampToValueAtTime(0.05, tCut + 0.12);
        cGain.gain.exponentialRampToValueAtTime(0.001, tCut + 0.9);
        chime.connect(cGain);
        cGain.connect(compressor);
        chime.start(tCut + 0.05);
        chime.stop(tCut + 0.92);
      }
    }
  }

  return offline.startRendering();
}
