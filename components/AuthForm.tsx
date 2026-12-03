"use client";

import { useState } from "react";
import type { Account } from "@/lib/auth";

export default function AuthForm({ onAuthenticated, initialMode = "register" }: { onAuthenticated: (account: Account) => void; initialMode?: "register" | "login" }) {
  const [mode, setMode] = useState<"register" | "login">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await response.json().catch(() => ({})) as { account?: Account; error?: string };
      if (!response.ok || !data.account) throw new Error(data.error || "Could not sign in.");
      setPassword("");
      onAuthenticated(data.account);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  return <div className="studio-auth">
    <div className="studio-auth-tabs" role="group" aria-label="Account access">
      <button type="button" className={mode === "register" ? "active" : ""} aria-pressed={mode === "register"} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
      <button type="button" className={mode === "login" ? "active" : ""} aria-pressed={mode === "login"} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
    </div>
    <form onSubmit={(event) => void submit(event)}>
      {mode === "register" && <><label htmlFor="auth-name">Your name</label><input id="auth-name" name="name" autoComplete="name" maxLength={60} required value={name} onChange={(event) => setName(event.target.value)} /></>}
      <label htmlFor="auth-email">Email</label><input id="auth-email" name="email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} />
      <label htmlFor="auth-password">Password</label><input id="auth-password" name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : undefined} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
      {mode === "register" && <p className="studio-footnote">Use at least 12 characters. Keep your password: email reset is not available yet.</p>}
      {error && <p className="studio-error" role="alert">{error}</p>}
      <button className="studio-secondary" disabled={busy} type="submit">{busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}</button>
    </form>
  </div>;
}
