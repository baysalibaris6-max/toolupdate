import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// speechMetadata, speechConfig, and Live API require v1beta on SDK >= 3.0.0
const v1betaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function createWavFromPcm24k(pcmBuffer: Buffer): Buffer {
  const numChannels = 1;
  const sampleRate = 24000;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseCleanErrorMessage(rawMessage: string): string {
  try {
    const parsed = JSON.parse(rawMessage) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message.split('\n')[0];
    }
  } catch {
    // Not raw JSON
  }
  return rawMessage.split('\n')[0] || 'Unexpected error communicating with Gemini.';
}

function getApiErrorPayload(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (
    /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage) ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Rate limit reached briefly. Please wait a moment and try again.',
    };
  }
  if (/UNAVAILABLE|503/i.test(rawMessage)) {
    return {
      status: 503,
      message: 'AI service is temporarily busy. Please retry in a few seconds.',
    };
  }
  return {
    status: 500,
    message: parseCleanErrorMessage(rawMessage),
  };
}

function isNonRetryableAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /API_KEY_INVALID|PERMISSION_DENIED|INVALID_ARGUMENT/i.test(msg);
}

async function generateTextWithFallback(
  params: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'>,
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          model,
        });
      } catch (err) {
        lastError = err;
        if (isNonRetryableAuthError(err)) throw err;
        const msg = err instanceof Error ? err.message : String(err);
        // If high demand / unavailable / quota on first model, jump straight to fallback model
        if (/503|UNAVAILABLE|429|RESOURCE_EXHAUSTED/i.test(msg)) {
          break;
        }
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  throw lastError;
}

async function generateSpeechWithLiveFallback(
  text: string,
  voiceName: string,
  voiceStyle: string,
): Promise<{ audioBase64: string; mimeType: string }> {
  const pcmChunks: Buffer[] = [];
  let finished = false;
  let sessionError: Error | null = null;

  const session = await v1betaAi.live.connect({
    model: 'gemini-4-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
      systemInstruction: `You are a human voice actor narrating a story. Perform with genuine emotion, natural breathing, strategic pauses, and expressive emphasis—never robotic or flat. Performance direction: ${voiceStyle}. Read the user's exact text aloud verbatim from start to finish with zero extra commentary or greetings.`,
    },
    callbacks: {
      onmessage: (msg) => {
        for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
        }
        if (msg.serverContent?.turnComplete) {
          finished = true;
        }
      },
      onerror: (e) => {
        sessionError = e instanceof Error ? e : new Error(String(e));
        finished = true;
      },
      onclose: () => {
        finished = true;
      },
    },
  });

  try {
    session.sendClientContent({
      turns: [{ role: 'user', parts: [{ text: `Read verbatim:\n${text}` }] }],
      turnComplete: true,
    });

    const deadline = Date.now() + 22000;
    while (!finished && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 120));
    }

    if (sessionError && pcmChunks.length === 0) {
      throw sessionError;
    }

    const pcm = Buffer.concat(pcmChunks);
    if (pcm.length === 0) {
      throw new Error('Live voiceover returned empty audio.');
    }

    const wav = createWavFromPcm24k(pcm);
    return {
      audioBase64: wav.toString('base64'),
      mimeType: 'audio/wav',
    };
  } finally {
    try {
      session.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function generateVoiceoverResilient(
  text: string,
  voiceName: string,
  voiceStyle: string,
): Promise<{ audioBase64: string; mimeType: string }> {
  const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
  let lastError: unknown;

  for (const model of ttsModels) {
    try {
      const response = await v1betaAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: voiceStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          return {
            audioBase64: part.inlineData.data,
            mimeType: part.inlineData.mimeType || 'audio/wav',
          };
        }
      }
    } catch (err) {
      lastError = err;
      if (isNonRetryableAuthError(err)) throw err;
    }
  }

  // Fallback to native-audio Live model when dedicated TTS daily free-tier quota is reached
  try {
    return await generateSpeechWithLiveFallback(text, voiceName, voiceStyle);
  } catch (liveErr) {
    throw liveErr || lastError;
  }
}

const STYLE_GUIDANCE: Record<string, string> = {
  anime2d:
    '2D Cel Anime (Traditional Japanese Animation): deep midnight moonlit skies (#070B19 to #1B2D52), hand-drawn cel-shaded anime look, clean bold outlines, vibrant accents (#38BDF8 sky blue, #FDE68A moonlight, #FB7185), detailed anime forests, mountain cliffs, atmospheric lighting, expressive anime eyes. Strictly 2D traditional anime, zero 3D CGI.',
  ink2d:
    '2D Ink & Paper Illustration: warm ivory paper canvas (#FAF7F0 to #EDE6D6), expressive hand-inked charcoal line art (#18181B), plus warm vermilion (#E11D48) and ochre (#F59E0B) spot-color accents.',
  vector2d:
    '2D Flat Motion Design: sleek midnight slate backdrop (#0F172A to #1E293B), bold geometric flat-vector illustrations with clean layered silhouettes, vivid teal (#2DD4BF), coral (#FB7185), and amber (#FBBF24) color blocks.',
  isometric3d:
    '3D Isometric Diorama: deep slate studio backdrop (#090D16 to #111827), crisp 3D isometric blocks, platforms, and floating objects with distinct top/left/right lit polygon faces and cyan (#38BDF8) highlights.',
  clay3d:
    '3D Clay & Soft Render: warm studio backdrop (#1A1625 to #261F38), sculpted 3D rounded forms with soft specular highlights and coral (#FB7185) / amber (#FBBF24) clay tones.',
  obsidian3d:
    '3D Glass & Metal Render: sleek obsidian studio void (#05070C to #0F172A), sculptural 3D metallic forms and frosted glass panels with warm gold (#F59E0B) and cyan rim lighting.',
};

