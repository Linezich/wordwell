import type { ReactNode, ButtonHTMLAttributes } from "react";
export const inputStyle = "w-full min-w-0 rounded-xl border border-[#d5dfd4] bg-white px-3 py-2.5 text-base text-[#293f34] outline-none transition-colors placeholder:text-[#819083] focus:border-[#427458] focus:ring-2 focus:ring-[#dcebdd] disabled:opacity-60";
export function EditorButton({ primary = false, children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" {...props} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#427458] disabled:cursor-not-allowed disabled:opacity-45 ${primary ? "bg-[#376a4d] text-white hover:bg-[#29553d]" : "bg-[#edf2eb] text-[#365140] hover:bg-[#e1eadd]"} ${className}`}>{children}</button>;
}
export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-2 text-sm font-medium text-[#354d3d]">{label}{children}{error ? <span role="alert" className="text-sm font-normal text-[#9b3b35]">{error}</span> : null}</label>;
}
export function EditorSection({ title, description, action, children }: { title: string; description: string; action?: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl bg-white p-5 sm:p-7"><div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight text-[#293f34]">{title}</h2><p className="mt-1 text-sm leading-6 text-[#647465]">{description}</p></div>{action}</div><div className="grid min-w-0 gap-5">{children}</div></section>;
}
