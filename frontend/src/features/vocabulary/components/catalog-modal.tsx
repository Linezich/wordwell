"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { CardIcon } from "../../../shared/ui/components/icon";
import { Modal } from "../../../shared/ui/components/modal";
import { Notice } from "../../../shared/ui/components/notice";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { useAuth } from "../../auth/auth-provider";
import { getCatalog } from "../api";
import { getVocabularyCategories } from "../authoring/api";
import { saveWord } from "../../inventory/api";
import type { Word } from "../types";
export function CatalogModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [words, setWords] = useState<Word[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [revision, setRevision] = useState(0);
  const router = useRouter();
  const { user } = useAuth();
  const categories = useQuery({ queryKey: ["vocabulary-categories"], queryFn: ({ signal }) => getVocabularyCategories(signal) });
  const busy = useRef(false);
  const loadMoreController = useRef<AbortController | null>(null);
  const uniqueWords = useMemo(() => {
    const sorted = [...words].sort((a, b) => {
      const textOrder = a.text.localeCompare(b.text, undefined, { sensitivity: "base" });
      if (textOrder !== 0) return textOrder;
      const publishedOrder = Number(b.status === "PUBLISHED") - Number(a.status === "PUBLISHED");
      return publishedOrder || a.id.localeCompare(b.id);
    });
    const seen = new Set<string>();
    return sorted.filter((word) => {
      const normalizedText = word.text.normalize("NFKC").trim().toLocaleLowerCase();
      const key = `${word.languageId ?? "unknown"}:${normalizedText}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [words]);
  useEffect(() => {
    const controller = new AbortController();
    loadMoreController.current?.abort();
    getCatalog(search, 0, controller.signal, 20, categoryId || undefined)
      .then((result) => {
        if (!controller.signal.aborted) {
          setWords(result.items);
          setHasMore(result.pagination.hasMore);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted && !isAborted(error))
          setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, revision, search]);
  async function loadMore() {
    if (loadingMore || !hasMore) return;
    const controller = new AbortController();
    loadMoreController.current = controller;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await getCatalog(search, words.length, controller.signal, 20, categoryId || undefined);
      if (!controller.signal.aborted) {
        setWords((current) => [...current, ...result.items]);
        setHasMore(result.pagination.hasMore);
      }
    } catch (cause) {
      if (!controller.signal.aborted && !isAborted(cause)) setError(errorMessage(cause));
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }
  async function save(word: Word) {
    if (busy.current) return;
    busy.current = true;
    setSaving(word.id);
    setError(null);
    try {
      await saveWord(word.id);
      setSaved((previous) => new Set(previous).add(word.id));
      onSaved();
    } catch (error) {
      if (!isAborted(error)) setError(errorMessage(error));
    } finally {
      busy.current = false;
      setSaving(null);
    }
  }
  const filtered = uniqueWords;
  const selectedCategory = categories.data?.items.find((category) => category.id === categoryId);
  return (
    <Modal
      labelledBy="catalog-title"
      onClose={onClose}
      className="catalog-modal fixed inset-0 z-50 m-auto flex w-[calc(100vw-1rem)] max-w-[40rem] max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-[1.25rem] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 text-[var(--color-text)] shadow-[0_28px_90px_rgba(25,42,34,0.22)] sm:w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-2rem)] sm:p-7 [&::backdrop]:bg-[rgba(25,42,34,0.44)]"
    >
      <div className="flex shrink-0 items-start justify-between gap-5 pb-5">
        <div className="min-w-0">
          <h2 id="catalog-title" className="font-serif text-3xl font-normal tracking-tight text-[var(--color-text)] sm:text-[2rem]">
            Add words to your list
          </h2>
          <p className="mt-2 max-w-[38ch] text-sm leading-6 text-[var(--color-muted-text)]">
            Search the shared catalog and save the words you want to learn.
          </p>
        </div>
        <button
          className="grid size-10 shrink-0 place-items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-muted-text)] transition-colors hover:bg-[var(--color-hover-surface)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <CardIcon kind="close" />
        </button>
      </div>
      <div className="mb-3 flex shrink-0 flex-col gap-2 sm:flex-row">
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-4 text-[var(--color-muted-text)] transition-colors focus-within:border-[var(--color-primary)] focus-within:bg-[var(--color-surface)]">
            <CardIcon kind="search" />
            <input
              aria-label="Search vocabulary catalog"
              placeholder="Search words…"
              value={search}
              className="min-w-0 flex-1 border-0 bg-transparent text-sm text-[var(--color-text)] outline-none placeholder:text-[var(--color-muted-text)] focus:ring-0"
              onChange={(event) => {
                loadMoreController.current?.abort();
                setLoading(true);
                setWords([]);
                setHasMore(false);
                setError(null);
                setLoadingMore(false);
                setSearch(event.target.value);
              }}
            />
          </label>
        {user?.permissions?.includes("vocabulary.view") ? (
          <div className="flex w-full shrink-0 gap-2 sm:w-auto">
            <button
              type="button"
              className="min-h-12 flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--color-hover-surface)] sm:flex-none sm:px-4 sm:text-sm"
              onClick={() => { onClose(); router.push("/app/vocabulary/personal/import"); }}
            >
              Import cards
            </button>
            <button
              type="button"
              className="min-h-12 flex-1 rounded-xl bg-[var(--color-primary)] px-2 text-xs font-semibold text-[var(--color-primary-text)] transition-transform hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 sm:flex-none sm:px-4 sm:text-sm"
              onClick={() => { onClose(); router.push("/app/vocabulary/personal/new"); }}
            >
              ＋ Create your card
            </button>
          </div>
        ) : null}
      </div>
      <label className="mb-4 grid shrink-0 gap-1.5 text-xs font-medium text-[var(--color-muted-text)]">
        <span>Browse by category</span>
        <select
          aria-label="Filter vocabulary by category"
          className="min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary-soft)] disabled:opacity-60"
          value={categoryId}
          disabled={categories.isPending || !!categories.error}
          onChange={(event) => {
            loadMoreController.current?.abort();
            setLoading(true);
            setWords([]);
            setHasMore(false);
            setError(null);
            setLoadingMore(false);
            setCategoryId(event.target.value);
          }}
        >
          <option value="">All categories</option>
          {categories.data?.items.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
        {selectedCategory?.description ? <span className="text-xs leading-5 text-[var(--color-muted-text)]">{selectedCategory.description}</span> : null}
      </label>
      {categories.error ? <p className="-mt-2 mb-3 shrink-0 text-xs text-[var(--color-danger)]" role="status">Categories couldn’t be loaded. Search still works.</p> : null}
      <div className="shrink-0">
        <Notice value={error ? { tone: "error", text: error } : null} />
      </div>
      {error && !words.length && (
        <button
          className="mb-3 min-h-10 shrink-0 self-start rounded-lg border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-hover-surface)] disabled:cursor-not-allowed disabled:opacity-60"
          onClick={() => {
            setError(null);
            setLoading(true);
            setRevision((value) => value + 1);
          }}
        >
          Retry
        </button>
      )}
      {loading ? (
        <div className="flex min-h-40 flex-1 items-center justify-center gap-3 text-sm text-[var(--color-muted-text)]" role="status" aria-live="polite">
          <span className="size-5 animate-spin rounded-full border-2 border-[var(--color-border)] border-t-[var(--color-primary)] motion-reduce:animate-none" />
          Loading catalog…
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex min-h-48 flex-1 flex-col items-center justify-center rounded-2xl bg-[var(--color-background)] px-6 text-center">
          <span className="mb-4 grid size-12 place-items-center rounded-full bg-[var(--color-primary-soft)] text-xl text-[var(--color-primary)]" aria-hidden="true">Aa</span>
          <h3 className="text-lg font-medium text-[var(--color-text)]">{categoryId ? "No words in this category" : search ? "No matches found" : "No words available"}</h3>
          <p className="mt-2 max-w-[34ch] text-sm leading-6 text-[var(--color-muted-text)]">
            {categoryId
              ? "Try another category or choose All categories."
              : search
                ? "Try another search."
                : "Available vocabulary will appear here."}
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin] [scrollbar-color:var(--color-border)_transparent]" aria-busy={loadingMore}>
          <div className="divide-y divide-[var(--color-border)]" role="list" aria-label="Vocabulary words">
            {filtered.map((word) => (
              <div className="group flex min-h-[4.5rem] items-center gap-3 px-2 py-3 transition-colors hover:bg-[var(--color-background)] sm:gap-4 sm:px-3" key={word.id} role="listitem">
                <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--color-primary-soft)] font-serif text-xl text-[var(--color-primary)]">{word.text.slice(0, 1).toUpperCase()}{word.imageUrl ? <img src={word.imageUrl} alt={word.imageAlt ?? ""} referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} className="absolute inset-0 size-11 rounded-xl object-cover" /> : null}</span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-base font-semibold text-[var(--color-text)]">{word.text}</strong>
                  <small className="mt-1 block truncate text-xs text-[var(--color-muted-text)]">{[word.level, ...(word.categories ?? []).map((category) => category.name)].filter(Boolean).join(" · ") || "Vocabulary"}</small>
                </span>
                <button
                  className="min-h-9 shrink-0 origin-right rounded-lg bg-[var(--color-primary)] px-3 text-xs font-semibold text-[var(--color-primary-text)] shadow-[0_5px_14px_rgba(39,101,65,.16)] transition-[transform,box-shadow,filter] duration-200 ease-out hover:-translate-y-1 hover:scale-[1.07] hover:brightness-110 hover:shadow-[0_10px_22px_rgba(39,101,65,.25)] active:translate-y-0 active:scale-[1.02] disabled:cursor-default disabled:bg-[var(--color-elevated-surface)] disabled:text-[var(--color-muted-text)] disabled:shadow-none disabled:hover:translate-y-0 disabled:hover:scale-100 disabled:hover:brightness-100 motion-reduce:transition-none motion-reduce:hover:transform-none sm:px-4 sm:text-sm"
                  disabled={saving !== null || saved.has(word.id)}
                  onClick={() => void save(word)}
                >
                  {saving === word.id
                    ? "Saving…"
                    : saved.has(word.id)
                      ? "Saved"
                      : "＋ Save"}
                </button>
              </div>
            ))}
          </div>
          {hasMore && (
            <button className="my-3 min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-background)] disabled:cursor-wait disabled:opacity-60" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? "Loading more…" : "Show more words"}
            </button>
          )}
        </div>
      )}
      <div className="mt-4 flex shrink-0 items-center justify-between gap-4 border-t border-[var(--color-border)] pt-4">
        <span className="text-xs leading-5 text-[var(--color-muted-text)]">Saved words appear in your personal list.</span>
        <button className="min-h-10 shrink-0 rounded-lg px-4 text-sm font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-soft)]" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
