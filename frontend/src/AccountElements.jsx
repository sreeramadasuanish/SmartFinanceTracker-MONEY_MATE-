import React, { useState } from "react";
import { ChartNoAxesCombined } from "lucide-react";

function AccountIllustration() {
  return (
      <section className="auth-visual" aria-hidden="true">
        <div className="auth-visual-mark">
          <ChartNoAxesCombined size={25} strokeWidth={1.7} />
        </div>
        <div className="auth-art">
          <svg viewBox="0 0 420 190" fill="none">
            <path
                d="M0 155H420M0 110H420M0 65H420M0 20H420"
                stroke="currentColor"
                opacity=".15"
            />
            <path
                d="M0 151C35 151 48 130 78 133S125 151 153 116 196 107 221 85 258 93 284 65 326 75 351 44 393 41 420 12"
                stroke="#65d7c4"
                strokeWidth="3"
                strokeLinecap="round"
            />
          </svg>
        </div>
        <p className="auth-visual-kicker">PERSONAL FINANCE WORKSPACE</p>
        <h2>Clarity for every transaction.</h2>
        <p>Track spending, review activity and manage budgets in one place.</p>
      </section>
  );
}

export function AccountElements({
                                  mode,
                                  setMode,
                                  onSubmit,
                                  loading,
                                  error
                                }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const registering = mode === "register";

  function handleSubmit(event) {
    event.preventDefault();

    onSubmit({
      name: name.trim(),
      email: email.trim(),
      password
    });
  }

  function toggleMode() {
    setMode(registering ? "login" : "register");
    setPassword("");
  }

  return (
      <main className="auth-screen" aria-labelledby="auth-title">
        <AccountIllustration />

        <section className="auth-card">
          <a
              className="auth-brand"
              href="/"
              aria-label="Smart Finance Tracker"
          >
            <svg
                className="brand-logo"
                width="36"
                height="36"
                viewBox="0 0 40 40"
                aria-hidden="true"
            >
              <rect width="40" height="40" rx="12" fill="var(--primary)" />
              <path
                  d="M9 27c5 0 6-9 11-9s5 5 11-6"
                  fill="none"
                  stroke="var(--on-primary)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
              />
              <circle cx="31" cy="12" r="3.6" fill="var(--accent)" />
            </svg>
            <span>Smart Finance Tracker</span>
          </a>

          <h1 id="auth-title">
            {registering ? "Create your account" : "Welcome back"}
          </h1>

          <p className="page-subtitle">
            {registering
                ? "Create an account to track your transactions and budgets."
                : "Sign in to your private finance workspace."}
          </p>

          <form
              className="auth-form"
              onSubmit={handleSubmit}
          >
            {registering && (
                <>
                  <label htmlFor="auth-name">Name</label>
                  <input
                      id="auth-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      maxLength={120}
                      placeholder="Your name"
                      value={name}
                      onChange={event => setName(event.target.value)}
                      required
                  />
                </>
            )}

            <label htmlFor="auth-email">Email</label>
            <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={255}
                value={email}
                onChange={event => setEmail(event.target.value)}
                required
            />

            <label htmlFor="auth-password">Password</label>
            <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={registering ? "new-password" : "current-password"}
                maxLength={72}
                minLength={registering ? 8 : undefined}
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
            />

            {registering && (
                <small className="auth-hint">
                  Use at least 8 characters.
                </small>
            )}

            {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
            )}

            <button
                className="button button-primary"
                type="submit"
                disabled={loading}
            >
              {loading
                  ? "Please wait..."
                  : registering
                      ? "Create account"
                      : "Sign in"}
            </button>
          </form>

          <p className="auth-switch">
          <span>
            {registering
                ? "Already have an account?"
                : "New to SmartFinanceTracker?"}
          </span>

            <button
                className="text-link"
                type="button"
                onClick={toggleMode}
                disabled={loading}
            >
              {registering ? "Sign in" : "Create account"}
            </button>
          </p>

          <p className="auth-privacy">
            Your account keeps your transactions and budgets separate from other users.
          </p>
        </section>
      </main>
  );
}
