import React, { useEffect, useRef, useState } from 'react';
import { Clapperboard, ImagePlus, Loader2, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { getStylePaletteFallback } from '../lib/canvasRenderer';
import { drawAnimatedSceneVisual } from '../lib/motionScenes';
import type { CustomMediaAsset, MotionPreset, VideoScene, VisualStyle } from '../types/video';

interface SceneStripProps {
  scenes: VideoScene[];
  visualStyle: VisualStyle;
  generatedStyle: VisualStyle;
  activeSceneId: string | null;
  onJumpToScene: (scene: VideoScene) => void;
  onUpdateSceneMotion: (sceneId: string, motion: MotionPreset) => void;
  onRevoiceScene: (sceneId: string, newNarration: string) => Promise<void>;
  onUploadSceneMedia: (sceneId: string, media: CustomMediaAsset | undefined) => void;
  onGenerateAIVisuals: () => void;
  onAnimateKeyScenes: () => void;
  onAnimateScene: (sceneId: string) => void;
  isGeneratingVisuals: boolean;
  isAnimatingVideos: boolean;
  animatingSceneId: string | null;
  visualGenerationStatus: string;
}

const MOTION_OPTIONS: Array<{ value: MotionPreset; label: string }> = [
  { value: 'zoom-in', label: 'Zoom In' },
  { value: 'zoom-out', label: 'Zoom Out' },
  { value: 'pan-left', label: 'Pan Left' },
  { value: 'pan-right', label: 'Pan Right' },
  { value: 'float', label: 'Gentle Float' },
];

const VISUAL_TYPE_LABELS: Record<string, string> = {
  island_shore: 'Island Shore',
  ocean_ship: 'Ocean Voyage',
  anime_forest: 'Anime Forest',
  moonlit_ridge: 'Moonlit Ridge',
  battlefield_clash: 'Battlefield',
  mystery_ruins: 'Mystery Ruins',
  flashback_memory: 'Flashback',
  storm_tempest: 'Storm Tempest',
  dark_abyss: 'Dark Abyss',
  aerial_skyscape: 'Aerial Sky',
  campfire_dawn: 'Dawn Horizon',
  character_closeup: 'Close-Up',
  mentor_spirit: 'Spirit Bond',
  storm_resolve: 'Storm Resolve',
  tokyo_night: 'Tokyo Night',
  walled_city: 'Walled City',
  brain_network: 'Neural Network',
  clock_timeline: 'Timeline',
  growth_chart: 'Growth Chart',
  earth_orbit: 'Orbit',
  character_action: 'Character',
  device_workflow: 'App Flow',
  city_architecture: 'Architecture',
  kinetic_stat: 'Key Stat',
  wave_flow: 'Wave Flow',
  rocket_breakthrough: 'Launch',
  balance_compare: 'Compare',
  focus_target: 'Focus Target',
};

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `00:${String(s).padStart(2, '0')}`;
}

const SceneThumbnailCanvas: React.FC<{
  scene: VideoScene;
  visualStyle: VisualStyle;
  generatedStyle: VisualStyle;
}> = ({ scene, visualStyle, generatedStyle }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const palette =
      visualStyle === generatedStyle ? scene.palette : getStylePaletteFallback(visualStyle);

    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, palette.bgFrom);
    grad.addColorStop(1, palette.bgTo);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    drawAnimatedSceneVisual(
      ctx,
      scene,
      w,
      h,
      Math.max(0.75, scene.duration * 0.45),
      visualStyle,
      palette,
    );
  }, [scene, visualStyle, generatedStyle]);

  return (
    <canvas
      ref={canvasRef}
      width={240}
      height={140}
      className="w-full h-full object-cover block"
    />
  );
};