function getDefaultPalette(visualStyle: string): {
  bgFrom: string;
  bgTo: string;
  accent: string;
  text: string;
} {
  switch (visualStyle) {
    case 'anime2d':
      return { bgFrom: '#070B19', bgTo: '#1B2D52', accent: '#38BDF8', text: '#F8FAFC' };
    case 'ink2d':
      return { bgFrom: '#FAF7F0', bgTo: '#EDE6D6', accent: '#E11D48', text: '#18181B' };
    case 'vector2d':
      return { bgFrom: '#0F172A', bgTo: '#1E293B', accent: '#2DD4BF', text: '#F8FAFC' };
    case 'isometric3d':
      return { bgFrom: '#090D16', bgTo: '#111827', accent: '#38BDF8', text: '#F8FAFC' };
    case 'clay3d':
      return { bgFrom: '#1A1625', bgTo: '#261F38', accent: '#FB7185', text: '#FAF5FF' };
    case 'obsidian3d':
    default:
      return { bgFrom: '#05070C', bgTo: '#0F172A', accent: '#F59E0B', text: '#F4F4F5' };
  }
}

function normalizeHex(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned}`;
  }
  return fallback;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Generate a single scene illustration. The reference image is the shared character sheet,
  // so every scene can reuse the same visual identity without exposing the API key to the browser.
  app.post('/api/visuals/image', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(400).json({ error: 'Add GEMINI_API_KEY to the server environment before generating AI artwork.' });
      }
      const { prompt, aspectRatio = '9:16', referenceImageBase64, referenceMimeType = 'image/png' } = req.body as {
        prompt?: string;
        aspectRatio?: '9:16' | '16:9' | '1:1';
        referenceImageBase64?: string;
        referenceMimeType?: string;
      };
      if (!prompt?.trim()) return res.status(400).json({ error: 'A scene image prompt is required.' });
      if (prompt.length > 12000) return res.status(400).json({ error: 'The scene prompt is too long.' });
      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      if (referenceImageBase64) {
        const cleanBase64 = referenceImageBase64.replace(/^data:image\/[^;]+;base64,/, '');
        if (cleanBase64.length > 8_000_000) return res.status(413).json({ error: 'Character reference image is too large. Try a smaller reference image.' });
        parts.push({ inlineData: { mimeType: referenceMimeType, data: cleanBase64 } });
      }
      parts.push({ text: prompt.trim() });
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
        contents: [{ role: 'user', parts }],
        config: {
          responseModalities: [Modality.TEXT, Modality.IMAGE],
          imageConfig: { aspectRatio, imageSize: '1K' },
        },
      });
      const imagePart = response.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        throw new Error('The image model did not return an image. Try simplifying the scene prompt or check model availability.');
      }
      res.json({
        imageBase64: imagePart.inlineData.data,
        mimeType: imagePart.inlineData.mimeType || 'image/png',
        model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
      });
    } catch (err) {
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

  // Generate a short moving clip from a selected scene's generated still image.
  // Gemini Omni video generation is exposed through the v1beta Interactions REST API.
  app.post('/api/visuals/video', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(400).json({ error: 'Add GEMINI_API_KEY to the server environment before generating AI video.' });
      }
      const { prompt, imageBase64, mimeType = 'image/png', aspectRatio = '9:16', duration = '6s' } = req.body as {
        prompt?: string;
        imageBase64?: string;
        mimeType?: string;
        aspectRatio?: '9:16' | '16:9' | '1:1';
        duration?: '5s' | '6s' | '8s' | '10s';
      };
      if (!prompt?.trim() || !imageBase64) {
        return res.status(400).json({ error: 'A scene prompt and generated still image are required for animation.' });
      }
      if (aspectRatio === '1:1') {
        return res.status(400).json({ error: 'AI video generation currently supports 9:16 or 16:9. Change the project aspect ratio first.' });
      }
      const cleanBase64 = imageBase64.replace(/^data:image\/[^;]+;base64,/, '');
      const model = process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.2-flash';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8 * 60 * 1000);
      try {
        const apiResponse = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': process.env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            model,
            input: [
              { type: 'image', data: cleanBase64, mime_type: mimeType },
              { type: 'text', text: prompt.trim() },
            ],
            generation_config: { video_config: { task: 'image_to_video' } },
            response_format: {
              type: 'video',
              duration,
              resolution: '720p',
              aspect_ratio: aspectRatio,
              delivery: 'inline',
            },
          }),
          signal: controller.signal,
        });
        const payload = await apiResponse.json() as {
          error?: { message?: string };
          steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string }> }>;
          output?: Array<{ type?: string; data?: string; mime_type?: string }>;
        };
        if (!apiResponse.ok) {
          const detail = payload.error?.message || `Gemini video request failed (${apiResponse.status}).`;
          if (apiResponse.status === 402 || apiResponse.status === 403) {
            return res.status(apiResponse.status).json({ error: `${detail} Video generation may require an eligible paid Gemini API project and available credits.` });
          }
          return res.status(apiResponse.status).json({ error: detail });
        }
        const videoContent = [
          ...(payload.steps || []).filter((step) => step.type === 'model_output').flatMap((step) => step.content || []),
          ...(payload.output || []),
        ].find((item) => item.type === 'video' && item.data);
        if (!videoContent?.data) {
          throw new Error('Gemini accepted the request but did not return inline video data. Check whether this model supports inline video delivery for your account.');
        }
        res.json({ videoBase64: videoContent.data, mimeType: videoContent.mime_type || 'video/mp4', model });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return res.status(504).json({ error: 'AI video generation took too long. Try again or animate fewer scenes.' });
      }
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

  // 1. Draft a 1-minute anime documentary/lore script OR extract pure story elements to fit 1 minute
  app.post('/api/script/draft', async (req, res) => {
    try {
      const { topic, existingScript, mode } = req.body as {
        topic?: string;
        existingScript?: string;
        mode?: 'draft' | 'fit-60s';
      };

      const isFitMode = mode === 'fit-60s' && existingScript?.trim();
      const prompt = isFitMode
        ? `Extract ONLY the pure story and narrative elements from the text below. Strip out ALL non-story content such as camera cues, scene headings, stage directions, bracketed notes, art style guidelines, character descriptions, production notes, or filler.
