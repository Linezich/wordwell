"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, errorMessage } from "../../shared/api/http";
import { inventoryKeys } from "../inventory/api";
import { knowledgeMapKeys } from "../knowledge-map/api";
import type { User } from "../auth/types";
import {
  archiveAdminWord,
  archiveAllWords,
  assignUserRole,
  getAdminLanguages,
  getAdminRoles,
  getAdminUsers,
  getAdminWords,
  getUserRoles,
  publishAdminWord,
  removeUserRole,
  setAdminUserStatus,
  type AdminRole,
  type AdminUser,
  type AdminWordPage,
  type AdminWordStatusFilter,
  type UserPage,
} from "./api";
import { administrationKeys } from "./queries";
import type { Word } from "../vocabulary/types";
import { canAccessPeopleAdministration, canManageVocabularyCards } from "../navigation/sections";
import { getAuthoringDocument, publishAuthoringDocument } from "../vocabulary/authoring/api";

type AdminTab = "users" | "cards";

function cardErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.body && typeof error.body === "object" &&
    "errors" in error.body && Array.isArray(error.body.errors)) {
    const issues = error.body.errors.flatMap((issue: unknown) => {
      if (!issue || typeof issue !== "object" || !("message" in issue) ||
        typeof issue.message !== "string") return [];
      const path = "path" in issue && Array.isArray(issue.path) ? issue.path.join(".") : "";
      return [path ? `${path}: ${issue.message}` : issue.message];
    });
    if (issues.length) return issues.join("; ");
  }
  return errorMessage(error);
}

export function AdminWorkspace({ user, initialWordId, onWordEditorOpened, onWordSaved }: { user: User; initialWordId?: string | null; onWordEditorOpened?: () => void; onWordSaved?: () => void }) {
  const canManageUsers = canAccessPeopleAdministration(user);
  const canManageCards = canManageVocabularyCards(user);
  const [tab, setTab] = useState<AdminTab>(initialWordId ? "cards" : canManageUsers ? "users" : "cards");
  const cardPermissions = {
    create: user.permissions?.includes("vocabulary.create") ?? false,
    edit: user.permissions?.includes("vocabulary.edit") ?? false,
    publish: user.permissions?.includes("vocabulary.publish") ?? false,
    archive: user.permissions?.includes("vocabulary.delete") ?? false,
    archiveAll: (user.roles?.includes("SUPER_ADMIN") ?? false)
      && (user.permissions?.includes("vocabulary.delete_all") ?? false),
  };

  return (
    <div className="admin-workspace">
      <div className="admin-tabs" role="tablist" aria-label="Admin tools">
        {canManageUsers ? <button role="tab" aria-selected={tab === "users"} className={tab === "users" ? "active" : ""} onClick={() => setTab("users")}>People & access</button> : null}
        {canManageCards ? <button role="tab" aria-selected={tab === "cards"} className={tab === "cards" ? "active" : ""} onClick={() => setTab("cards")}>Vocabulary cards</button> : null}
      </div>
      {tab === "users" && canManageUsers ? <PeopleManager user={user} /> : null}
      {tab === "cards" && canManageCards ? <CardManager actorId={user.id} permissions={cardPermissions} initialWordId={initialWordId} onWordEditorOpened={onWordEditorOpened} onWordSaved={onWordSaved} /> : null}
      {!canManageUsers && !canManageCards ? <p className="admin-error">Your account does not have access to admin tools.</p> : null}
    </div>
  );
}

