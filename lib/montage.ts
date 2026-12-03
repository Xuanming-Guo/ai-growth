import { ensurePlayableVideo } from "@/lib/video-client";
import { withTimeout } from "@/lib/timeout";
import type { EditRecipe } from "@/lib/storyboard";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type ClipFilmstrip = { image: string; timestamps: number[] };

export async function inspectClip(file: File, sampleFrames = true): Promise<{ duration: number; width: number; height: number; filmstrip: ClipFilmstrip | null }> {
  await ensurePlayableVideo(file);
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url; video.playsInline = true; video.muted = true; video.preload = "auto";
  try {
    await new Promise<void>((resolve, reject) => { video.onloadedmetadata = () => resolve(); video.onerror = () => reject(new Error("Could not read this clip.")); video.load(); });
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration < 2 || duration > 120) throw new Error("Choose a clip between 2 seconds and 2 minutes.");
    if (!sampleFrames) return { duration, width: video.videoWidth, height: video.videoHeight, filmstrip: null };
    let filmstrip: ClipFilmstrip | null = null;
    try {
      const tileWidth = 144, tileHeight = 256, labelHeight = 24;
      const canvas = document.createElement("canvas");
      canvas.width = tileWidth * 3; canvas.height = (tileHeight + labelHeight) * 4;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not inspect this clip.");
      const timestamps: number[] = [];
      for (let index = 0; index < 12; index++) {
        const second = Number((.05 + (duration - .1) * index / 11).toFixed(2));
        await seek(video, second);
        const left = index % 3 * tileWidth, top = Math.floor(index / 3) * (tileHeight + labelHeight);
        const scale = Math.max(tileWidth / video.videoWidth, tileHeight / video.videoHeight);
        const sourceWidth = tileWidth / scale, sourceHeight = tileHeight / scale;
        context.drawImage(video, (video.videoWidth - sourceWidth) / 2, (video.videoHeight - sourceHeight) / 2, sourceWidth, sourceHeight, left, top, tileWidth, tileHeight);
        context.fillStyle = "#101412"; context.fillRect(left, top + tileHeight, tileWidth, labelHeight);
        context.fillStyle = "white"; context.font = "bold 17px sans-serif"; context.textAlign = "center";
        context.fillText(`${second.toFixed(1)}s`, left + tileWidth / 2, top + tileHeight + 18);
        timestamps.push(second);
      }
      let image = canvas.toDataURL("image/jpeg", .5);
      if (image.length >= 220_000) image = canvas.toDataURL("image/jpeg", .3);
      if (image.length < 220_000) filmstrip = { image, timestamps };
    } catch { /* A playable clip can still use a starter edit if preview sampling fails. */ }
    return { duration, width: video.videoWidth, height: video.videoHeight, filmstrip };
  } finally { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
}

async function seek(video: HTMLVideoElement, seconds: number): Promise<void> {
  // Safari can fire seeked before the requested frame is ready for drawImage.
  let frameRequest: number | undefined;
  const frameReady = typeof video.requestVideoFrameCallback === "function"
    ? new Promise<void>((resolve) => {
      const onFrame = (_now: number, metadata: VideoFrameCallbackMetadata) => {
        if (Math.abs(metadata.mediaTime - seconds) < .15) resolve();
        else frameRequest = video.requestVideoFrameCallback(onFrame);
      };
      frameRequest = video.requestVideoFrameCallback(onFrame);
    }) : null;
  try {
    if (Math.abs(video.currentTime - seconds) >= .02 || video.readyState < 2) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { cleanup(); reject(new Error("A clip took too long to load.")); }, 8000);
        const cleanup = () => { clearTimeout(timer); video.onseeked = null; video.onloadeddata = null; video.onerror = null; };
        video.onseeked = () => { cleanup(); resolve(); };
        video.onloadeddata = () => { if (seconds === 0) { cleanup(); resolve(); } };
        video.onerror = () => { cleanup(); reject(new Error("Could not seek this clip.")); };
        video.currentTime = seconds;
        if (seconds === 0 && video.readyState >= 2) { cleanup(); resolve(); }
      });
    }
    if (frameReady) await withTimeout(frameReady, 900, "A video frame took too long to load.").catch(() => wait(50));
    else await wait(50);
  } finally {
    if (frameRequest !== undefined) video.cancelVideoFrameCallback(frameRequest);
  }
}

export { seek as seekVideoFrame };

function paint(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, overlay: string) {
  const width = ctx.canvas.width, height = ctx.canvas.height;
  ctx.fillStyle = "#101412"; ctx.fillRect(0, 0, width, height);
  if (video.videoWidth && video.videoHeight) {
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const sw = width / scale, sh = height / scale;
    ctx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, width, height);
  }
  if (!overlay) return;
  ctx.font = "700 34px system-ui, sans-serif";
  const words = overlay.split(/\s+/), lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > width - 96 && line) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, 5);
  const top = 150, boxHeight = visible.length * 45 + 32;
  ctx.fillStyle = "rgba(7, 19, 15, .83)";
  ctx.beginPath(); ctx.roundRect(26, top, width - 52, boxHeight, 14); ctx.fill();
  ctx.fillStyle = "white"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  visible.forEach((text, index) => ctx.fillText(text, width / 2, top + 37 + index * 45, width - 90));
}