Condense and rewrite ONLY those extracted story elements into a complete, vivid 1-minute spoken story (strictly 135 to 150 words) with a strong opening hook, clear progression, and engaging ending. Output ONLY the clean spoken narration prose (no labels, no markdown, no stage directions).\n\nInput text:\n${existingScript}`
        : `Write an engaging 1-minute (strictly 135 to 150 words) anime lore / documentary narration script for TikTok/YouTube Shorts about: "${topic?.trim() || 'The hidden tragedy behind Cubone and Marowak'}".
Structure it cleanly:
1. Strong 1-sentence curiosity hook in the opening 2 seconds.
2. Vivid storytelling across distinct locations, emotional turning points, battles, or transformations.
3. A punchy closing line that invites viewers to comment their favorite moment or follow for more anime lore.
Output ONLY the clean spoken narration words (no scene numbers, no speaker tags, no stage directions, no markdown).`;

      const response = await generateTextWithFallback({
        contents: prompt,
        config: {
          systemInstruction:
            'You are an expert anime lore documentary scriptwriter for 60-second vertical videos. Every script you output is strictly 135-150 words of gripping spoken narration.',
        },
      });

      const script = (response.text ?? '').trim();
      if (!script) {
        return res.status(502).json({ error: 'Model returned an empty script. Please try again.' });
      }

      res.json({ script });
    } catch (err) {
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

const VALID_VISUAL_TYPES = new Set([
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
  'brain_network',
  'clock_timeline',
  'growth_chart',
  'earth_orbit',
  'character_action',
  'device_workflow',
  'city_architecture',
  'kinetic_stat',
  'wave_flow',
  'rocket_breakthrough',
  'balance_compare',
  'focus_target',
]);

const VALID_WORLDS = new Set([
  'pokemon',
  'onepiece',
  'tokyoghoul',
  'naruto',
  'dbz',
  'aot',
  'shonen',
  'general',
]);
const VALID_SUBJECTS = new Set([
  'cubone',
  'marowak',
  'duo',
  'pirate',
  'ghoul',
  'shinobi',
  'saiyan',
  'scout',
  'fighter',
  'hero',
  'none',
]);
const VALID_ANGLES = new Set([
  'wide',
  'aerial',
  'low-hero',
  'close-up',
  'extreme-closeup',
  'over-shoulder',
  'tracking',
  'dutch-action',
]);
const VALID_MOODS = new Set(['melancholy', 'mysterious', 'tense', 'hopeful', 'epic', 'frightening']);
const VALID_WEATHER = new Set(['clear', 'wind', 'rain', 'embers', 'fog', 'lightning', 'sakura', 'smoke']);
const VALID_POSES = new Set([
  'standing',
  'walking',
  'running',
  'attacking',
  'gazing-up',
  'kneeling',
  'sailing',
  'facing-off',
]);
const VALID_TRANSITIONS = new Set(['crossfade', 'whip-pan', 'flash-cut', 'zoom-punch', 'iris-wipe']);
const VALID_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const VALID_VOICE_PERSONALITIES = new Set(['happy', 'dark', 'sad', 'action', 'mystery', 'epic']);
const VALID_VOICE_ENERGIES = new Set(['low', 'medium', 'high', 'intense']);

type VoicePersonalityType = 'happy' | 'dark' | 'sad' | 'action' | 'mystery' | 'epic';
type VoiceEnergyType = 'low' | 'medium' | 'high' | 'intense';

const EMOTION_TO_VOICE: Record<VoicePersonalityType, string> = {
  happy: 'Puck',
  dark: 'Charon',
  sad: 'Zephyr',
  action: 'Fenrir',
  mystery: 'Charon',
  epic: 'Fenrir',
};

const EMOTION_DELIVERY_RULES: Record<
  VoicePersonalityType,
  { style: string; defaultEnergy: VoiceEnergyType; defaultPace: number }
> = {
  happy: {
    style:
      'Energetic, enthusiastic, and warm voice with a brisk playful pace, bright expressive inflection, and positive engaging energy.',
    defaultEnergy: 'high',
    defaultPace: 1.07,
  },
  dark: {
    style:
      'Deep, mysterious, hushed voice with a slower deliberate pace, lower vocal energy, strategic suspenseful pauses, and an unsettling serious atmosphere.',
    defaultEnergy: 'low',
    defaultPace: 0.92,
  },
  sad: {
    style:
      'Soft, warm, heartfelt emotional voice with a gentle slower delivery, sincere vulnerability, and natural emotional pauses without sounding robotic.',
    defaultEnergy: 'low',
    defaultPace: 0.92,
  },
  action: {
    style:
      'Powerful, commanding, high-energy voice with crisp urgent pacing, strong emphasis on action words, and dramatic intensity on major reveals.',
    defaultEnergy: 'intense',
    defaultPace: 1.08,
  },
  mystery: {
    style:
      'Curious, intriguing storyteller voice with controlled measured pacing, suspenseful emphasis on clues, and gradually rising tension.',
    defaultEnergy: 'medium',
    defaultPace: 0.98,
  },
  epic: {
    style:
      'Confident, resonant, inspirational voice with motivational conviction, strong emotional emphasis, and a sweeping build toward an exciting climax.',
    defaultEnergy: 'high',
    defaultPace: 1.03,
  },
};

function inferVoiceEmotionFromText(text: string, mood?: string): VoicePersonalityType {
  const t = text.toLowerCase();
  if (/laugh|joke|funny|cheer|joy|happy|smile|celebrat|comedy|playful|adventure|friend/.test(t)) {
    return 'happy';
  }
  if (/horror|terrify|nightmare|blood|curse|monster|torture|ghoul|abyss|deadly|creep|haunt|scream/.test(t)) {
    return 'dark';
  }
  if (/cry|tear|grief|lonely|alone|loss|tragic|tragedy|goodbye|died|mourning|broken|pain|mother|sorrow|sad/.test(t)) {
    return 'sad';
  }
  if (/battle|fight|clash|attack|strike|explosion|sword|awaken|super saiyan|charge|shatter|war|defeat/.test(t)) {
    return 'action';
  }
  if (/secret|mystery|hidden|clue|ancient|truth|wonder|strange|disappear|never knew|why|what happens/.test(t)) {
    return 'mystery';
  }
  if (/legend|destiny|rise|overcome|victory|unstoppable|dawn|hope|dream|climax|never give up|become/.test(t)) {
    return 'epic';
  }
  switch (mood) {
    case 'frightening':
      return 'dark';
    case 'melancholy':
      return 'sad';
    case 'tense':
      return 'action';
    case 'mysterious':
      return 'mystery';
    case 'hopeful':
      return 'happy';
    case 'epic':
      return 'epic';
    default:
      return 'mystery';
  }
}

function buildSceneVoiceDirection(opts: {
  emotion: VoicePersonalityType;
  prevEmotion?: VoicePersonalityType;
  nextEmotion?: VoicePersonalityType;
  energy: VoiceEnergyType;
  pace: number;
  modelDirection?: string;
}): string {
  const base = EMOTION_DELIVERY_RULES[opts.emotion].style;
  let transitionNote = '';
  if (opts.prevEmotion && opts.prevEmotion !== opts.emotion) {
    transitionNote = `Smoothly transition vocal tone and energy from ${opts.prevEmotion} into ${opts.emotion}. `;
  } else if (opts.nextEmotion && opts.nextEmotion !== opts.emotion) {
    transitionNote = `Begin subtly shifting delivery toward ${opts.nextEmotion} by the end of the line. `;
  }
  const paceLabel =
    opts.pace <= 0.94 ? 'slower deliberate pacing' : opts.pace >= 1.05 ? 'brisk energetic pacing' : 'controlled natural pacing';
  const modelNote = opts.modelDirection?.trim() ? ` ${opts.modelDirection.trim()}` : '';
  return `Maintain the exact same narrator identity with natural human-like phrasing and no robotic exaggeration. ${transitionNote}${base} Use ${opts.energy} vocal energy and ${paceLabel}.${modelNote}`.trim();
}

async function analyzeStandaloneVoiceDirection(text: string): Promise<{
  voiceName: string;
  emotion: VoicePersonalityType;
  voiceStyle: string;
  summary: string;
}> {
  try {
    const res = await generateTextWithFallback({
      contents: `Analyze this narration text and determine the optimal single narrator voice and emotional arc.
