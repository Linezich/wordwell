"use client";

import { useEffect, useRef, useState } from "react";

type Pronunciation = { us: string; uk: string };
type Accent = "us" | "uk";
type BrowserEngine = import("@spelling-creator/spellophone/browser").Espeak;

let enginePromise: Promise<BrowserEngine> | undefined;
let engineQueue: Promise<void> = Promise.resolve();

function getEngine() {
  enginePromise ??= import("@spelling-creator/spellophone/browser")
    .then(({ createEspeak }) => createEspeak({
      dataUrl: "/espeak-ng-data/",
      wasmUrl: "/espeak-ng/espeak-ng.wasm",
      languages: ["en"],
    }))
    .catch((error: unknown) => {
      enginePromise = undefined;
      throw error;
    });
  return enginePromise!;
}

function serializeEngineWork<T>(work: () => Promise<T>) {
  const result = engineQueue.then(work, work);
  engineQueue = result.then(() => undefined, () => undefined);
  return result;
}

function ipaBody(value: string) {
  return value.trim().replace(/^\/+|\/+$/g, "").replace(/^\[|\]$/g, "").trim();
}

// Spellophone/eSpeak accepts its ASCII phoneme mnemonics inside [[...]],
// rather than Unicode IPA directly. These are common broad English IPA forms.
const ipaTokens: Array<[string, string]> = [
  ["t͡ʃ", "tS"], ["t͜ʃ", "tS"], ["d͡ʒ", "dZ"], ["d͜ʒ", "dZ"],
  ["eɪ", "eI"], ["aɪ", "aI"], ["ɔɪ", "OI"], ["aʊ", "aU"], ["oʊ", "oU"], ["əʊ", "@U"],
  ["ɪə", "i@"], ["eə", "e@"], ["ʊə", "U@"],
  ["ɝ", "3:"], ["ɜː", "3:"], ["ɚ", "3"],
  ["ʃ", "S"], ["ʒ", "Z"], ["θ", "T"], ["ð", "D"], ["ŋ", "N"],
  ["ɹ", "r"], ["ɻ", "r"], ["ɡ", "g"], ["ɫ", "l"], ["ʍ", "w"],
  ["i", "i"], ["ɪ", "I"], ["e", "e"], ["ɛ", "E"], ["æ", "a"],
  ["ɑ", "A"], ["ɒ", "0"], ["ɔ", "O"], ["ʊ", "U"], ["u", "u"],
  ["o", "o"], ["ʌ", "V"], ["ə", "@"], ["ɜ", "3"], ["ɐ", "@"],
  ["p", "p"], ["b", "b"], ["t", "t"], ["d", "d"], ["k", "k"], ["g", "g"],
  ["f", "f"], ["v", "v"], ["s", "s"], ["z", "z"], ["h", "h"],
  ["m", "m"], ["n", "n"], ["l", "l"], ["r", "r"], ["w", "w"], ["j", "j"],
];

function ipaToEspeak(value: string): string | null {
  const input = ipaBody(value).normalize("NFC").replace(/[͜͡]/g, "");
  let output = "";

  for (let index = 0; index < input.length;) {
    const rest = input.slice(index);
    const token = ipaTokens.find(([ipa]) => rest.startsWith(ipa));
    if (token) {
      output += token[1];
      index += token[0].length;
      continue;
    }

    const character = input[index];
    if (character === "ˈ") output += "'";
    else if (character === "ˌ") output += ",";
    else if (character === "ː") {
      if (!output.endsWith(":")) output += ":";
    }
    else if (/[.\s-]/u.test(character)) output += character === " " ? " " : "";
    else return null;
    index += 1;
  }

  return output.trim() || null;
}

type ActivePlayback = { source: AudioBufferSourceNode; context: AudioContext; id: number };

