"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { ensurePlayableVideo } from "@/lib/video-client";

const MAX_OUTPUT_BYTES = 30 * 1024 * 1024;

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function drawFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, title: string, elapsed: number) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "#101b17";
  ctx.fillRect(0, 0, width, height);
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  ctx.drawImage(video, (video.videoWidth - sourceWidth) / 2, (video.videoHeight - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, width, height);
  if (!title.trim() || elapsed > 3.5) return;
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = title.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width - 72 && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, 3);
  const boxHeight = visible.length * 54 + 38;
  const boxTop = 120;
  ctx.fillStyle = "rgba(8, 21, 16, .82)";
  ctx.beginPath();
  ctx.roundRect(22, boxTop, width - 44, boxHeight, 17);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  visible.forEach((text, index) => ctx.fillText(text, width / 2, boxTop + 45 + index * 54, width - 70));
}

async function exportClip(file: File, start: number, end: number, title: string): Promise<File> {
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) throw new Error("This browser cannot export an edited clip. You can still download the original.");
  const type = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((candidate) => MediaRecorder.isTypeSupported(candidate));
  if (!type) throw new Error("This browser cannot export an edited clip. Download the original instead.");
  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = sourceUrl;
  video.playsInline = true;
  video.preload = "auto";
  const canvas = document.createElement("canvas");
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext("2d");
  if (!ctx) { URL.revokeObjectURL(sourceUrl); throw new Error("Could not start the editor."); }
  let audioContext: AudioContext | undefined;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let frame = 0;
  let timer = 0;
  try {
    await new Promise<void>((resolve, reject) => { video.onloadedmetadata = () => resolve(); video.onerror = () => reject(new Error("This video cannot be opened by your browser.")); video.load(); });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("This video cannot be opened by your browser.");
    if (end <= start || end > video.duration + .1) throw new Error("Check the clip start and end times.");
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Could not seek to the start of this clip.")), 5000);
      const finish = () => { clearTimeout(timeout); resolve(); };
      video.onseeked = finish;
      video.onloadeddata = () => { if (start === 0) finish(); };
      video.currentTime = start;
      if (start === 0 && video.readyState >= 2) finish();
    });
    drawFrame(ctx, video, title, 0);
    stream = canvas.captureStream(25);
    audioContext = new AudioContext();
    const source = audioContext.createMediaElementSource(video);
    const destination = audioContext.createMediaStreamDestination();
    source.connect(destination);
    destination.stream.getAudioTracks().forEach((track) => stream?.addTrack(track));
    await audioContext.resume();
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 });
    const chunks: BlobPart[] = [];
    const recorded = new Promise<Blob>((resolve, reject) => {
      recorder!.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder!.onerror = () => reject(new Error("The editor could not finish recording."));
      recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType.split(";")[0] }));
    });
    const paint = () => {
      drawFrame(ctx, video, title, video.currentTime - start);
      if (video.currentTime >= end || video.ended) { video.pause(); if (recorder?.state !== "inactive") recorder?.stop(); return; }
      frame = requestAnimationFrame(paint);
    };
    recorder.start(500);
    await video.play();
    frame = requestAnimationFrame(paint);
    timer = window.setTimeout(() => { video.pause(); if (recorder?.state !== "inactive") recorder?.stop(); }, Math.ceil((end - start + 4) * 1000));
    const blob = await recorded;
    if (!blob.size) throw new Error("The exported clip was empty. Try the original video.");
    if (blob.size > MAX_OUTPUT_BYTES) throw new Error("The edited clip is over 30 MB. Choose a shorter section.");
    const ext = blob.type === "video/mp4" ? "mp4" : "webm";
    const exported = new File([blob], `abg-reel.${ext}`, { type: blob.type });
    await ensurePlayableVideo(exported);
    return exported;
  } finally {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    video.pause();
    if (recorder?.state !== "inactive") recorder?.stop();
    stream?.getTracks().forEach((track) => track.stop());
    await audioContext?.close().catch(() => {});
    URL.revokeObjectURL(sourceUrl);
  }
}

