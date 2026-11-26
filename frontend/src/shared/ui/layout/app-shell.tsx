import type { ReactNode } from "react";
import { CardIcon } from "../components/icon";
import { PracticeWorkspace } from "./practice-workspace";
import type { User } from "../../../features/auth/types";
import {
  getPlatformSection,
  isPlatformSectionAvailable,
  platformSectionList,
  type PlatformView,
} from "../../../features/navigation/sections";

export type View = PlatformView;

export function AppShell({
  user,
  view,
  onViewChange,
  onSignOut,
  focusMode = false,
  onExitFocus,
  children,
}: {
  user: User;
  view: View;
  onViewChange: (view: View) => void;
  onSignOut: () => void;
  focusMode?: boolean;
  onExitFocus?: () => void;
  children: ReactNode;
}) {
  const name =
    user.firstName?.trim() ||
    user.username?.trim() ||
    user.email?.split("@")[0] ||
    "Learner";
  const section = getPlatformSection(view);
  const navItems = platformSectionList.filter(
    (item) => item.showInNavigation && isPlatformSectionAvailable(user, item),
  );

  if (view === "practice") {
    return <PracticeWorkspace onExit={onExitFocus} onSignOut={onSignOut}>{children}</PracticeWorkspace>;
  }

  return (
    <div className="app-shell">
      <header className={`topbar${focusMode ? " justify-start gap-7" : ""}`}>
        <button
          className="brand brand-button"
          type="button"
          onClick={focusMode ? onExitFocus : () => onViewChange("home")}
          aria-label={focusMode ? "Exit word study" : "Learning space home"}
        >
          <span className="brand-mark atlas-brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span>Learning space</span>
        </button>
        {focusMode ? (
          <div className="ml-auto flex items-center gap-2 text-[10px] font-bold tracking-[1px] text-[#77867b]">
            <span className="size-[7px] rounded-full bg-[#79aa83]" />
            WORD STUDY
          </div>
        ) : null}
        <div className="topbar-right">
          {!focusMode ? (
            <span className="user-greeting">
              <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
              <span>Hi, {name}</span>
            </span>
          ) : null}
          {focusMode ? (
            <button className="button button-quiet button-small focus-exit" type="button" onClick={onExitFocus}>
              Learning space
            </button>
          ) : null}
          <button
            className="icon-button signout"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
          >
            <CardIcon kind="logout" />
          </button>
        </div>
      </header>
      <div className={`layout${focusMode ? " block min-h-[calc(100vh-72px)]" : ""}`}>
        {!focusMode || view === "words" ? (
          <aside className={`sidebar${focusMode ? " words-sidebar" : ""}`}>
            <div className="sidebar-main">
              <div className="sidebar-heading">
                <span className="sidebar-heading-mark" aria-hidden="true"><i /><i /><i /></span>
                <span><strong>Learning atlas</strong><small>A map for what comes next</small></span>
              </div>
              <p className="side-label">Your route</p>
              <nav className="side-nav" aria-label="Main navigation">
                {navItems.map((item, index) => (
                  <button
                    key={item.view}
                    className={`nav-item ${view === item.view ? "active" : ""}`}
                    aria-current={view === item.view ? "page" : undefined}
                    data-section={item.view}
                    onClick={() => onViewChange(item.view)}
                  >
                    <span className="nav-route-index" aria-hidden="true">{String(index + 1)}</span>
                    <CardIcon kind={item.icon} />
                    <span className="nav-item-label">{item.label}</span>
                    <span className="nav-item-indicator" aria-hidden="true">›</span>
                  </button>
                ))}
              </nav>
            </div>
            <div className="sidebar-bottom">
              <div className="sidebar-note">
                <div className="note-symbol" aria-hidden="true"><i /><i /><i /></div>
                <div className="sidebar-note-copy">
                  <p>Every route starts somewhere.</p>
                  <span>Your place is saved as you learn.</span>
                </div>
              </div>
              <div className="sidebar-footer">Learn your way through</div>
            </div>
          </aside>
        ) : null}
        <main className={`workspace${focusMode ? " relative isolate flex !w-full !max-w-[1240px] !mx-auto !px-[clamp(24px,4vw,60px)] !py-6 flex-col items-stretch justify-start min-h-[calc(100vh-72px)] [&>.word-collection-view]:my-auto [&>.word-collection-view]:w-full" : ""}`} id="home">
          {!focusMode ? <section className="mb-[29px] flex items-end justify-between gap-6">
            <div>
              <span className="eyebrow mb-[11px] block">{section.eyebrow}</span>
              <h1 className="m-0 font-serif text-[clamp(31px,3.2vw,43px)] font-medium leading-[1.1] tracking-[-1.5px]">{section.titleLead} <em>{section.titleAccent}</em></h1>
              <p className="mt-[10px] mb-0 text-[13px] text-[var(--color-muted-text)]">{section.description}</p>
            </div>
          </section> : null}
          {children}
          {!focusMode ? <footer className="mt-[21px] flex justify-between gap-5 text-[10px] text-[#8d9890]">
            <span>Small sessions add up.</span>
            <span>Keep going at your own pace.</span>
          </footer> : null}
        </main>
      </div>
    </div>
  );
}
