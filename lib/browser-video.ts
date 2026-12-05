import { ensurePlayableVideo } from "./video-client.ts";

export type PreparedScript = { hook: string; lines: string[]; cta: string; caption: string; topic: string };
export type BrowserSource = { kind: "video"; file: Blob } | { kind: "slideshow"; images: Blob[] };

export async function sampleBrowserSource(source: BrowserSource, signal: AbortSignal) {
  const frames: { position: "opening" | "middle" | "ending"; jpegBase64: string }[] = [];
  const labels = ["opening", "middle", "ending"] as const;
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot sample the source footage.");
  let video: HTMLVideoElement | null = null, sourceUrl = "";
  const images: ImageBitmap[] = [];
  try {
    if (source.kind === "video") {
      video = document.createElement("video"); video.muted = true; video.playsInline = true; video.preload = "auto";
      sourceUrl = URL.createObjectURL(source.file);
      await mediaEvent(video, "loadeddata", signal, () => { video!.src = sourceUrl; video!.load(); });
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("This source has no playable video.");
    } else {
      for (const blob of source.images) images.push(await createImageBitmap(blob));
      if (!images.length || images.some((image) => image.width * image.height > 30_000_000)) throw new Error("Source images are unavailable or too large.");
    }
    for (let index = 0; index < 3; index++) {
      aborted(signal);
      if (video) {
        const position = inspectionPositions(video.duration)[index];
        if (Math.abs(video.currentTime - position) > .01) await mediaEvent(video, "seeked", signal, () => { video!.currentTime = position; });
      }
      const image = video || images[Math.min(index, images.length - 1)];
      const width = video ? video.videoWidth : (image as ImageBitmap).width, height = video ? video.videoHeight : (image as ImageBitmap).height;
      const scale = Math.min(1, 640 / Math.max(width, height)); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      let encoded = canvas.toDataURL("image/jpeg", .7).split(",")[1];
      if (encoded.length > 160_000) encoded = canvas.toDataURL("image/jpeg", .4).split(",")[1];
      if (!encoded || encoded.length > 160_000) throw new Error("A source frame is too large to analyze safely.");
      frames.push({ position: labels[index], jpegBase64: encoded });
    }
    return { mediaKind: source.kind, frames };
  } finally {
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    if (sourceUrl) URL.revokeObjectURL(sourceUrl); images.forEach((image) => image.close());
  }
}

export function sourcePosition(segment: number, duration: number): number {
  const positions = [0, 0, duration * .5, duration * .85];
  return Math.max(0, Math.min(positions[Math.max(0, Math.min(3, segment))], duration - 3));
}

export function inspectionPositions(duration: number): number[] {
  return [0, 2, 3].map((segment) => sourcePosition(segment, duration));
}

export function sceneText(script: PreparedScript, segment: number): string {
  return segment === 0 ? script.hook : script.lines[segment - 1] || script.cta;
}

function aborted(signal: AbortSignal) { if (signal.aborted) throw new DOMException("Cancelled", "AbortError"); }

function mediaEvent(media: HTMLVideoElement, event: "loadeddata" | "seeked", signal: AbortSignal, trigger: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => { clearTimeout(timeout); media.removeEventListener(event, success); media.removeEventListener("error", failure); signal.removeEventListener("abort", cancel); if (error) reject(error); else resolve(); };
    const success = () => finish(), failure = () => finish(new Error("Your browser could not decode the source clip."));
    const cancel = () => finish(new DOMException("Cancelled", "AbortError"));
    const timeout = window.setTimeout(() => finish(new Error("Opening the source clip took too long. Try uploading the original below.")), 10_000);
    media.addEventListener(event, success, { once: true }); media.addEventListener("error", failure, { once: true }); signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) { cancel(); return; }
    trigger();
  });
}

function nextFrame(signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    let frame = 0;
    const finish = (error?: Error, time = 0) => { clearTimeout(timer); cancelAnimationFrame(frame); signal.removeEventListener("abort", cancel); if (error) reject(error); else resolve(time); };
    const cancel = () => finish(new DOMException("Cancelled", "AbortError"));
    const timer = window.setTimeout(() => finish(new Error("Keep this tab visible while the video is rendering, then try again.")), 2500);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) { cancel(); return; }
    frame = requestAnimationFrame((time) => finish(undefined, time));
  });
}

function lines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const result: string[] = []; let current = "";
  for (const word of text.trim().split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) { result.push(current); current = word; } else current = candidate;
  }
  if (current) result.push(current);
  if (result.length > maxLines) result[maxLines - 1] = result[maxLines - 1].replace(/\s+\S*$/, "") + "…";
  return result.slice(0, maxLines);
}

