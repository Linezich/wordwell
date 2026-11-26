"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../shared/api/http";
import { getSavedWordDetail } from "../features/inventory/api";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthScreen } from "../features/auth/components/auth-screen";
import { useAuth } from "../features/auth/auth-provider";
import type { User } from "../features/auth/types";
import { AdminWorkspace } from "../features/administration/admin-workspace";
import { CourseStudio } from "../features/course-studio/course-studio";
import { AccountSettings } from "../features/account/account-settings";
import { PlatformHome } from "../features/dashboard/components/dashboard";
import { SectionLanding } from "../features/navigation/section-landing";
import { RecallPractice } from "../features/practice/components/recall-practice";
import { MultipleChoicePractice } from "../features/practice/components/multiple-choice-practice";
import { PracticeHistory } from "../features/practice/components/practice-history";
import { PracticeSession } from "../features/practice/components/practice-ui";
import { usePractice } from "../features/practice/hooks/use-practice";
import { refreshRecallData } from "../features/practice/recall-refresh";
import { SchedulePanel } from "../features/review-scheduler/components/schedule-panel";
import { useReviewQueue } from "../features/review-scheduler/hooks/use-review-queue";
import { useDailySelection } from "../features/review-scheduler/hooks/use-daily-selection";
import { useUpcomingSchedule } from "../features/review-scheduler/hooks/use-upcoming-schedule";
import { queueWordToWord } from "../features/review-scheduler/types";
import { CatalogModal } from "../features/vocabulary/components/catalog-modal";
import { Inventory } from "../features/inventory/components/inventory";
import { PersonalCards } from "../features/vocabulary/authoring/personal-cards";
import { LessonsBrowser } from "../features/lessons/components/lessons-browser";
import { useInventory } from "../features/inventory/hooks/use-inventory";
import type { Word } from "../features/vocabulary/types";
import { AppShell, type View } from "../shared/ui/layout/app-shell";

export function VocabularyApp({ initialAuthMode = "login" }: { initialAuthMode?: "login" | "register" }) {
  const { user, signOut, initializing } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isAuthRoute = pathname === "/login" || pathname === "/register";
  const isAppRoute = pathname === "/app/today" || pathname.startsWith("/app/");
  // it checks whether are we at the start 
  useEffect(() => {
    if (initializing) return;
    if (user && isAuthRoute) router.replace("/app/today");
    if (!user && isAppRoute) router.replace("/login");
  }, [initializing, isAppRoute, isAuthRoute, router, user]);

  if (
    (initializing && !isAuthRoute) ||
    (user && isAuthRoute) ||
    (!user && isAppRoute)
  ) {
    return <main className="auth-page"><div className="loading-state">Restoring your session…</div></main>;
  }

  return user ? (
    <Workspace key={user.id} user={user} onSignOut={signOut} />
  ) : (
    <AuthScreen key={initialAuthMode} initialMode={initialAuthMode} />
  );
}

function Workspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [view, setView] = useState<View>("home");
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [practiceRound, setPracticeRound] = useState(0);
  const [practiceMode, setPracticeMode] = useState<"recall" | "recognition">("recall");
  const [recognitionAvailability, setRecognitionAvailability] = useState<{ wordId: string | null; status: "checking" | "available" | "unavailable" | "error" }>({ wordId: null, status: "unavailable" });
  const [historyRefreshVersion, setHistoryRefreshVersion] = useState(0);
  const [reviewProgress, setReviewProgress] = useState<{ reviewed: number; total: number; position: number; seen: Set<string> } | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const canUseVocabulary = user.permissions?.includes("vocabulary.view") ?? false;
  const inventory = useInventory(user.id, view === "words" && canUseVocabulary);
  const reviewQueue = useReviewQueue(canUseVocabulary);
  const dailySelection = useDailySelection(canUseVocabulary);
  const upcomingSchedule = useUpcomingSchedule(canUseVocabulary);
  const clearEditingWordId = useCallback(() => setEditingWordId(null), []);
  const fallbackToRecall = useCallback(() => setPracticeMode("recall"), []);
  const updateRecognitionAvailability = useCallback((status: "available" | "unavailable" | "error") => {
    setRecognitionAvailability({ wordId: selectedWord?.id ?? null, status });
  }, [selectedWord?.id]);
  const currentRecognitionAvailability = selectedWord && recognitionAvailability.wordId === selectedWord.id
    ? recognitionAvailability.status
    : selectedWord ? "checking" : "unavailable";

  const refreshAfterPractice = (wordId: string) => refreshRecallData(wordId, {
    history: () => undefined,
    queue: () => reviewQueue.reload(),
    dailyExtras: () => dailySelection.reload(),
    // Read a broad first page so the newly scheduled card is usually included.
    schedule: () => upcomingSchedule.reload({ limit: 100 }),
  });
  const practice = usePractice(selectedWord?.id ?? null, refreshAfterPractice, markWordReviewed);

  const selectedAvailability = useQuery({
    queryKey: ["inventory", user.id, "availability", selectedWord?.id],
    queryFn: ({ signal }) => getSavedWordDetail(selectedWord!.id, signal),
    enabled: canUseVocabulary && !!selectedWord && (view === "practice" || view === "words"),
    retry: false, staleTime: 0, refetchOnMount: "always",
    refetchOnWindowFocus: "always", refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!(selectedAvailability.error instanceof ApiError) || selectedAvailability.error.status !== 404) return;
    setSelectedWord(null);
    if (view === "practice") setView("words");
    void inventory.reload();
  }, [selectedAvailability.error, view, inventory.reload]);

  const refreshQueue = reviewQueue.reload;
  const refreshDaily = dailySelection.refresh;
  const refreshUpcoming = upcomingSchedule.reload;
  useEffect(() => {
    if (!canUseVocabulary) return;
    function refresh() {
      if (document.visibilityState !== "visible") return;
      void refreshQueue(); void refreshDaily(); void refreshUpcoming();
    }
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer); window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [canUseVocabulary, refreshQueue, refreshDaily, refreshUpcoming]);

  const refreshVocabulary = useCallback(() => {
    void inventory.reload(); void refreshQueue(); void refreshDaily(); void refreshUpcoming();
  }, [inventory.reload, refreshQueue, refreshDaily, refreshUpcoming]);

  function markWordReviewed(wordId: string) {
    setHistoryRefreshVersion((version) => version + 1);
    setReviewProgress((current) => {
      if (!current || current.seen.has(wordId)) return current;
      const seen = new Set(current.seen);
      seen.add(wordId);
      return { ...current, seen, reviewed: Math.min(current.total, current.reviewed + 1) };
    });
  }

  function select(word: Word) {
    const queuedWords = [
      ...(reviewQueue.queue?.scheduled.items ?? []),
      ...(reviewQueue.queue?.recovery.items ?? []),
      ...(reviewQueue.queue?.newWords.items ?? []),
    ];
    const isQueued = queuedWords.some((item) => item.word.id === word.id);
    const queuedTotal = reviewQueue.queue?.totals.all ?? 0;
    setReviewProgress({ reviewed: 0, position: 1, total: Math.max(1, queuedTotal + (isQueued ? 0 : 1)), seen: new Set() });
    practice.beginAttempt(word.id);
    setSelectedWord(word);
    setPracticeMode("recall");
    setRecognitionAvailability({ wordId: word.id, status: "checking" });
    setPracticeRound((value) => value + 1);
    setView("practice");
  }

  async function advanceRecallWord(currentWordId: string) {
    if (advancing) return;
    setAdvancing(true);
    const groups = ["scheduled", "recovery", "newWords"] as const;
    const queue = reviewQueue.queue;
    let startGroup = 0;
    let currentItemIndex = -1;
    if (queue) {
      for (let index = 0; index < groups.length; index += 1) {
        const itemIndex = queue[groups[index]].items.findIndex((item) => item.word.id === currentWordId);
        if (itemIndex >= 0) {
          startGroup = index;
          currentItemIndex = itemIndex;
          break;
        }
      }
    }

    try {
      if (queue) {
        for (let groupIndex = startGroup; groupIndex < groups.length; groupIndex += 1) {
          const group = groups[groupIndex];
          const page = queue[group];
          const nextIndex = groupIndex === startGroup && currentItemIndex >= 0
            ? currentItemIndex + 1
            : 0;
          const next = page.items[nextIndex];
          if (next) {
            practice.skip(currentWordId);
            practice.beginAttempt(next.word.id);
            setReviewProgress((current) => current ? { ...current, position: Math.min(current.total, current.position + 1) } : current);
            setSelectedWord(queueWordToWord(next));
            setPracticeMode("recall");
            setPracticeRound((value) => value + 1);
            setView("practice");
            return;
          }
          if (page.hasMore) {
            const nextPage = await reviewQueue.loadMore(group);
            const first = nextPage?.items[0];
            if (first) {
              practice.skip(currentWordId);
              practice.beginAttempt(first.word.id);
              setReviewProgress((current) => current ? { ...current, position: Math.min(current.total, current.position + 1) } : current);
              setSelectedWord(queueWordToWord(first));
              setPracticeMode("recall");
              setPracticeRound((value) => value + 1);
              setView("practice");
              return;
            }
          }
        }
      }

      practice.skip(currentWordId);
      setSelectedWord(null);
      setView("words");
    } finally {
      setAdvancing(false);
    }
  }

  function exitFocus() {
    setSelectedWord(null);
    setView("home");
  }

  return (
    <AppShell
      user={user}
      view={view}
      onViewChange={(nextView) => {
        setSelectedWord(null);
        setView(nextView);
      }}
      onSignOut={onSignOut}
      focusMode={view === "words" || view === "practice"}
      onExitFocus={exitFocus}
    >
      {view === "home" ? (
        <PlatformHome
          user={user}
          onNavigate={setView}
          queue={reviewQueue.queue}
          queueLoading={reviewQueue.loading}
          queueError={reviewQueue.error}
          onSelectWord={select}
          onReview={() => {
            const next = reviewQueue.queue?.scheduled.items[0]
              ?? reviewQueue.queue?.recovery.items[0]
              ?? reviewQueue.queue?.newWords.items[0];
            if (next) select(queueWordToWord(next));
            else setView("words");
          }}
          onAddCards={() => setCatalogOpen(true)}
          onRefreshQueue={() => void reviewQueue.reload()}
        />
      ) : view === "words" ? (
        <Inventory
          inventory={inventory}
          selectedWordId={selectedWord?.id ?? null}
          onSelect={select}
          onOpenCatalog={() => setCatalogOpen(true)}
              canEditSharedWords={user.permissions?.includes("vocabulary.edit") ?? false}
              onEditSharedWord={(word) => {
                setView("admin");
                setSelectedWord(null);
                setEditingWordId(word.id);
              }}
          onRemoved={() => { void reviewQueue.reload(); }}
        />
      ) : view === "my-cards" ? (
        <PersonalCards onCardsChanged={refreshVocabulary} />
      ) : view === "schedule" ? (
        <SchedulePanel onSelect={select} upcoming={upcomingSchedule} />
      ) : view === "lessons" ? (
        <LessonsBrowser user={user} />
      ) : view === "practice" ? (
        <PracticeSession
          position={reviewProgress?.position ?? 1}
          reviewed={reviewProgress?.reviewed ?? 0}
          total={reviewProgress?.total ?? 1}
          mode={practiceMode}
          onModeChange={setPracticeMode}
          recognitionAvailability={currentRecognitionAvailability}
          history={selectedWord ? <PracticeHistory key={selectedWord.id} word={selectedWord} refreshVersion={historyRefreshVersion} /> : null}
        >
          {practiceMode === "recall" ? (
            <RecallPractice
              key={`${selectedWord?.id ?? "no-word"}:${practiceRound}`}
              word={selectedWord}
              practice={practice}
              nextLoading={advancing}
              onBrowse={() => setView("words")}
              onSkip={() => selectedWord && advanceRecallWord(selectedWord.id)}
              onNextWord={() => selectedWord && advanceRecallWord(selectedWord.id)}
            />
          ) : null}
          <div hidden={practiceMode !== "recognition"} className="w-full min-w-0">
            <MultipleChoicePractice
              key={`${selectedWord?.id ?? "no-word"}:${practiceRound}`}
              word={selectedWord}
              onSaved={() => selectedWord && markWordReviewed(selectedWord.id)}
              onNextRound={() => setPracticeRound((value) => value + 1)}
              onNextWord={() => selectedWord && advanceRecallWord(selectedWord.id)}
              onUnavailable={fallbackToRecall}
              onAvailabilityChange={updateRecognitionAvailability}
            />
          </div>
        </PracticeSession>
      ) : view === "admin" ? (
        <AdminWorkspace user={user} initialWordId={editingWordId} onWordEditorOpened={clearEditingWordId} onWordSaved={refreshVocabulary} />
      ) : view === "teacher" ? (
        <CourseStudio user={user} />
      ) : view === "settings" ? (
        <AccountSettings user={user} />
      ) : (
        <SectionLanding view={view} onNavigate={setView} />
      )}
      {catalogOpen && (
        <CatalogModal
          onClose={() => setCatalogOpen(false)}
          onSaved={() => {
            inventory.reload();
            void reviewQueue.reload();
          }}
        />
      )}
    </AppShell>
  );
}