export function PronunciationPlayer({ text, pronunciation, className = "" }: {
  text: string;
  pronunciation?: Pronunciation;
  className?: string;
}) {
  const [speaking, setSpeaking] = useState<Accent | null>(null);
  const [message, setMessage] = useState("");
  const activePlayback = useRef<ActivePlayback | null>(null);
  const playbackId = useRef(0);
  useEffect(() => () => {
    playbackId.current += 1;
    const current = activePlayback.current;
    activePlayback.current = null;
    if (!current) return;
    current.source.onended = null;
    try { current.source.stop(); } catch { /* It may have ended already. */ }
    void current.context.close();
  }, []);
  const variants: Array<{ accent: Accent; label: string; voice: string; ipa: string }> = [
    { accent: "us", label: "US", voice: "en-us", ipa: pronunciation?.us ?? "" },
    { accent: "uk", label: "UK", voice: "en-gb", ipa: pronunciation?.uk ?? "" },
  ];
  if (!text.trim()) return null;

  function stopPlayback() {
    playbackId.current += 1;
    const current = activePlayback.current;
    activePlayback.current = null;
    if (current) {
      current.source.onended = null;
      try { current.source.stop(); } catch { /* It may have ended already. */ }
      void current.context.close();
    }
    setSpeaking(null);
    setMessage("");
  }

  async function speak(accent: Accent) {
    stopPlayback();
    const id = playbackId.current;
    const variant = variants.find((item) => item.accent === accent);
    if (!variant) return;
    const ipa = ipaBody(variant.ipa);
    const phonemes = ipa ? ipaToEspeak(ipa) : null;
    setMessage(ipa && !phonemes ? "This IPA uses a symbol the voice engine doesn’t support yet; playing the word text instead." : "Loading pronunciation engine…");
    setSpeaking(accent);

    try {
      const audio = await serializeEngineWork(async () => {
        if (id !== playbackId.current) return null;
        const engine = await getEngine();
        if (id !== playbackId.current) return null;
        await engine.loadVoice(variant.voice);
        if (id !== playbackId.current) return null;
        return engine.synthesize(phonemes ? `[[${phonemes}]]` : text.trim(), {
          voice: variant.voice,
          phonemes: Boolean(phonemes),
        });
      });
      if (!audio || id !== playbackId.current) return;
      const context = new AudioContext();
      await context.resume();
      if (id !== playbackId.current) {
        await context.close();
        return;
      }
      const buffer = context.createBuffer(1, audio.samples.length, audio.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < audio.samples.length; index += 1) channel[index] = audio.samples[index] / 32768;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        if (id === playbackId.current) {
          activePlayback.current = null;
          setSpeaking(null);
        }
        void context.close();
      };
      activePlayback.current = { source, context, id };
      source.start();
      setMessage(ipa && !phonemes ? "Playing with the selected voice from the word text." : "");
    } catch {
      if (id === playbackId.current) {
        activePlayback.current = null;
        setSpeaking(null);
        setMessage("Couldn’t load the offline pronunciation voice. Reload the page and try again.");
      }
    }
  }

  return <div className={`flex min-w-0 flex-wrap items-center gap-2 ${className}`} aria-label="Listen to pronunciation">
    {variants.map(({ accent, label, ipa }) => <button
      key={accent}
      type="button"
      onClick={() => void speak(accent)}
      aria-label={`Listen to ${label === "US" ? "American" : "British"} pronunciation of ${text}`}
      aria-pressed={speaking === accent}
      className="pronunciation-button inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#c9dbcc] bg-white/85 px-3.5 text-sm font-semibold text-[#315d3e] shadow-[0_5px_14px_rgba(40,73,48,.08)] transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-[#80ad8b] hover:bg-white hover:shadow-[0_9px_20px_rgba(40,73,48,.14)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6b9475] active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:transform-none"
    >
      <span className="grid size-6 place-items-center rounded-full bg-[#e4f0e4] text-[10px] text-[#356447]" aria-hidden="true">{speaking === accent ? "■" : "▶"}</span>
      <span>Listen · {label}</span>
      {ipaBody(ipa) ? <span className="font-normal text-[#6c7d70]">{ipa}</span> : null}
    </button>)}
    {speaking ? <button type="button" onClick={stopPlayback} className="min-h-9 rounded-full px-2 text-xs text-[#647465] hover:bg-[#eff5ed]">Stop</button> : null}
    {message ? <span role="status" className="text-xs text-[#718575]">{message}</span> : <span className="text-xs text-[#718575]">{pronunciation?.us || pronunciation?.uk ? "Uses this accent’s IPA when present; otherwise reads the word." : "No IPA entered; the offline voice reads the word."}</span>}
  </div>;
}
