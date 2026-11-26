"use client";
import { EditorButton, Field, inputStyle } from "./editor-controls";
import { questionLabels, type VocabularyContent, type VocabularyQuestion, type FieldErrors } from "./types";
export function QuestionBuilder({ question, content, index, errors, onChange, onMove, onRemove, total }: {
  question: VocabularyQuestion; content: VocabularyContent; index: number; errors: FieldErrors;
  onChange: (question: VocabularyQuestion) => void; onMove: (direction: number) => void; onRemove: () => void; total: number;
}) {
  const key = `questions.${index}`;
  const target = content.definitions.find((d) => d.id === question.definitionId);
  const defaultPrompt = question.type === "REVERSE_CHOICE" ? target?.meaning ?? "" : content.text;
  return <article className="grid min-w-0 gap-5 rounded-2xl bg-[#f4f7f1] p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-base font-semibold text-[#293f34]">{questionLabels[question.type]}</h3><div className="flex flex-wrap items-center gap-2">
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={question.enabled} onChange={(e) => onChange({ ...question, enabled: e.target.checked })} />Enabled</label>
      <button type="button" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)} className="size-10 rounded-lg bg-white disabled:opacity-30">↑</button>
      <button type="button" aria-label={`Move question ${index + 1} down`} disabled={index === total - 1} onClick={() => onMove(1)} className="size-10 rounded-lg bg-white disabled:opacity-30">↓</button>
      <EditorButton onClick={onRemove}>Remove</EditorButton>
    </div></div>
    <Field label="Meaning being practiced" error={errors[`${key}.definitionId`]}><select className={inputStyle} value={question.definitionId ?? ""} onChange={(e) => onChange({ ...question, definitionId: e.target.value || null })}><option value="">Choose a meaning</option>{content.definitions.map((d, i) => <option key={d.id} value={d.id}>{d.meaning || `Meaning ${i + 1}`}</option>)}</select></Field>
    <Field label="Question prompt (optional)"><textarea className={inputStyle} rows={2} maxLength={4000} value={question.prompt} placeholder={defaultPrompt || "Uses the word or selected meaning"} onChange={(e) => onChange({ ...question, prompt: e.target.value })} /></Field>
    {question.type !== "RECALL" ? <fieldset className="grid min-w-0 gap-3"><legend className="mb-2 text-sm font-semibold">Four answers · select the correct one</legend>{question.options.map((option, i) => <div key={option.id} className="flex min-w-0 items-center gap-3"><input aria-label={`Option ${String.fromCharCode(65 + i)} is correct`} type="radio" name={`correct-${question.id}`} checked={question.correctOptionId === option.id} onChange={() => onChange({ ...question, correctOptionId: option.id })} className="size-5 shrink-0 accent-[#376a4d]" /><input aria-label={`Option ${String.fromCharCode(65 + i)}`} maxLength={2000} placeholder={`Option ${String.fromCharCode(65 + i)}`} className={inputStyle} value={option.text} onChange={(e) => onChange({ ...question, options: question.options.map((o) => o.id === option.id ? { ...o, text: e.target.value } : o) })} /></div>)}{errors[`${key}.options`] || errors[`${key}.correctOptionId`] ? <p role="alert" className="text-sm text-[#9b3b35]">{errors[`${key}.options`] || errors[`${key}.correctOptionId`]}</p> : null}</fieldset> : <p className="rounded-xl bg-white p-4 text-sm leading-6 text-[#526753]">Learners reveal the selected meaning, then choose “I know this” or “I don’t know yet.”</p>}
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Hint (optional)"><textarea maxLength={2000} className={inputStyle} rows={2} value={question.hint} onChange={(e) => onChange({ ...question, hint: e.target.value })} /></Field><Field label="Explanation after answering (optional)"><textarea maxLength={4000} className={inputStyle} rows={2} value={question.explanation} onChange={(e) => onChange({ ...question, explanation: e.target.value })} /></Field></div>
  </article>;
}