Categories:
- "happy": energetic, enthusiastic, faster pace, playful delivery
- "dark": deep, mysterious, slower pace, lower vocal energy, suspenseful pauses
- "sad": soft, warm, emotional, slower gentle delivery, natural pauses
- "action": powerful, energetic, faster battle pacing, strong emphasis
- "mystery": curious, intriguing, controlled pacing, gradually building tension
- "epic": confident, powerful, motivational energy building to climax

Voice mapping:
- "Puck" (bright playful storyteller)
- "Charon" (deep mysterious authority)
- "Zephyr" (soft warm heartfelt tone)
- "Fenrir" (bold powerful action/epic)
- "Kore" (warm balanced documentary lore)

If the passage shifts emotions (e.g., happy -> tragic, mystery -> terrifying, emotional -> epic climax), explicitly describe that gradual vocal transition in "voiceStyle".

Text:
"""
${text.trim()}
"""`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            emotion: { type: Type.STRING },
            voiceName: { type: Type.STRING },
            voiceStyle: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ['emotion', 'voiceName', 'voiceStyle', 'summary'],
        },
      },
    });
    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      emotion?: string;
      voiceName?: string;
      voiceStyle?: string;
      summary?: string;
    };
    const emotion: VoicePersonalityType = VALID_VOICE_PERSONALITIES.has(parsed.emotion || '')
      ? (parsed.emotion as VoicePersonalityType)
      : inferVoiceEmotionFromText(text);
    const voiceName = VALID_VOICES.has(parsed.voiceName || '')
      ? parsed.voiceName!
      : EMOTION_TO_VOICE[emotion];
    const voiceStyle =
      parsed.voiceStyle?.trim() ||
      buildSceneVoiceDirection({
        emotion,
        energy: EMOTION_DELIVERY_RULES[emotion].defaultEnergy,
        pace: EMOTION_DELIVERY_RULES[emotion].defaultPace,
      });
    return {
      voiceName,
      emotion,
      voiceStyle,
      summary: parsed.summary?.trim() || `${emotion.toUpperCase()} · ${voiceName}`,
    };
  } catch {
    const emotion = inferVoiceEmotionFromText(text);
    const voiceName = EMOTION_TO_VOICE[emotion];
    return {
      voiceName,
      emotion,
      voiceStyle: buildSceneVoiceDirection({
        emotion,
        energy: EMOTION_DELIVERY_RULES[emotion].defaultEnergy,
        pace: EMOTION_DELIVERY_RULES[emotion].defaultPace,
      }),
      summary: `${emotion.toUpperCase()} · ${voiceName}`,
    };
  }
}

function pickNarrativeEnvFallback(
  narration: string,
  used: Set<string>,
  pool: string[],
  world: string,
): string {
  const text = narration.toLowerCase();
  const candidates: Array<[RegExp, string]> = [
    [/tokyo|city|street|alley|neon|cafe|anteiku|rooftop/, 'tokyo_night'],
    [/wall|titan|paradis|gate|colossal|fortress|castle/, 'walled_city'],
    [/island|beach|shore|sand|palm|cove/, 'island_shore'],
    [/ocean|sea|ship|boat|sail|wave|pirate|captain/, 'ocean_ship'],
    [/forest|tree|woods|pine|jungle|canopy/, 'anime_forest'],
    [/battle|fight|clash|sword|attack|strike|war|combat|transform|awaken|super saiyan/, 'battlefield_clash'],
    [/memory|remember|past|flashback|years ago|used to|childhood/, 'flashback_memory'],
    [/mystery|secret|ancient|ruins|hidden|whisper/, 'mystery_ruins'],
    [/dark|shadow|fear|fright|horror|nightmare|abyss|ghoul|blood/, 'dark_abyss'],
    [/storm|thunder|rain|lightning|tempest|wind/, 'storm_tempest'],
    [/sky|cloud|fly|above|high|bird|aerial|horizon/, 'aerial_skyscape'],
    [/dawn|sunrise|morning|hope|fire|warm/, 'campfire_dawn'],
    [/spirit|ghost|together|mentor|beside/, 'mentor_spirit'],
    [/eye|tear|face|gaze|close|heart/, 'character_closeup'],
    [/cliff|mountain|ridge|moon|peak/, 'moonlit_ridge'],
  ];

  for (const [regex, env] of candidates) {
    if (regex.test(text) && !used.has(env)) {
      return env;
    }
  }
  if (world === 'tokyoghoul' && !used.has('tokyo_night')) return 'tokyo_night';
  if (world === 'aot' && !used.has('walled_city')) return 'walled_city';
  const unused = pool.find((p) => !used.has(p));
  return unused || pool[used.size % pool.length];
}

  // 2. Fully Automatic AI Anime Director: break narration into distinct scenes with auto art style, cinematography, and transformations
  app.post('/api/storyboard', async (req, res) => {
    try {
      const {
        script,
        artDirection = '',
        visualStyle = 'anime2d',
        aspectRatio = '9:16',
      } = req.body as {
        script?: string;
        artDirection?: string;
        visualStyle?: string;
        aspectRatio?: '16:9' | '9:16' | '1:1';
      };

      if (!script || !script.trim()) {
        return res.status(400).json({ error: 'Please enter a script or topic before generating.' });
      }

      const inputWordCount = script.trim().split(/\s+/).filter(Boolean).length;
      const combinedContext = `${script} ${artDirection}`;
      const styleDesc = STYLE_GUIDANCE[visualStyle] || STYLE_GUIDANCE.anime2d;
      const defaultPal = getDefaultPalette(visualStyle);

      const detectedWorld = /tokyo ghoul|kaneki|ghoul|anteiku|kagune|kakugan|rize|touka/i.test(
        combinedContext,
      )
        ? 'tokyoghoul'
        : /naruto|sasuke|sakura|kakashi|itachi|uchiha|konoha|hokage|shinobi|rasengan|sharingan|akatsuki/i.test(
              combinedContext,
            )
          ? 'naruto'
          : /dragon ball|goku|vegeta|gohan|saiyan|super saiyan|kamehameha|frieza|piccolo|broly/i.test(
                combinedContext,
              )
            ? 'dbz'
            : /attack on titan|eren|mikasa|levi|armin|titan|survey corps|wall maria|paradis|odm/i.test(
                  combinedContext,
                )
              ? 'aot'
              : /one piece|luffy|zoro|nami|sanji|ace|shanks|grand line|straw hat|pirate/i.test(
                    combinedContext,
                  )
                ? 'onepiece'
                : /pokemon|pokémon|cubone|marowak|pikachu|charizard|lavender town|mewtwo/i.test(
                      combinedContext,
                    )
                  ? 'pokemon'
                  : /anime|shonen|ninja|samurai|katana|demon|spirit/i.test(combinedContext)
                    ? 'shonen'
                    : 'general';

      const isAnimeFocused =
        visualStyle === 'anime2d' ||
        detectedWorld !== 'general' ||
        /island|ocean|ship|forest|battle|flashback|mountain|moonlit|story|knight|hero|lore/i.test(
          combinedContext,
        );

      const response = await generateTextWithFallback({
        contents: `You are a fully automatic AI anime video director. Convert this input (${inputWordCount} words) into 6 to 7 distinct, dynamically directed scenes for a 60-second vertical anime lore video.

