"use client";

import { useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getWordNotes, getWordPreferences, updateWordNotes, updateWordPreferences } from "../api";

type FormState = {
  importance: number | null;
  usefulness: number | null;
  notes: string;
  mnemonic: string;
};

const emptyForm: FormState = {
  importance: null,
  usefulness: null,
  notes: "",
  mnemonic: "",
};

export function WordPersonalData({ wordId, wordText }: { wordId: string; wordText: string }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  async function toggle() {
    if (open) {
      controller.current?.abort();
      setOpen(false);
      return;
    }
    setOpen(true);
    setStatus(null);
    setError(null);
    if (loaded) return;

    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    try {
      const [preferences, notes] = await Promise.all([
        getWordPreferences(wordId, current.signal),
        getWordNotes(wordId, current.signal),
      ]);
      if (current.signal.aborted) return;
      setForm({
        importance: preferences.importance,
        usefulness: preferences.usefulness,
        notes: notes.notes ?? "",
        mnemonic: notes.mnemonic ?? "",
      });
      setLoaded(true);
    } catch (cause) {
      if (!isAborted(cause)) setError(errorMessage(cause));
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }

  async function persist(next: FormState) {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const [preferences, notes] = await Promise.all([
        updateWordPreferences(wordId, {
          importance: next.importance,
          usefulness: next.usefulness,
        }),
        updateWordNotes(wordId, {
          notes: next.notes.trim() || null,
          mnemonic: next.mnemonic.trim() || null,
        }),
      ]);
      setForm({
        importance: preferences.importance,
        usefulness: preferences.usefulness,
        notes: notes.notes ?? "",
        mnemonic: notes.mnemonic ?? "",
      });
      setLoaded(true);
      setStatus("Personal details saved. Today’s extra-word selection stays the same.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  function setRating(field: "importance" | "usefulness", value: string) {
    setForm((current) => ({ ...current, [field]: value === "" ? null : Number(value) }));
  }

  return (
    <div className="word-personal-data !m-0">
      <button type="button" className="word-personal-toggle" aria-expanded={open} onClick={() => void toggle()}>
        {open ? "Close editor" : "Edit details"}
      </button>
      {open ? (
        <div className="word-personal-editor" aria-label={`Personal details for ${wordText}`}>
          {loading ? <p className="personal-data-hint">Loading your private details…</p> : null}
          {error ? <p className="personal-data-error" role="alert">{error}</p> : null}
          {!loading && !error && loaded ? (
            <>
              <p className="personal-data-hint">Only you can see these details. Ratings influence daily extra-word selection.</p>
              <div className="personal-data-ratings">
                <label>
                  Importance
                  <select disabled={saving} value={form.importance ?? ""} onChange={(event) => setRating("importance", event.target.value)}>
                    <option value="">Not rated</option>
                    {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                  </select>
                </label>
                <label>
                  Usefulness
                  <select disabled={saving} value={form.usefulness ?? ""} onChange={(event) => setRating("usefulness", event.target.value)}>
                    <option value="">Not rated</option>
                    {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                  </select>
                </label>
              </div>
              <label className="personal-data-field">
                Private note
                <textarea disabled={saving} maxLength={5000} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Where did you see this word?" />
                <small>{form.notes.length}/5000</small>
              </label>
              <label className="personal-data-field">
                Mnemonic
                <textarea disabled={saving} maxLength={5000} value={form.mnemonic} onChange={(event) => setForm((current) => ({ ...current, mnemonic: event.target.value }))} placeholder="Add a memory aid" />
                <small>{form.mnemonic.length}/5000</small>
              </label>
              {status ? <p className="personal-data-status" role="status">{status}</p> : null}
              <div className="personal-data-actions">
                <button type="button" className="button button-primary button-small" disabled={saving} onClick={() => void persist(form)}>
                  {saving ? "Saving…" : "Save details"}
                </button>
                <button type="button" className="button button-quiet button-small" disabled={saving} onClick={() => {
                  setForm(emptyForm);
                  void persist(emptyForm);
                }}>
                  Clear all
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