export default function VideoEditor({ source, suggestedTitle, onExport, platform = "instagram" }: { source: File; suggestedTitle?: string; onExport: (file: File) => void; platform?: "instagram" | "tiktok" | "youtube" }) {
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(source);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;
    video.onloadedmetadata = () => {
      const length = Number.isFinite(video.duration) ? video.duration : 0;
      const selected = Math.min(length, 30);
      setDuration(length);
      setStart(0);
      setEnd(selected < .2 ? Number(selected.toFixed(2)) : Math.floor(selected * 10) / 10);
    };
    video.load();
    return () => URL.revokeObjectURL(url);
  }, [source]);
  useEffect(() => {
    const url = done ? URL.createObjectURL(done) : "";
    const timer = window.setTimeout(() => setPreviewUrl(url), 0);
    return () => { window.clearTimeout(timer); if (url) URL.revokeObjectURL(url); };
  }, [done]);

  function changeEdit(update: () => void) {
    update();
    setError("");
    if (done) {
      setDone(null);
      onExport(source);
    }
  }

  async function render(suggestedHeadline?: string) {
    const headline = suggestedHeadline ?? title;
    if (suggestedHeadline !== undefined) setTitle(headline);
    setBusy(true); setError(""); setDone(null); onExport(source);
    try {
      const file = await exportClip(source, start, end, headline);
      setDone(file);
      onExport(file);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export this clip."); }
    finally { setBusy(false); }
  }

  return <section className="editor-panel" aria-label="Edit video before posting">
    <div className="editor-fields"><div><label htmlFor="trim-start">Start (s)</label><input id="trim-start" form="video-editor-controls" type="number" min={0} max={Math.max(0,end-.1)} step="any" value={start} disabled={busy} onChange={(event) => changeEdit(() => setStart(Number(event.target.value)))} /></div><div><label htmlFor="trim-end">End (s)</label><input id="trim-end" form="video-editor-controls" type="number" min={start+.1} max={duration} step="any" value={end} disabled={busy} onChange={(event) => changeEdit(() => setEnd(Number(event.target.value)))} /></div></div>
    <p className="editor-duration">Video: {duration ? `${duration.toFixed(1)} seconds` : "Reading video…"} · Export up to 30 seconds</p>
    <label htmlFor="overlay-title">Headline on screen <small>Optional</small></label><input id="overlay-title" form="video-editor-controls" value={title} disabled={busy} onChange={(event) => changeEdit(() => setTitle(event.target.value))} maxLength={90} placeholder="e.g. 3 things I wish I knew" />
    {!done && <p className="editor-duration">Your original clip is selected until you export these edits.</p>}
    {suggestedTitle && <button className="editor-suggestion" type="button" disabled={busy || !duration || end-start < .1 || end-start > 30} onClick={() => render(suggestedTitle.slice(0, 90))}>Use suggested headline and export</button>}
    <button type="button" className="secondary-button editor-export" onClick={() => render()} disabled={busy || !duration || end-start < .1 || end-start > 30}>{busy ? "Exporting in real time…" : "Export edited clip"}</button>
    {busy && <p className="editor-duration" role="status">Keep this page open. Export takes roughly as long as the selected clip.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {done && <div className="editor-done"><p><strong>Edited clip ready.</strong> Preview and download it before posting.</p>{done.type === "video/webm" && platform === "instagram" && <p className="post-format-note">This browser exported WebM. Instagram lists MP4/MOV for Reels, so use a browser that exports MP4 or post your original file.</p>}{previewUrl && <video src={previewUrl} controls playsInline preload="metadata" aria-label="Edited video preview" />}<button type="button" className="secondary-button" onClick={() => download(done)}><Download size={16} /> Download edited clip</button></div>}
    <button type="button" className="editor-original" onClick={() => download(source)}><Download size={15} /> Download original instead</button>
  </section>;
}
