export type IconKind =
  | "book"
  | "spark"
  | "history"
  | "search"
  | "plus"
  | "arrow"
  | "close"
  | "logout"
  | "home"
  | "grammar"
  | "teacher"
  | "admin"
  | "calendar";

export function CardIcon({ kind, className }: { kind: IconKind; className?: string }) {
  const paths: Record<typeof kind, string> = {
    book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z M4 5.5v16 M8 7h8 M8 11h8",
    spark:
      "m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2z M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z",
    history: "M3 12a9 9 0 1 0 2.6-6.4L3 8 M3 3v5h5 M12 7v5l3 2",
    search: "m20 20-4.5-4.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z",
    plus: "M12 5v14 M5 12h14",
    arrow: "M5 12h14 M13 6l6 6-6 6",
    close: "M6 6l12 12 M18 6 6 18",
    logout: "M10 17l5-5-5-5 M15 12H3 M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6",
    home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    grammar: "M4 5h16 M4 10h11 M4 15h16 M4 20h11 M18 8v4 M16 10h4",
    teacher: "M12 3 3 8l9 5 9-5-9-5z M7 10.2V16c3 2.5 7 2.5 10 0v-5.8 M21 8v7",
    admin: "M12 3 19 6v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M9 12l2 2 4-4",
    calendar: "M7 3v3 M17 3v3 M4 9h16 M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1z M8 13h3 M8 16h3 M14 13h2",
  };
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
