import React, { useRef, useState } from 'react';
import { Loader2, Play, Volume2 } from 'lucide-react';
import { VOICE_PROFILES } from '../lib/presets';
import type { VoiceId } from '../types/video';

interface VoiceSelectorProps {
  selectedVoice: VoiceId;
  onSelectVoice: (voiceId: VoiceId) => void;
  disabled?: boolean;
}

export const VoiceSelector: React.FC<VoiceSelectorProps> = ({
  selectedVoice,
  onSelectVoice,
  disabled,
}) => {
  const [loadingVoice, setLoadingVoice] = useState<VoiceId | null>(null);
  const [playingVoice, setPlayingVoice] = useState<VoiceId | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const sampleCacheRef = useRef<Map<VoiceId, string>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handlePreviewVoice = async (
    e: React.MouseEvent,
    profile: (typeof VOICE_PROFILES)[number],
  ) => {
    e.stopPropagation();
    setSampleError(null);

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (playingVoice === profile.id) {
      setPlayingVoice(null);
      return;
    }

    try {
      let base64 = sampleCacheRef.current.get(profile.id);
      if (!base64) {
        setLoadingVoice(profile.id);
        const res = await fetch('/api/voiceover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: profile.sampleLine,
            voiceName: profile.id,
            voiceStyle: profile.stylePrompt,
          }),
        });
        const data = (await res.json()) as { audioBase64?: string; error?: string };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not generate voice sample.');
        }
        base64 = data.audioBase64;
        sampleCacheRef.current.set(profile.id, base64);
      }

      const audio = new Audio(`data:audio/wav;base64,${base64}`);
      audioRef.current = audio;
      setLoadingVoice(null);
      setPlayingVoice(profile.id);
      audio.onended = () => setPlayingVoice(null);
      audio.onerror = () => setPlayingVoice(null);
      await audio.play();
    } catch (err) {
      setLoadingVoice(null);
      setPlayingVoice(null);
      setSampleError(err instanceof Error ? err.message : 'Preview failed.');
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-400">Narrator Voice</span>
        {sampleError && <span className="text-xs text-rose-400">{sampleError}</span>}
      </div>

      <div className="divide-y divide-zinc-800/80 border border-zinc-800/90 rounded-lg overflow-hidden bg-[#0F1117]">
        {VOICE_PROFILES.map((profile) => {
          const isSelected = selectedVoice === profile.id;
          const isLoading = loadingVoice === profile.id;
          const isPlaying = playingVoice === profile.id;

          return (
            <div
              key={profile.id}
              role="button"
              tabIndex={disabled ? -1 : 0}
              onClick={() => !disabled && onSelectVoice(profile.id)}
              onKeyDown={(e) => {
                if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectVoice(profile.id);
                }
              }}
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-amber-500/10 text-zinc-100'
                  : 'hover:bg-zinc-800/40 text-zinc-300'
              } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isSelected ? 'bg-amber-400' : 'bg-zinc-700'
                    }`}
                  />
                  <span className="font-semibold truncate">{profile.name}</span>
                  <span className="text-zinc-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-zinc-400 truncate">{profile.tone}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => handlePreviewVoice(e, profile)}
                disabled={disabled || isLoading}
                aria-label={`Preview ${profile.name} voice`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-zinc-700/80 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors whitespace-nowrap shrink-0"
              >
                {isLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                ) : isPlaying ? (
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>{isPlaying ? 'Playing' : 'Test'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