function PeopleManager({ user }: { user: User }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const canViewRoles = user.permissions?.includes("roles.view") ?? false;
  const queryClient = useQueryClient();
  const usersQuery = useQuery({
    queryKey: administrationKeys.users(user.id, search, offset),
    queryFn: ({ signal }) => getAdminUsers(search, offset, signal),
    placeholderData: (previous) => previous,
  });
  const rolesQuery = useQuery({
    queryKey: administrationKeys.roles(user.id),
    queryFn: ({ signal }) => getAdminRoles(signal),
    enabled: canViewRoles,
  });
  const page = usersQuery.data;
  const roles = rolesQuery.data?.roles ?? [];
  const loading = usersQuery.isPending;
  const error = usersQuery.error ? errorMessage(usersQuery.error) : rolesQuery.error ? errorMessage(rolesQuery.error) : null;
  const statusMutation = useMutation({
    mutationFn: ({ targetId, status }: { targetId: string; status: AdminUser["status"] }) => setAdminUserStatus(targetId, status),
    onSuccess: async (_result, variables) => {
      queryClient.setQueryData<UserPage>(administrationKeys.users(user.id, search, offset), (current) => current
        ? { ...current, items: current.items.map((item) => item.id === variables.targetId ? { ...item, status: variables.status } : item) }
        : current);
      await queryClient.invalidateQueries({ queryKey: ["administration", user.id, "users"] });
    },
  });

  const isSuperAdmin = user.roles?.includes("SUPER_ADMIN") ?? false;
  const canSuspendUsers = user.permissions?.includes("users.suspend") ?? false;
  const canAssignRoles = user.permissions?.includes("roles.assign") ?? false;
  const assignableRoles = roles.filter((role) => isSuperAdmin || !["ADMIN", "SUPER_ADMIN"].includes(role.name));

  return (
    <section className="panel admin-panel" aria-labelledby="admin-users-heading">
      <div className="admin-panel-heading">
        <div><span className="eyebrow">ACCOUNT CONTROL</span><h2 id="admin-users-heading">People & access</h2><p>Search accounts, control sign-in status, and manage roles.</p></div>
        <span className="admin-total">{page?.pagination.total ?? "—"} accounts</span>
      </div>
      <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setOffset(0); setSearch(searchInput.trim()); }}>
        <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search name, username, or email" aria-label="Search users" />
        <button className="button button-secondary" type="submit">Search accounts</button>
      </form>
      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      {loading && !page ? <p className="admin-empty">Loading accounts…</p> : null}
      <div className="admin-user-list">
        {page?.items.map((target) => (
          <article className="admin-user-row" key={target.id}>
            <div className="admin-user-main">
              <div className="admin-user-avatar">{(target.firstName || target.username).slice(0, 1).toUpperCase()}</div>
              <div className="admin-user-info"><strong>{[target.firstName, target.lastName].filter(Boolean).join(" ") || target.username}</strong><span>{target.email}</span><small>@{target.username} · Joined {new Date(target.createdAt).toLocaleDateString()}</small></div>
              <span className={`admin-status ${target.status.toLowerCase()}`}>{target.status}</span>
              {canSuspendUsers ? <button className="button button-quiet button-small" type="button" disabled={statusMutation.isPending && statusMutation.variables?.targetId === target.id || user.id === target.id} onClick={() => statusMutation.mutate({ targetId: target.id, status: target.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>
                {target.status === "ACTIVE" ? "Suspend" : "Reactivate"}
              </button> : null}
            </div>
            {canViewRoles ? <UserRoleManager actorId={user.id} target={target} roles={assignableRoles} canAssign={canAssignRoles} isSuperAdmin={isSuperAdmin} /> : null}
          </article>
        ))}
      </div>
      {page && !page.items.length && !loading ? <p className="admin-empty">No accounts match this search.</p> : null}
      {page ? <div className="admin-pagination"><span>{page.pagination.total ? `${offset + 1}–${offset + page.items.length} of ${page.pagination.total}` : "No accounts"}</span><div><button className="button button-quiet button-small" type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - page.pagination.limit))}>Previous</button><button className="button button-quiet button-small" type="button" disabled={!page.pagination.hasMore || loading} onClick={() => setOffset(offset + page.pagination.limit)}>Next</button></div></div> : null}
    </section>
  );
}

