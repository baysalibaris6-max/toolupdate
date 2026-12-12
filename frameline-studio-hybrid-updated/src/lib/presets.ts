import type { AspectRatio, VisualDimension, VisualStyle, VoiceProfile } from '../types/video';

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'Kore',
    name: 'Kore',
    tone: 'Warm Documentary',
    description: 'Clear, grounded female narrator with natural phrasing',
    stylePrompt: 'Warm, articulate, engaging documentary narrator with natural pacing and clear emphasis.',
    sampleLine: 'Every big shift starts with sixty seconds of clear storytelling.',
  },
  {
    id: 'Puck',
    name: 'Puck',
    tone: 'Bright Storyteller',
    description: 'Energetic, conversational male voice for explainers',
    stylePrompt: 'Bright, upbeat, conversational explainer voice with crisp diction and lively rhythm.',
    sampleLine: 'Here is why the smallest design details change everything you notice.',
  },
  {
    id: 'Charon',
    name: 'Charon',
    tone: 'Deep Authority',
    description: 'Steady, resonant baritone suited for essays and cinema',
    stylePrompt: 'Deep, calm, authoritative voiceover artist with measured cinematic cadence.',
    sampleLine: 'Beneath the surface of ordinary cities lies an unseen engineering marvel.',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    tone: 'Bold Presenter',
    description: 'Confident, punchy delivery built for launches and hooks',
    stylePrompt: 'Bold, confident, dynamic product presenter with crisp pacing and strong conviction.',
    sampleLine: 'Meet the faster way to turn your written ideas into finished motion.',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    tone: 'Calm Minimalist',
    description: 'Soft-spoken, thoughtful tone for calm educational pieces',
    stylePrompt: 'Soft-spoken, thoughtful, modern editorial narrator with gentle warmth.',
    sampleLine: 'Take a slow breath and watch how simple systems build lasting focus.',
  },
];

export const VISUAL_STYLES: Array<{
  id: VisualStyle;
  dimension: VisualDimension;
  label: string;
  summary: string;
  swatch: string;
}> = [
  {
    id: 'anime2d',
    dimension: '2D',
    label: '2D Cel Anime',
    summary: 'Hand-drawn cel anime, bold lines & moonlit skies',
    swatch: '#38BDF8',
  },
  {
    id: 'ink2d',
    dimension: '2D',
    label: '2D Ink & Paper',
    summary: 'Hand-inked line art on warm ivory paper',
    swatch: '#E11D48',
  },
  {
    id: 'vector2d',
    dimension: '2D',
    label: '2D Flat Motion',
    summary: 'Crisp studio vector shapes & clean geometry',
    swatch: '#2DD4BF',
  },
  {
    id: 'isometric3d',
    dimension: '3D',
    label: '3D Isometric',
    summary: 'Lit architectural dioramas with cast shadows',
    swatch: '#818CF8',
  },
  {
    id: 'clay3d',
    dimension: '3D',
    label: '3D Clay & Soft',
    summary: 'Sculpted tactile forms & studio rim light',
    swatch: '#FB7185',
  },
  {
    id: 'obsidian3d',
    dimension: '3D',
    label: '3D Glass & Metal',
    summary: 'Sleek metallic renders & frosted glass depth',
    swatch: '#F59E0B',
  },
];

export const ASPECT_RATIOS: Array<{
  id: AspectRatio;
  label: string;
  shortLabel: string;
  dimensions: string;
}> = [
  { id: '16:9', label: 'Widescreen (16:9)', shortLabel: '16:9 Wide', dimensions: '1280 × 720' },
  { id: '9:16', label: 'Phone Vertical (9:16)', shortLabel: '9:16 Phone', dimensions: '720 × 1280' },
  { id: '1:1', label: 'Social Square (1:1)', shortLabel: '1:1 Square', dimensions: '1080 × 1080' },
];

export const DEFAULT_ANIME_ART_DIRECTION =
  'Traditional 2D Japanese anime episode style with clean bold outlines, cel shading, expressive anime eyes, detailed moonlit forests and mountain skies. Keep character designs consistent across every scene (e.g. Cubone with its skull helmet and bone club, Marowak as its tall guardian). Strictly 2D hand-drawn anime—no 3D CGI or photorealism.';

export const SAMPLE_SCRIPTS: Array<{
  id: string;
  label: string;
  artDirection?: string;
  script: string;
}> = [
  {
    id: 'moonlit-episode',
    label: 'Anime Episode',
    artDirection: DEFAULT_ANIME_ART_DIRECTION,
    script: `High above the sleeping valley, a pale full moon illuminates a rocky ridge where a lonely Cubone stands in silence. It tightens its grip on a worn bone club, staring up at the silver sky through the shadow of its skull helmet. Every quiet wind through the ancient pine forest carries memories of the Marowak that once walked beside it. Through misty mountain trails and shafts of cold moonlight, Cubone steps forward alone, refusing to let the darkness win. When thunder rumbles across the distant peaks, the small creature raises its club with steady resolve. In the glow of floating forest embers, the silhouette of Marowak appears beside it one last time, guiding its strength. By dawn, the tears fade, leaving a brave heart ready to face the world ahead.`,
  },
  {
    id: 'sleep-memory',
    label: 'Science Explainer',
    script: `Have you ever woken up and suddenly remembered a detail you swore you forgot yesterday? That is not luck. While you sleep, your brain runs a silent overnight maintenance cycle. During deep slow-wave sleep, neurons replay the experiences of your day up to twenty times faster than real time. Fragile short-term memories stored in the hippocampus are carefully transferred to the neocortex for permanent safekeeping. Meanwhile, a gentle wave of cerebrospinal fluid flushes away metabolic waste that builds up while you are awake. Cut sleep short by just two hours, and memory consolidation drops by nearly forty percent. Protecting your final ninety minutes of rest is one of the fastest ways to sharpen focus, retain new skills, and wake up with clearer judgment.`,
  },
  {
    id: 'compound-habits',
    label: 'Short Essay',
    script: `When you plant a bamboo seed, almost nothing happens above the soil for the first four years. You water it every week, watch the seasons turn, and see bare earth. Yet underground, an intricate root system is quietly spreading wide enough to anchor what comes next. In year five, the shoot breaks the surface and grows nearly ninety feet in just six weeks. Real creative momentum works the exact same way. Most people quit in year two because they measure progress only by what others can applaud today. Every draft you write, every rough prototype you ship, and every quiet hour of practice is building roots nobody else can see yet. Stay patient with the invisible work. When your breakthrough finally surfaces, it will look sudden to everyone except you.`,
  },
];
