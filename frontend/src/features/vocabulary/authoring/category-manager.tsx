"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "../../../shared/api/http";
import { useAuth } from "../../auth/auth-provider";
import { createVocabularyCategory, deleteVocabularyCategory, getVocabularyCategories, renameVocabularyCategory } from "./api";

const inputClass = "min-h-11 w-full rounded-xl border border-[#d5e0d4] bg-white px-3 text-sm text-[#293f34] outline-none focus:border-[#648d6c] focus:ring-2 focus:ring-[#648d6c]/20";
const buttonClass = "inline-flex min-h-10 items-center justify-center rounded-xl border border-[#cbdaca] bg-white px-3 text-sm font-semibold text-[#355641] hover:bg-[#f1f6ef] disabled:cursor-not-allowed disabled:opacity-50";

export function VocabularyCategoryManager() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = user?.permissions?.includes("vocabulary.edit") ?? false;
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string; description: string } | null>(null);
  const categories = useQuery({ queryKey: ["vocabulary-categories"], queryFn: ({ signal }) => getVocabularyCategories(signal), enabled: !!user });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["vocabulary-categories"] });
  const create = useMutation({ mutationFn: ({ name, description }: { name: string; description: string }) => createVocabularyCategory(name, description), onSuccess: async () => { setNewName(""); setNewDescription(""); await refresh(); } });
  const rename = useMutation({ mutationFn: ({ id, name, description }: { id: string; name: string; description: string }) => renameVocabularyCategory(id, name, description), onSuccess: async () => { setEditing(null); await refresh(); } });
  const remove = useMutation({ mutationFn: deleteVocabularyCategory, onSuccess: refresh });
  const error = create.error ?? rename.error ?? remove.error ?? categories.error;

  if (!user) return <main className="mx-auto max-w-3xl px-4 py-8 text-sm text-[#647465]">Restoring your session…</main>;
  if (!canManage) return <main className="mx-auto max-w-3xl px-4 py-8"><p className="rounded-2xl bg-white p-6 text-sm text-[#647465]">Your account can view vocabulary, but needs vocabulary editing access to manage categories.</p></main>;

  return <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 text-[#293f34] sm:px-8 sm:py-8">
    <nav aria-label="Page navigation" className="sticky top-0 z-20 -mx-4 flex items-center justify-between border-b border-[#dce5d9] bg-[#f3f6ef]/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
      <Link href="/app/today" className={buttonClass}>← Home</Link>
      <span className="text-xs font-medium text-[#748477]">Shared vocabulary</span>
    </nav>
    <header><p className="text-xs font-bold tracking-[.14em] text-[#748477]">SHARED VOCABULARY</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Word categories</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#647465]">Create a consistent category list, then assign categories to cards while authoring or importing them. Removing a category also unassigns it from every card.</p></header>
    {error ? <p role="alert" className="rounded-xl bg-[#fbece8] p-4 text-sm text-[#8d3d34]">{errorMessage(error)}</p> : null}
    <form className="grid gap-3 rounded-2xl border border-[#dce5d9] bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-5" onSubmit={(event) => { event.preventDefault(); if (newName.trim()) create.mutate({ name: newName.trim(), description: newDescription.trim() }); }}>
      <div className="grid gap-3"><label className="grid gap-2 text-sm font-medium" htmlFor="new-category">Add a category<input id="new-category" className={inputClass} maxLength={80} value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="For example, Food & cooking" /></label><label className="grid gap-2 text-sm font-medium" htmlFor="new-category-description">Description (optional)<textarea id="new-category-description" className={inputClass} rows={2} maxLength={500} value={newDescription} onChange={(event) => setNewDescription(event.target.value)} placeholder="What learners will find in this topic" /></label></div>
      <button className="min-h-11 self-end rounded-xl bg-[#356447] px-5 text-sm font-semibold text-white hover:bg-[#284f37] disabled:opacity-50" type="submit" disabled={!newName.trim() || create.isPending}>{create.isPending ? "Adding…" : "Add category"}</button>
    </form>
    <section className="grid gap-3" aria-label="Existing categories">
      {categories.isPending ? <p role="status" className="rounded-2xl bg-white p-5 text-sm text-[#647465]">Loading categories…</p> : null}
      {!categories.isPending && !categories.error && !categories.data?.items.length ? <p className="rounded-2xl border border-dashed border-[#cbdaca] bg-white p-8 text-center text-sm leading-6 text-[#647465]">No categories yet. Add a few broad topics, then reuse them across cards.</p> : null}
      {categories.data?.items.map((category) => <article key={category.id} className="grid min-w-0 gap-3 rounded-2xl border border-[#dce5d9] bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
        {editing?.id === category.id ? <div className="grid min-w-0 gap-3"><label className="grid min-w-0 gap-1 text-xs font-semibold text-[#748477]">Category name<input className={inputClass} maxLength={80} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></label><label className="grid min-w-0 gap-1 text-xs font-semibold text-[#748477]">Description<textarea className={inputClass} rows={2} maxLength={500} value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></label></div> : <div className="min-w-0"><h2 className="break-words text-base font-semibold">{category.name}</h2><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#647465]">{category.description || "No description yet."}</p></div>}
        <div className="flex flex-wrap gap-2">
          {editing?.id === category.id ? <><button type="button" className={buttonClass} disabled={!editing.name.trim() || rename.isPending} onClick={() => rename.mutate({ id: category.id, name: editing.name.trim(), description: editing.description.trim() })}>{rename.isPending ? "Saving…" : "Save changes"}</button><button type="button" className={buttonClass} disabled={rename.isPending} onClick={() => setEditing(null)}>Cancel</button></> : <><button type="button" className={buttonClass} onClick={() => setEditing({ id: category.id, name: category.name, description: category.description ?? "" })}>Edit details</button><button type="button" className="inline-flex min-h-10 items-center justify-center rounded-xl px-3 text-sm font-semibold text-[#8d3d34] hover:bg-[#fbece8] disabled:opacity-50" disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete “${category.name}”? It will be removed from all cards.`)) remove.mutate(category.id); }}>Delete</button></>}
        </div>
      </article>)}
    </section>
  </main>;
}