export const SceneStrip: React.FC<SceneStripProps> = ({
  scenes,
  visualStyle,
  generatedStyle,
  activeSceneId,
  onJumpToScene,
  onUpdateSceneMotion,
  onRevoiceScene,
  onUploadSceneMedia,
  onGenerateAIVisuals,
  onAnimateKeyScenes,
  onAnimateScene,
  isGeneratingVisuals,
  isAnimatingVideos,
  animatingSceneId,
  visualGenerationStatus,
}) => {
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
  const [revoicingId, setRevoicingId] = useState<string | null>(null);

  const handleFileChange = (sceneId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    onUploadSceneMedia(sceneId, {
      type: isVideo ? 'video' : 'image',
      url,
      name: file.name,
    });
    e.target.value = '';
  };

  const handleRevoice = async (scene: VideoScene) => {
    const text = (draftTexts[scene.id] ?? scene.narration).trim();
    if (!text) return;
    setRevoicingId(scene.id);
    try {
      await onRevoiceScene(scene.id, text);
    } finally {
      setRevoicingId(null);
    }
  };

  return (
    <section id="storyboard-section" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold text-zinc-100">
          Scene Storyboard
        </h2>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {scenes.length} scenes
          </span>
          <button
            type="button"
            onClick={onGenerateAIVisuals}
            disabled={isGeneratingVisuals || isAnimatingVideos}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
          >
            {isGeneratingVisuals ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {isGeneratingVisuals ? 'Generating images…' : 'Generate AI images'}
          </button>
          <button
            type="button"
            onClick={onAnimateKeyScenes}
            disabled={isAnimatingVideos || isGeneratingVisuals || !scenes.some((scene) => scene.customMedia?.type === 'image')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
          >
            {isAnimatingVideos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
            {isAnimatingVideos ? 'Animating…' : 'Animate key scenes'}
          </button>
        </div>
      </div>
      {visualGenerationStatus && (
        <p className="text-xs text-amber-300/90" role="status">{visualGenerationStatus}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {scenes.map((scene) => {
          const isActive = activeSceneId === scene.id;
          const currentDraft = draftTexts[scene.id] ?? scene.narration;
          const isDirty = currentDraft.trim() !== scene.narration.trim();
          const isRevoicing = revoicingId === scene.id;
          const typeLabel = VISUAL_TYPE_LABELS[scene.visualType] ?? 'Motion';

          return (
            <div
              key={scene.id}
              className={`flex flex-col gap-3 p-4 rounded-xl border transition-colors bg-[#13151C] ${
                isActive ? 'border-amber-500/70' : 'border-zinc-800/80 hover:border-zinc-700'
              }`}
            >
              {/* Top Row: Index + Title + Time Range */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onJumpToScene(scene)}
                  className="text-left min-w-0 flex items-center gap-2 group"
                >
                  <span className="font-mono text-xs text-amber-400 tabular-nums shrink-0">
                    0{scene.index + 1}
                  </span>
                  <span className="text-sm font-semibold text-zinc-100 group-hover:text-amber-300 truncate transition-colors">
                    {scene.headline}
                  </span>
                </button>
                <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                  {typeLabel} · {formatSec(scene.startTime)}–{formatSec(scene.startTime + scene.duration)}
                </span>
              </div>

              {/* Thumbnail + Controls */}
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => onJumpToScene(scene)}
                  className="w-24 h-14 rounded-md overflow-hidden border border-zinc-800 shrink-0 relative group"
                >
                  {scene.customMedia ? (
                    scene.customMedia.type === 'video' ? (
                      <video
                        src={scene.customMedia.url}
                        muted
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={scene.customMedia.url}
                        alt={scene.headline}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )
                  ) : (
                    <SceneThumbnailCanvas
                      scene={scene}
                      visualStyle={visualStyle}
                      generatedStyle={generatedStyle}
                    />
                  )}
                </button>

                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <textarea
                    rows={2}
                    value={currentDraft}
                    onChange={(e) =>
                      setDraftTexts((prev) => ({ ...prev, [scene.id]: e.target.value }))
                    }
                    className="w-full bg-[#0B0C10] border border-zinc-800 focus:border-amber-500/70 focus:outline-none rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 leading-relaxed resize-none"
                  />

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <select
                        value={scene.motion}
                        onChange={(e) =>
                          onUpdateSceneMotion(scene.id, e.target.value as MotionPreset)
                        }
                        aria-label="Camera motion"
                        className="bg-[#0B0C10] border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-300 focus:outline-none focus:border-amber-500/70"
                      >
                        {MOTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-800 bg-[#0B0C10] hover:bg-zinc-800/80 text-zinc-300 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{scene.customMedia ? 'Swap Media' : 'Upload Media'}</span>
                        <input
                          type="file"
                          accept="image/*,video/*"
                          onChange={(e) => handleFileChange(scene.id, e)}
                          className="sr-only"
                        />
                      </label>

                      {scene.customMedia?.type === 'image' && (
                        <button
                          type="button"
                          onClick={() => onAnimateScene(scene.id)}
                          disabled={isAnimatingVideos || isGeneratingVisuals}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-sky-500/30 text-sky-300 hover:bg-sky-500/10 disabled:opacity-50"
                          title="Animate this scene with AI video generation"
                        >
                          {animatingSceneId === scene.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Clapperboard className="w-3 h-3" />}
                          Animate
                        </button>
                      )}

                      {scene.customMedia && (
                        <button
                          type="button"
                          onClick={() => onUploadSceneMedia(scene.id, undefined)}
                          title="Revert to generated artwork"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {isDirty && (
                      <button
                        type="button"
                        onClick={() => handleRevoice(scene)}
                        disabled={isRevoicing}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        {isRevoicing ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>Re-voice</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
