/** Inspect the codec sample entries in an exported MP4, rather than trusting its filename. */
export async function inspectReelFormat(file: Blob): Promise<{ hasReelCodecs: boolean; detail: string }> {
  if (file.type !== "video/mp4") return { hasReelCodecs: false, detail: "This browser exported WebM, which Instagram may not accept. Open the site in a browser that exports MP4 and try again." };
  const bytes = new DataView(await file.arrayBuffer());
  const codecs = new Set<string>();
  const text = (at: number) => String.fromCharCode(bytes.getUint8(at), bytes.getUint8(at + 1), bytes.getUint8(at + 2), bytes.getUint8(at + 3));
  const boxes = (start: number, limit: number, depth: number) => {
    if (depth > 6) return;
    for (let at = start; at + 8 <= limit;) {
      let size = bytes.getUint32(at);
      const type = text(at + 4);
      let header = 8;
      if (size === 1) {
        if (at + 16 > limit || bytes.getUint32(at + 8) !== 0) return;
        size = bytes.getUint32(at + 12); header = 16;
      } else if (size === 0) size = limit - at;
      if (size < header || at + size > limit) return;
      const body = at + header, end = at + size;
      if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) boxes(body, end, depth + 1);
      if (type === "stsd" && body + 8 <= end) {
        let entry = body + 8;
        const count = Math.min(bytes.getUint32(body + 4), 32);
        for (let index = 0; index < count && entry + 8 <= end; index++) {
          const entrySize = bytes.getUint32(entry);
          if (entrySize < 8 || entry + entrySize > end) break;
          codecs.add(text(entry + 4));
          entry += entrySize;
        }
      }
      at = end;
    }
  };
  boxes(0, bytes.byteLength, 0);
  if (["avc1", "avc3", "hvc1", "hev1"].some((codec) => codecs.has(codec)) && codecs.has("mp4a")) {
    return { hasReelCodecs: true, detail: "Before posting, check this video opens in Instagram on your phone." };
  }
  return { hasReelCodecs: false, detail: "We could not confirm this video's Instagram format. Check that Instagram can open it before posting." };
}
