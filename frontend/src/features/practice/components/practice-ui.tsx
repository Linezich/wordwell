import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Word } from "../../vocabulary/types";
import { PronunciationPlayer } from "../../vocabulary/components/pronunciation-player";

export function PracticeButton({ tone = "secondary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "secondary" | "quiet" }) {
  const tones = {
    primary: "border-[#356447] bg-[#356447] text-white hover:bg-[#284f37]",
    secondary: "border-[#d7e2d7] bg-white text-[#354d3c] hover:border-[#93b19b] hover:bg-[#f1f6ef]",
    quiet: "border-transparent bg-transparent text-[#6b7d70] hover:bg-[#edf3eb] hover:text-[#354d3c]",
  };
  return <button type="button" className={`inline-flex min-h-12 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6b9475] disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none ${tones[tone]} ${className}`} {...props} />;
}

export function PracticeCard({ word, titleId, caption, children }: { word: Word; titleId: string; caption: string; children: ReactNode }) {
  const pronunciation = word.pronunciation;
  const palette = [
    "bg-[linear-gradient(145deg,#edf6ff,#dcecff)] border-[#b8d3f2] text-[#244d70]",
    "bg-[linear-gradient(145deg,#fff1ef,#ffe0dc)] border-[#efb9b1] text-[#713b35]",
    "bg-[linear-gradient(145deg,#fffbe5,#ffefb5)] border-[#ecd27d] text-[#6c5318]",
  ];
  const tone = palette[Array.from(word.text).reduce((sum, character) => sum + character.charCodeAt(0), 0) % palette.length];
  return (
    <article className="review-card-shell relative isolate grid w-full min-w-0 grid-cols-1 overflow-hidden rounded-[30px] border border-[#d7e3d7] bg-white shadow-[0_18px_55px_rgba(40,73,48,.1),inset_2px_2px_8px_rgba(255,255,255,.9)] md:grid-cols-[minmax(0,6fr)_minmax(0,6fr)]">
      <div className={`relative flex min-w-0 flex-col justify-between gap-8 overflow-hidden border-b p-7 shadow-[inset_3px_3px_10px_rgba(255,255,255,.85),inset_-8px_-9px_18px_rgba(45,85,67,.08)] sm:p-9 md:min-h-[30rem] md:border-b-0 md:border-r md:p-11 ${tone}`}>
        <span className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-white/25 blur-2xl" aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium text-current/75">
          <span>{caption}</span>
          {word.level ? <span className="rounded-full border border-current/25 bg-white/30 px-2.5 py-1 text-xs font-semibold">{word.level}</span> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4 py-2 md:py-8">
          {word.imageUrl ? <img src={word.imageUrl} alt={word.imageAlt ?? ""} referrerPolicy="no-referrer" className="mb-1 max-h-52 w-full rounded-2xl object-contain bg-white/70" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
          <h2 id={titleId} dir="auto" className="m-0 min-w-0 font-serif text-5xl font-normal leading-[1.05] tracking-[-.04em] text-current sm:text-6xl lg:text-[clamp(3.2rem,5vw,5rem)] [word-break:keep-all]">{word.text}</h2>
          {word.partOfSpeech ? <p className="m-0 text-base italic font-medium text-current/75">{word.partOfSpeech}</p> : null}
          <PronunciationPlayer text={word.text} pronunciation={pronunciation} />
        </div>
        <p className="m-0 text-sm font-medium text-current/70">One word. A little more familiar.</p>
      </div>
      <div className="flex min-w-0 flex-col justify-center bg-[linear-gradient(145deg,#ffffff,#f8fbf7)] p-7 sm:p-9 md:p-11">{children}</div>
    </article>
  );
}

export function PracticeSession({ position, reviewed, total, mode, onModeChange, recognitionAvailability, children, history }: {
  position: number; reviewed: number; total: number;
  mode: "recall" | "recognition";
  onModeChange: (mode: "recall" | "recognition") => void;
  recognitionAvailability: "checking" | "available" | "unavailable" | "error";
  children: ReactNode;
  history: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6" aria-label="Daily vocabulary practice">
      <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[clamp(1.8rem,3vw,2.5rem)] font-semibold tracking-[-.035em] text-[#243f2d]">Your practice</h1>
          <p className="m-0 text-base leading-7 text-[#5f7163]">A few words closer to remembering.</p>
        </div>
        <div className="flex items-baseline gap-2 whitespace-nowrap text-sm text-[#748174]" aria-label={`Card ${position} of ${total}`}>
          <span className="text-base">Card</span><strong className="text-2xl font-semibold tabular-nums text-[#2f513a]">{position}<span className="mx-1.5 text-[#a1aca0]">/</span>{total}</strong>
        </div>
      </header>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#dfe9dc] shadow-[inset_0_1px_3px_rgba(40,73,48,.08)]" role="progressbar" aria-label="Cards completed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={reviewed}>
        <div className="h-full rounded-full bg-[linear-gradient(90deg,#5c91c2,#3f9a6e)] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${total ? Math.min(100, reviewed / total * 100) : 0}%` }} />
      </div>
      <div className={`grid w-full gap-1.5 rounded-2xl border border-[#d9e5d8] bg-[#edf3eb] p-1.5 shadow-[inset_1px_1px_4px_rgba(255,255,255,.85)] sm:w-[22rem] ${recognitionAvailability === "available" || recognitionAvailability === "error" ? "grid-cols-2" : "grid-cols-1"}`} role="group" aria-label="Practice mode">
        {([["recall", "Recall"]] as const).map(([value, label]) => <button key={value} type="button" onClick={() => onModeChange(value)} aria-pressed={mode === value} className={`min-h-12 min-w-0 cursor-pointer whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition-[transform,box-shadow,background-color,color] duration-200 ${mode === value ? "bg-white text-[#2f5b40] shadow-[0_5px_14px_rgba(40,73,48,.12)]" : "bg-transparent text-[#728270] hover:-translate-y-0.5 hover:text-[#354d3c]"}`}>{label}</button>)}
        {recognitionAvailability === "available" || recognitionAvailability === "error" ? <button type="button" onClick={() => onModeChange("recognition")} aria-pressed={mode === "recognition"} className={`min-h-12 min-w-0 cursor-pointer whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition-[transform,box-shadow,background-color,color] duration-200 ${mode === "recognition" ? "bg-white text-[#2f5b40] shadow-[0_5px_14px_rgba(40,73,48,.12)]" : "bg-transparent text-[#728270] hover:-translate-y-0.5 hover:text-[#354d3c]"}`}>Choose meaning</button> : null}
        {recognitionAvailability === "checking" ? <span role="status" className="self-center px-3 text-sm text-[#728270]">Checking choices…</span> : null}
      </div>
      {children}
      <div className="w-full min-w-0 border-t border-[#dce5d9] pt-2">{history}</div>
    </section>
  );
}