function UserRoleManager({ actorId, target, roles, canAssign, isSuperAdmin }: {
  actorId: string;
  target: AdminUser;
  roles: AdminRole[];
  canAssign: boolean;
  isSuperAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [roleId, setRoleId] = useState("");
  const queryClient = useQueryClient();
  const rolesKey = administrationKeys.userRoles(actorId, target.id);
  const rolesQuery = useQuery({
    queryKey: rolesKey,
    queryFn: ({ signal }) => getUserRoles(target.id, signal),
    enabled: open,
  });
  const roleMutation = useMutation({
    mutationFn: ({ id, remove }: { id: string; remove: boolean }) => remove
      ? removeUserRole(target.id, id)
      : assignUserRole(target.id, id),
    onSuccess: async () => {
      setRoleId("");
      await queryClient.invalidateQueries({ queryKey: rolesKey });
    },
  });
  const assigned = rolesQuery.data?.roles ?? [];

  return (
    <details className="admin-role-details" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Manage roles</summary>
      {rolesQuery.error ? <p className="admin-error" role="alert">{errorMessage(rolesQuery.error)}</p> : null}
      {rolesQuery.isPending ? <small className="admin-role-loading">Loading role assignments…</small> : (
        <div className="admin-role-content">
          <div className="admin-role-list">
            {assigned.length ? assigned.map((role) => (
              <span className="admin-role-chip" key={role.id}>{role.name}
                {canAssign ? <button type="button" aria-label={`Remove ${role.name} role`} disabled={roleMutation.isPending || (["ADMIN", "SUPER_ADMIN"].includes(role.name) && !isSuperAdmin)} onClick={() => roleMutation.mutate({ id: role.id, remove: true })}>×</button> : null}
              </span>
            )) : <small>No roles assigned.</small>}
          </div>
          {canAssign ? <div className="admin-assign-role">
            <select aria-label="Role to assign" value={roleId} onChange={(event) => setRoleId(event.target.value)}>
              <option value="">Choose a role…</option>
              {roles.filter((role) => !assigned.some((item) => item.id === role.id)).map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
            <button className="button button-secondary button-small" type="button" disabled={!roleId || roleMutation.isPending} onClick={() => roleMutation.mutate({ id: roleId, remove: false })}>Assign role</button>
          </div> : null}
          {roleMutation.error ? <p className="admin-error" role="alert">{errorMessage(roleMutation.error)}</p> : null}
          {canAssign ? <small className="admin-role-note">Role changes are checked by the server. Only a super admin can grant administrator roles.</small> : null}
        </div>
      )}
    </details>
  );
}

function CardManager({ actorId, permissions, initialWordId, onWordEditorOpened, onWordSaved }: { actorId: string; permissions: { create: boolean; edit: boolean; publish: boolean; archive: boolean; archiveAll: boolean }; initialWordId?: string | null; onWordEditorOpened?: () => void; onWordSaved?: () => void }) {
  const [filterInput, setFilterInput] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<AdminWordStatusFilter>("active");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmArchiveAll, setConfirmArchiveAll] = useState(false);
  const [archivedCount, setArchivedCount] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const wordsQuery = useQuery({
    queryKey: administrationKeys.words(actorId, filter, offset, statusFilter),
    queryFn: ({ signal }) => getAdminWords(filter, offset, signal, statusFilter),
  });
  const languagesQuery = useQuery({
    queryKey: administrationKeys.languages(actorId),
    queryFn: ({ signal }) => getAdminLanguages(signal),
  });
  const words = wordsQuery.data?.items ?? [];
  const languages = languagesQuery.data ?? [];
  const pagination = wordsQuery.data?.pagination ?? null;
  const loading = wordsQuery.isPending || languagesQuery.isPending;
  const queryError = wordsQuery.error || languagesQuery.error;

  function updateCachedWord(wordId: string, changes: Partial<Word>) {
    queryClient.setQueriesData<AdminWordPage>(
      { queryKey: administrationKeys.wordLists(actorId) },
      (page) => page ? { ...page, items: page.items.map((word) =>
        word.id === wordId ? { ...word, ...changes } : word) } : page,
    );
  }

  const reload = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: administrationKeys.wordLists(actorId) }),
      queryClient.invalidateQueries({ queryKey: ["administration", actorId, "word"] }),
      queryClient.invalidateQueries({ queryKey: inventoryKeys.all(actorId) }),
      queryClient.invalidateQueries({ queryKey: knowledgeMapKeys.all(actorId) }),
    ]);
    onWordSaved?.();
  }, [actorId, onWordSaved, queryClient]);

  useEffect(() => {
    if (!initialWordId || (!permissions.edit && !permissions.create)) return;
    router.push(`/app/vocabulary/${initialWordId}/edit`);
    onWordEditorOpened?.();
  }, [initialWordId, onWordEditorOpened, permissions.edit, permissions.create, router]);

  function openEditor(word: Word) {
    router.push(`/app/vocabulary/${word.id}/edit`);
  }

  async function publish(word: Word) {
    if (busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const updated = word.status === "SUBMITTED"
        ? await (async () => { const document = await getAuthoringDocument(word.id); return publishAuthoringDocument(word.id, document.revisionId!); })()
        : await publishAdminWord(word.id);
      updateCachedWord(word.id, updated);
      setMessage(`${word.text} is published.`);
      await reload();
    }
    catch (cause) { setError(cardErrorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function archive(word: Word) {
    if (busy) return;
    if (!window.confirm(`Archive “${word.text}”? It will disappear from learner catalogs while its history remains.`)) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const archived = await archiveAdminWord(word.id);
      updateCachedWord(word.id, { status: archived.status });
      setMessage(`${word.text} was archived.`);
      await reload();
    }
    catch (cause) { setError(cardErrorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function archiveAll() {
    if (busy) return;
    setBusy(true); setError(null); setMessage(null); setArchivedCount(null);
    try {
      const result = await archiveAllWords();
      const count = result.archivedCount;
      queryClient.setQueriesData<AdminWordPage>(
        { queryKey: administrationKeys.wordLists(actorId) },
        (page) => page ? { ...page, items: page.items.map((word) => ({ ...word, status: "ARCHIVED" })) } : page,
      );
      setArchivedCount(count);
      setMessage(`Archived ${count} card${count === 1 ? "" : "s"}.`);
      setConfirmArchiveAll(false);
      setStatusFilter("active");
      setOffset(0);
      setFilter("");
      setFilterInput("");
      await reload();
    } catch (cause) {
      setError(cardErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel admin-panel" aria-labelledby="admin-cards-heading" aria-busy={loading}>
      <div className="admin-panel-heading">
        <div><span className="eyebrow">SHARED CONTENT</span><h2 id="admin-cards-heading">Vocabulary cards</h2><p>Manage shared cards and review learner publication requests.</p></div>
        <div className="admin-heading-actions">
          {permissions.edit ? <button className="button button-secondary button-small" type="button" onClick={() => router.push("/app/vocabulary/categories")}>Manage categories</button> : null}
          {permissions.archiveAll ? (
            <button
              className="button button-quiet button-small admin-archive"
              type="button"
              disabled={busy || !pagination?.total}
              onClick={() => setConfirmArchiveAll(true)}
            >
              Archive all cards
            </button>
          ) : null}
          {permissions.create ? <button className="button button-primary button-small" type="button" onClick={() => router.push("/app/vocabulary/new")} disabled={busy || !languages.length}>＋ New card</button> : null}
        </div>
      </div>
      <form className="admin-card-toolbar" onSubmit={(event) => { event.preventDefault(); setOffset(0); setFilter(filterInput.trim()); }}>
        <input aria-label="Filter cards" value={filterInput} onChange={(event) => setFilterInput(event.target.value)} placeholder="Find a card by word" />
        <select aria-label="Card status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as AdminWordStatusFilter); setOffset(0); }} className="min-h-10 max-w-full rounded-lg border border-[var(--line)] bg-white px-3 text-sm text-[var(--ink)]">
          <option value="active">Active cards</option>
          <option value="DRAFT">Drafts</option>
          <option value="SUBMITTED">Publication requests</option>
          <option value="PUBLISHED">Published</option>
          <option value="ARCHIVED">Archived</option>
          <option value="all">All statuses</option>
        </select>
        <button className="button button-secondary button-small" type="submit">Search</button><span>{pagination?.total ?? 0} cards</span>
      </form>
      {error || queryError ? <p className="admin-error" role="alert">{error || errorMessage(queryError)}</p> : null}
      {message ? <p className="admin-success" role="status">{message}</p> : null}
      {archivedCount !== null ? <p className="admin-empty" role="status">{archivedCount} card{archivedCount === 1 ? "" : "s"} archived in this operation.</p> : null}
      {loading ? <p className="admin-empty">Loading cards…</p> : null}
      {!loading && !languages.length ? <p className="admin-error">No language records are available. Add a language before creating vocabulary cards.</p> : null}
      <div className="admin-card-list">
        {words.map((word) => (
          <article className="admin-card-row" key={word.id}>
            <div className="admin-card-title"><span className="admin-card-letter">{word.text.slice(0, 1).toUpperCase()}</span><div><strong>{word.text}</strong><small>{word.level || "No level"} · {word.status || "UNKNOWN"}</small></div></div>
            <div className="admin-card-actions">
              {(permissions.edit || (permissions.create && word.status === "DRAFT" && word.createdById === actorId)) && word.status !== "ARCHIVED" ? <button className="button button-quiet button-small" type="button" disabled={busy} onClick={() => void openEditor(word)}>Edit</button> : null}
              {permissions.publish && (word.status === "DRAFT" || word.status === "SUBMITTED") ? <button className="button button-secondary button-small" type="button" disabled={busy} onClick={() => void publish(word)}>{word.status === "SUBMITTED" ? "Approve & publish" : "Publish"}</button> : null}
              {permissions.archive && word.status !== "ARCHIVED" ? <button className="button button-quiet button-small admin-archive" type="button" disabled={busy} onClick={() => void archive(word)}>Archive</button> : null}
            </div>
          </article>
        ))}
      </div>
      {!loading && !words.length ? <p className="admin-empty">{statusFilter === "active" && !filter ? "No active cards. Create a new card or select Archived to view archived cards." : "No cards match this search and status."}</p> : null}
      {pagination ? <div className="admin-pagination"><span>{pagination.total ? `${offset + 1}–${offset + words.length} of ${pagination.total}` : "No cards"}</span><div><button className="button button-quiet button-small" type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - pagination.limit))}>Previous</button><button className="button button-quiet button-small" type="button" disabled={!pagination.hasMore || loading} onClick={() => setOffset(offset + pagination.limit)}>Next</button></div></div> : null}
      {confirmArchiveAll ? (
        <ArchiveAllDialog
          busy={busy}
          error={error}
          onCancel={() => { if (!busy) { setConfirmArchiveAll(false); setError(null); } }}
          onConfirm={() => void archiveAll()}
        />
      ) : null}
    </section>
  );
}

function ArchiveAllDialog({ busy, error, onCancel, onConfirm }: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="admin-editor-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}
    >
      <div
        className="admin-word-editor"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="archive-all-title"
        aria-describedby="archive-all-description"
        style={{ maxWidth: "32rem" }}
      >
        <div className="admin-editor-heading">
          <div>
            <span className="eyebrow">DESTRUCTIVE ACTION</span>
            <h3 id="archive-all-title">Archive all vocabulary cards?</h3>
          </div>
          <button type="button" className="admin-editor-close" onClick={onCancel} disabled={busy} aria-label="Close dialog">×</button>
        </div>
        <div className="admin-editor-scroll">
          <p id="archive-all-description">
            This will archive every draft and published card across the whole catalog, including cards outside the current search.
            They will disappear from catalogs, saved lists, and practice queues. Open learner screens refresh automatically. Their history is retained, but this
            cannot be undone from this screen.
          </p>
          {error ? <p className="admin-error" role="alert">{error}</p> : null}
        </div>
        <div className="admin-editor-footer">
          <button className="button button-quiet" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="button !border-[#8f332c] !bg-[#a13f35] !text-white hover:!bg-[#832f28]" type="button" onClick={onConfirm} disabled={busy}>
            {busy ? "Archiving…" : "Yes, archive all"}
          </button>
        </div>
      </div>
    </div>
  );
}