export function getMontageFormat(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
  return ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type)) || null;
}

export type PreparedMontage = {
  videos: HTMLVideoElement[];
  destination: MediaStreamAudioDestinationNode;
  ready: Promise<void>;
  dispose: () => void;
};

export function prepareMontage(files: File[], audio: AudioContext): PreparedMontage {
  if (files.length < 2 || files.length > 6) throw new Error("Add one clip for each planned shot before making your Reel.");
  const destination = audio.createMediaStreamDestination();
  const urls: string[] = [];
  const videos: HTMLVideoElement[] = [];
  const dispose = () => {
    videos.forEach((video) => { video.pause(); video.removeAttribute("src"); video.load(); });
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
  try {
    const ready = withTimeout(Promise.all(files.map((file) => {
      const url = URL.createObjectURL(file); urls.push(url);
      const video = document.createElement("video");
      video.src = url; video.playsInline = true; video.preload = "auto";
      const loaded = new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("Could not open one of your clips."));
      });
      audio.createMediaElementSource(video).connect(destination);
      videos.push(video);
      video.load();
      // This call must happen during the Make my Reel tap. Safari can reject
      // later play() calls for clips with audio if no user gesture started them.
      const started = video.play().then(() => { video.pause(); }, () => {
        throw new Error("Your browser blocked clip playback. Tap Make my Reel again or use Safari/Chrome.");
      });
      return Promise.all([loaded, started]);
    })).then(() => undefined), 15_000, "A clip did not start in time. Keep this page open and tap Make my Reel again.");
    return { videos, destination, ready, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export async function renderMontage(edit: EditRecipe, onProgress: (index: number) => void, audio: AudioContext, prepared: PreparedMontage): Promise<{ video: File; thumbnail: File | null }> {
  const format = getMontageFormat();
  if (!format) throw new Error("This browser cannot export a video. Try another browser.");
  const canvas = document.createElement("canvas"); canvas.width = 540; canvas.height = 960;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not start the video editor.");
  const stream = canvas.captureStream(25);
  prepared.destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  let recorder: MediaRecorder | undefined;
  try {
    if (audio.state !== "running") await audio.resume();
    recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
    const chunks: BlobPart[] = [];
    const recorded = new Promise<Blob>((resolve, reject) => {
      recorder!.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder!.onerror = () => reject(new Error("Video export failed."));
      recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType.split(";")[0] }));
    });
    // Seek every source before recording. Seeking mid-recording leaves frozen
    // frames between cuts, especially on phones with slow video decoders.
    for (const cut of edit.cuts) await seek(prepared.videos[cut.sourceIndex], cut.start);
    const first = edit.cuts[0];
    paint(ctx, prepared.videos[first.sourceIndex], first.overlay);
    const cover = document.createElement("canvas"); cover.width = 180; cover.height = 320;
    const coverContext = cover.getContext("2d");
    coverContext?.drawImage(canvas, 0, 0, cover.width, cover.height);
    const coverBlob = coverContext ? await withTimeout(new Promise<Blob | null>((resolve) => cover.toBlob(resolve, "image/jpeg", .75)), 1500, "Cover image took too long.").catch(() => null) : null;
    recorder.start();
    for (let index = 0; index < edit.cuts.length; index++) {
      const cut = edit.cuts[index], video = prepared.videos[cut.sourceIndex];
      onProgress(index);
      paint(ctx, video, cut.overlay);
      await video.play();
      const deadline = performance.now() + (cut.end - cut.start + 2) * 1000;
      while (video.currentTime < cut.end - .05 && !video.ended && performance.now() < deadline) {
        paint(ctx, video, cut.overlay);
        await wait(40);
      }
      video.pause();
      paint(ctx, video, cut.overlay);
    }
    recorder.stop();
    const blob = await withTimeout(recorded, 15_000, "Video export did not finish. Keep this page open and try again.");
    if (!blob.size || blob.size > 30 * 1024 * 1024) throw new Error("The export was empty or too large. Try shorter clips.");
    const type = blob.type === "video/mp4" ? "video/mp4" : "video/webm";
    const file = new File([blob], `sendwise-reel.${type === "video/mp4" ? "mp4" : "webm"}`, { type });
    const duration = await ensurePlayableVideo(file);
    const plannedDuration = edit.cuts.reduce((seconds, cut) => seconds + cut.end - cut.start, 0);
    if (Number.isFinite(duration) && duration < 3) throw new Error("The exported Reel is under 3 seconds. Use longer clips and try again.");
    if (Number.isFinite(duration) && duration < plannedDuration * .75) throw new Error("The exported video ended early. Keep this page open and try again.");
    return { video: file, thumbnail: coverBlob ? new File([coverBlob], "sendwise-cover.jpg", { type: "image/jpeg" }) : null };
  } finally {
    if (recorder?.state !== "inactive") recorder?.stop();
    stream.getTracks().forEach((track) => track.stop());
  }
}
