"use client";

import { useState, type FormEvent } from "react";
import type { User } from "../auth/types";
import { ApiError, errorMessage } from "../../shared/api/http";
import { useAuth } from "../auth/auth-provider";
import { changePassword, checkFeature } from "./api";

export function AccountSettings({ user }: { user: User }) {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [featureState, setFeatureState] = useState<Record<string, string>>({});

  async function onChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const oldPassword = String(form.get("oldPassword") ?? "");
    const newPassword = String(form.get("newPassword") ?? "");
    if (newPassword !== String(form.get("confirmPassword") ?? "")) {
      setError("The new passwords do not match."); setBusy(false); return;
    }
    try {
      await changePassword(oldPassword, newPassword);
      setMessage("Password changed. All sessions were signed out; sign in again with your new password.");
      formElement.reset();
      window.setTimeout(signOut, 500);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function check(code: "basic-progress" | "mentor-chat") {
    setFeatureState((current) => ({ ...current, [code]: "Checking…" }));
    try {
      const result = await checkFeature(code);
      setFeatureState((current) => ({ ...current, [code]: result.message }));
    } catch (cause) {
      setFeatureState((current) => ({ ...current, [code]: cause instanceof ApiError && cause.status === 403 ? "Not included in your current plan." : errorMessage(cause) }));
    }
  }

  return <section className="panel admin-panel account-settings" data-ui="account-settings" aria-labelledby="account-settings-heading">
    <header className="admin-panel-heading"><div><span className="eyebrow">ACCOUNT CONTROL</span><h2 id="account-settings-heading">Account settings</h2><p>{user.email} · {user.roles?.join(", ") || "Learner"}</p></div></header>
    <div className="studio-columns account-columns">
      <section className="studio-section"><h3>Change password</h3><p>Use at least 8 characters. Changing it signs out your other sessions.</p>
        <form className="studio-form" onSubmit={(event) => void onChangePassword(event)}>
          <label className="studio-field"><span>Current password</span><input name="oldPassword" type="password" autoComplete="current-password" minLength={8} maxLength={128} required /></label>
          <label className="studio-field"><span>New password</span><input name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <label className="studio-field"><span>Confirm new password</span><input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <button className="button button-primary button-small" disabled={busy}>{busy ? "Updating…" : "Change password"}</button>
        </form>
      </section>
      <section className="studio-section"><h3>Plan features</h3><p>Check whether your active subscription includes these tools.</p>
        {([ ["basic-progress", "Basic progress"], ["mentor-chat", "Mentor chat"] ] as const).map(([code, label]) => <div className="feature-check-row" key={code}><div><strong>{label}</strong><span>{featureState[code] || "Not checked"}</span></div><button className="button button-quiet button-small" type="button" onClick={() => void check(code)} disabled={featureState[code] === "Checking…"}>Check access</button></div>)}
      </section>
    </div>
    {error ? <p className="admin-error" role="alert">{error}</p> : null}{message ? <p className="studio-success" role="status">{message}</p> : null}
  </section>;
}
