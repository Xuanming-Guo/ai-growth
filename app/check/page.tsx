"use client";

import { useEffect, useState } from "react";
import { getMontageFormat } from "@/lib/montage";
import { inspectReelFormat } from "@/lib/reel-format";
import { withTimeout } from "@/lib/timeout";
import { ensurePlayableVideo } from "@/lib/video-client";
import "../social-pages.css";

type CheckResult = { ok: boolean; message: string; format?: string; seconds?: number };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function DeviceCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [sample, setSample] = useState<File | null>(null);
  const [sampleUrl, setSampleUrl] = useState("");
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    if (!sample) { setSampleUrl(""); setCanShare(false); return; }
    const url = URL.createObjectURL(sample);
    setSampleUrl(url);
    try { setCanShare(Boolean(navigator.canShare?.({ files: [sample] }))); }
    catch { setCanShare(false); }
    return () => URL.revokeObjectURL(url);
  }, [sample]);

  async function check() {
    setBusy(true); setResult(null); setSample(null);
    let stream: MediaStream | null = null;
    let audio: AudioContext | null = null;
    let tone: OscillatorNode | null = null;
    let toneStarted = false;
    let recorder: MediaRecorder | null = null;
    try {
      const format = getMontageFormat();
      if (!format) throw new Error("This browser cannot make a Reel here. Open this link in your phone's full browser.");
      const canvas = document.createElement("canvas");
      canvas.width = 540; canvas.height = 960;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not start video drawing.");
      stream = canvas.captureStream(25);
      audio = new AudioContext();
      const destination = audio.createMediaStreamDestination();
      const gain = audio.createGain();
      gain.gain.value = .08;
      tone = audio.createOscillator();
      tone.frequency.value = 330;
      tone.connect(gain).connect(destination);
      destination.stream.getAudioTracks().forEach((track) => stream!.addTrack(track));
      recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 64_000 });
      const chunks: BlobPart[] = [];
      const finished = new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType.split(";")[0] }));
        recorder!.onerror = () => reject(new Error("The browser stopped recording before the sample was ready."));
      });
      // The recorder can fail during animation; attach a handler immediately.
      void finished.catch(() => {});
      await audio.resume();
      tone.start(); toneStarted = true;
      const started = performance.now();
      recorder.start();
      while (performance.now() - started < 4_000) {
        const progress = (performance.now() - started) / 4_000;
        context.fillStyle = "#173b31"; context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#e8805b"; context.fillRect(44, 710, 452 * progress, 15);
        context.fillStyle = "#fff"; context.font = "bold 46px system-ui";
        context.fillText("ABG TEST", 44, 480);
        await pause(40);
      }
      recorder.stop();
      const blob = await withTimeout(finished, 10_000, "The browser did not finish recording the sample.");
      if (!blob.size) throw new Error("The browser produced an empty video.");
      const file = new File([blob], `abg-phone-check.${blob.type === "video/mp4" ? "mp4" : "webm"}`, { type: blob.type });
      const seconds = await ensurePlayableVideo(file);
      if (seconds < 3 || seconds > 8) throw new Error("The sample video ended early or has an invalid duration. Try a different browser.");
      const inspection = await inspectReelFormat(file);
      setSample(file);
      setResult({ ok: inspection.hasReelCodecs, format: blob.type, seconds, message: inspection.hasReelCodecs
        ? "This phone made a playable MP4 with the expected video and audio codecs. Download it and check that Instagram can open it as a Reel draft."
        : inspection.detail });
    } catch (cause) {
      setResult({ ok: false, message: cause instanceof Error ? cause.message : "The video check failed. Try another browser." });
    } finally {
      if (recorder?.state === "recording") recorder.stop();
      if (toneStarted) tone?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      if (audio) await audio.close().catch(() => {});
      setBusy(false);
    }
  }

  async function share() {
    if (!sample) return;
    try { await navigator.share({ files: [sample] }); }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === "AbortError")) setResult({ ok: false, message: "Sharing failed. Download the sample instead." }); }
  }

  return <div className="studio-shell abg-social-board abg-device-check">
    <header className="studio-header"><div><a className="studio-logo" href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a></div></header>
    <main className="studio-main"><section className="studio-narrow device-check">
      <div className="studio-eyebrow">DEVICE CHECK · A FOUR-SECOND DRESS REHEARSAL</div>
      <h1>Can this phone make a Reel<span className="abg-title-dot">?</span></h1>
      <p className="studio-lead">Run a four-second sample before filming. It stays on this device.</p>
      <button className="studio-primary" type="button" disabled={busy} onClick={() => void check()}>{busy ? "Recording sample…" : "Check video export"}</button>
      {result && <div className={result.ok ? "device-check-result device-check-success" : "device-check-result device-check-fail"} role="status">
        <strong>{result.ok ? "Video export passed" : "Video export needs attention"}</strong>
        <p>{result.message}</p>
        {result.format && <small>{result.format.toUpperCase().replace("VIDEO/", "")} · {result.seconds?.toFixed(1)} seconds</small>}
      </div>}
      {sampleUrl && <div className="device-check-preview"><video src={sampleUrl} controls playsInline aria-label="Test video preview" /><a className="studio-secondary" href={sampleUrl} download={sample?.name}>Download sample</a>{canShare && <button className="studio-secondary" type="button" onClick={() => void share()}>Share sample from phone</button>}</div>}
      <p className="studio-footnote">A passing check confirms this browser's sample export, not that Instagram will accept it. Import the sample as a draft in Instagram to check; you do not need to publish it.</p>
    </section></main>
  </div>;
}