STORY EXTRACTION RULES:
1. Extract ONLY the spoken story / lore narration elements from the user's input. Exclude camera cues, stage directions, [SFX], brackets, scene headers, or production notes from "narration".
2. ${
          inputWordCount > 160
            ? `Condense ONLY the core story elements into a tight 60-second anime documentary narration totaling strictly 130 to 150 spoken words across 6 to 7 scenes (~18 to 24 words per scene).`
            : 'Preserve the spoken narration cleanly across 6 to 7 sequential scenes (~18 to 28 words per scene).'
        }

AUTOMATIC ANIME WORLD & CHARACTER DIRECTION:
- Detected anime world: "${detectedWorld}". Preserve that anime's recognizable character identity, clothing, colors, and aesthetic across the episode:
  * "pokemon" -> subjectType "cubone", "marowak", or "duo"
  * "onepiece" -> subjectType "pirate"
  * "tokyoghoul" -> subjectType "ghoul"
  * "naruto" -> subjectType "shinobi"
  * "dbz" -> subjectType "saiyan"
  * "aot" -> subjectType "scout"
  * "shonen" / "general" -> subjectType "fighter" or "hero" (or "none" for pure landscape/aerial shots)
- Set "isTransformed": true ONLY on scenes where a character powers up, transforms (e.g. Super Saiyan, white-haired masked Kaneki, nine-tails/chakra glow, gear/haki surge, evolved form, colossal titan reveal), or unleashes an awakened form!

