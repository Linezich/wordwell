import { CardIcon } from "./icon";
export type NoticeValue = { tone: "success" | "error" | "info"; text: string };
export function Notice({
  value,
  onDismiss,
}: {
  value: NoticeValue | null;
  onDismiss?: () => void;
}) {
  if (!value) return null;
  return (
    <div
      className={`global-notice notice-${value.tone}`}
      role={value.tone === "error" ? "alert" : "status"}
    >
      <span>{value.text}</span>
      {onDismiss && (
        <button
          className="notice-close"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          <CardIcon kind="close" />
        </button>
      )}
    </div>
  );
}
