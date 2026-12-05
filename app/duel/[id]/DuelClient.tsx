"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Download, Send, Video } from "lucide-react";
import { ensurePlayableVideo } from "@/lib/video-client";
import "./duel.css";

type FeedbackSummary = { id: string; votesFor: number; total: number; duel: boolean };
type Duel = { id: string; parentId: string | null; previous: FeedbackSummary | null; prompt: string; hookA: string; hookB: string | null; nameA: string; nameB: string | null; owner: boolean; challenger: boolean; caption: string | null; clipIsWebm: boolean; voted: string | null; counts: Record<string, number> };
const MAX_VIDEO = 30 * 1024 * 1024;
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"];

export default function DuelClient({ duel }: { duel: Duel }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [hook, setHook] = useState("");
  const [joinCaption, setJoinCaption] = useState(duel.prompt);
  const [captionCopied, setCaptionCopied] = useState(false);
  const [captionError, setCaptionError] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [videoChecking, setVideoChecking] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [voted, setVoted] = useState(duel.voted);
  const [counts, setCounts] = useState(duel.counts);
  const [joinOpen, setJoinOpen] = useState(false);
  const videoCheckId = useRef(0);
  const total = (counts.a || 0) + (counts.b || 0) + (counts.no || 0);
  const isCreator = duel.owner || duel.challenger;
  const showResults = Boolean(voted || isCreator);

  useEffect(() => {
    if (!video) { setVideoUrl(""); return; }
    const url = URL.createObjectURL(video);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [video]);

  async function pickVideo(file: File | null) {
    const checkId = ++videoCheckId.current;
    setError("");
    setVideoChecking(false);
    setVideo(null);
    if (!file) return;
    if (!VIDEO_TYPES.includes(file.type)) { setError("Choose an MP4, MOV or WebM video."); return; }
    if (file.size === 0 || file.size > MAX_VIDEO) { setError("Choose a video under 30 MB."); return; }
    setVideoChecking(true);
    try {
      await ensurePlayableVideo(file);
      if (checkId !== videoCheckId.current) return;
      setVideo(file);
    } catch (cause) {
      if (checkId === videoCheckId.current) setError(cause instanceof Error ? cause.message : "This clip could not be previewed.");
    } finally {
      if (checkId === videoCheckId.current) setVideoChecking(false);
    }
  }

  async function removeTest() {
    if (!window.confirm("Delete this test, its videos, and all votes? This cannot be undone.")) return;
    setError("");
    try {
      const response = await fetch(`/api/duels/${duel.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete the test. Try again.");
      window.location.assign("/studio");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete the test."); }
  }

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try { await navigator.share({ title: "Quick take on this reel?", text: "Would you send this to a friend? Give an honest vote.", url }); return; }
      catch { /* Fall back to copying. */ }
    }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2200); }
    catch { setError("Copy this page’s URL from your browser to share it."); }
  }

  async function copyCaption() {
    if (!duel.caption) return;
    try { await navigator.clipboard.writeText(duel.caption); setCaptionCopied(true); setCaptionError(""); setTimeout(() => setCaptionCopied(false), 2500); }
    catch { setCaptionError("Select the caption below and copy it manually."); }
  }

  async function vote(choice: "a" | "b" | "no") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/duels/${duel.id}/vote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ choice }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not save your vote. Try again.");
      setVoted(choice);
      setCounts((current) => ({ ...current, [choice]: (current[choice] || 0) + 1 }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your vote."); }
    finally { setBusy(false); }
  }

  async function join(event: React.FormEvent) {
    event.preventDefault();
    if (!video) { setError("Add your clip to join the duel."); return; }
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("name", name); form.set("email", email); form.set("hook", hook); form.set("caption", joinCaption.trim()); form.set("video", video);
    try {
      const response = await fetch(`/api/duels/${duel.id}/join`, { method: "POST", body: form });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not join the duel. Try again.");
      window.location.reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not join the duel."); setBusy(false); }
  }

  return <div className="app-shell duel-page">
    <header className="app-header"><div className="header-inner"><a href="/" className="brand"><span className="brand-icon"><Send size={17} strokeWidth={2.6} /></span><span>ABG</span><small className="abg-full-name">Automated Brand Growth</small></a><button type="button" className="header-link" onClick={share}>{copied ? "Copied" : "Share link"} {copied ? <Check size={16} /> : <Send size={16} />}</button></div></header>
    <main className="duel-main">
      <a href="/" className="back-button"><ArrowLeft size={17} /> Make your own test</a>
      <div className="duel-heading"><div className="eyebrow">{isCreator ? "YOUR SEND TEST · OPEN FOR HONEST OPINIONS" : "THE SEND TEST · NO POLITE VOTES"}</div><h1>{isCreator ? total ? "The people have spoken. (A few of them.)" : "The votes start here." : duel.nameB ? "Which reel makes the group chat?" : `Would you send ${duel.nameA}'s reel?`}</h1><p className="lead">{isCreator ? "Share the link to get more honest votes from people who might follow your account." : duel.nameB ? "Watch both clips. Pick the one you would actually DM to a friend, or choose neither." : "Watch the clip. Then give a quick, honest answer."}</p><span className="prompt-label">Prompt: {duel.prompt}</span></div>

      <div className={`clip-grid ${duel.nameB ? "two-clips" : "one-clip"}`}>
        <Clip name={duel.nameA} label={duel.nameB ? "TAKE A" : "THE CLIP"} hook={duel.hookA} prompt={duel.prompt} src={`/api/video/${duel.id}/a`} />
        {duel.nameB && <Clip name={duel.nameB} label="TAKE B" hook={duel.hookB || ""} prompt={duel.prompt} src={`/api/video/${duel.id}/b`} />}
      </div>

      <section className="surface feedback-panel" aria-labelledby="feedback-title">
        <h2 id="feedback-title">{showResults ? "The votes so far" : duel.nameB ? "Your vote" : "Your honest take"}</h2>
        {showResults ? <><p className="panel-subtitle">{total === 0 ? "No votes yet. Share this link to get the first one." : `${total} vote${total === 1 ? "" : "s"} in this ${duel.nameB ? "duel" : "solo test"}.`}</p><div className="result-list"><Result label={duel.nameB ? duel.nameA : "Yes, I’d send it"} count={counts.a || 0} total={total} />{duel.nameB && <Result label={duel.nameB} count={counts.b || 0} total={total} />}<Result label="Neither" count={counts.no || 0} total={total} /></div>{voted && <p className="voted-note"><Check size={17} /> Your vote is in. Thanks for being honest.</p>}<p className="result-note">{duel.nameB && "Duel voting starts fresh when a second clip is added. "}This is feedback from link visitors, not an Instagram reach prediction. Treat a small sample as a clue.</p></> : <><p className="panel-subtitle">Would you DM this to a friend who cares about the topic?</p><div className="vote-actions"><button disabled={busy} className="primary-button" onClick={() => vote("a")}>{duel.nameB ? `Send ${duel.nameA}’s` : "Yes, I’d send it"} <Send size={17} /></button>{duel.nameB && <button disabled={busy} className="secondary-button" onClick={() => vote("b")}>Send {duel.nameB}’s <Send size={17} /></button>}<button disabled={busy} className="quiet-button" onClick={() => vote("no")}>Neither</button></div><p className="vote-fineprint">One vote per browser in each round. Results appear after you vote.</p></>}
        {error && !joinOpen && <p role="alert" className="error">{error}</p>}
      </section>

      {showResults && duel.previous && <section className="surface comparison-panel" aria-labelledby="comparison-title"><h2 id="comparison-title">Previous and current feedback</h2><p>See how people responded to each take.</p><div className="comparison-grid"><div><span>PREVIOUS TAKE</span><strong>{duel.previous.total ? `${duel.previous.votesFor} of ${duel.previous.total}` : "No votes yet"}</strong><small>{duel.previous.duel ? "picked this take in a duel" : "said they would send this take"}</small></div><div><span>CURRENT TAKE</span><strong>{total ? `${counts.a || 0} of ${total}` : "No votes yet"}</strong><small>{duel.nameB ? "picked this take in a duel" : "said they would send this take"}</small></div></div><p className="comparison-note">{duel.previous.duel !== Boolean(duel.nameB) ? "A duel choice and a solo send vote answer different questions. Compare the counts separately." : "These tests may reach different viewers. Small samples are clues, not proof that one edit caused a change."}</p><a href={`/duel/${duel.previous.id}`}>Open previous take <ArrowRight size={15} /></a></section>}

      {isCreator && <section className="next-card"><div><strong>{total < 5 ? "Get five honest votes" : "Improve one thing and retest"}</strong><p>{total < 5 ? "Share with people in your target audience, not just friends who will say yes. Five votes gives you a first signal." : "Use these votes as a clue. Change one part of your clip, then test the new take with a similar audience."}</p></div><div className="next-actions"><a className="primary-button" href={`/studio?revise=${duel.id}`}>Improve this clip</a><button className="secondary-button" type="button" onClick={share}>{copied ? "Copied" : "Share test"} <Send size={16} /></button></div></section>}
      {isCreator && <section className="surface post-pack"><h2>Ready to post?</h2><p>Save your tested clip, make a Reel in Instagram, then add your caption and music there.</p><a className="secondary-button" href={`/api/video/${duel.id}/${duel.owner ? "a" : "b"}?download=1`}><Download size={16} /> Save tested clip</a>{duel.clipIsWebm && <p className="post-format-note">This test stores a WebM clip. Instagram expects MP4/MOV, so export one from your camera or editing app before posting.</p>}{duel.caption && <div className="post-caption"><label htmlFor="saved-caption">Your caption starter</label><textarea id="saved-caption" readOnly rows={3} value={duel.caption} onFocus={(event) => event.target.select()} /><button type="button" className="secondary-button" onClick={copyCaption}>{captionCopied ? <Check size={16} /> : <Copy size={16} />}{captionCopied ? "Caption copied" : "Copy caption"}</button>{captionError && <p role="alert" className="error">{captionError}</p>}</div>}</section>}

      {!duel.nameB && !duel.owner && <section className="challenge-section">
        <button type="button" className="challenge-toggle" onClick={() => setJoinOpen(!joinOpen)} aria-expanded={joinOpen} aria-controls="join-form"><span><strong>Think you can make a better take?</strong><small>Film the same idea and let viewers choose.</small></span><ChevronDown size={21} className={joinOpen ? "rotated" : ""} /></button>
        {joinOpen && <form id="join-form" className="surface join-form" onSubmit={join}>
          <p>One challenger can add a clip. Your video will appear beside {duel.nameA}’s.</p>
          <label htmlFor="join-video" className="upload-target compact-upload"><input id="join-video" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v" onChange={(event) => void pickVideo(event.target.files?.[0] || null)} /><span className="upload-icon"><Video size={23} /></span><strong>{videoChecking ? "Checking your video…" : video ? video.name : "Add your clip"}</strong><span>Record in your camera app, then choose it here</span><small>MP4, MOV or WebM · 30 MB max</small></label>
          {videoUrl && <video className="upload-preview" src={videoUrl} controls playsInline preload="metadata" aria-label="Your challenger clip preview" />}
          <label htmlFor="join-hook">Your opening line</label><textarea id="join-hook" required maxLength={180} rows={2} placeholder="How does your clip start?" value={hook} onChange={(event) => setHook(event.target.value)} />
          <details className="caption-draft"><summary>Instagram caption <small>Optional · saved with your clip</small></summary><label className="sr-only" htmlFor="join-caption">Caption starter</label><textarea id="join-caption" maxLength={400} rows={3} value={joinCaption} onChange={(event) => setJoinCaption(event.target.value)} /></details>
          <div className="field-pair"><div><label htmlFor="join-name">Your name</label><input id="join-name" required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="First name" autoComplete="given-name" /></div><div><label htmlFor="join-email">Email <small>Private</small></label><input id="join-email" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></div></div>
          <p className="privacy-note">Anyone with the test link can watch or save your clip and see your name. Your email stays private.</p>
          {error && <p role="alert" className="error">{error}</p>}
          <button disabled={busy || videoChecking} className="primary-button" type="submit">{busy ? "Uploading…" : videoChecking ? "Checking your video…" : "Add my take"} {!busy && !videoChecking && <ArrowRight size={17} />}</button>
        </form>}
      </section>}
      <div className="duel-footer"><a href="/">Create your own test <ArrowRight size={16} /></a>{duel.owner && <button type="button" onClick={removeTest}>Delete my test</button>}</div>
    </main>
  </div>;
}

function Clip({ name, label, hook, prompt, src }: { name: string; label: string; hook: string; prompt: string; src: string }) {
  return <article className="clip-card"><div className="clip-title"><span>{label}</span><strong>{name}</strong></div><div className="clip-video"><video src={src} controls playsInline preload="metadata" aria-label={`${name}'s reel`} /></div>{hook.trim() !== prompt.trim() && <p>“{hook}”</p>}</article>;
}

function Result({ label, count, total }: { label: string; count: number; total: number }) {
  const percent = total ? Math.round(count / total * 100) : 0;
  return <div className="result-row"><div><strong>{label}</strong><span>{count} · {percent}%</span></div><div className="result-track"><span style={{ width: `${percent}%` }} /></div></div>;
}
