const clipTypes = new Set(["video/mp4", "video/quicktime", "video/x-m4v", "video/webm"]);
const clipExtensions: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  webm: "video/webm",
};

/** Give a selected video a usable MIME type when the phone's picker omitted it. */
export function normaliseClipFile(file: File): File | null {
  const reportedType = file.type.toLowerCase();
  if (clipTypes.has(reportedType)) return file;
  if (reportedType && reportedType !== "application/octet-stream") return null;
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const type = clipExtensions[extension];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : null;
}

/** Check that a selected clip can be opened by the browser that will preview it. */
export async function ensurePlayableVideo(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.playsInline = true;
  let timeout: number | undefined;
  try {
    return await new Promise<number>((resolve, reject) => {
      timeout = window.setTimeout(() => reject(new Error("Video preview took too long. Try a shorter H.264 MP4 or MOV clip.")), 12_000);
      video.onloadedmetadata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0 && video.duration > 0) resolve(video.duration);
        else reject(new Error("This clip has no playable video. Try a different MP4 or MOV file."));
      };
      video.onerror = () => reject(new Error("This browser cannot play that clip. Try an H.264 MP4 or MOV file."));
      video.src = url;
      video.load();
    });
  } finally {
    window.clearTimeout(timeout);
    video.onloadedmetadata = null;
    video.onerror = null;
    try {
      video.removeAttribute("src");
      video.load();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
