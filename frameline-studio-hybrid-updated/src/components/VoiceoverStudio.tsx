import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Download, Loader2, Mic, RefreshCw, Sparkles } from 'lucide-react';
import { VOICE_PROFILES } from '../lib/presets';
import type { VoiceId } from '../types/video';
import { VoiceSelector } from './VoiceSelector';

interface VoiceoverStudioProps {
  selectedVoice: VoiceId;
  onSelectVoice: (voiceId: VoiceId) => void;
  deliveryStyle: string;
  onChangeDeliveryStyle: (style: string) => void;
  mainScript: string;
  hasProject: boolean;
  projectVoiceId?: VoiceId;
  isGeneratingVideo: boolean;
  onApplyVoiceToVideo: () => Promise<void>;
  onSwitchToClipMaker: () => void;
}

export const VoiceoverStudio: React.FC<VoiceoverStudioProps> = ({
  selectedVoice,
  onSelectVoice,
  deliveryStyle,
  mainScript,
  hasProject,
  projectVoiceId,
  isGeneratingVideo,
  onApplyVoiceToVideo,
  onSwitchToClipMaker,
}) => {
  const [autoDetect, setAutoDetect] = useState(true);
  const [voiceText, setVoiceText] = useState(
    mainScript.split(/(?<=[.!?])\s+/).slice(0, 3).join(' ') || mainScript,
  );
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [detectedSummary, setDetectedSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const activeProfile =
    VOICE_PROFILES.find((v) => v.id === selectedVoice) ?? VOICE_PROFILES[0];

  const handleGenerateStandaloneVoice = async () => {
    if (!voiceText.trim()) {
      setErrorMsg('Enter some text to generate a voiceover.');
      return;
    }

    setErrorMsg(null);
    setIsGeneratingAudio(true);

    try {
      const res = await fetch('/api/voiceover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: voiceText.trim(),
          voiceName: autoDetect ? 'auto' : selectedVoice,
          voiceStyle: autoDetect
            ? undefined
            : `${activeProfile.stylePrompt}${deliveryStyle.trim() ? ` ${deliveryStyle.trim()}` : ''}`,
          autoDetect,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        detectedVoice?: VoiceId;
        detectedStyleSummary?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voiceover generation failed.');
      }

      if (data.detectedVoice && VOICE_PROFILES.some((v) => v.id === data.detectedVoice)) {
        onSelectVoice(data.detectedVoice);
      }
      setDetectedSummary(data.detectedStyleSummary || activeProfile.name);

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const nextUrl = URL.createObjectURL(blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate audio.');
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handleLoadMainScript = () => {
    setVoiceText(mainScript);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-lg font-semibold text-zinc-100">
          Voiceover Studio
        </h1>
        <p className="text-xs text-zinc-400">
          Automatically detects story emotion, pacing, and transitions—or test standalone voices.
        </p>
      </div>

      {/* Automatic Emotion & Voice Mode Toggle */}
      <button
        type="button"
        onClick={() => setAutoDetect((v) => !v)}
        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
          autoDetect
            ? 'border-amber-500/50 bg-amber-500/10 text-zinc-100'
            : 'border-zinc-800 bg-[#0B0C10] text-zinc-400 hover:text-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <Sparkles className={`w-3.5 h-3.5 ${autoDetect ? 'text-amber-400' : 'text-zinc-500'}`} />
          <span>Auto-Detect Voice & Emotion from Script</span>
        </div>
        <Check className={`w-3.5 h-3.5 ${autoDetect ? 'text-amber-400' : 'opacity-20'}`} />
      </button>

      {!autoDetect && (
        <VoiceSelector
          selectedVoice={selectedVoice}
          onSelectVoice={onSelectVoice}
          disabled={isGeneratingVideo || isGeneratingAudio}
        />
      )}

      <hr className="border-zinc-800/80" />

      {/* Standalone Voiceover Generator */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-400">Voiceover Script Line</span>
          <button
            type="button"
            onClick={handleLoadMainScript}
            className="text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            Load Full Script
          </button>
        </div>

        <textarea
          rows={5}
          value={voiceText}
          onChange={(e) => setVoiceText(e.target.value)}
          placeholder="Paste any passage—the narrator voice, speed, pauses, and emotional shifts are directed automatically..."
          className="w-full bg-[#0B0C10] border border-zinc-800 focus:border-amber-500/70 focus:outline-none rounded-xl p-3 text-sm text-zinc-100 leading-relaxed resize-y placeholder:text-zinc-600"
        />

        <button
          type="button"
          onClick={handleGenerateStandaloneVoice}
          disabled={isGeneratingAudio || !voiceText.trim()}
          className="w-full h-10 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
        >
          {isGeneratingAudio ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing Emotion & Recording...</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              <span>
                {autoDetect
                  ? 'Generate Emotion-Matched Voiceover'
                  : `Generate ${activeProfile.name} Voiceover`}
              </span>
            </>
          )}
        </button>

        {audioUrl && (
          <div className="flex flex-col gap-2 p-3 rounded-xl bg-[#0B0C10] border border-zinc-800">
            <audio src={audioUrl} controls className="w-full h-9" />
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="truncate">{detectedSummary || activeProfile.name} · WAV 24kHz</span>
              <a
                href={audioUrl}
                download={`voiceover-${activeProfile.id.toLowerCase()}.wav`}
                className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 font-medium shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download WAV</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sync Back to Clip Maker */}
      <div className="flex flex-col gap-2 pt-1 border-t border-zinc-800/80">
        {hasProject && (
          <button
            type="button"
            onClick={onApplyVoiceToVideo}
            disabled={isGeneratingVideo}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {isGeneratingVideo ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Syncing {activeProfile.name} to 1m Video...</span>
              </>
            ) : projectVoiceId === selectedVoice ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Re-sync Video with {activeProfile.name}</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Apply {activeProfile.name} to Current Video</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onSwitchToClipMaker}
          className="w-full py-2.5 rounded-lg border border-zinc-800 bg-[#0B0C10] hover:bg-zinc-800/70 text-xs font-medium text-zinc-300 transition-colors"
        >
          Back to Clip Maker
        </button>
      </div>
    </div>
  );
};
