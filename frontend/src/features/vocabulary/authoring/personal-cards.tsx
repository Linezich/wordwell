"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "../../../shared/api/http";
import { deletePersonalVocabularyCard, getPersonalVocabularyCards, requestPersonalVocabularyPublication } from "./api";
import { PronunciationPlayer } from "../components/pronunciation-player";
import { useAuth } from "../../auth/auth-provider";

const statusCopy: Record<string, string> = {
  PERSONAL: "Private",
  SUBMITTED: "Awaiting review",
  PUBLISHED: "Public",
};

export function PersonalCards({ onCardsChanged }: { onCardsChanged?: () => void }) {
  const { user } = useAuth();
  const canPublish = user?.permissions?.includes("vocabulary.publish") ?? false;
  const queryClient = useQueryClient();
  const cards = useQuery({ queryKey: ["personal-vocabulary"], queryFn: ({ signal }) => getPersonalVocabularyCards(signal) });
  const submit = useMutation({
    mutationFn: requestPersonalVocabularyPublication,
    onSuccess: async () => {
      onCardsChanged?.();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["knowledge-map"] }),
        queryClient.invalidateQueries({ queryKey: ["vocabulary"] }),
        queryClient.invalidateQueries({ queryKey: ["administration", user?.id, "words"] }),
      ]);
    },
  });
  const remove = useMutation({
    mutationFn: deletePersonalVocabularyCard,
    onSuccess: async () => {
      onCardsChanged?.();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["knowledge-map"] }),
      ]);
    },
  });
  const items = cards.data?.items ?? [];

  return <main className="mx-auto grid w-full max-w-6xl min-w-0 gap-6 px-4 py-6 sm:px-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-bold tracking-[.14em] text-[#748477]">YOUR VOCABULARY</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#293f34]">My cards</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#647465]">New cards default to public. Your publishing access determines whether they appear immediately or go through review; you can also keep a card private.</p></div>
      <Link href="/app/vocabulary/personal/new" className="inline-flex min-h-11 items-center rounded-xl bg-[#356447] px-4 py-2 text-sm font-semibold text-white hover:bg-[#284f37]">＋ Create a card</Link>
    </header>
    {submit.error ? <p role="alert" className="rounded-xl bg-[#fbece8] p-4 text-sm text-[#8d3d34]">{errorMessage(submit.error)}</p> : null}
    {remove.error ? <p role="alert" className="rounded-xl bg-[#fbece8] p-4 text-sm text-[#8d3d34]">{errorMessage(remove.error)}</p> : null}
    {cards.error ? <div role="alert" className="rounded-2xl bg-white p-6 text-sm"><p>{errorMessage(cards.error)}</p><button type="button" className="mt-3 min-h-10 rounded-lg bg-[#eaf2e7] px-4" onClick={() => void cards.refetch()}>Try again</button></div> : null}
    {cards.isPending ? <p role="status" className="rounded-2xl bg-white p-6 text-sm text-[#647465]">Loading your cards…</p> : null}
    {!cards.isPending && !cards.error && !items.length ? <section className="rounded-3xl border border-[#dce5d9] bg-white p-8 text-center"><h2 className="text-xl font-semibold text-[#293f34]">Your collection starts here</h2><p className="mt-2 text-sm leading-6 text-[#647465]">Create a public card for the shared catalog or keep it private in your own study list.</p><Link href="/app/vocabulary/personal/new" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#356447] px-4 text-sm font-semibold text-white">Create your first card</Link></section> : null}
    <div className="grid min-w-0 gap-3 md:grid-cols-2">
      {items.map((word) => <article key={word.id} className="grid min-w-0 gap-4 rounded-2xl border border-[#dce5d9] bg-white p-5 shadow-[0_8px_28px_rgba(36,62,44,.05)] sm:p-6">
        <div className="flex min-w-0 items-start justify-between gap-4"><div className="min-w-0"><h2 dir="auto" className="break-words text-2xl font-semibold text-[#293f34]">{word.text}</h2><p className="mt-1 text-sm text-[#718174]">{word.level || "No level"}{word.definitions[0]?.partOfSpeech ? ` · ${word.definitions[0].partOfSpeech.toLowerCase()}` : ""}</p></div><span className="shrink-0 rounded-full bg-[#edf3eb] px-3 py-1.5 text-xs font-semibold text-[#486750]">{statusCopy[word.status ?? ""] ?? word.status}</span></div>
        {word.definitions[0]?.meaning ? <p className="line-clamp-3 text-sm leading-6 text-[#526753]">{word.definitions[0].meaning}</p> : <p className="text-sm text-[#718174]">No meaning added.</p>}
        <PronunciationPlayer text={word.text} pronunciation={word.pronunciation} />
        <div className="flex flex-wrap gap-2">{word.status !== "PUBLISHED" ? <Link href={`/app/vocabulary/${encodeURIComponent(word.id)}/edit`} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[#cbdaca] bg-white px-4 text-sm font-semibold text-[#355641] transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:scale-[1.03] hover:bg-[#f4f7f1] hover:shadow-[0_9px_20px_rgba(36,62,44,.12)] active:translate-y-0 active:scale-100 motion-reduce:transition-none motion-reduce:hover:transform-none">Edit</Link> : null}{word.status === "PERSONAL" || (word.status === "SUBMITTED" && canPublish) ? <button type="button" disabled={submit.isPending} onClick={() => submit.mutate(word.id)} className="min-h-11 flex-1 rounded-xl border border-[#cbdaca] bg-[#f4f7f1] px-4 text-sm font-semibold text-[#355641] transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:scale-[1.03] hover:bg-[#eaf2e7] hover:shadow-[0_9px_20px_rgba(36,62,44,.12)] active:translate-y-0 active:scale-100 disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:scale-100 disabled:hover:shadow-none motion-reduce:transition-none motion-reduce:hover:transform-none">{submit.isPending && submit.variables === word.id ? canPublish ? "Publishing…" : "Sending request…" : canPublish ? "Publish now" : "Request publication"}</button> : word.status === "SUBMITTED" ? <span className="flex min-h-11 flex-1 items-center rounded-xl bg-[#f4f7f1] px-4 text-sm text-[#526753]">Public request · awaiting review</span> : null}{word.status !== "PUBLISHED" ? <button type="button" disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete “${word.text}”? It will leave your collection; its practice history will be kept.`)) remove.mutate(word.id); }} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-[#8d3d34] transition-[transform,background-color] duration-200 ease-out hover:-translate-y-1 hover:scale-[1.04] hover:bg-[#fbece8] active:translate-y-0 active:scale-100 disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:transform-none">{remove.isPending && remove.variables === word.id ? "Deleting…" : "Delete"}</button> : <span className="flex min-h-11 w-full items-center rounded-xl bg-[#eaf2e7] px-4 text-sm text-[#526753]">Public in the shared vocabulary catalog</span>}</div>
      </article>)}
    </div>
  </main>;
}
