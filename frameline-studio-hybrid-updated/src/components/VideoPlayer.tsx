import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { VideoProject } from '../types/video';
import { renderSyncedAudioBuffer } from '../lib/audioSync';
import {
  getCanvasDimensions,
  type LoadedMediaMap,
  prepareSceneVisuals,
  renderVideoFrame,
} from '../lib/canvasRenderer';

interface VideoPlayerProps {
  project: VideoProject;
  activeSceneId: string | null;
  onTimeUpdate?: (timeSec: number, activeSceneId: string | null) => void;
  seekTrigger?: { timeSec: number; nonce: number } | null;
}

function formatTimecode(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  project,
  onTimeUpdate,
  seekTrigger,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaMapRef = useRef<LoadedMediaMap>(new Map());
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isPreparing, setIsPreparing] = useState(true);

  const isPlayingRef = useRef(false);
  const playStartPerfRef = useRef(0);
  const playOffsetRef = useRef(0);
  const rafRef = useRef<number>(0);

  const { width, height } = getCanvasDimensions(project.aspectRatio);

  const stopAudio = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
  }, []);

  const drawAtTime = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const latest = projectRef.current;
      const dims = getCanvasDimensions(latest.aspectRatio);
      renderVideoFrame(ctx, dims.width, dims.height, timeSec, latest, mediaMapRef.current);

      const currentScene =
        latest.scenes.find(
          (s) => timeSec >= s.startTime && timeSec < s.startTime + s.duration,
        ) ?? latest.scenes[latest.scenes.length - 1];
      onTimeUpdate?.(timeSec, currentScene?.id ?? null);
    },
    [onTimeUpdate],
  );

  // Re-mix audio & reload visuals only when scenes, aspectRatio, ambientScore, or duration change
  useEffect(() => {
    let cancelled = false;
    setIsPreparing(true);
    stopAudio();
    cancelAnimationFrame(rafRef.current);
    isPlayingRef.current = false;
    setIsPlaying(false);

    (async () => {
      try {
        const [visuals, mixedAudio] = await Promise.all([
          prepareSceneVisuals(project.scenes, project.aspectRatio),
          renderSyncedAudioBuffer(project.scenes, project.ambientScore, project.totalDuration),
        ]);
        if (cancelled) return;
        mediaMapRef.current = visuals;
        audioBufferRef.current = mixedAudio;
        setIsPreparing(false);
        setCurrentTime((prev) => {
          const clamped = Math.min(prev, Math.max(0, project.totalDuration - 0.05));
          playOffsetRef.current = clamped;
          drawAtTime(clamped);
          return clamped;
        });
      } catch (err) {
        console.error('Failed preparing preview:', err);
        if (!cancelled) setIsPreparing(false);
      }
    })();

    return () => {
      cancelled = true;
      stopAudio();
      cancelAnimationFrame(rafRef.current);
    };
  }, [
    project.id,
    project.aspectRatio,
    project.ambientScore,
    project.scenes,
    project.totalDuration,
    drawAtTime,
    stopAudio,
  ]);

  // Redraw immediately when captions or visualStyle toggle without interrupting audio
  useEffect(() => {
    if (!isPreparing && !isPlayingRef.current) {
      drawAtTime(playOffsetRef.current);
    }
  }, [project.visualStyle, project.showCaptions, isPreparing, drawAtTime]);

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = isMuted ? 0 : 1;
    }
  }, [isMuted]);

  const startPlaybackFrom = useCallback(
    async (offsetSec: number) => {
      if (isPreparing || !audioBufferRef.current) return;

      stopAudio();
      cancelAnimationFrame(rafRef.current);

      const latestDuration = projectRef.current.totalDuration;
      const startAt = offsetSec >= latestDuration - 0.05 ? 0 : Math.max(0, offsetSec);

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContext();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }

      const gain = audioCtxRef.current.createGain();
      gain.gain.value = isMuted ? 0 : 1;
      gain.connect(audioCtxRef.current.destination);
      gainNodeRef.current = gain;

      const src = audioCtxRef.current.createBufferSource();
      src.buffer = audioBufferRef.current;
      src.connect(gain);
      src.start(0, startAt);
      sourceNodeRef.current = src;

      mediaMapRef.current.forEach((media) => {
        if (media instanceof HTMLVideoElement) {
          media.play().catch(() => {});
        }
      });

      playStartPerfRef.current = performance.now();
      playOffsetRef.current = startAt;
      isPlayingRef.current = true;
      setIsPlaying(true);

      const tick = () => {
        if (!isPlayingRef.current) return;
        const totalDur = projectRef.current.totalDuration;
        const elapsed = (performance.now() - playStartPerfRef.current) / 1000;
        const t = playOffsetRef.current + elapsed;

        if (t >= totalDur) {
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopAudio();
          mediaMapRef.current.forEach((media) => {
            if (media instanceof HTMLVideoElement) media.pause();
          });
          playOffsetRef.current = totalDur;
          setCurrentTime(totalDur);
          drawAtTime(totalDur);
          return;
        }

        setCurrentTime(t);
        drawAtTime(t);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [drawAtTime, isMuted, isPreparing, stopAudio],
  );

  const pausePlayback = useCallback(() => {
    if (!isPlayingRef.current) return;
    const totalDur = projectRef.current.totalDuration;
    const elapsed = (performance.now() - playStartPerfRef.current) / 1000;
    const stoppedAt = Math.min(totalDur, playOffsetRef.current + elapsed);
    isPlayingRef.current = false;
    setIsPlaying(false);
    stopAudio();
    cancelAnimationFrame(rafRef.current);
    mediaMapRef.current.forEach((media) => {
      if (media instanceof HTMLVideoElement) media.pause();
    });
    playOffsetRef.current = stoppedAt;
    setCurrentTime(stoppedAt);
    drawAtTime(stoppedAt);
  }, [drawAtTime, stopAudio]);

  const togglePlay = () => {
    if (isPlaying) {
      pausePlayback();
    } else {
      startPlaybackFrom(currentTime);
    }
  };

  const handleSeek = (targetTime: number) => {
    const clamped = Math.min(Math.max(0, targetTime), project.totalDuration);
    playOffsetRef.current = clamped;
    setCurrentTime(clamped);
    drawAtTime(clamped);
    if (isPlayingRef.current) {
      startPlaybackFrom(clamped);
    }
  };

  useEffect(() => {
    if (!seekTrigger) return;
    handleSeek(seekTrigger.timeSec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekTrigger?.nonce]);

  const isVertical = project.aspectRatio === '9:16';
  const isSquare = project.aspectRatio === '1:1';

  return (
    <div className="flex flex-col gap-3">
      {/* Canvas Stage */}
      <div className="relative w-full bg-[#07080B] border border-zinc-800/90 rounded-xl overflow-hidden flex items-center justify-center p-4 sm:p-6">
        <div
          className={`relative w-full overflow-hidden shadow-2xl bg-black ${
            isVertical
              ? 'max-w-[310px] aspect-[9/16] rounded-[28px] border-[6px] border-zinc-800 ring-1 ring-zinc-700/70'
              : isSquare
                ? 'max-w-[480px] aspect-square rounded-lg'
                : 'max-w-[820px] aspect-video rounded-lg'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            onClick={togglePlay}
            className="w-full h-full object-contain cursor-pointer block"
          />

          {isPreparing && (
            <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
              <span className="text-sm text-zinc-200 font-medium">
                Syncing audio & frames...
              </span>
            </div>
          )}

          {!isPreparing && !isPlaying && currentTime === 0 && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Play video preview"
              className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors group"
            >
              <span className="w-16 h-16 rounded-full bg-amber-500 text-zinc-950 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                <Play className="w-7 h-7 fill-current ml-0.5" />
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Transport & Audio Sync Bar */}
      <div className="flex flex-col gap-2.5 bg-[#13151C] border border-zinc-800/80 rounded-xl px-4 py-3">
        <div className="relative flex items-center h-6">
          <div className="relative w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-none"
              style={{
                width: `${
                  project.totalDuration > 0
                    ? Math.min(100, (currentTime / project.totalDuration) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          {project.scenes.map((scene) => {
            if (scene.index === 0 || project.totalDuration <= 0) return null;
            const leftPct = (scene.startTime / project.totalDuration) * 100;
            return (
              <div
                key={scene.id}
                style={{ left: `${leftPct}%` }}
                className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3 bg-zinc-600/80 pointer-events-none"
              />
            );
          })}
          <input
            type="range"
            min={0}
            max={project.totalDuration || 60}
            step={0.05}
            value={currentTime}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              disabled={isPreparing}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSeek(0)}
              aria-label="Restart video"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300 transition-colors shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300 transition-colors shrink-0"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-zinc-500" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <span className="ml-2 font-mono text-sm tabular-nums text-zinc-200 whitespace-nowrap">
              {formatTimecode(currentTime)}{' '}
              <span className="text-zinc-500">/ {formatTimecode(project.totalDuration)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
            <span>Voice {project.rawSpeechDuration.toFixed(1)}s</span>
            <span aria-hidden="true">·</span>
            <span>
              {project.globalPlaybackRate > 1.01
                ? `Auto-synced ${project.globalPlaybackRate.toFixed(2)}× to fit 1m`
                : `Natural 1.00× pacing`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
