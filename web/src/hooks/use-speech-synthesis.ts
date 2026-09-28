import { useEffect, useRef, useState } from 'react';

/** Strips common Markdown syntax so it isn't read out literally (`**`, `#`, links, …). */
function toSpeechText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\|/g, ' ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Text-to-speech via the Web Speech API. `lang` is a BCP-47 tag, e.g. `en-US`. */
export function useSpeechSynthesis(lang: string) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const currentId = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (supported) window.speechSynthesis.cancel();
    };
  }, [supported]);

  const cancel = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    currentId.current = null;
    setSpeakingId(null);
  };

  const speak = (id: string, text: string) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(toSpeechText(text));
    utterance.lang = lang;
    currentId.current = id;
    utterance.onend = () => {
      if (currentId.current === id) setSpeakingId(null);
    };
    utterance.onerror = () => {
      if (currentId.current === id) setSpeakingId(null);
    };
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  };

  return { supported, speakingId, speak, cancel };
}
