import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SpeechRecognitionResultAlternative = {
  transcript: string;
  confidence: number;
};

type SpeechRecognitionResultItem = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultAlternative;
};

type SpeechRecognitionResultList = {
  length: number;
  [index: number]: SpeechRecognitionResultItem;
};

type SpeechRecognitionEvent = {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

type SpeechRecognitionErrorEvent = {
  error: string;
};

type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type ListenOptions = {
  language?: string;
  interimResults?: boolean;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onError?: (message: string) => void;
};

type SpeakOptions = {
  rate?: number;
  pitch?: number;
  volume?: number;
  language?: string;
  interrupt?: boolean;
  onEnd?: () => void;
  onError?: () => void;
};

const EMOJI_REGEX = /[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu;
const EMOJI_JOINERS_REGEX = /[\u200D\uFE0F]/g;

const preferredVoiceKeywords = [
  'Google',
  'Microsoft',
  'Apple',
  'Samantha',
  'Daniel',
  'Alex',
  'Victoria',
  'Jenny',
  'Aria',
  'Natural',
  'Premium',
  'Neural',
  'Online',
  'Enhanced',
];

const DEFAULT_SPEECH_RATE = 0.97;
const DEFAULT_SPEECH_PITCH = 1.03;
const DEFAULT_SPEECH_VOLUME = 1;

const compactText = (value: string) => value.replace(/\s+/g, ' ').trim();

const stripEmojis = (value: string) => compactText(value.replace(EMOJI_REGEX, '').replace(EMOJI_JOINERS_REGEX, ''));

export function useVoice() {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const supportsRecognition = useMemo(() => {
    if (typeof window === 'undefined') {
      return false;
    }

    return Boolean((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition)
      || Boolean((window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);
  }, []);

  const supportsSpeech = useMemo(() => {
    if (typeof window === 'undefined') {
      return false;
    }

    return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }, []);

  useEffect(() => {
    if (!supportsSpeech || typeof window === 'undefined') {
      return;
    }

    const synth = window.speechSynthesis;
    const updateVoices = () => {
      voicesRef.current = synth.getVoices();
    };

    updateVoices();

    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', updateVoices);
      return () => synth.removeEventListener('voiceschanged', updateVoices);
    }

    synth.onvoiceschanged = updateVoices;
    return () => {
      if (synth.onvoiceschanged === updateVoices) {
        synth.onvoiceschanged = null;
      }
    };
  }, [supportsSpeech]);

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      return;
    }

    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    recognition.stop();
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  const startListening = useCallback((options: ListenOptions = {}) => {
    if (!supportsRecognition || typeof window === 'undefined' || isListening) {
      return false;
    }

    const RecognitionClass = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (!RecognitionClass) {
      options.onError?.('Speech recognition is not supported in this browser.');
      return false;
    }

    const recognition = new RecognitionClass();
    recognitionRef.current = recognition;
    recognition.lang = options.language || (typeof navigator !== 'undefined' ? navigator.language : 'en-US');
    recognition.interimResults = options.interimResults ?? true;
    recognition.continuous = false;

    let finalTranscript = '';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interimTranscript = '';

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const phrase = result[0]?.transcript || '';
        if (result.isFinal) {
          finalTranscript += `${phrase} `;
        } else {
          interimTranscript += `${phrase} `;
        }
      }

      const interim = compactText(`${finalTranscript} ${interimTranscript}`);
      if (interim) {
        options.onInterim?.(interim);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      options.onError?.(event.error || 'Speech recognition failed.');
      stopListening();
    };

    recognition.onend = () => {
      const finalText = compactText(finalTranscript);
      if (finalText) {
        options.onFinal?.(finalText);
      }
      stopListening();
    };

    try {
      recognition.start();
      setIsListening(true);
      return true;
    } catch (error) {
      options.onError?.(error instanceof Error ? error.message : 'Speech recognition could not start.');
      stopListening();
      return false;
    }
  }, [isListening, stopListening, supportsRecognition]);

  const pickVoice = useCallback((language: string) => {
    if (!supportsSpeech || typeof window === 'undefined') {
      return null;
    }

    const voices = voicesRef.current.length > 0
      ? voicesRef.current
      : window.speechSynthesis.getVoices();

    if (!voices.length) {
      return null;
    }

    const normalizedLang = language.toLowerCase();
    const preferred = voices.filter((voice) => voice.lang.toLowerCase().startsWith(normalizedLang.split('-')[0]));
    const candidates = preferred.length ? preferred : voices;
    const highQuality = candidates.filter((voice) => !voice.localService);
    const voicePool = highQuality.length ? highQuality : candidates;

    for (const keyword of preferredVoiceKeywords) {
      const match = voicePool.find((voice) => voice.name.toLowerCase().includes(keyword.toLowerCase()));
      if (match) {
        return match;
      }
    }

    return voicePool[0] ?? null;
  }, [supportsSpeech]);

  const speak = useCallback((rawText: string, options: SpeakOptions = {}) => {
    if (!supportsSpeech || typeof window === 'undefined') {
      return false;
    }

    const cleaned = stripEmojis(rawText || '');
    if (!cleaned) {
      return false;
    }

    const synth = window.speechSynthesis;
    if (options.interrupt !== false) {
      synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = options.rate ?? DEFAULT_SPEECH_RATE;
    utterance.pitch = options.pitch ?? DEFAULT_SPEECH_PITCH;
    utterance.volume = options.volume ?? DEFAULT_SPEECH_VOLUME;
    utterance.lang = options.language || (typeof navigator !== 'undefined' ? navigator.language : 'en-US');
    utterance.voice = pickVoice(utterance.lang) || utterance.voice;
    utterance.onend = () => {
      setIsSpeaking(false);
      options.onEnd?.();
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      options.onError?.();
    };

    setIsSpeaking(true);
    synth.speak(utterance);
    return true;
  }, [pickVoice, supportsSpeech]);

  const cancelSpeak = useCallback(() => {
    if (typeof window === 'undefined' || !supportsSpeech) {
      return;
    }

    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [supportsSpeech]);

  return {
    isListening,
    isSpeaking,
    supportsRecognition,
    supportsSpeech,
    startListening,
    stopListening,
    speak,
    cancelSpeak,
  };
}