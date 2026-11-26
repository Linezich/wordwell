"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/auth-provider";
import { ApiError, errorMessage, isAborted } from "../../../shared/api/http";
import { getAdminLanguages } from "../../administration/api";
import { getAuthoringDocument, saveAuthoringDocument, savePersonalVocabularyCard, publishAuthoringDocument, createPersonalVocabularyCard, getVocabularyCategories, type VocabularyVisibility } from "./api";
import { EditorButton, EditorSection, Field, inputStyle } from "./editor-controls";
import { LearnerPreview } from "./learner-preview";
import { QuestionBuilder } from "./question-builder";
import { newQuestion, normalizeContent, partsOfSpeech, validateContent, type AuthoringDocument, type FieldErrors, type VocabularyContent, type QuestionType } from "./types";

const sections = ["Word", "Meanings", "Examples", "Questions", "Preview"] as const;
type Section = typeof sections[number];
export function VocabularyEditor({ wordId = null, personal = false }: { wordId?: string | null; personal?: boolean }) {
  const { user, initializing } = useAuth();
  const router = useRouter();
  const allowed = personal || wordId
    ? user?.permissions?.includes("vocabulary.view")
    : user?.permissions?.includes("vocabulary.create");
  useEffect(() => { if (!initializing && !user) router.replace("/login"); }, [initializing, user, router]);
  if (initializing) return <main className="p-8 text-base">Restoring your session…</main>;
  if (!user) return null;
  if (!allowed) return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">Vocabulary editor</h1><p className="my-5">Your account doesn’t have permission to author vocabulary.</p><EditorButton onClick={() => router.push("/app/today")}>Back to learning space</EditorButton></main>;
  return <EditorWorkspace key={`${user.id}:${wordId ?? "new"}:${personal ? "personal" : "shared"}`} wordId={wordId} userId={user.id} canPublish={user.permissions?.includes("vocabulary.publish") ?? false} personal={personal} />;
}
function EditorWorkspace({ wordId, userId, canPublish, personal }: { wordId: string | null; userId: string; canPublish: boolean; personal: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [document, setDocument] = useState<AuthoringDocument | null>(null);
  const [content, setContent] = useState<VocabularyContent | null>(null);
  const [visibility, setVisibility] = useState<VocabularyVisibility>("PUBLIC");
  const [saved, setSaved] = useState("");
  const [section, setSection] = useState<Section>("Word");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "publish" | "autosave" | null>(null);
  const [conflict, setConflict] = useState(false);
  const [autosavePaused, setAutosavePaused] = useState(false);
  const pending = useRef(false);
  const dragIndex = useRef<number | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const languages = useQuery({ queryKey: ["vocabulary-editor-languages", userId], queryFn: ({ signal }) => getAdminLanguages(signal) });
  const categories = useQuery({ queryKey: ["vocabulary-categories"], queryFn: ({ signal }) => getVocabularyCategories(signal) });
  const dirty = content !== null && JSON.stringify(content) !== saved;
  const privateCard = document?.status === "PERSONAL" || document?.status === "SUBMITTED";
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError(null);
    async function load() {
      try {
        if (wordId) {
          const value = await getAuthoringDocument(wordId, controller.signal);
          if (controller.signal.aborted) return;
          setDocument(value); setContent(value.content); setSaved(JSON.stringify(value.content));
        } else {
          const empty: VocabularyContent = { text: "", languageId: "", level: null, pronunciation: { us: "", uk: "" }, imageUrl: "", imageAlt: "", definitions: [{ id: crypto.randomUUID(), partOfSpeech: "NOUN", meaning: "" }], translations: [], examples: [], categoryIds: [], questions: [] };
          setContent(empty); setSaved(JSON.stringify(empty));
        }
      } catch (cause) { if (!controller.signal.aborted && !isAborted(cause)) setLoadError(errorMessage(cause)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [wordId, loadVersion]);
  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) { if (dirtyRef.current || pending.current) { event.preventDefault(); event.returnValue = ""; } }
    function beforeLink(event: MouseEvent) {
      if ((!dirtyRef.current && !pending.current) || event.defaultPrevented || !(event.target instanceof Element)) return;
      const link = event.target.closest("a[href]");
      if (link && !window.confirm("Leave the editor? Unsaved changes will be lost.")) { event.preventDefault(); event.stopPropagation(); }
    }
    window.addEventListener("beforeunload", beforeUnload);
    window.document.addEventListener("click", beforeLink, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); window.document.removeEventListener("click", beforeLink, true); };
  }, []);
  const exit = useCallback(() => {
    if (pending.current) return;
    if (!dirtyRef.current || window.confirm("Leave the editor? Unsaved changes will be lost.")) router.push("/app/today");
  }, [router]);
  function update(next: VocabularyContent) { setContent(next); setMessage(null); }
  function showFailure(cause: unknown) {
    setError(errorMessage(cause));
    if (cause instanceof ApiError && cause.status === 409) { setConflict(true); setAutosavePaused(true); }
    if (cause instanceof ApiError && cause.body && typeof cause.body === "object" && "errors" in cause.body && Array.isArray(cause.body.errors)) {
      const next: FieldErrors = {};
      for (const issue of cause.body.errors) {
        if (!issue || typeof issue !== "object" || !("message" in issue) || typeof issue.message !== "string") continue;
        const path = "path" in issue && Array.isArray(issue.path) ? issue.path.join(".").replace(/^content\./, "") : "field" in issue ? String(issue.field).replace(/^content\./, "") : "";
        if (path) next[path] = issue.message;
      }
      setErrors(next);
    }
  }
  async function save(publish = false) {
    if (!content || pending.current) return;
    const normalized = normalizeContent(content);
    const validation = validateContent(normalized, personal || privateCard || publish);
    setErrors(validation); setError(null); setMessage(null);
    if (Object.keys(validation).length) { setShowChecklist(true); return; }
    pending.current = true; setBusy(publish ? "publish" : "save");
    try {
      if (personal) {
        const next = await createPersonalVocabularyCard(normalized, visibility);
        setDocument(next); setContent(next.content); setSaved(JSON.stringify(next.content)); dirtyRef.current = false;
        setMessage(next.status === "PUBLISHED" ? "Published immediately. This card is now in the shared vocabulary catalog." : next.status === "SUBMITTED" ? "Public card created and sent for review. It will appear in the shared catalog after approval." : "Private card saved to your study list. Only you can see it.");
        setShowChecklist(false);
        await queryClient.invalidateQueries({ queryKey: ["inventory", userId] });
        await queryClient.invalidateQueries({ queryKey: ["knowledge-map", userId] });
        await queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] });
        await queryClient.invalidateQueries({ queryKey: ["administration", userId, "words"] });
        return;
      }
      if (privateCard && document) {
        const next = await savePersonalVocabularyCard(document.wordId, document.revisionId, normalized);
        setDocument(next); setContent(next.content); setSaved(JSON.stringify(next.content)); dirtyRef.current = false;
        setMessage(next.status === "SUBMITTED" ? "Card saved. It remains out of the shared catalog while publication review is pending." : "Private card saved to your study list.");
        setShowChecklist(false); setAutosavePaused(false); setConflict(false);
        await queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] });
        await queryClient.invalidateQueries({ queryKey: ["inventory", userId] });
        await queryClient.invalidateQueries({ queryKey: ["knowledge-map", userId] });
        await queryClient.invalidateQueries({ queryKey: ["administration", userId, "words"] });
        await queryClient.invalidateQueries({ queryKey: ["administration", userId, "word", document.wordId] });
        return;
      }
      let next = document;
      if (!next || dirty || next.revisionId === null) {
        next = await saveAuthoringDocument(document?.wordId ?? wordId, document?.revisionId ?? null, normalized);
        setDocument(next); setContent(next.content); setSaved(JSON.stringify(next.content)); dirtyRef.current = false;
      }
      if (publish && next.revisionId) {
        next = await publishAuthoringDocument(next.wordId, next.revisionId);
        setDocument(next); setContent(next.content); setSaved(JSON.stringify(next.content));
      }
      setMessage(publish ? "Published. The word and its questions are ready for learners." : next.status === "PUBLISHED" ? "Draft saved. Learners still see the published version." : "Draft saved. You can return to finish it later.");
      setShowChecklist(false); setAutosavePaused(false); setConflict(false);
      await queryClient.invalidateQueries({ queryKey: ["administration", userId, "words"] });
      await queryClient.invalidateQueries({ queryKey: ["administration", userId, "word", next.wordId] });
      await queryClient.invalidateQueries({ queryKey: ["inventory", userId] });
      await queryClient.invalidateQueries({ queryKey: ["knowledge-map", userId] });
      if (!wordId) router.replace(`/app/vocabulary/${next.wordId}/edit`);
    } catch (cause) { showFailure(cause); }
    finally { pending.current = false; setBusy(null); }
  }
  useEffect(() => {
    if (!wordId || !document || !content || !dirty || busy || autosavePaused || loading) return;
    const snapshot = content;
    const normalized = normalizeContent(snapshot);
    if (Object.keys(validateContent(normalized, document.status === "PERSONAL" || document.status === "SUBMITTED")).length) return;
    const baseRevisionId = document.revisionId;
    const timer = window.setTimeout(async () => {
      if (pending.current) return;
      pending.current = true; setBusy("autosave");
      try {
        const next = document.status === "PERSONAL" || document.status === "SUBMITTED"
          ? await savePersonalVocabularyCard(wordId, baseRevisionId, normalized)
          : await saveAuthoringDocument(wordId, baseRevisionId, normalized);
        setDocument(next); setSaved(JSON.stringify(next.content));
        setContent((current) => JSON.stringify(current) === JSON.stringify(snapshot) ? next.content : current);
        setMessage(next.status === "PERSONAL" || next.status === "SUBMITTED" ? "Private card saved automatically." : "Draft saved automatically.");
        void queryClient.invalidateQueries({ queryKey: ["administration", userId, "words"] });
        if (next.status === "PERSONAL" || next.status === "SUBMITTED") {
          void queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] });
          void queryClient.invalidateQueries({ queryKey: ["inventory", userId] });
          void queryClient.invalidateQueries({ queryKey: ["knowledge-map", userId] });
        }
      } catch (cause) {
        setAutosavePaused(true); showFailure(cause);
      } finally { pending.current = false; setBusy(null); }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [wordId, document, content, dirty, busy, autosavePaused, loading, queryClient, userId]);

  function moveQuestion(from: number, to: number) {
    if (!content || to < 0 || to >= content.questions.length || from === to) return;
    const questions = [...content.questions]; const [moving] = questions.splice(from, 1); questions.splice(to, 0, moving);
    update({ ...content, questions });
  }
  function addQuestion(type: QuestionType) { if (content) update({ ...content, questions: [...content.questions, newQuestion(type, content)] }); }
  const checklist = content ? validateContent(normalizeContent(content), true) : {};
  const goToError = (path: string) => { setSection(path.startsWith("questions") ? "Questions" : path.startsWith("examples") ? "Examples" : path.startsWith("definitions") || path.startsWith("translations") ? "Meanings" : "Word"); };
  return <div className="min-h-dvh w-full bg-[#f3f6ef] text-[#293f34] [overflow-wrap:break-word]">
    <header className="sticky top-0 z-20 bg-[#f3f6ef] px-4 py-4 sm:px-8"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><EditorButton onClick={exit} disabled={!!busy}>← Learning space</EditorButton><div className="flex flex-wrap items-center gap-2"><span role="status" className="mr-1 text-sm text-[#647465]">{busy ? busy === "publish" ? "Publishing…" : "Saving…" : dirty ? "Unsaved changes" : document ? `Revision ${document.revision} · ${document.revisionStatus.toLowerCase()}` : personal ? "Personal card" : "New word"}</span><EditorButton disabled={!!busy || loading || !content || (personal && !!document)} onClick={() => void save()}>{personal && document ? "Card saved" : privateCard ? "Save private card" : personal ? "Save personal card" : "Save draft"}</EditorButton>{canPublish && !privateCard ? <EditorButton primary disabled={!!busy || loading || !content} onClick={() => { setShowChecklist(true); setSection("Preview"); }}>Review & publish</EditorButton> : null}</div></div></header>
    <main className="mx-auto grid w-full max-w-7xl min-w-0 gap-6 px-4 pb-12 pt-4 sm:px-8">
      <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{personal ? "Create vocabulary card" : privateCard ? "Edit private card" : wordId ? "Edit vocabulary" : "Create vocabulary"}</h1><p className="mt-2 max-w-2xl text-base leading-7 text-[#647465]">{personal ? "Choose whether your card should join the shared catalog or stay private." : privateCard ? "This card belongs to your study list. Its publication request is handled according to your publishing access." : "Build the word, give it context, and write the questions learners will practice."}</p><p className="mt-1 text-sm leading-6 text-[#647465]">{personal ? "Public is selected by default. Publishers publish immediately; other accounts send public cards for review." : privateCard ? autosavePaused ? "Autosave paused. Resolve the error, then save your card." : "Changes save automatically." : wordId ? autosavePaused ? "Autosave paused. Resolve the error, then use Save draft to resume." : "Changes save automatically after a short pause." : "Save your first draft to enable automatic saving."}</p></div>
      {loadError ? <div role="alert" className="grid justify-items-start gap-4 rounded-2xl bg-white p-6"><p>{loadError}</p><EditorButton onClick={() => setLoadVersion((v) => v + 1)}>Retry loading</EditorButton></div> : null}
      {error ? <p role="alert" className="rounded-xl bg-[#fbece8] p-4 text-sm leading-6 text-[#8d3d34]">{error}</p> : null}
      {conflict ? <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4"><p className="text-sm">Another change conflicts with this draft. Reloading replaces your unsaved edits.</p><EditorButton disabled={!!busy} onClick={() => { if (window.confirm("Discard unsaved edits and load the latest revision?")) { setError(null); setConflict(false); setAutosavePaused(false); setLoadVersion((v) => v + 1); } }}>Reload latest revision</EditorButton></div> : null}
      {message ? <p role="status" className="rounded-xl bg-[#e0edda] p-4 text-sm leading-6">{message}</p> : null}
      {loading ? <p role="status" className="rounded-2xl bg-white p-8">Loading your vocabulary editor…</p> : content ? <>
        <nav aria-label="Vocabulary editor sections" className="flex min-w-0 gap-1 overflow-x-auto rounded-xl bg-[#e8eee3] p-1">{sections.map((name) => <button key={name} type="button" aria-current={section === name ? "step" : undefined} onClick={() => setSection(name)} className={`min-h-11 shrink-0 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#427458] ${section === name ? "bg-white text-[#293f34]" : "text-[#647465] hover:text-[#293f34]"}`}>{name}{name === "Questions" && content.questions.length ? ` (${content.questions.length})` : ""}</button>)}</nav>
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)]">
          <fieldset disabled={busy === "save" || busy === "publish" || (personal && !!document)} className="grid min-w-0 gap-6 border-0 p-0">
            {section === "Word" ? <EditorSection title="Word information" description="Start with the word or phrase and its language.">
              <Field label="Word or phrase" error={errors.text}><input className={inputStyle} maxLength={100} value={content.text} onChange={(e) => update({ ...content, text: e.target.value })} placeholder="For example, orchard" /></Field>
              <section className="grid gap-3 rounded-xl bg-[#f1f5ed] p-4" aria-label="Optional word image"><div><h3 className="text-sm font-semibold">Optional image</h3><p className="mt-1 text-sm leading-6 text-[#647465]">Add an HTTPS image address. The app does not fetch or store external files.</p></div>{content.imageUrl ? <><img src={content.imageUrl} alt={content.imageAlt} referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; const fallback = event.currentTarget.nextElementSibling; if (fallback) fallback.removeAttribute("hidden"); }} className="max-h-56 w-full rounded-xl object-contain bg-white" /><p hidden className="text-sm text-[#748477]">Image unavailable. Check the HTTPS address.</p></> : null}<Field label="HTTPS image URL" error={errors.imageUrl}><input className={inputStyle} type="url" maxLength={2048} value={content.imageUrl} onChange={(event) => update({ ...content, imageUrl: event.target.value })} placeholder="https://example.com/image.jpg" /></Field><Field label="Image description (alt text)" error={errors.imageAlt}><input className={inputStyle} maxLength={200} value={content.imageAlt} onChange={(event) => update({ ...content, imageAlt: event.target.value })} placeholder="Describe what the image shows" /></Field>{content.imageUrl ? <EditorButton onClick={() => update({ ...content, imageUrl: "", imageAlt: "" })}>Remove image</EditorButton> : null}</section>
              {personal && !document ? <div className="grid gap-2 rounded-xl bg-[#f1f5ed] p-4"><Field label="Visibility"><select className={inputStyle} value={visibility} onChange={(event) => setVisibility(event.target.value as VocabularyVisibility)}><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option></select></Field><p className="text-sm leading-6 text-[#647465]">{visibility === "PRIVATE" ? "Only you can see this card." : canPublish ? "Your publishing access means this card will be public as soon as you save it." : "This card will be sent for approval, then appear in the shared catalog."}</p></div> : null}
              <div className="grid gap-5 sm:grid-cols-2"><Field label="Language" error={errors.languageId}><select className={inputStyle} value={content.languageId} onChange={(e) => update({ ...content, languageId: e.target.value })}><option value="">Choose a language</option>{languages.data?.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.code})</option>)}</select></Field><Field label="Level (optional)"><select className={inputStyle} value={content.level ?? ""} onChange={(e) => update({ ...content, level: e.target.value || null })}><option value="">No level</option>{content.level && !["A1", "A2", "B1", "B2", "C1", "C2"].includes(content.level) ? <option value={content.level}>{content.level} (existing custom level)</option> : null}{["A1", "A2", "B1", "B2", "C1", "C2"].map((level) => <option key={level} value={level}>{level}</option>)}</select></Field></div>
              <fieldset className="grid gap-3 rounded-xl bg-[#f1f5ed] p-4"><legend className="px-1 text-sm font-semibold">Categories</legend><p className="text-sm leading-6 text-[#647465]">Choose topics that help learners browse and group this word. <Link href="/app/vocabulary/categories" className="font-semibold underline">Manage categories</Link></p>{categories.error ? <p role="alert" className="text-sm text-[#9b3b35]">{errorMessage(categories.error)} <button type="button" className="font-semibold underline" onClick={() => void categories.refetch()}>Retry</button></p> : categories.isPending ? <p role="status" className="text-sm text-[#647465]">Loading categories…</p> : !categories.data?.items.length ? <p className="text-sm text-[#647465]">No categories are available yet. An editor can add the first categories from the management page.</p> : <div className="grid gap-2 sm:grid-cols-2">{categories.data.items.map((category) => <label key={category.id} className="flex min-h-11 items-start gap-3 rounded-lg bg-white px-3 py-2.5 text-sm"><input type="checkbox" checked={content.categoryIds.includes(category.id)} disabled={!content.categoryIds.includes(category.id) && content.categoryIds.length >= 20} onChange={(event) => update({ ...content, categoryIds: event.target.checked ? [...content.categoryIds, category.id] : content.categoryIds.filter((id) => id !== category.id) })} className="mt-0.5 size-4 shrink-0 accent-[#356447]" /><span className="min-w-0"><span className="block font-medium">{category.name}</span>{category.description ? <span className="mt-0.5 block text-xs leading-5 text-[#748477]">{category.description}</span> : null}</span></label>)}</div>}{content.categoryIds.length >= 20 ? <p className="text-xs text-[#748477]">You can assign up to 20 categories to one card.</p> : null}</fieldset>
              <div className="grid gap-5 rounded-xl bg-[#f1f5ed] p-4 sm:grid-cols-2"><p className="sm:col-span-2 text-sm leading-6 text-[#647465]">Enter broad English IPA, with stress marks where needed, for example /ˈɔːrtʃərd/. The player uses this transcription for the chosen accent; if it contains an unsupported symbol, it reads the word spelling instead.</p><Field label="American pronunciation (IPA)"><input className={inputStyle} maxLength={100} value={content.pronunciation.us} onChange={(e) => update({ ...content, pronunciation: { ...content.pronunciation, us: e.target.value } })} placeholder="/ˈɔːrtʃərd/" /></Field><Field label="British pronunciation (IPA)"><input className={inputStyle} maxLength={100} value={content.pronunciation.uk} onChange={(e) => update({ ...content, pronunciation: { ...content.pronunciation, uk: e.target.value } })} placeholder="/ˈɔːtʃəd/" /></Field></div>
              {languages.error ? <div role="alert" className="grid justify-items-start gap-3 text-sm"><p>{errorMessage(languages.error)}</p><EditorButton onClick={() => void languages.refetch()}>Retry languages</EditorButton></div> : languages.isPending ? <p role="status" className="text-sm">Loading languages…</p> : !languages.data?.length ? <p className="text-sm">No languages are configured. Add a language before saving a word.</p> : null}
              <p className="rounded-xl bg-[#f1f5ed] p-4 text-sm leading-6">{privateCard ? document?.status === "SUBMITTED" ? "This card is waiting for publication review." : "This card is private in your study list." : document?.status === "PUBLISHED" ? "You’re editing a draft revision. Published content stays available until you publish these changes." : "Drafts can contain unfinished meanings and questions. Publication checks that the content is ready."}</p>
            </EditorSection> : null}
            {section === "Meanings" ? <>
              <EditorSection title="Meanings" description="Keep distinct meanings separate so each question can target the right one." action={<EditorButton disabled={content.definitions.length >= 30} onClick={() => update({ ...content, definitions: [...content.definitions, { id: crypto.randomUUID(), partOfSpeech: "NOUN", meaning: "" }] })}>Add meaning</EditorButton>}>
                {errors.definitions ? <p role="alert" className="text-sm text-[#9b3b35]">{errors.definitions}</p> : null}
                {content.definitions.map((d, i) => <div key={d.id} className="grid gap-4 rounded-xl bg-[#f4f7f1] p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-medium">Meaning {i + 1}</h3><button type="button" className="min-h-10 px-2 text-sm text-[#647465]" onClick={() => { if (content.questions.some((q) => q.definitionId === d.id) && !window.confirm("Questions use this meaning. Remove it and choose another meaning for those questions?")) return; update({ ...content, definitions: content.definitions.filter((v) => v.id !== d.id), questions: content.questions.map((q) => q.definitionId === d.id ? { ...q, definitionId: null } : q) }); }}>Remove</button></div><Field label="Part of speech" error={errors[`definitions.${i}.partOfSpeech`]}><select className={inputStyle} value={d.partOfSpeech} onChange={(e) => update({ ...content, definitions: content.definitions.map((v) => v.id === d.id ? { ...v, partOfSpeech: e.target.value } : v) })}>{!(partsOfSpeech as readonly string[]).includes(d.partOfSpeech) ? <option value={d.partOfSpeech}>{d.partOfSpeech} (choose a supported value)</option> : null}{partsOfSpeech.map((p) => <option key={p} value={p}>{p.toLowerCase()}</option>)}</select></Field><Field label="Definition" error={errors[`definitions.${i}.meaning`]}><textarea className={inputStyle} rows={3} maxLength={4000} value={d.meaning} onChange={(e) => update({ ...content, definitions: content.definitions.map((v) => v.id === d.id ? { ...v, meaning: e.target.value } : v) })} placeholder="Explain this meaning clearly" /></Field></div>)}
              </EditorSection>
              <EditorSection title="Translations" description="Add translations in the languages your learners use." action={<EditorButton disabled={!languages.data?.length || content.translations.length >= 50} onClick={() => update({ ...content, translations: [...content.translations, { languageId: languages.data?.[0]?.id ?? "", text: "" }] })}>Add translation</EditorButton>}>
                {!content.translations.length ? <p className="text-sm text-[#647465]">Translations are optional.</p> : null}
                {content.translations.map((t, i) => <div key={i} className="grid gap-3 rounded-xl bg-[#f4f7f1] p-4"><div className="flex justify-end"><EditorButton onClick={() => update({ ...content, translations: content.translations.filter((_, n) => n !== i) })}>Remove</EditorButton></div><Field label="Translation language"><select className={inputStyle} value={t.languageId} onChange={(e) => update({ ...content, translations: content.translations.map((v, n) => n === i ? { ...v, languageId: e.target.value } : v) })}>{languages.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field><Field label="Translation" error={errors[`translations.${i}.text`]}><input dir="auto" className={inputStyle} maxLength={2000} value={t.text} onChange={(e) => update({ ...content, translations: content.translations.map((v, n) => n === i ? { ...v, text: e.target.value } : v) })} /></Field></div>)}
              </EditorSection>
            </> : null}
            {section === "Examples" ? <EditorSection title="Examples in context" description="Show how the word is used, with an optional translation." action={<EditorButton disabled={content.examples.length >= 50} onClick={() => update({ ...content, examples: [...content.examples, { sentence: "", translation: "" }] })}>Add example</EditorButton>}>
              {!content.examples.length ? <p className="text-sm leading-6 text-[#647465]">No examples yet. A short, natural sentence can help learners understand the word.</p> : null}
              {content.examples.map((example, i) => <div key={i} className="grid gap-4 rounded-xl bg-[#f4f7f1] p-4"><div className="flex justify-end"><EditorButton onClick={() => update({ ...content, examples: content.examples.filter((_, n) => n !== i) })}>Remove</EditorButton></div><Field label="Example sentence" error={errors[`examples.${i}.sentence`]}><textarea className={inputStyle} rows={2} maxLength={4000} value={example.sentence} onChange={(e) => update({ ...content, examples: content.examples.map((v, n) => n === i ? { ...v, sentence: e.target.value } : v) })} /></Field><Field label="Translation (optional)"><textarea dir="auto" className={inputStyle} rows={2} maxLength={4000} value={example.translation} onChange={(e) => update({ ...content, examples: content.examples.map((v, n) => n === i ? { ...v, translation: e.target.value } : v) })} /></Field></div>)}
            </EditorSection> : null}
            {section === "Questions" ? <EditorSection title="Practice questions" description="Write your own options. Choose one correct answer and the meaning it practices.">
              <div className="flex flex-wrap gap-2">{(["RECALL", "MEANING_CHOICE", "REVERSE_CHOICE"] as QuestionType[]).map((type) => <EditorButton key={type} disabled={content.questions.length >= 50} onClick={() => addQuestion(type)}>{type === "RECALL" ? "Add recall" : type === "MEANING_CHOICE" ? "Add meaning quiz" : "Add reverse quiz"}</EditorButton>)}</div>
              {!content.questions.length ? <p className="rounded-xl bg-[#f1f5ed] p-5 text-sm leading-6">Add a recall question or a four-option quiz. Questions can be reordered or disabled without deleting them.</p> : null}
              {content.questions.map((question, i) => <div key={question.id} draggable={!busy} onDragStart={(event) => { if ((event.target as HTMLElement).closest("input,textarea,select,button")) { event.preventDefault(); return; } dragIndex.current = i; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", question.id); }} onDragEnd={() => { dragIndex.current = null; }} onDragOver={(event) => { if (dragIndex.current !== null) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (dragIndex.current !== null) moveQuestion(dragIndex.current, i); dragIndex.current = null; }} className="min-w-0 cursor-grab transition-opacity active:cursor-grabbing motion-reduce:transition-none"><QuestionBuilder question={question} content={content} index={i} total={content.questions.length} errors={errors} onMove={(direction) => moveQuestion(i, i + direction)} onRemove={() => update({ ...content, questions: content.questions.filter((q) => q.id !== question.id) })} onChange={(next) => update({ ...content, questions: content.questions.map((q) => q.id === next.id ? next : q) })} /></div>)}
            </EditorSection> : null}
            {section === "Preview" ? <EditorSection title={personal ? "Preview your card" : "Review your vocabulary"} description={personal ? "Check the card and its visibility before saving." : "Check the card, try the questions, and resolve any publication blockers."}>
              {Object.keys(checklist).length ? <ul className="grid gap-2">{Object.entries(checklist).map(([path, text]) => <li key={path}><button type="button" className="min-h-11 rounded-lg bg-[#fbece8] px-4 py-3 text-left text-sm leading-6 text-[#8d3d34]" onClick={() => { setErrors(checklist); goToError(path); }}>{text} →</button></li>)}</ul> : <p className="rounded-xl bg-[#e0edda] p-4 text-sm leading-6">{personal ? visibility === "PRIVATE" ? "This card will be saved privately." : canPublish ? "This card will publish immediately." : "This card will be submitted for publication review." : "Ready to publish: the word and enabled questions pass the content checks."}</p>}
              {!content.questions.some((q) => q.enabled) ? <p className="text-sm leading-6 text-[#647465]">No enabled questions yet. Learners can still use the standard recall and automatically generated quiz.</p> : null}
              <div className="lg:hidden"><LearnerPreview content={content} /></div>
              {personal ? <EditorButton primary disabled={!!busy || !!document || Object.keys(checklist).length > 0} onClick={() => void save()}>{document ? "Personal card saved" : "Save personal card"}</EditorButton> : privateCard ? <EditorButton primary disabled={!!busy || Object.keys(checklist).length > 0} onClick={() => void save()}>Save private card</EditorButton> : canPublish ? <EditorButton primary disabled={!!busy || Object.keys(checklist).length > 0} onClick={() => void save(true)}>{busy === "publish" ? "Publishing…" : document?.status === "PUBLISHED" ? "Publish updated version" : "Publish word & questions"}</EditorButton> : <p className="text-sm">Your account can save drafts. A publisher can review and publish them.</p>}
            </EditorSection> : null}
            {showChecklist && section !== "Preview" ? <div role="alert" className="rounded-xl bg-white p-5 text-sm leading-6"><p>Some fields need attention.</p><EditorButton onClick={() => setSection("Preview")} className="mt-3">View checklist</EditorButton></div> : null}
          </fieldset>
          <aside className="sticky top-28 hidden min-w-0 rounded-2xl bg-white p-6 lg:block"><LearnerPreview content={content} /></aside>
        </div>
      </> : null}
    </main>
  </div>;
}