ZERO-REPETITION BACKGROUND & CINEMATOGRAPHY RULES:
- Every single scene MUST use a DIFFERENT "visualType" environment matching what happens in that beat:
  * "tokyo_night": dark neon-lit city rooftops/streets at night
  * "walled_city": towering fortress walls & looming colossal threat
  * "island_shore": tropical island cove & palms
  * "ocean_ship": open ocean waves & sailing galleon
  * "anime_forest": deep forest woodland & volumetric light rays
  * "moonlit_ridge": rocky mountain ridge under moonlight
  * "battlefield_clash": cracked earth arena, shockwaves & debris
  * "mystery_ruins": foggy ancient monoliths & glowing runes
  * "flashback_memory": warm sepia/memory flashback with cherry blossoms
  * "storm_tempest": heavy rain & jagged lightning bolts
  * "dark_abyss": ominous nightmare shadow lighting
  * "aerial_skyscape": sweeping high-altitude cloud/river vista
  * "campfire_dawn": golden sunrise horizon & embers
  * "character_closeup": tight emotional anime eye/face shot
  * "mentor_spirit": emotional two-character guardian/rival confrontation
${
  !isAnimeFocused
    ? `- Or for non-story explainers: "brain_network", "clock_timeline", "growth_chart", "earth_orbit", "character_action", "device_workflow", "city_architecture", "kinetic_stat", "wave_flow", "rocket_breakthrough", "balance_compare", "focus_target".`
    : ''
}
- Alternate "cameraAngle" ("wide", "aerial", "low-hero", "close-up", "extreme-closeup", "over-shoulder", "tracking", "dutch-action") and "characterPose" ("standing", "walking", "running", "attacking", "gazing-up", "kneeling", "sailing", "facing-off") and "transition" ("crossfade", "whip-pan", "flash-cut", "zoom-punch", "iris-wipe") so consecutive scenes NEVER repeat!

AUTOMATIC VOICEOVER & EMOTIONAL ARC DIRECTION (CRITICAL):
- Keep ONE consistent "narratorVoice" identity across the entire video ("Puck", "Charon", "Kore", "Fenrir", or "Zephyr") matching the core "voicePersonality" ("happy", "dark", "sad", "action", "mystery", "epic"):
  * "happy" (funny/upbeat/joyful) -> "Puck": energetic, enthusiastic, faster pace (1.06-1.12), playful tone, positive energy.
  * "dark" (horror/terrifying/unsettling) -> "Charon": deep, mysterious, slower pace (0.88-0.94), lower vocal energy, strategic suspenseful pauses.
  * "sad" (tragic/emotional/heartbreaking) -> "Zephyr" or "Kore": soft, warm, gentle tone, slower delivery (0.89-0.95), natural emotional pauses without sounding robotic.
  * "action" (battle/fast combat/high-stakes) -> "Fenrir": powerful, high-energy, faster pacing (1.06-1.14), strong keyword emphasis, dramatic reveals.
  * "mystery" (lore/investigative/secret truth) -> "Charon" or "Kore": curious, controlled pacing (0.96-1.01), suspenseful emphasis, gradually rising tension.
  * "epic" (inspirational/climax/heroic triumph) -> "Fenrir" or "Kore": confident, powerful, motivational energy building toward an exciting climax.
- EMOTIONAL TRANSITIONS PER SCENE: Never deliver every scene with the same flat emotion! Analyze each scene separately ("voiceEmotion", "voiceEnergy": "low"|"medium"|"high"|"intense", "voicePace": 0.88-1.14, and "voiceDirection"). If the story shifts (e.g., happy -> tragic, mystery -> terrifying, sad -> epic climax), instruct "voiceDirection" to gradually shift vocal energy, pacing, and emotional warmth from the previous scene into the current scene while keeping the exact same narrator identity.

Visual Style Direction: ${styleDesc}
${artDirection.trim() ? `Additional Art Notes:\n${artDirection.trim()}` : ''}
Aspect Ratio: ${aspectRatio}

