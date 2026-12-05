"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download, Mic, Share2, Square, Video } from "lucide-react";
import { getMontageFormat, inspectClip, prepareMontage, renderMontage, type ClipFilmstrip, type PreparedMontage } from "@/lib/montage";
import { inspectReelFormat } from "@/lib/reel-format";
import { withTimeout } from "@/lib/timeout";
import { normaliseClipFile } from "@/lib/video-client";
import { clearClipDraft, loadClipDraft, removeClipDraft, saveClipDraft } from "@/lib/clip-draft";
import { editSchema, starterEdit, starterStoryboard, storyboardSchema, validEdit, type EditRecipe, type Storyboard } from "@/lib/storyboard";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";

type Stage = "idea" | "plan" | "clips" | "result" | "mine";
type ClipInfo = { duration: number; width: number; height: number; filmstrip: ClipFilmstrip | null };
type SavedProject = { id: string; title: string; goal: string; instagramUrl: string | null; viewCount: number | null; metricSource: string; createdAt: number };
type BrowserSpeech = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
const DRAFT_KEY = "sw_reel_draft_v1";
const REFERRAL_KEY = "sw_reel_referrer_v1";

function ShotUpload({ shot, index, file, info, start, end, manual, inspecting, onPick, onStart, onEnd, onReset }: { shot: Storyboard["shots"][number]; index: number; file: File | null; info: ClipInfo | null; start: number; end: number | null; manual: boolean; inspecting: boolean; onPick: (file: File | null) => void; onStart: (second: number) => void; onEnd: (second: number) => void; onReset: () => void }) {
  const [url, setUrl] = useState("");
  const preview = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (!file) { setUrl(""); return; } const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <article className="studio-shot-upload">
    <div className="studio-shot-head"><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{shot.label}</h3><p>{shot.instruction}</p></div>{file && <Check size={19} aria-label="Clip added" />}</div>
    {url && <video ref={preview} src={url} controls playsInline preload="metadata" aria-label={`${shot.label} preview`} />}
    {info && <div className="studio-trim"><label htmlFor={`trim-${index}`}>Start at {start.toFixed(1)}s</label><input id={`trim-${index}`} type="range" min={Math.max(0, Math.ceil(((end ?? 0) - 30) * 10) / 10)} max={Math.max(0, Math.floor(((end ?? info.duration) - .3) * 10) / 10)} step="0.1" value={start} onChange={(event) => { const second = Number(event.target.value); onStart(second); if (preview.current) preview.current.currentTime = second; }} /><label htmlFor={`end-${index}`}>{end === null ? "Set an end override (optional)" : `End by ${end.toFixed(1)}s`}</label><input id={`end-${index}`} type="range" min={Math.min(info.duration, Math.ceil((start + .3) * 10) / 10)} max={Math.floor(Math.min(info.duration, start + 30) * 10) / 10} step="0.1" value={end ?? Math.floor(Math.min(info.duration, start + 30) * 10) / 10} onChange={(event) => onEnd(Number(event.target.value))} /><small>{manual ? "Your timing overrides the AI for this clip." : "AI will choose the final in and out points from your footage. Move a slider only if you want to override it."}</small>{manual && <button className="studio-text-button" type="button" onClick={onReset}>Let AI choose timing</button>}</div>}
    <label className="studio-file" htmlFor={`shot-${index}`}><Video size={17} /> {file ? "Replace clip" : `Upload ${shot.label} clip`}</label>
    <input id={`shot-${index}`} className="sr-only" type="file" accept="video/*,.mp4,.mov,.m4v,.webm" onChange={(event) => { const selected = event.currentTarget.files?.[0] || null; event.currentTarget.value = ""; onPick(selected); }} />
    {inspecting && <small role="status">Checking video…</small>}
    {file && <small>{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</small>}
    {info && info.duration > 30 && <p className="studio-crop-notice">This is a long take. AI sees 12 sampled moments across it; a shorter take or manual in/out points gives a more precise cut.</p>}
    {info && info.width / info.height > .65 && <p className="studio-crop-notice">This clip is wider than the finished Reel. Its sides will be cropped; check the preview before continuing.</p>}
  </article>;
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a"); link.href = url; link.download = file.name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function Home() {
  const [stage, setStage] = useState<Stage>("idea");
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<Storyboard | null>(null);
  const [planSource, setPlanSource] = useState("");
  const [experimentParentId, setExperimentParentId] = useState<string | null>(null);
  const [files, setFiles] = useState<Array<File | null>>([]);
  const [info, setInfo] = useState<Array<ClipInfo | null>>([]);
  const [inspecting, setInspecting] = useState<boolean[]>([]);
  const [trimStarts, setTrimStarts] = useState<number[]>([]);
  const [trimEnds, setTrimEnds] = useState<Array<number | null>>([]);
  const [trimLocked, setTrimLocked] = useState<boolean[]>([]);
  const [edit, setEdit] = useState<EditRecipe | null>(null);
  const [editSource, setEditSource] = useState("");
  const [output, setOutput] = useState<File | null>(null);
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [outputUrl, setOutputUrl] = useState("");
  const [canShareOutput, setCanShareOutput] = useState(false);
  const [shareError, setShareError] = useState("");
  const [renderStep, setRenderStep] = useState(0);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [voiceTranscriptionEnabled, setVoiceTranscriptionEnabled] = useState(false);
  const [browserSpeech, setBrowserSpeech] = useState(false);
  const [paymentEnabled, setPaymentEnabled] = useState(false);
  const [exportFormat, setExportFormat] = useState<string | null | undefined>(undefined);
  const [formatCheck, setFormatCheck] = useState<{ hasReelCodecs: boolean; detail: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [trackingStatus, setTrackingStatus] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [views, setViews] = useState("");
  const [shares, setShares] = useState("");
  const [published, setPublished] = useState(false);
  const [mine, setMine] = useState<SavedProject[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [clipStorageWarning, setClipStorageWarning] = useState("");
  const [referrerProjectId, setReferrerProjectId] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const voiceStream = useRef<MediaStream | null>(null);
  const speechRef = useRef<BrowserSpeech | null>(null);
  const uploadRequests = useRef<number[]>([]);
  const draftIdRef = useRef("");
  const clipWrites = useRef<Array<Promise<void>>>([]);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then((data) => { const config = data as { aiEnabled?: boolean; voiceTranscriptionEnabled?: boolean; paymentEnabled?: boolean }; setAiEnabled(Boolean(config.aiEnabled)); setVoiceTranscriptionEnabled(Boolean(config.voiceTranscriptionEnabled)); setPaymentEnabled(Boolean(config.paymentEnabled)); }).catch(() => {}); }, []);
  useEffect(() => { fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json() as Promise<{ account?: Account | null }>).then((data) => setAccount(data.account || null)).catch(() => {}).finally(() => setAuthReady(true)); }, []);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("account") === "1") void loadMine(); }, []);
  useEffect(() => { setBrowserSpeech(Boolean((window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition || (window as Window & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition)); }, []);
  useEffect(() => {
    const via = new URLSearchParams(window.location.search).get("via");
    let stored: { id?: unknown; savedAt?: unknown } | null = null;
    try { stored = JSON.parse(localStorage.getItem(REFERRAL_KEY) || "null"); } catch { /* Storage may be unavailable. */ }
    const referral = via && /^[a-f0-9-]{36}$/.test(via) ? { id: via, savedAt: Date.now() } : stored;
    if (referral && typeof referral.id === "string" && /^[a-f0-9-]{36}$/.test(referral.id) && typeof referral.savedAt === "number" && referral.savedAt > Date.now() - 86_400_000) {
      setReferrerProjectId(referral.id);
      try { localStorage.setItem(REFERRAL_KEY, JSON.stringify(referral)); } catch { /* Same-tab referral still works. */ }
    } else try { localStorage.removeItem(REFERRAL_KEY); } catch { /* No saved referral to clear. */ }
  }, []);
  useEffect(() => { setExportFormat(getMontageFormat()); }, []);
  useEffect(() => { if (!output) { setOutputUrl(""); return; } const url = URL.createObjectURL(output); setOutputUrl(url); return () => URL.revokeObjectURL(url); }, [output]);
  useEffect(() => { if (savedId) requestAnimationFrame(() => document.getElementById("tracking-return")?.scrollIntoView({ block: "center" })); }, [savedId]);
  useEffect(() => {
    try { setCanShareOutput(Boolean(output?.type === "video/mp4" && navigator.canShare?.({ files: [output] }))); }
    catch { setCanShareOutput(false); }
    setShareError("");
  }, [output]);
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const brief = new URLSearchParams(window.location.search).get("brief");
        if (brief && brief.length >= 10 && brief.length <= 500) {
          setGoal(brief);
          return;
        }
        // A follow-up link starts a fresh Reel, even when this device has an older draft.
        if (new URLSearchParams(window.location.search).has("followup")) {
          const previous = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as { draftId?: unknown } | null;
          if (typeof previous?.draftId === "string" && /^[a-f0-9-]{36}$/.test(previous.draftId)) void clearClipDraft(previous.draftId).catch(() => {});
          localStorage.removeItem(DRAFT_KEY);
          return;
        }
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw) as { goal?: unknown; plan?: unknown; planSource?: unknown; experimentParentId?: unknown; stage?: unknown; savedAt?: unknown; draftId?: unknown };
        if (typeof draft.savedAt !== "number" || draft.savedAt <= Date.now() - 7 * 86_400_000) {
          if (typeof draft.draftId === "string" && /^[a-f0-9-]{36}$/.test(draft.draftId)) void clearClipDraft(draft.draftId).catch(() => {});
          localStorage.removeItem(DRAFT_KEY); return;
        }
        if (typeof draft.goal === "string" && draft.goal.length <= 500) setGoal(draft.goal);
        const parsed = storyboardSchema.safeParse(draft.plan);
        if (!parsed.success) return;
        const id = typeof draft.draftId === "string" && /^[a-f0-9-]{36}$/.test(draft.draftId) ? draft.draftId : crypto.randomUUID();
        draftIdRef.current = id; setDraftId(id);
        setPlan(parsed.data);
        const count = parsed.data.shots.length;
        uploadRequests.current = Array(count).fill(0);
        clipWrites.current = Array.from({ length: count }, () => Promise.resolve());
        setFiles(Array(count).fill(null)); setInfo(Array(count).fill(null)); setInspecting(Array(count).fill(false));
        setTrimStarts(Array(count).fill(0)); setTrimEnds(Array(count).fill(null)); setTrimLocked(Array(count).fill(false));
        setPlanSource(draft.planSource === "ai" ? "ai" : "starter");
        setExperimentParentId(typeof draft.experimentParentId === "string" && /^[a-f0-9-]{36}$/.test(draft.experimentParentId) ? draft.experimentParentId : null);
        setStage(draft.stage === "idea" ? "idea" : draft.stage === "plan" ? "plan" : "clips");
        try {
          const stored = await loadClipDraft(id, count);
          const checked = await Promise.all(stored.map(async (file) => {
            if (!file) return null;
            try { return await inspectClip(file, false); }
            catch { return null; }
          }));
          if (!cancelled && draftIdRef.current === id) {
            setFiles(stored.map((file, index) => checked[index] ? file : null));
            setInfo(checked);
          }
        } catch {
          if (!cancelled) setClipStorageWarning("This browser could not restore your clips. Select them again to continue.");
        }
      } catch { /* Draft storage can be unavailable in private browsing. */ }
      finally { if (!cancelled) setDraftReady(true); }
    }
    void restore();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("followup");
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) return;
    const controller = new AbortController();
    fetch(`/api/projects/${id}`, { signal: controller.signal }).then((response) => response.ok ? response.json() : null).then((raw) => {
      const data = raw as { project?: { goal?: string } } | null;
      if (controller.signal.aborted) return;
      if (!data?.project?.goal) return;
      draftIdRef.current = ""; setDraftId("");
      setGoal(data.project.goal); setPlan(null); setFiles([]); setInfo([]); setExperimentParentId(id); setStage("idea");
      setNotice("Make a follow-up Reel by changing the first shot, then compare results with your earlier Reel.");
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!draftReady) return;
    try {
      if (savedId || (!goal && !plan)) localStorage.removeItem(DRAFT_KEY);
      else localStorage.setItem(DRAFT_KEY, JSON.stringify({ goal, plan, planSource, experimentParentId, draftId, stage: stage === "idea" ? "idea" : stage === "plan" ? "plan" : "clips", savedAt: Date.now() }));
    } catch { /* The studio still works when local storage is unavailable. */ }
  }, [draftReady, goal, plan, planSource, experimentParentId, draftId, stage, savedId]);

  function go(next: Stage) { setError(""); setStage(next); window.scrollTo({ top: 0, behavior: "smooth" }); }
  async function loadMine() {
    try { const data = await fetch("/api/projects").then((r) => r.json()) as { projects?: SavedProject[] }; setMine(data.projects || []); go("mine"); }
    catch { setError("Could not load your Reels."); }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      setAccount(null); setMine([]);
    } catch { setError("Could not sign out."); }
  }

  async function makePlan(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      let response: Response | null = null;
      try { response = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal, parentProjectId: experimentParentId }) }); }
      catch { /* The starter plan can be made on the device when the request fails. */ }
      let nextPlan: Storyboard;
      let source = "starter";
      let parentProjectId: string | null = null;
      let planNotice = "";
      if (response) {
        const data = await response.json() as { storyboard?: unknown; source?: string; parentProjectId?: string | null; notice?: string; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not make a shot list.");
        const parsed = storyboardSchema.safeParse(data.storyboard);
        if (!parsed.success) throw new Error("The shot list could not be opened.");
        nextPlan = parsed.data; source = data.source || "starter"; parentProjectId = data.parentProjectId || null; planNotice = data.notice || "";
      } else {
        if (experimentParentId) throw new Error("Connect to the internet to make a linked follow-up Reel.");
        if (goal.trim().length < 10 || goal.trim().length > 500) throw new Error("Describe your Reel in 10 to 500 characters.");
        nextPlan = storyboardSchema.parse(starterStoryboard(goal.trim()));
        planNotice = "You are offline. Film and download your Reel now; reconnect to save it and track your Instagram link.";
      }
      const previousDraftId = draftIdRef.current;
      const nextDraftId = crypto.randomUUID();
      draftIdRef.current = nextDraftId; setDraftId(nextDraftId);
      if (previousDraftId) void Promise.all(clipWrites.current.map((write) => write.catch(() => {}))).then(() => clearClipDraft(previousDraftId)).catch(() => {});
      setPlan(nextPlan); setPlanSource(source); setExperimentParentId(parentProjectId); setNotice(planNotice); setClipStorageWarning("");
      const count = nextPlan.shots.length;
      uploadRequests.current = Array.from({ length: count }, (_, index) => (uploadRequests.current[index] ?? 0) + 1);
      clipWrites.current = Array.from({ length: count }, () => Promise.resolve());
      setFiles(Array(count).fill(null)); setInfo(Array(count).fill(null)); setInspecting(Array(count).fill(false)); setTrimStarts(Array(count).fill(0)); setTrimEnds(Array(count).fill(null)); setTrimLocked(Array(count).fill(false)); setOutput(null); setThumbnail(null); setSavedId(""); setTrackingUrl(""); setTrackingStatus(""); setPublished(false);
      go("plan");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Try again."); }
    finally { setBusy(false); }
  }

  async function dictate() {
    setError("");
    function stopSpeech(speech: BrowserSpeech) {
      setRecording(false); setVoiceBusy(true);
      try { speech.stop(); }
      catch { speechRef.current = null; setVoiceBusy(false); setError("Could not stop voice input. You can type your idea below."); return; }
      window.setTimeout(() => {
        if (speechRef.current === speech) {
          speechRef.current = null;
          setVoiceBusy(false);
          setError("Voice input did not finish. You can type your idea below.");
        }
      }, 3000);
    }
    if (speechRef.current) { stopSpeech(speechRef.current); return; }
    const Speech = (window as Window & { SpeechRecognition?: new () => BrowserSpeech; webkitSpeechRecognition?: new () => BrowserSpeech }).SpeechRecognition || (window as Window & { webkitSpeechRecognition?: new () => BrowserSpeech }).webkitSpeechRecognition;
    if (Speech) {
      try {
        const speech = new Speech();
        speech.lang = "en-GB"; speech.continuous = false; speech.interimResults = false;
        let received = false;
        const timeout = window.setTimeout(() => { if (speechRef.current === speech) stopSpeech(speech); }, 30_000);
        const finish = () => {
          window.clearTimeout(timeout);
          if (speechRef.current !== speech) return;
          speechRef.current = null; setRecording(false); setVoiceBusy(false);
        };
        speech.onresult = (event) => {
          const words = event.results[0]?.[0]?.transcript?.trim();
          if (words && !received) { received = true; setGoal((current) => `${current} ${words}`.trim().slice(0, 500)); }
        };
        speech.onerror = (event) => { if (event.error !== "aborted") setError("Browser voice input is unavailable. Use your keyboard's microphone or type your idea."); finish(); };
        speech.onend = () => { if (speechRef.current === speech && !received) setError("No words captured. You can type your idea below."); finish(); };
        speechRef.current = speech; setRecording(true);
        speech.start();
      } catch {
        speechRef.current = null; setRecording(false); setVoiceBusy(false);
        setError("Voice input could not start. Use your keyboard's microphone or type your idea.");
      }
      return;
    }
    if (!voiceTranscriptionEnabled) { setError("Use the microphone on your phone keyboard to dictate your idea."); return; }
    if (recording) { recorder.current?.stop(); setRecording(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); voiceStream.current = stream;
      const mimeType = ["audio/mp4", "audio/webm", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("Voice recording is unavailable in this browser.");
      const chunks: BlobPart[] = [];
      const active = new MediaRecorder(stream, { mimeType }); recorder.current = active;
      active.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      active.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop()); setRecording(false); setVoiceBusy(true);
        try {
          const audio = new File(chunks, `idea.${mimeType === "audio/mp4" ? "m4a" : mimeType === "audio/ogg" ? "ogg" : "webm"}`, { type: mimeType });
          const form = new FormData(); form.set("audio", audio);
          const response = await fetch("/api/transcribe", { method: "POST", body: form });
          const data = await response.json() as { text?: string; error?: string };
          if (!response.ok || !data.text) throw new Error(data.error || "Could not transcribe your idea.");
          setGoal((current) => `${current} ${data.text}`.trim().slice(0, 500));
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Try typing your idea."); }
        finally { setVoiceBusy(false); }
      };
      active.start(); setRecording(true);
      setTimeout(() => { if (active.state === "recording") active.stop(); }, 30_000);
    } catch (cause) { voiceStream.current?.getTracks().forEach((track) => track.stop()); setError(cause instanceof Error ? cause.message : "Microphone unavailable."); }
  }

  async function pick(index: number, file: File | null) {
    const request = ++uploadRequests.current[index];
    setError(""); setOutput(null);
    if (!file) {
      const id = draftIdRef.current;
      if (id) clipWrites.current[index] = (clipWrites.current[index] || Promise.resolve()).catch(() => {}).then(() => removeClipDraft(id, index)).catch(() => {});
      setInspecting((old) => old.map((value, i) => i === index ? false : value)); setFiles((old) => old.map((item, i) => i === index ? null : item)); setInfo((old) => old.map((item, i) => i === index ? null : item)); setTrimStarts((old) => old.map((value, i) => i === index ? 0 : value)); setTrimEnds((old) => old.map((value, i) => i === index ? null : value)); setTrimLocked((old) => old.map((value, i) => i === index ? false : value)); return;
    }
    const clip = normaliseClipFile(file);
    if (file.size > 60 * 1024 * 1024 || !clip) { setInspecting((old) => old.map((value, i) => i === index ? false : value)); setError("Choose an MP4, MOV, or WebM clip under 60 MB."); return; }
    setInspecting((old) => old.map((value, i) => i === index ? true : value));
    try {
      const inspected = await inspectClip(clip, aiEnabled);
      if (uploadRequests.current[index] !== request) return;
      setFiles((old) => old.map((item, i) => i === index ? clip : item));
      setInfo((old) => old.map((item, i) => i === index ? inspected : item));
      setTrimStarts((old) => old.map((second, i) => i === index ? 0 : second));
      setTrimEnds((old) => old.map((second, i) => i === index ? null : second));
      setTrimLocked((old) => old.map((locked, i) => i === index ? false : locked));
      const id = draftIdRef.current;
      if (id) {
        const write = (clipWrites.current[index] || Promise.resolve()).catch(() => {}).then(() => saveClipDraft(id, index, clip));
        clipWrites.current[index] = write;
        try { await write; }
        catch {
          if (uploadRequests.current[index] === request) setClipStorageWarning("This browser could not keep your clips for a later visit. Keep this tab open until your Reel is ready.");
        }
      }
    } catch (cause) { if (uploadRequests.current[index] === request) setError(cause instanceof Error ? cause.message : "This clip could not be opened."); }
    finally { if (uploadRequests.current[index] === request) setInspecting((old) => old.map((value, i) => i === index ? false : value)); }
  }

  async function makeReel() {
    if (!plan || files.length !== plan.shots.length || info.length !== plan.shots.length || files.some((file) => !file) || info.some((clip) => !clip) || inspecting.some(Boolean)) { setError("Add and check every planned clip before making your Reel."); return; }
    if (!getMontageFormat()) { setError("This browser cannot export video. Try Safari or Chrome on a newer phone."); return; }
    setBusy(true); setError(""); setNotice(""); setRenderStep(0);
    let audio: AudioContext | null = null;
    let prepared: PreparedMontage | null = null;
    try {
      // Start each source and unlock audio during the tap, before the edit-plan request.
      audio = new AudioContext();
      prepared = prepareMontage(files as File[], audio);
      await Promise.all([withTimeout(audio.resume(), 15_000, "Audio did not start. Tap Make my Reel again."), prepared.ready]);
      const durations = info.map((clip) => clip!.duration);
      let recipe: EditRecipe;
      let source = "starter";
      let editNotice: string | undefined;
      if (aiEnabled) {
        // Config can arrive after upload; inspect any missing timeline previews now.
        const filmstrips: Array<ClipFilmstrip | null> = [];
        for (let index = 0; index < info.length; index++) filmstrips.push(info[index]!.filmstrip || (await inspectClip(files[index]!, true)).filmstrip);
        let response: Response | null = null;
        try { response = await fetch("/api/edit-plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ storyboard: plan, durations, filmstrips, starts: trimStarts, ends: trimEnds, locked: trimLocked }) }); }
        catch { /* A local edit is still possible when the request fails. */ }
        if (response) {
          const data = await response.json() as { edit?: unknown; source?: string; notice?: string; error?: string };
          if (!response.ok) throw new Error(data.error || "Could not create the edit plan.");
          const parsed = editSchema.safeParse(data.edit);
          if (!parsed.success) throw new Error("The edit plan was invalid.");
          recipe = parsed.data;
          source = data.source || "starter";
          editNotice = data.notice;
        } else {
          recipe = starterEdit(plan, durations, trimStarts, trimEnds);
          editNotice = "The editing service could not be reached, so this Reel uses a starter cut you can preview before posting.";
        }
      } else {
        recipe = starterEdit(plan, durations, trimStarts, trimEnds);
      }
      if (!validEdit(recipe, durations)) throw new Error("This edit is too short or over 60 seconds. Adjust the clip timing and try again.");
      const reel = await renderMontage(recipe, setRenderStep, audio, prepared);
      const checked = await inspectReelFormat(reel.video).catch(() => ({ hasReelCodecs: false, detail: "The video format could not be checked. Try importing the file into Instagram before posting." }));
      setFormatCheck(checked);
      setEdit(recipe); setEditSource(source);
      setNotice([editNotice, savedId ? "This new edit is unsaved. Your earlier Reel is still in My Reels." : ""].filter(Boolean).join(" "));
      setOutput(reel.video); setThumbnail(reel.thumbnail); setSavedId(""); setTrackingUrl(""); setTrackingStatus(""); setPublished(false); setInstagramUrl(""); setViews(""); setShares(""); go("result");
      // Analytics must never delay a finished Reel or prevent an offline export.
      void fetch("/api/exports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID() }), keepalive: true }).catch(() => {});
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export your Reel."); }
    finally { prepared?.dispose(); if (audio) await audio.close().catch(() => {}); setBusy(false); }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!output || !plan || !edit) return;
    if (!account) { setError("Sign in to save your Reel."); return; }
    setBusy(true); setError("");
    const form = new FormData();
    for (const [key, value] of Object.entries({ goal, storyboard: JSON.stringify(plan), edit: JSON.stringify(edit) })) form.set(key, value);
    if (referrerProjectId) form.set("referrerProjectId", referrerProjectId);
    if (experimentParentId) form.set("experimentParentId", experimentParentId);
    form.set("video", output);
    if (thumbnail && thumbnail.size <= 250_000) form.set("thumbnail", thumbnail);
    try {
      const response = await fetch("/api/projects", { method: "POST", body: form });
      const data = await response.json() as { id?: string; trackingUrl?: string; error?: string };
      if (response.status === 401) setAccount(null);
      if (!response.ok || !data.id) throw new Error(data.error || "Could not save your Reel.");
      setSavedId(data.id);
      const savedDraftId = draftIdRef.current;
      if (savedDraftId) void Promise.all(clipWrites.current.map((write) => write.catch(() => {}))).then(() => clearClipDraft(savedDraftId)).catch(() => {});
      setTrackingUrl(data.trackingUrl || "");
      setExperimentParentId(null);
      setReferrerProjectId(null);
      try { localStorage.removeItem(REFERRAL_KEY); } catch { /* Saved Reel is unaffected. */ }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your Reel."); }
    finally { setBusy(false); }
  }

  async function addPublished(event: React.FormEvent) {
    event.preventDefault(); if (!savedId) return; setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${savedId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ instagramUrl, reportedViews: views.trim() ? Number(views) : null, reportedShares: shares.trim() ? Number(shares) : null }) });
      const data = await response.json() as { error?: string; analysisNeedsRefresh?: boolean };
      if (!response.ok) throw new Error(data.error || "Could not add the Instagram link.");
      setPublished(true);
      if (data.analysisNeedsRefresh) void fetch(`/api/projects/${savedId}/analyze?async=1`, { method: "POST", keepalive: true }).catch(() => {});
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not add the Instagram link."); }
    finally { setBusy(false); }
  }

  async function shareOutput() {
    if (!output) return;
    setShareError("");
    try { await navigator.share({ files: [output] }); }
    catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setShareError("Could not share this video. Download it instead.");
    }
  }

  async function shareTrackingLink() {
    if (!trackingUrl) return;
    setTrackingStatus("");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Your private ABG tracking link", url: trackingUrl });
        setTrackingStatus("Private link shared. Open it later to add your Instagram post.");
        return;
      }
    } catch (cause) { if (cause instanceof DOMException && cause.name === "AbortError") return; }
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setTrackingStatus("Private link copied. Save it in Notes or a message to yourself.");
    } catch { setTrackingStatus("Select and copy the private link below."); }
  }

  return <div className="studio-shell">
    <header className="studio-header"><div><button className="studio-logo" type="button" onClick={() => go("idea")}>ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></button><nav aria-label="Main"><button type="button" onClick={() => void loadMine()}>{account ? "My Reels" : "Sign in"}</button><a href="/leaderboard">Leaderboard</a></nav></div></header>
    <main className="studio-main">
      {stage !== "mine" && <div className="studio-steps" aria-label="Progress">{["Idea", "Plan", "Clips", "Publish"].map((label, index) => <span className={index === (stage === "idea" ? 0 : stage === "plan" ? 1 : stage === "clips" ? 2 : 3) ? "active" : ""} key={label}>{String(index + 1).padStart(2, "0")} {label}</span>)}</div>}
      {(stage === "idea" || stage === "plan" || stage === "clips") && exportFormat === null && <p className="studio-export-notice studio-export-error" role="alert">This browser cannot export a Reel. Open this link in your phone's full browser before filming.</p>}
      {(stage === "idea" || stage === "plan" || stage === "clips") && exportFormat?.startsWith("video/webm") && <p className="studio-export-notice">This browser can only export WebM. Instagram's published Reel format is MP4 or MOV. For Instagram, open this site in a browser that exports MP4.</p>}
      {stage === "idea" && <section className="studio-narrow">
        <div className="studio-eyebrow">YOUR NEXT REEL</div>
        <h1>Describe what you want to make.</h1>
        <p className="studio-lead">We’ll plan the shots your story needs, then assemble your footage into one Reel.</p>
        {notice && <p className="studio-footnote" role="status">{notice}</p>}
        <form onSubmit={makePlan}>
          <label htmlFor="goal">What is your account about, and what should this Reel show?</label>
          <textarea id="goal" rows={5} maxLength={500} minLength={10} value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="I want to grow a gym account. Show a simple routine with bench, squat and a water break." required />
          <div className="studio-idea-actions">
            {(browserSpeech || voiceTranscriptionEnabled) && <button className="studio-mic" type="button" disabled={voiceBusy || busy} onClick={() => void dictate()}>{recording ? <Square size={17} /> : <Mic size={17} />}{recording ? "Stop recording" : voiceBusy ? "Transcribing…" : "Describe by voice"}</button>}
            <span>{aiEnabled ? "AI turns this into a filming plan" : "An editable starter plan is available"}{!browserSpeech && !voiceTranscriptionEnabled ? ". Use keyboard dictation or type your idea." : ""}</span>
          </div>
          {error && <p role="alert" className="studio-error">{error}</p>}
          <button className="studio-primary" type="submit" disabled={busy || recording || voiceBusy}>{busy ? "Making your plan…" : "Make my filming plan"}<ArrowRight size={18} /></button>
        </form>
        <p className="studio-footnote">No account needed to plan or download. Sign in to save. Original clips stay on your phone. With AI enabled, small preview images guide editing and the saved opening image guides results advice.</p>
      </section>}
      {stage === "plan" && plan && <section>
        <button className="studio-back" type="button" onClick={() => go("idea")}><ArrowLeft size={16} /> Change idea</button>
        <div className="studio-eyebrow">YOUR FILMING PLAN · {planSource === "ai" ? "AI" : "STARTER"}</div>
        <h1>Film these {plan.shots.length} {plan.shots.length === 1 ? "clip" : "clips"}.</h1>
        <p className="studio-lead">Use your camera app. Each shot has a matching upload slot; the suggested seconds are a guide, and the editor will inspect your footage.</p>
        {notice && <p className="studio-footnote" role="status">{notice}</p>}
        <div className="studio-plan-opening"><span>OPENING LINE</span><strong>{plan.hook}</strong></div>
        <div className="studio-shot-list studio-shot-directions">{plan.shots.map((shot, index) => <article key={index}><span>{String(index + 1).padStart(2, "0")}</span><div><h2>{shot.label}</h2><p>{shot.instruction}</p><small>Suggested final length: {shot.seconds}s</small></div></article>)}</div>
        <details className="studio-plan-edit"><summary>Edit opening line or clip directions</summary>
          <div className="studio-plan-meta"><label htmlFor="plan-title">Reel title</label><input id="plan-title" maxLength={80} value={plan.title} onChange={(event) => setPlan({ ...plan, title: event.target.value })} /><label htmlFor="plan-hook">Opening line</label><input id="plan-hook" maxLength={90} value={plan.hook} onChange={(event) => setPlan({ ...plan, hook: event.target.value })} /></div>
          <div className="studio-shot-list">{plan.shots.map((shot, index) => <article key={index}><span>{String(index + 1).padStart(2, "0")}</span><div><label htmlFor={`label-${index}`}>Clip name</label><input id={`label-${index}`} maxLength={48} value={shot.label} onChange={(event) => setPlan({ ...plan, shots: plan.shots.map((item, i) => i === index ? { ...item, label: event.target.value } : item) })} /><label htmlFor={`instruction-${index}`}>What to film</label><textarea id={`instruction-${index}`} rows={2} maxLength={180} value={shot.instruction} onChange={(event) => setPlan({ ...plan, shots: plan.shots.map((item, i) => i === index ? { ...item, instruction: event.target.value } : item) })} /><label htmlFor={`seconds-${index}`}>Suggested seconds in final Reel</label><input id={`seconds-${index}`} type="number" min="2" max="12" step="1" value={shot.seconds} onChange={(event) => setPlan({ ...plan, shots: plan.shots.map((item, i) => i === index ? { ...item, seconds: Number(event.target.value) } : item) })} /></div></article>)}</div>
        </details>
        <button className="studio-primary studio-plan-continue" type="button" onClick={() => { if (!storyboardSchema.safeParse(plan).success) { setError("Complete each shot description and use 2-12 suggested seconds."); return; } go("clips"); }}>Continue to clip uploads <ArrowRight size={18} /></button>
        {error && <p role="alert" className="studio-error">{error}</p>}
      </section>}
      {stage === "clips" && plan && <section><button className="studio-back" type="button" onClick={() => go("plan")}><ArrowLeft size={16} /> Edit filming plan</button><div className="studio-eyebrow">MATCH YOUR SHOTS</div><h1>Upload each clip.</h1><p className="studio-lead">Film vertically, then add one video for each shot. AI scans a timeline of each upload and chooses where the action starts and ends. You can override either edge.</p><div className="studio-upload-list">{plan.shots.map((shot, index) => <ShotUpload key={index} shot={shot} index={index} file={files[index] || null} info={info[index] || null} start={trimStarts[index] || 0} end={trimEnds[index] ?? null} manual={Boolean(trimLocked[index] || trimEnds[index] !== null)} inspecting={Boolean(inspecting[index])} onPick={(file) => void pick(index, file)} onStart={(second) => { setTrimStarts((old) => old.map((value, i) => i === index ? second : value)); setTrimLocked((old) => old.map((value, i) => i === index ? true : value)); }} onEnd={(second) => setTrimEnds((old) => old.map((value, i) => i === index ? second : value))} onReset={() => { setTrimStarts((old) => old.map((value, i) => i === index ? 0 : value)); setTrimEnds((old) => old.map((value, i) => i === index ? null : value)); setTrimLocked((old) => old.map((value, i) => i === index ? false : value)); }} />)}</div>{error && <p role="alert" className="studio-error">{error}</p>}<button className="studio-primary" type="button" disabled={busy || inspecting.some(Boolean) || files.length !== plan.shots.length || files.some((file) => !file)} onClick={() => void makeReel()}>{busy ? `Editing clip ${Math.min(renderStep + 1, plan.shots.length)} of ${plan.shots.length}…` : "Make my Reel"}<ArrowRight size={18} /></button>{busy && <p className="studio-footnote" role="status">Keep this page open. Scanning and export can take longer for more or longer clips.</p>}</section>}
      {stage === "clips" && clipStorageWarning && <p role="status" className="studio-export-notice">{clipStorageWarning}</p>}
      {stage === "result" && plan && output && <section className="studio-result">
        <button className="studio-back" type="button" onClick={() => go("clips")}><ArrowLeft size={16} /> Change clips</button>
        <div className="studio-eyebrow">YOUR REEL IS READY · {editSource === "ai" ? "AI-GUIDED EDIT" : "STARTER EDIT"}</div>
        <h1>{plan.title}</h1>
        <div className="studio-result-grid">
          <div>
            <video src={outputUrl} controls playsInline preload="metadata" aria-label="Your finished Reel" />
            {formatCheck && <p className={formatCheck.hasReelCodecs ? "studio-footnote" : "studio-export-notice"} role="status">{formatCheck.detail}</p>}
            {edit && <div className="studio-cut-summary"><strong>Chosen cuts</strong>{edit.cuts.map((cut, index) => <p key={index}>{index + 1}. {plan.shots[cut.sourceIndex]?.label}: {cut.start.toFixed(1)}–{cut.end.toFixed(1)}s</p>)}<small>If a cut misses the action, tap Change clips and set its start or end before making the Reel again.</small></div>}
            <button className="studio-primary" type="button" onClick={() => download(output)}><Download size={18} /> Download Reel</button>
            {canShareOutput && <button className="studio-secondary studio-share-output" type="button" onClick={() => void shareOutput()}><Share2 size={18} /> Share video from phone</button>}
            {shareError && <p role="alert" className="studio-error">{shareError}</p>}
          </div>
          <div className="studio-result-side">
            <h2>{savedId ? "Ready to post" : "Save your Reel"}</h2>
            <p>{savedId ? "Post your video in Instagram, then paste its link below." : "Keep your video here so you can return with its Instagram link."}</p>
            {!savedId && <div className="studio-save">
              {!authReady ? <p>Checking sign-in…</p> : account ? <form onSubmit={save}>
                <p className="studio-account-name">Saving as <strong>{account.name}</strong> · {account.email}</p>
                <button className="studio-secondary" disabled={busy} type="submit">{busy ? "Saving…" : "Save Reel"}</button>
                <p className="studio-footnote">The public page shows your name, video and filming plan. Your email and original description stay private.</p>
              </form> : <><p>Sign in to save this Reel and open it on another phone or browser.</p><AuthForm onAuthenticated={setAccount} /></>}
            </div>}
            {trackingUrl && <div id="tracking-return" className="studio-tracking-return">
              <strong>Return after posting</strong>
              <button className="studio-secondary" type="button" onClick={() => void shareTrackingLink()}>Save private tracking link <Share2 size={15} /></button>
              <p className="studio-footnote">Keep this link private. It lets you manage or delete this Reel from another browser.</p>
              {trackingStatus && <p className="studio-footnote" role="status">{trackingStatus}</p>}
              {trackingStatus.startsWith("Select and copy") && <>
                <label htmlFor="private-return-url">Your private link</label>
                <input id="private-return-url" readOnly value={trackingUrl} onFocus={(event) => event.target.select()} />
              </>}
            </div>}
            <div className="studio-result-caption">
              <label htmlFor="caption">Caption</label>
              <textarea id="caption" rows={4} maxLength={400} disabled={!!savedId} value={plan.caption} onChange={(event) => setPlan({ ...plan, caption: event.target.value })} />
              <button className="studio-text-button" type="button" onClick={() => navigator.clipboard.writeText(plan.caption).catch(() => setError("Select and copy the caption above."))}>Copy caption</button>
            </div>
            {savedId && <div className="studio-publish">
              <h3>Add your Instagram post</h3>
              {published ? <p className="studio-success"><Check size={17} /> Your Reel is on the public leaderboard.</p> : <form onSubmit={addPublished}>
                <label htmlFor="instagram-url">Published Reel link</label>
                <input id="instagram-url" type="url" required placeholder="https://www.instagram.com/reel/..." value={instagramUrl} onChange={(event) => setInstagramUrl(event.target.value)} />
                <p className="studio-footnote">On your published Reel in Instagram, tap Share, then Copy link. Paste it here.</p>
                <label htmlFor="views">Views <small>Optional · creator reported</small></label>
                <input id="views" type="number" min="0" max="1000000000" value={views} onChange={(event) => setViews(event.target.value)} placeholder="e.g. 1200" />
                <label htmlFor="shares">Shares in Instagram Insights <small>Optional · requires views</small></label>
                <input id="shares" type="number" min="0" max="1000000000" value={shares} onChange={(event) => setShares(event.target.value)} />
                <button className="studio-secondary" disabled={busy} type="submit">Add to leaderboard</button>
                <p className="studio-footnote">Public shot labels and reported counts may inform future suggestions. Your name and email are not included in those suggestions.</p>
              </form>}
              <a href={`/reel/${savedId}`}>Open saved Reel <ArrowRight size={15} /></a>
            </div>}
            {error && <p role="alert" className="studio-error">{error}</p>}
          </div>
        </div>
        {paymentEnabled && <a className="studio-secondary studio-paid" href="/api/checkout">See the founding offer <ArrowRight size={16} /></a>}
        {notice && <p className="studio-footnote">{notice}</p>}
      </section>}
      {stage === "mine" && <section className="studio-narrow">
        <button className="studio-back" type="button" onClick={() => go("idea")}><ArrowLeft size={16} /> Make a Reel</button>
        <div className="studio-eyebrow">YOUR WORK</div>
        <h1>{account ? "My Reels" : "Sign in to ABG"}</h1>
        {!authReady ? <p>Checking sign-in…</p> : account ? <>
          <p className="studio-account-name">Signed in as <strong>{account.name}</strong> · {account.email}</p>
          {mine.length ? <div className="studio-mine-list">{mine.map((item) => <a key={item.id} href={`/reel/${item.id}`}><strong>{item.title}</strong><span>{item.instagramUrl ? item.viewCount === null ? "Published · views not added" : `${item.viewCount.toLocaleString()} ${item.metricSource === "meta" ? "Instagram-verified" : "creator-reported"} views` : "Ready to publish"} <ArrowRight size={16} /></span></a>)}</div> : <p className="studio-lead">Your saved Reels will appear here.</p>}
          <button className="studio-text-button" type="button" onClick={() => void signOut()}>Sign out</button>
          <button className="studio-primary" type="button" onClick={() => go("idea")}>Make a Reel <ArrowRight size={18} /></button>
        </> : <><p className="studio-lead">Sign in to see your saved Reels on any device.</p><AuthForm initialMode="login" onAuthenticated={(next) => { setAccount(next); void loadMine(); }} /></>}
        {error && <p role="alert" className="studio-error">{error}</p>}
      </section>}
    </main><footer className="studio-footer">ABG · Made in Manchester</footer>
  </div>;
}
