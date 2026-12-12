export type AspectRatio = '16:9' | '9:16' | '1:1';

export type VisualStyle =
  | 'anime2d'
  | 'ink2d'
  | 'vector2d'
  | 'isometric3d'
  | 'clay3d'
  | 'obsidian3d';

export type VisualDimension = '2D' | '3D';

export type SceneVisualType =
  | 'island_shore'
  | 'ocean_ship'
  | 'anime_forest'
  | 'moonlit_ridge'
  | 'battlefield_clash'
  | 'mystery_ruins'
  | 'flashback_memory'
  | 'storm_tempest'
  | 'dark_abyss'
  | 'aerial_skyscape'
  | 'campfire_dawn'
  | 'character_closeup'
  | 'mentor_spirit'
  | 'storm_resolve'
  | 'tokyo_night'
  | 'walled_city'
  | 'brain_network'
  | 'clock_timeline'
  | 'growth_chart'
  | 'earth_orbit'
  | 'character_action'
  | 'device_workflow'
  | 'city_architecture'
  | 'kinetic_stat'
  | 'wave_flow'
  | 'rocket_breakthrough'
  | 'balance_compare'
  | 'focus_target';

export type AnimeWorld =
  | 'pokemon'
  | 'onepiece'
  | 'tokyoghoul'
  | 'naruto'
  | 'dbz'
  | 'aot'
  | 'shonen'
  | 'general';

export type SubjectType =
  | 'cubone'
  | 'marowak'
  | 'duo'
  | 'pirate'
  | 'ghoul'
  | 'shinobi'
  | 'saiyan'
  | 'scout'
  | 'fighter'
  | 'hero'
  | 'none';

export type CameraAngle =
  | 'wide'
  | 'aerial'
  | 'low-hero'
  | 'close-up'
  | 'extreme-closeup'
  | 'over-shoulder'
  | 'tracking'
  | 'dutch-action';

export type SceneMood = 'melancholy' | 'mysterious' | 'tense' | 'hopeful' | 'epic' | 'frightening';
export type VoicePersonality = 'happy' | 'dark' | 'sad' | 'action' | 'mystery' | 'epic';
export type VoiceEnergy = 'low' | 'medium' | 'high' | 'intense';
export type WeatherEffect = 'clear' | 'wind' | 'rain' | 'embers' | 'fog' | 'lightning' | 'sakura' | 'smoke';
export type CharacterPose =
  | 'standing'
  | 'walking'
  | 'running'
  | 'attacking'
  | 'gazing-up'
  | 'kneeling'
  | 'sailing'
  | 'facing-off';

export type TransitionType = 'crossfade' | 'whip-pan' | 'flash-cut' | 'zoom-punch' | 'iris-wipe';
export type MotionPreset = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'float';

export type VoiceId = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface VoiceProfile {
  id: VoiceId;
  name: string;
  tone: string;
  description: string;
  stylePrompt: string;
  sampleLine: string;
}

export interface ScenePalette {
  bgFrom: string;
  bgTo: string;
  accent: string;
  text: string;
}

export interface StoryboardSceneInput {
  id: string;
  index: number;
  narration: string;
  headline: string;
  statCallout?: string;
  visualType: SceneVisualType;
  animeWorld?: AnimeWorld;
  subjectType?: SubjectType;
  isTransformed?: boolean;
  cameraAngle?: CameraAngle;
  mood?: SceneMood;
  voiceEmotion?: VoicePersonality;
  voiceEnergy?: VoiceEnergy;
  voicePace?: number;
  voiceDirection?: string;
  weatherEffect?: WeatherEffect;
  characterPose?: CharacterPose;
  transition?: TransitionType;
  captionKeywords: string[];
  motion: MotionPreset;
  palette: ScenePalette;
  svgMarkup?: string;
}

export interface CustomMediaAsset {
  type: 'image' | 'video';
  url: string;
  name: string;
}

export interface VideoScene extends StoryboardSceneInput {
  audioBase64: string;
  rawAudioDuration: number; // active trimmed spoken duration in seconds
  audioTrimStart?: number; // leading silence trim offset in seconds
  audioTrimEnd?: number; // trailing silence trim offset in seconds
  startTime: number; // timeline start in seconds
  duration: number; // synced slot duration on 60s timeline
  playbackRate: number; // audio speed adjustment to fit 60s limit cleanly
  speechOffset: number; // micro-cushion before speech inside scene
  customMedia?: CustomMediaAsset;
}

export interface VideoProject {
  id: string;
  title: string;
  script: string;
  artDirection?: string;
  aspectRatio: AspectRatio;
  visualStyle: VisualStyle;
  generatedStyle: VisualStyle;
  voiceId: VoiceId;
  voicePersonality?: VoicePersonality;
  showCaptions: boolean;
  ambientScore: boolean;
  scenes: VideoScene[];
  totalDuration: number; // <= 60.0 seconds
  rawSpeechDuration: number;
  globalPlaybackRate: number;
  createdAt: number;
}
