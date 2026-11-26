"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { CardIcon } from "../../../shared/ui/components/icon";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { useAuth } from "../auth-provider";
import { register } from "../api";
export function AuthScreen({ initialMode = "login" }: { initialMode?: "login" | "register" }) {
  const { signIn, restoreError, retryRestore } = useAuth();
  const authMode = initialMode;
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [registerUsername, setRegisterUsername] = useState("");
  const [registerFirstName, setRegisterFirstName] = useState("");
  const [registerLastName, setRegisterLastName] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const busy = useRef(false);
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setLoginBusy(true);
    setNotice(null);
    try {
      await signIn({ email: loginEmail, password: loginPassword });
    } catch (error) {
      if (!isAborted(error))
        setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      busy.current = false;
      setLoginBusy(false);
    }
  }
  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setLoginBusy(true);
    setNotice(null);
    const credentials = { email: loginEmail, password: loginPassword };
    try {
      await register({
        ...credentials,
        username: registerUsername,
        ...(registerFirstName.trim()
          ? { firstName: registerFirstName.trim() }
          : {}),
        ...(registerLastName.trim()
          ? { lastName: registerLastName.trim() }
          : {}),
      });
      try {
        await signIn(credentials);
      } catch (error) {
        if (!isAborted(error)) {
          setNotice({
            tone: "success",
            text: "Account created. Please sign in.",
          });
        }
      }
    } catch (error) {
      if (!isAborted(error))
        setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      busy.current = false;
      setLoginBusy(false);
    }
  }
  return (
    <main className="auth-page learning-auth">
      <div className="auth-art" aria-hidden="true">
        <div className="auth-art-top"><span className="auth-art-mark">✳</span><span>LEARNING SPACE</span></div>
        <div className="art-orbit orbit-one" />
        <div className="art-orbit orbit-two" />
        <span className="auth-art-orb auth-art-orb-one" />
        <span className="auth-art-orb auth-art-orb-two" />
        <article className="auth-word-card">
          <div><span>WORD OF THE MOMENT</span><i>01</i></div>
          <strong>book</strong>
          <small>NOUN · /bʊk/</small>
          <p>A set of written or printed pages bound together.</p>
          <footer><span>RECALL</span><span>MEANING · MEMORY · MOMENTUM</span></footer>
        </article>
        <span className="art-caption">a little practice,<br />a lot of progress</span>
      </div>
      <section className="auth-panel">
        <Link className="brand" href="/" aria-label="Learning space home">
          <span className="brand-mark">✳</span>
          <span>Learning space</span>
        </Link>
        <Link className="auth-home-link" href="/">← Back to home</Link>
        <div className="auth-copy">
          <span className="eyebrow">YOUR PERSONAL PRACTICE SPACE</span>
          <h1>
            {authMode === "login" ? (
              <>
                Make every new word <em>stay with you.</em>
              </>
            ) : (
              <>
                Start building your <em>word habit.</em>
              </>
            )}
          </h1>
          <p>
            {authMode === "login"
              ? "Sign in to review your saved vocabulary and keep track of each practice session."
              : "Create a free account to save vocabulary and begin practising recall."}
          </p>
        </div>
        {restoreError ? (
          <div className="notice notice-error" role="alert">
            <p>{restoreError}</p>
            <button className="button button-secondary" type="button" disabled={loginBusy} onClick={() => void retryRestore()}>
              Try restoring session
            </button>
          </div>
        ) : null}
        <form
          className="auth-form"
          onSubmit={authMode === "login" ? handleLogin : handleRegister}
        >
          {authMode === "register" && (
            <>
              <label htmlFor="username">Username</label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                placeholder="Choose a username"
                minLength={3}
                maxLength={30}
                pattern="[A-Za-z0-9_]+"
                title="Use 3–30 letters, numbers, or underscores."
                required
                value={registerUsername}
                onChange={(event) => setRegisterUsername(event.target.value)}
              />
              <div className="name-fields">
                <div>
                  <label htmlFor="first-name">
                    First name <span>(optional)</span>
                  </label>
                  <input
                    id="first-name"
                    type="text"
                    autoComplete="given-name"
                    minLength={2}
                    maxLength={50}
                    value={registerFirstName}
                    onChange={(event) =>
                      setRegisterFirstName(event.target.value)
                    }
                  />
                </div>
                <div>
                  <label htmlFor="last-name">
                    Last name <span>(optional)</span>
                  </label>
                  <input
                    id="last-name"
                    type="text"
                    autoComplete="family-name"
                    minLength={2}
                    maxLength={50}
                    value={registerLastName}
                    onChange={(event) =>
                      setRegisterLastName(event.target.value)
                    }
                  />
                </div>
              </div>
            </>
          )}
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={loginEmail}
            onChange={(event) => setLoginEmail(event.target.value)}
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={
              authMode === "login" ? "current-password" : "new-password"
            }
            placeholder={
              authMode === "login"
                ? "Enter your password"
                : "At least 8 characters"
            }
            minLength={8}
            maxLength={128}
            required
            value={loginPassword}
            onChange={(event) => setLoginPassword(event.target.value)}
          />
          {notice && (
            <p className={`notice notice-${notice.tone}`} role="status">
              {notice.text}
            </p>
          )}
          <button
            className="button button-primary button-wide"
            disabled={loginBusy}
          >
            {loginBusy
              ? authMode === "login"
                ? "Signing in…"
                : "Creating your account…"
              : authMode === "login"
                ? "Sign in"
                : "Create account"}
            <CardIcon kind="arrow" />
          </button>
        </form>
        <p className="auth-mode-switch">
        {authMode === "login"
          ? "New to this learning space?"
          : "Already have an account?"}
          {authMode === "login" ? (
            <Link href="/register">Create an account</Link>
          ) : (
            <Link href="/login">Sign in</Link>
          )}
        </p>
        <p className="auth-footnote">
          A calm, private place to build your vocabulary.
        </p>
      </section>
    </main>
  );
}
