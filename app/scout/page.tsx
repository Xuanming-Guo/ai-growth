"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { canonicalScoutUrl } from "@/lib/scout";
import styles from "./scout.module.css";

type Platform = "tiktok" | "instagram" | "youtube";
type Dwell = "under_2s" | "2_to_5s" | "over_5s";
type Observation = { ordinal: number; note: string; url: string; dwell: Dwell; skipped: boolean; observedAt: number };
type Saved = { id: string; platform: Platform; surface: string; interest: string; source: string; completedAt: number; postCount: number };

const platformNames: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };
const surfaceNames: Record<Platform, string> = { tiktok: "For You", instagram: "Reels", youtube: "Shorts" };
const dwellOptions: { value: Dwell; label: string }[] = [
  { value: "under_2s", label: "Under 2 sec" },
  { value: "2_to_5s", label: "2–5 sec" },
  { value: "over_5s", label: "Over 5 sec" },
];

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  const raw = await response.text();
  try { return JSON.parse(raw) as Record<string, unknown>; }
  catch { throw new Error(`The server could not complete this request (${response.status}).`); }
}

export default function ScoutPage() {
  const [platform, setPlatform] = useState<Platform>("tiktok");
  const [interest, setInterest] = useState("");
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState(0);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const [dwell, setDwell] = useState<Dwell | "">("");
  const [skipped, setSkipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [hydrated, setHydrated] = useState(false);

  async function loadSaved() {
    try {
      const response = await fetch("/api/scout", { cache: "no-store" });
      const body = await responseJson(response);
      if (response.ok && Array.isArray(body.sessions)) setSaved(body.sessions as Saved[]);
    } catch { /* A past-session list is optional to the active form. */ }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSaved();
      try {
        const raw = sessionStorage.getItem("abg-scout-draft-v1");
        const draft = raw ? JSON.parse(raw) as { savedAt: number; platform: Platform; interest: string; consent: boolean; step: number; observations: Observation[]; note: string; url: string; dwell: Dwell | ""; skipped: boolean } : null;
        if (draft && Date.now() - draft.savedAt < 2 * 3_600_000 && ["tiktok", "instagram", "youtube"].includes(draft.platform)
          && draft.consent === true && Number.isInteger(draft.step) && draft.step >= 1 && draft.step <= 10 && Array.isArray(draft.observations)) {
          setPlatform(draft.platform); setInterest(draft.interest); setConsent(draft.consent);
          setStep(draft.step); setObservations(draft.observations);
          setNote(draft.note || ""); setUrl(draft.url || ""); setDwell(draft.dwell || ""); setSkipped(Boolean(draft.skipped));
        } else sessionStorage.removeItem("abg-scout-draft-v1");
      } catch { sessionStorage.removeItem("abg-scout-draft-v1"); }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (step === 11) { sessionStorage.removeItem("abg-scout-draft-v1"); return; }
    if (step >= 1 && step <= 10) sessionStorage.setItem("abg-scout-draft-v1", JSON.stringify({ savedAt: Date.now(), platform, interest, consent, step, observations, note, url, dwell, skipped }));
  }, [hydrated, platform, interest, consent, step, observations, note, url, dwell, skipped]);

  function openStep(number: number, source = observations) {
    const item = source[number - 1];
    setNote(item?.note || "");
    setUrl(item?.url || "");
    setDwell(item?.dwell || "");
    setSkipped(item?.skipped || false);
    setError("");
    setStep(number);
  }

  async function saveObservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (note.trim().length < 2 || note.trim().length > 120 || !dwell) {
      setError("Add a short description and choose how long you watched.");
      return;
    }
    if (url.trim() && !canonicalScoutUrl(platform, url.trim())) {
      setError("Use a full public post link from the selected platform, or leave the link blank.");
      return;
    }
    const index = step - 1;
    const next = [...observations];
    next[index] = { ordinal: step, note: note.trim(), url: url.trim(), dwell, skipped, observedAt: next[index]?.observedAt || Date.now() };
    setObservations(next);
    if (step < 10) { openStep(step + 1, next); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/scout", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ consent, platform, interest: interest.trim(), observations: next }),
      });
      const body = await responseJson(response);
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "The session could not be saved.");
      setSavedId(String(body.id || ""));
      setStep(11);
      await loadSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The session could not be saved."); }
    finally { setSaving(false); }
  }

  async function deleteSession(id: string) {
    if (!window.confirm("Delete this scouting session and its ten observations?")) return;
    setError("");
    try {
      const response = await fetch(`/api/scout?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const body = await responseJson(response);
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Could not delete this session.");
      setSaved((current) => current.filter((item) => item.id !== id));
      if (id === savedId) { setSavedId(""); setStep(0); setObservations([]); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete this session."); }
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <Link href="/" className={styles.brand}>ABG<span>.</span><small>Automated Brand Growth</small></Link>
      <Link href="/create" className={styles.headerLink}>Make a video</Link>
    </header>

    <div className={styles.wrap}>
      <div className={styles.intro}>
        <div>
          <p className={styles.eyebrow}>THE SCROLL STUDY</p>
          <h1>The algorithm is on trial.<br /><em>You&apos;re the witness.</em></h1>
          <p>Record the first ten posts in your own feed, including the ones you skip. Two minutes of scrolling for science. Well, creator research.</p>
        </div>
        <div className={styles.introBadge} aria-hidden="true"><span>ABG FIELD NOTES</span><strong>10 POSTS<br />1 REAL FEED</strong><span>NO GUESSING</span></div>
      </div>

      {step === 0 && <section className={styles.panel} aria-labelledby="start-heading">
        <div className={styles.panelHeading}><span>SET THE SCENE</span><h2 id="start-heading">Which feed are we watching?</h2></div>
        <div className={styles.platforms} role="group" aria-label="Platform">
          {(["tiktok", "instagram", "youtube"] as Platform[]).map((item) => <button key={item} type="button" className={platform === item ? styles.selected : ""} onClick={() => setPlatform(item)} aria-pressed={platform === item}>{platformNames[item]}</button>)}
        </div>
        <p className={styles.helper}>Open your {platformNames[platform]} <strong>{surfaceNames[platform]}</strong> feed, then return here after each post. Record all ten in order, even if they are outside your niche.</p>
        <label className={styles.field}>Your niche or interest <span>(optional)</span>
          <input value={interest} onChange={(event) => setInterest(event.target.value)} maxLength={50} placeholder="e.g. student fitness" autoComplete="off" />
        </label>
        <label className={styles.consent}>
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>I agree to store these ten observations for ABG research. I can delete this session here. I will only add public post links and will avoid private messages or personal details.</span>
        </label>
        <button type="button" className={styles.primary} disabled={!consent} onClick={() => openStep(1)}>Start observing</button>
        <p className={styles.disclosure}>ABG cannot see inside your social app. Times and reactions here are your own estimates, not platform analytics.</p>
      </section>}

      {step >= 1 && step <= 10 && <section className={styles.panel} aria-labelledby="post-heading">
        <div className={styles.progressTop}><span>{platformNames[platform]} / {surfaceNames[platform]}</span><strong>{step} of 10</strong></div>
        <div className={styles.progressTrack} role="progressbar" aria-label="Posts recorded" aria-valuemin={0} aria-valuemax={10} aria-valuenow={step - 1}><span style={{ width: `${(step - 1) * 10}%` }} /></div>
        <div className={styles.panelHeading}><span>POST {String(step).padStart(2, "0")} · FIELD NOTE</span><h2 id="post-heading">What did the feed serve you?</h2></div>
        <p className={styles.helper}>Describe the post briefly, including quick skips. Do not choose only the posts you liked.</p>
        <form onSubmit={saveObservation}>
          <label className={styles.field}>What was it about?
            <input value={note} onChange={(event) => setNote(event.target.value)} required minLength={2} maxLength={120} placeholder="e.g. a 20-second gym routine" autoComplete="off" />
          </label>
          <label className={styles.field}>Full public post link <span>(optional)</span>
            <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} maxLength={300} placeholder="https://…" inputMode="url" autoCapitalize="none" autoComplete="off" />
          </label>
          <fieldset className={styles.dwell}><legend>About how long did you watch?</legend>
            <div>{dwellOptions.map((option) => <button key={option.value} type="button" className={dwell === option.value ? styles.selected : ""} onClick={() => setDwell(option.value)} aria-pressed={dwell === option.value}>{option.label}</button>)}</div>
          </fieldset>
          <label className={styles.skip}><input type="checkbox" checked={skipped} onChange={(event) => setSkipped(event.target.checked)} /> I skipped past it</label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.back} onClick={() => step === 1 ? setStep(0) : openStep(step - 1)} disabled={saving}>Back</button>
            <button type="submit" className={styles.primary} disabled={saving}>{saving ? "Saving…" : step === 10 ? "Save ten posts" : "Save and next"}</button>
          </div>
        </form>
      </section>}

      {step === 11 && <section className={styles.panel} aria-live="polite">
        <div className={styles.panelHeading}><span>SESSION SAVED</span><h2>The scroll has spoken.</h2></div>
        <p className={styles.helper}>Thank you. This is a participant-reported sample of one personalised feed. It helps us compare what people actually encounter with public post performance.</p>
        <button type="button" className={styles.primary} onClick={() => { setObservations([]); setSavedId(""); setStep(0); }}>Record another session</button>
      </section>}

      {saved.length > 0 && <section className={styles.saved} aria-labelledby="saved-heading">
        <h2 id="saved-heading">Your sessions</h2>
        <p>Only this browser can see or remove these sessions. Clearing its cookies may remove that access.</p>
        <ul>{saved.map((item) => <li key={item.id}><span><strong>{platformNames[item.platform]} · {item.postCount} posts</strong><small>{new Date(item.completedAt).toLocaleString("en-GB")} · participant reported</small></span><button type="button" onClick={() => void deleteSession(item.id)}>Delete</button></li>)}</ul>
        {error && step === 11 && <p className={styles.error} role="alert">{error}</p>}
      </section>}
    </div>
  </main>;
}