function paint(ctx: CanvasRenderingContext2D, image: CanvasImageSource, dimensions: { width: number; height: number }, handle: string, script: PreparedScript, segment: number) {
  const { width, height } = ctx.canvas;
  // One restrained reveal punch-in; the footage provides the rest of the motion.
  const scale = Math.max(width / dimensions.width, height / dimensions.height) * (segment === 3 ? 1.06 : 1);
  const sw = width / scale, sh = height / scale;
  ctx.drawImage(image, (dimensions.width - sw) / 2, (dimensions.height - sh) / 2, sw, sh, 0, 0, width, height);
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.85)"; ctx.lineJoin = "round"; ctx.lineWidth = 4;
  ctx.shadowColor = "rgba(0,0,0,.65)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  ctx.font = "bold 18px system-ui, sans-serif"; ctx.textAlign = "left";
  ctx.strokeText(`@${handle}`, 30, 78, width - 90); ctx.fillText(`@${handle}`, 30, 78, width - 90);
  const content = sceneText(script, segment);
  ctx.font = `bold ${content.length > 65 ? 27 : 32}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.lineWidth = 5;
  const textLines = lines(ctx, content, width - 100, 2), top = height * .3;
  textLines.forEach((line, index) => { ctx.strokeText(line, width / 2 - 12, top + index * 40, width - 100); ctx.fillText(line, width / 2 - 12, top + index * 40, width - 100); });
  if (segment === 3) {
    ctx.font = "bold 22px system-ui, sans-serif";
    lines(ctx, script.cta, width - 100, 2).forEach((line, index) => { ctx.strokeText(line, width / 2 - 12, height - 250 + index * 28, width - 100); ctx.fillText(line, width / 2 - 12, height - 250 + index * 28, width - 100); });
  }
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}

/** Real-time, silent cut. The file stays on the device and no server runner is needed. */
export async function renderBrowserVideo(source: BrowserSource, handle: string, script: PreparedScript, signal: AbortSignal, onProgress: (fraction: number) => void): Promise<File> {
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) throw new Error("This browser cannot render a video here. Try a recent Chrome or Safari, or use your original clip below.");
  const mimeType = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error("This browser has no supported video export format.");
  const canvas = document.createElement("canvas"); canvas.width = 540; canvas.height = 960;
  const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Could not open the video canvas.");
  const objectUrls: string[] = [], images: ImageBitmap[] = [];
  let video: HTMLVideoElement | null = null, stream: MediaStream | null = null, recorder: MediaRecorder | null = null;
  try {
    aborted(signal);
    if (source.kind === "video") {
      const url = URL.createObjectURL(source.file); objectUrls.push(url);
      video = document.createElement("video"); video.muted = true; video.playsInline = true; video.loop = true; video.preload = "auto";
      video.setAttribute("aria-hidden", "true"); video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0";
      document.body.appendChild(video);
      await mediaEvent(video, "loadeddata", signal, () => { video!.src = url; video!.load(); });
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("The source has no playable video.");
    } else {
      if (!source.images.length || source.images.length > 3) throw new Error("No source images were available.");
      for (const blob of source.images) {
        const image = await createImageBitmap(blob);
        if (!image.width || !image.height || image.width * image.height > 30_000_000) { image.close(); throw new Error("The source image is too large to render safely."); }
        images.push(image);
      }
    }
    aborted(signal);
    stream = canvas.captureStream(25);
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    const chunks: BlobPart[] = []; let bytes = 0, recorderError = "";
    recorder.ondataavailable = (event) => { if (event.data.size) { bytes += event.data.size; chunks.push(event.data); } };
    recorder.onerror = () => { recorderError = "The browser could not finish recording. Try your original clip below."; };
    recorder.start(250); recorder.pause();
    for (let segment = 0; segment < 4; segment++) {
      aborted(signal);
      if (video) {
        video.pause();
        const position = sourcePosition(segment, video.duration);
        if (Math.abs(video.currentTime - position) > .02) await mediaEvent(video, "seeked", signal, () => { video!.currentTime = position; });
        await video.play();
      }
      const image = video || images[Math.min(segment < 2 ? 0 : segment - 1, images.length - 1)];
      const dimensions = video ? { width: video.videoWidth, height: video.videoHeight } : { width: (image as ImageBitmap).width, height: (image as ImageBitmap).height };
      paint(ctx, image, dimensions, handle, script, segment);
      recorder.resume();
      const start = performance.now();
      while (performance.now() - start < 3000) {
        await nextFrame(signal);
        if (document.visibilityState === "hidden") throw new Error("Keep this tab visible while rendering, then try again.");
        if (recorderError) throw new Error(recorderError);
        if (bytes > 15_000_000) throw new Error("The exported video exceeded the size limit.");
        paint(ctx, image, dimensions, handle, script, segment);
        onProgress(Math.min(.99, Math.floor((segment * 3000 + performance.now() - start) / 120) / 100));
      }
      recorder.pause(); video?.pause();
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("The video export did not finish.")), 5000);
      recorder!.onstop = () => { clearTimeout(timeout); resolve(new Blob(chunks, { type: recorder!.mimeType.split(";")[0] })); };
      recorder!.stop();
    });
    if (!blob.size || blob.size > 15_000_000) throw new Error("The exported video was empty or too large.");
    aborted(signal);
    const file = new File([blob], `abg-${handle}.${blob.type === "video/mp4" ? "mp4" : "webm"}`, { type: blob.type });
    await ensurePlayableVideo(file);
    aborted(signal); onProgress(1); return file;
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); video.remove(); }
    images.forEach((image) => image.close()); objectUrls.forEach((url) => URL.revokeObjectURL(url));
  }
}
