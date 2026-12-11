import { VoiceWaveIcon } from '@/components/shared/VoiceWaveIcon';

export function VoiceInput() {
  return (
    <button
      type="button"
      aria-label="Use voice mode"
      className="voice-btn inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
    >
      <VoiceWaveIcon />
      <span>Voice</span>
    </button>
  );
}
