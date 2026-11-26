import type { ReactNode } from "react";
import { CardIcon } from "../components/icon";

export function PracticeWorkspace({ onExit, onSignOut, children }: { onExit?: () => void; onSignOut: () => void; children: ReactNode }) {
  return (
    <div className="practice-workspace min-h-dvh w-full bg-[#f5f7f2] text-[#2c4632]">
      <header className="w-full border-b border-[#e0e7dc] bg-white">
        <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <button type="button" onClick={onExit} className="flex min-h-11 min-w-0 items-center gap-2 bg-transparent text-left text-sm font-semibold sm:text-base" aria-label="Return to Learning space">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#eaf2e7] text-[#356447]"><CardIcon kind="spark" /></span>
            <span className="whitespace-nowrap">Learning space</span>
          </button>
          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            <button type="button" onClick={onExit} className="min-h-11 whitespace-nowrap rounded-lg px-3 text-sm text-[#6b7d70] hover:bg-[#f0f4ed]">End session</button>
            <button type="button" onClick={onSignOut} aria-label="Sign out" className="hidden size-11 place-items-center rounded-lg text-[#7b8979] hover:bg-[#f0f4ed] sm:grid"><CardIcon kind="logout" /></button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-8 sm:py-10">{children}</main>
    </div>
  );
}