Script:
"""
${script.trim()}
"""`,
        config: {
          systemInstruction:
            'You are a master AI anime lore & voice director. You autonomously direct location, weather, lighting, character design, transformations, cinematography, transitions, narrator identity, and scene-by-scene emotional voice transitions directly from the script.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              narratorVoice: { type: Type.STRING },
              voicePersonality: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    narration: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    statCallout: { type: Type.STRING },
                    visualType: { type: Type.STRING },
                    animeWorld: { type: Type.STRING },
                    subjectType: { type: Type.STRING },
                    isTransformed: { type: Type.BOOLEAN },
                    cameraAngle: { type: Type.STRING },
                    mood: { type: Type.STRING },
                    voiceEmotion: { type: Type.STRING },
                    voiceEnergy: { type: Type.STRING },
                    voicePace: { type: Type.NUMBER },
                    voiceDirection: { type: Type.STRING },
                    weatherEffect: { type: Type.STRING },
                    characterPose: { type: Type.STRING },
                    transition: { type: Type.STRING },
                    captionKeywords: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    motion: { type: Type.STRING },
                    palette: {
                      type: Type.OBJECT,
                      properties: {
                        bgFrom: { type: Type.STRING },
                        bgTo: { type: Type.STRING },
                        accent: { type: Type.STRING },
                        text: { type: Type.STRING },
                      },
                      required: ['bgFrom', 'bgTo', 'accent', 'text'],
                    },
                  },
                  required: [
                    'narration',
                    'headline',
                    'statCallout',
                    'visualType',
                    'animeWorld',
                    'subjectType',
                    'isTransformed',
                    'cameraAngle',
                    'mood',
                    'voiceEmotion',
                    'voiceEnergy',
                    'voicePace',
                    'voiceDirection',
                    'weatherEffect',
                    'characterPose',
                    'transition',
                    'captionKeywords',
                    'motion',
                    'palette',
                  ],
                },
              },
            },
            required: ['title', 'narratorVoice', 'voicePersonality', 'scenes'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        title?: string;
        narratorVoice?: string;
        voicePersonality?: string;
        scenes?: Array<{
          narration: string;
          headline: string;
          statCallout?: string;
          visualType?: string;
          animeWorld?: string;
          subjectType?: string;
          isTransformed?: boolean;
          cameraAngle?: string;
          mood?: string;
          voiceEmotion?: string;
          voiceEnergy?: string;
          voicePace?: number;
          voiceDirection?: string;
          weatherEffect?: string;
          characterPose?: string;
          transition?: string;
          captionKeywords?: string[];
          motion?: string;
          palette?: { bgFrom?: string; bgTo?: string; accent?: string; text?: string };
        }>;
      };

      const narrativePool = [
        'tokyo_night',
        'walled_city',
        'ocean_ship',
        'island_shore',
        'anime_forest',
        'battlefield_clash',
        'mystery_ruins',
        'flashback_memory',
        'storm_tempest',
        'aerial_skyscape',
        'moonlit_ridge',
        'campfire_dawn',
        'dark_abyss',
        'character_closeup',
        'mentor_spirit',
      ];
      const angleCycle = [
        'wide',
        'close-up',
        'low-hero',
        'aerial',
        'extreme-closeup',
        'over-shoulder',
        'tracking',
        'dutch-action',
      ];
      const poseCycle = ['walking', 'gazing-up', 'running', 'attacking', 'kneeling', 'facing-off', 'sailing'];
      const motionCycle = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left', 'float'];
      const transitionCycle = ['crossfade', 'whip-pan', 'zoom-punch', 'iris-wipe', 'flash-cut'];

      const usedEnvs = new Set<string>();
      let prevAngle = '';
      let prevPose = '';
      let prevMotion = '';
      let prevTransition = '';

      const validMotions = new Set(motionCycle);
      const rawFiltered = (parsed.scenes ?? []).filter((s) => s.narration && s.narration.trim().length > 0);

      const resolvedEmotions: VoicePersonalityType[] = rawFiltered.map((s) =>
        VALID_VOICE_PERSONALITIES.has(s.voiceEmotion || '')
          ? (s.voiceEmotion as VoicePersonalityType)
          : inferVoiceEmotionFromText(s.narration, s.mood),
      );

      const overallPersonality: VoicePersonalityType = VALID_VOICE_PERSONALITIES.has(
        parsed.voicePersonality || '',
      )
        ? (parsed.voicePersonality as VoicePersonalityType)
        : resolvedEmotions[Math.floor(resolvedEmotions.length / 2)] ||
          inferVoiceEmotionFromText(script);

      const narratorVoice = VALID_VOICES.has(parsed.narratorVoice || '')
        ? parsed.narratorVoice!
        : EMOTION_TO_VOICE[overallPersonality];

      const safeScenes = rawFiltered.map((s, idx) => {
          const animeWorld = VALID_WORLDS.has(s.animeWorld || '')
            ? s.animeWorld!
            : detectedWorld;

          let visualType = VALID_VISUAL_TYPES.has(s.visualType || '') ? s.visualType! : '';
          if (!visualType || usedEnvs.has(visualType)) {
            visualType = isAnimeFocused
              ? pickNarrativeEnvFallback(s.narration, usedEnvs, narrativePool, animeWorld)
              : Array.from(VALID_VISUAL_TYPES).find((v) => !usedEnvs.has(v)) ||
                narrativePool[idx % narrativePool.length];
          }
          usedEnvs.add(visualType);

          let cameraAngle = VALID_ANGLES.has(s.cameraAngle || '')
            ? s.cameraAngle!
            : angleCycle[idx % angleCycle.length];
          if (cameraAngle === prevAngle) {
            cameraAngle = angleCycle.find((a) => a !== prevAngle) || 'wide';
          }
          prevAngle = cameraAngle;

          let characterPose = VALID_POSES.has(s.characterPose || '')
            ? s.characterPose!
            : poseCycle[idx % poseCycle.length];
          if (characterPose === prevPose) {
            characterPose = poseCycle.find((p) => p !== prevPose) || 'walking';
          }
          prevPose = characterPose;

          let motion = validMotions.has(s.motion || '')
            ? s.motion!
            : motionCycle[idx % motionCycle.length];
          if (motion === prevMotion) {
            motion = motionCycle.find((m) => m !== prevMotion) || 'zoom-in';
          }
          prevMotion = motion;

          let transition = VALID_TRANSITIONS.has(s.transition || '')
            ? s.transition!
            : transitionCycle[idx % transitionCycle.length];
          if (transition === prevTransition) {
            transition = transitionCycle.find((t) => t !== prevTransition) || 'crossfade';
          }
          prevTransition = transition;

          const defaultSubj =
            animeWorld === 'onepiece'
              ? 'pirate'
              : animeWorld === 'tokyoghoul'
                ? 'ghoul'
                : animeWorld === 'naruto'
                  ? 'shinobi'
                  : animeWorld === 'dbz'
                    ? 'saiyan'
                    : animeWorld === 'aot'
                      ? 'scout'
                      : animeWorld === 'pokemon'
                        ? 'cubone'
                        : animeWorld === 'shonen'
                          ? 'fighter'
                          : 'hero';

          const voiceEmotion = resolvedEmotions[idx];
          const prevEmotion = idx > 0 ? resolvedEmotions[idx - 1] : undefined;
          const nextEmotion = idx < resolvedEmotions.length - 1 ? resolvedEmotions[idx + 1] : undefined;
          const defaultsForEmotion = EMOTION_DELIVERY_RULES[voiceEmotion];
          const voiceEnergy: VoiceEnergyType = VALID_VOICE_ENERGIES.has(s.voiceEnergy || '')
            ? (s.voiceEnergy as VoiceEnergyType)
            : defaultsForEmotion.defaultEnergy;
          const rawPace = typeof s.voicePace === 'number' && !Number.isNaN(s.voicePace)
            ? s.voicePace
            : defaultsForEmotion.defaultPace;
          const voicePace = Math.min(1.14, Math.max(0.88, Number(rawPace.toFixed(2))));
          const voiceDirection = buildSceneVoiceDirection({
            emotion: voiceEmotion,
            prevEmotion,
            nextEmotion,
            energy: voiceEnergy,
            pace: voicePace,
            modelDirection: s.voiceDirection,
          });

          return {
            id: `scene-${Date.now()}-${idx}`,
            index: idx,
            narration: s.narration.trim(),
            headline: (s.headline || `Scene ${idx + 1}`).trim(),
            statCallout: (s.statCallout || '').trim().slice(0, 24),
            visualType,
            animeWorld,
            subjectType: VALID_SUBJECTS.has(s.subjectType || '') ? s.subjectType : defaultSubj,
            isTransformed: Boolean(s.isTransformed),
            cameraAngle,
            mood: VALID_MOODS.has(s.mood || '') ? s.mood : 'melancholy',
            voiceEmotion,
            voiceEnergy,
            voicePace,
            voiceDirection,
            weatherEffect: VALID_WEATHER.has(s.weatherEffect || '') ? s.weatherEffect : 'wind',
            characterPose,
            transition,
            captionKeywords: Array.isArray(s.captionKeywords) ? s.captionKeywords : [],
            motion,
            palette: {
              bgFrom: normalizeHex(s.palette?.bgFrom, defaultPal.bgFrom),
              bgTo: normalizeHex(s.palette?.bgTo, defaultPal.bgTo),
              accent: normalizeHex(s.palette?.accent, defaultPal.accent),
              text: normalizeHex(s.palette?.text, defaultPal.text),
            },
          };
        });

      if (safeScenes.length === 0) {
        return res.status(502).json({
          error: 'Could not split the script into scenes. Please refine your script and try again.',
        });
      }

      res.json({
        title: parsed.title?.trim() || 'Untitled 1-Minute Video',
        narratorVoice,
        voicePersonality: overallPersonality,
        scenes: safeScenes,
      });
    } catch (err) {
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

  // 2b. Re-style existing scenes into a new 2D/3D visual palette instantly
  app.post('/api/storyboard/restyle', async (req, res) => {
    try {
      const { scenes, visualStyle = 'isometric3d' } = req.body as {
        scenes?: Array<{ id: string; narration: string; headline: string }>;
        visualStyle?: string;
      };

      if (!scenes || scenes.length === 0) {
        return res.status(400).json({ error: 'No scenes provided to restyle.' });
      }

      const defaultPal = getDefaultPalette(visualStyle);
      const result = scenes.map((s) => ({
        id: s.id,
        palette: { ...defaultPal },
      }));

      res.json({ styledScenes: result });
    } catch (err) {
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Generate realistic AI voiceover WAV audio with automatic emotion detection & resilient fallback
  app.post('/api/voiceover', async (req, res) => {
    try {
      const {
        text,
        voiceName,
        voiceStyle,
        autoDetect = false,
      } = req.body as {
        text?: string;
        voiceName?: string;
        voiceStyle?: string;
        autoDetect?: boolean;
      };

      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Narration text is required for voiceover generation.' });
      }

      let selectedVoice = VALID_VOICES.has(voiceName || '') ? voiceName! : '';
      let resolvedStyle = voiceStyle?.trim() || '';
      let detectedEmotion: VoicePersonalityType = inferVoiceEmotionFromText(text);
      let detectedStyleSummary = '';

      if (autoDetect || !selectedVoice || voiceName === 'auto' || !resolvedStyle) {
        const analysis = await analyzeStandaloneVoiceDirection(text);
        if (autoDetect || !selectedVoice || voiceName === 'auto') {
          selectedVoice = analysis.voiceName;
        }
        if (autoDetect || !resolvedStyle) {
          resolvedStyle = analysis.voiceStyle;
        }
        detectedEmotion = analysis.emotion;
        detectedStyleSummary = analysis.summary;
      }

      const audio = await generateVoiceoverResilient(text.trim(), selectedVoice, resolvedStyle);
      res.json({
        ...audio,
        detectedVoice: selectedVoice,
        detectedEmotion,
        detectedStyleSummary: detectedStyleSummary || `${detectedEmotion.toUpperCase()} · ${selectedVoice}`,
      });
    } catch (err) {
      const { status, message } = getApiErrorPayload(err);
      res.status(status).json({ error: message });
    }
  });

  // Vite middleware in dev, static build serving in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FrameLine studio running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
