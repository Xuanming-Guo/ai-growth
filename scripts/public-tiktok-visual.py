"""Inspect public TikTok posts and send a few visual samples to the ABG worker.

The public profile listing contains metadata, not the video itself. This runner
uses ephemeral media on the GitHub runner; ABG stores only short AI observations.
"""

import base64
import html
import io
import json
import os
import pathlib
import re
import runpy
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import warnings

from PIL import Image, ImageOps
import imageio_ffmpeg

Image.MAX_IMAGE_PIXELS = 20_000_000


monitor = runpy.run_path(str(pathlib.Path(__file__).with_name("tiktok-monitor.py")))
request_json = monitor["request_json"]
github_token = monitor["github_token"]

ENDPOINT = "https://abg.brawnyflour32.chatgpt.site/api/agent/public-tiktok/visual/worker"
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
MAX_PAGE_BYTES = 2_000_000
MAX_IMAGE_BYTES = 4_000_000
MAX_VIDEO_BYTES = 30_000_000
MAX_JPEG_BYTES = 75_000
MAX_POSTS_PER_RUN = 6
IMAGE_HOST_SUFFIXES = (
    "tiktokcdn.com", "tiktokcdn-eu.com", "tiktokcdn-us.com", "tiktokcdn-in.com",
    "tiktokcdn-jp.com", "tiktokcdn-sg.com", "tiktokcdn-alisg.com", "byteimg.com",
)
HANDLE = re.compile(r"[A-Za-z0-9._]{2,24}\Z")
VIDEO_ID = re.compile(r"[0-9]{10,24}\Z")


def safe_host(url, kind):
    parsed = urllib.parse.urlsplit(url)
    try:
        port = parsed.port
    except ValueError:
        return False
    if parsed.scheme != "https" or parsed.username or parsed.password or port:
        return False
    host = (parsed.hostname or "").lower()
    if kind == "page":
        return host == "www.tiktok.com"
    return any(host == suffix or host.endswith("." + suffix) for suffix in IMAGE_HOST_SUFFIXES)


class UnsupportedMedia(RuntimeError):
    """A public post resolves to a format that cannot be sampled safely."""


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, kind):
        self.kind = kind

    def redirect_request(self, request, fp, code, message, headers, newurl):
        if not safe_host(newurl, self.kind):
            raise RuntimeError("Media redirect left the allowed host list")
        return super().redirect_request(request, fp, code, message, headers, newurl)


def fetch_bytes(url, *, kind, limit):
    if not safe_host(url, kind):
        raise RuntimeError("Media URL is outside the allowed host list")
    opener = urllib.request.build_opener(SafeRedirect(kind))
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,image/*;q=0.9,*/*;q=0.8"})
    with opener.open(request, timeout=18) as response:
        if not safe_host(response.geturl(), kind):
            raise RuntimeError("Media response came from an unexpected host")
        data = response.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError("Media exceeded its size limit")
    return data


def parse_public_post(page):
    """Extract the public post record from TikTok's server-rendered JSON."""
    match = re.search(
        rb'<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>',
        page, re.DOTALL,
    )
    if not match:
        raise RuntimeError("Public post data was not present")
    payload = json.loads(html.unescape(match.group(1).decode("utf-8")))
    item = payload["__DEFAULT_SCOPE__"]["webapp.video-detail"]["itemInfo"]["itemStruct"]
    if not isinstance(item, dict):
        raise RuntimeError("Invalid public post data")
    return item


def slideshow_urls(item):
    images = (item.get("imagePost") or {}).get("images") or []
    if not isinstance(images, list):
        return []
    urls = []
    for image in images:
        if not isinstance(image, dict):
            continue
        image_url = image.get("imageURL")
        candidates = image_url.get("urlList") if isinstance(image_url, dict) else []
        url = next((value for value in candidates if isinstance(value, str) and safe_host(value, "image")), None)
        if url:
            urls.append(url)
    return urls


def sample_indices(length):
    if length < 1:
        return []
    return sorted({0, (length - 1) // 2, length - 1})


def make_jpeg(data):
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data)) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            image.thumbnail((520, 520))
            for size in (520, 420, 320, 240):
                candidate = image.copy()
                candidate.thumbnail((size, size))
                output = io.BytesIO()
                candidate.save(output, format="JPEG", quality=70, optimize=True)
                if output.tell() <= MAX_JPEG_BYTES:
                    return output.getvalue()
    raise RuntimeError("Could not compress sampled frame")


def frame(position, jpeg):
    return {"position": position, "jpegBase64": base64.b64encode(jpeg).decode("ascii")}


def slideshow_frames(urls):
    labels = ("opening", "middle", "ending")
    samples = []
    indices = sample_indices(len(urls))
    for offset, index in enumerate(indices):
        image = fetch_bytes(urls[index], kind="image", limit=MAX_IMAGE_BYTES)
        samples.append(frame(labels[min(offset, 2)], make_jpeg(image)))
    return samples


def video_frames(url):
    with tempfile.TemporaryDirectory(prefix="abg-tiktok-media-") as directory:
        destination = pathlib.Path(directory)
        command = [
            sys.executable, "-m", "yt_dlp", "--no-playlist", "--no-warnings",
            "--max-filesize", "30M", "-f", "best[ext=mp4]/best",
            # Spoken words come from the post's own caption track when TikTok has one.
            "--write-subs", "--write-auto-subs", "--sub-format", "vtt", "--sub-langs", "en.*,eng.*",
            "--write-info-json",
            "-o", str(destination / "clip.%(ext)s"),
            "--print", "after_move:%(duration)s", url,
        ]
        result = subprocess.run(command, capture_output=True, text=True, timeout=75, check=False)
        if result.returncode:
            raise RuntimeError("Public video download failed")
        files = list(destination.glob("clip.*"))
        videos = [path for path in files if path.suffix.lower() == ".mp4"]
        if len(videos) != 1 or videos[0].stat().st_size > MAX_VIDEO_BYTES:
            raise UnsupportedMedia("No bounded public MP4 was available")
        duration_match = re.search(r"(?:^|\n)(\d+(?:\.\d+)?)(?:\n|$)", result.stdout)
        duration = float(duration_match.group(1)) if duration_match else 5.0
        if not 0 < duration < 1800:
            duration = 5.0
        # The hook lives in the first two seconds, so sample it densely.
        positions = [min(0.3, duration * 0.05), min(1.0, duration * 0.2), min(2.0, duration * 0.35), duration * 0.5, duration * 0.85]
        labels = ("hook 0.3s", "hook 1s", "hook 2s", "middle", "ending")
        samples = []
        for label, second in zip(labels, positions):
            output = destination / f"frame-{len(samples)}.jpg"
            command = [
                imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error",
                "-ss", f"{second:.2f}", "-i", str(videos[0]),
                "-frames:v", "1", "-y", str(output),
            ]
            process = subprocess.run(command, capture_output=True, timeout=20, check=False)
            if process.returncode or not output.is_file():
                raise RuntimeError("Could not sample public video frames")
            samples.append(frame(label, make_jpeg(output.read_bytes())))
        transcript = read_transcript(destination) or speech_to_text(videos[0])
        return samples, transcript, read_info(destination)


def read_transcript(directory):
    """First 30 seconds of the post's caption track, as '[0.0s] words' lines."""
    tracks = sorted(directory.glob("clip*.vtt"))
    if not tracks:
        return ""
    lines, seen = [], set()
    start = None
    for raw in tracks[0].read_text(encoding="utf-8", errors="ignore").splitlines():
        timing = re.match(r"(\d+):(\d{2}):(\d{2})[.,](\d{3})\s+-->", raw) or re.match(r"(\d{2}):(\d{2})[.,](\d{3})\s+-->", raw)
        if timing:
            parts = [int(value) for value in timing.groups()]
            start = parts[0] * 3600 + parts[1] * 60 + parts[2] + parts[3] / 1000 if len(parts) == 4 else parts[0] * 60 + parts[1] + parts[2] / 1000
            continue
        text = re.sub(r"<[^>]+>", "", raw).strip()
        if not text or text == "WEBVTT" or start is None or start > 30 or text in seen:
            continue
        seen.add(text)
        lines.append(f"[{start:.1f}s] {text}")
    return "\n".join(lines)[:2000]


def speech_to_text(video):
    """Bound optional transcription so it cannot hold the inspection queue indefinitely."""
    try:
        result = subprocess.run(
            [sys.executable, __file__, "--whisper", str(video)],
            capture_output=True, text=True, timeout=45, check=False,
        )
        if result.returncode:
            print(f"speech-to-text skipped ({result.stderr[:160]})", file=sys.stderr)
            return ""
        return result.stdout.strip()[:2000]
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"speech-to-text skipped ({type(exc).__name__})", file=sys.stderr)
        return ""


def transcribe_in_child(video):
    """Run only in the bounded child process; the parent keeps the media queue moving."""
    import numpy
    from faster_whisper import WhisperModel

    raw = subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-t", "30", "-i", str(video),
         "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
        capture_output=True, timeout=40, check=True,
    ).stdout
    model = WhisperModel("base", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(numpy.frombuffer(raw, numpy.float32), vad_filter=True, beam_size=1)
    return "\n".join(f"[{segment.start:.1f}s] {segment.text.strip()}" for segment in segments if segment.text.strip())[:2000]


def read_info(directory):
    """Counts and sound from yt-dlp's own metadata, used when the post page could not be read."""
    files = list(directory.glob("clip*.info.json"))
    if not files:
        return {}
    try:
        info = json.loads(files[0].read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    def count(key):
        value = info.get(key)
        return value if isinstance(value, int) and value >= 0 else None
    context = {
        "plays": count("view_count"), "likes": count("like_count"), "comments": count("comment_count"),
        "shares": count("repost_count"), "saves": count("save_count"),
        "sound": " - ".join(str(part) for part in (info.get("track"), info.get("artist")) if part)[:120],
    }
    return {key: value for key, value in context.items() if value not in (None, "")}


def public_context(item):
    """Public counts and the sound, from the post's own public page."""
    stats = item.get("statsV2") or item.get("stats") or {}
    music = item.get("music") or {}
    def count(key):
        try:
            return max(0, int(stats.get(key)))
        except (TypeError, ValueError):
            return None
    tags = [entry.get("hashtagName") for entry in (item.get("textExtra") or []) if isinstance(entry, dict) and entry.get("hashtagName")]
    context = {
        "plays": count("playCount"), "likes": count("diggCount"), "comments": count("commentCount"),
        "shares": count("shareCount"), "saves": count("collectCount"),
        "sound": str(music.get("title") or "")[:120], "soundIsOriginal": bool(music.get("original")),
        "hashtags": [str(tag)[:40] for tag in tags[:10]],
    }
    return {"context": {key: value for key, value in context.items() if value not in (None, "", [])}}


def inspect_post(handle, video_id):
    if not HANDLE.fullmatch(handle) or not VIDEO_ID.fullmatch(video_id):
        raise ValueError("Invalid queue post")
    url = f"https://www.tiktok.com/@{handle}/video/{video_id}"
    try:
        item = parse_public_post(fetch_bytes(url, kind="page", limit=MAX_PAGE_BYTES))
    except (OSError, ValueError, KeyError, json.JSONDecodeError, RuntimeError):
        # yt-dlp can still resolve a video if TikTok's public HTML is unavailable.
        item = None
    if item is not None:
        if str(item.get("id")) != video_id:
            raise RuntimeError("Public post ID did not match the queue")
        if item.get("imagePost"):
            images = slideshow_urls(item)
            if not images:
                raise UnsupportedMedia("No public slideshow images were available")
            return {"mediaKind": "slideshow", "frames": slideshow_frames(images), **public_context(item), **top_comments(video_id)}
    frames, transcript, info = video_frames(url)
    page = public_context(item)["context"] if item is not None else {}
    # The post page wins where it has a value; yt-dlp's metadata fills the gaps.
    context = {**info, **page}
    result = {"mediaKind": "video", "frames": frames, **({"context": context} if context else {}), **top_comments(video_id)}
    if transcript:
        result["transcript"] = transcript
    return result


def parse_comments(payload):
    """The ten most-liked comments as text and like counts. Usernames are dropped."""
    comments = payload.get("comments") if isinstance(payload, dict) else None
    if not isinstance(comments, list):
        return []
    rows = []
    for comment in comments:
        if not isinstance(comment, dict):
            continue
        text = re.sub(r"\s+", " ", str(comment.get("text") or "")).strip()
        likes = comment.get("digg_count")
        if text and isinstance(likes, int) and likes >= 0:
            rows.append({"text": text[:160], "likes": likes})
    return sorted(rows, key=lambda row: -row["likes"])[:10]


def top_comments(video_id):
    """First page of the post's public comments, as TikTok's web player loads them."""
    url = f"https://www.tiktok.com/api/comment/list/?aid=1988&aweme_id={video_id}&count=20&cursor=0"
    try:
        rows = parse_comments(json.loads(fetch_bytes(url, kind="page", limit=MAX_PAGE_BYTES)))
    except Exception as exc:
        print(f"{video_id}: comments skipped ({exc})", file=sys.stderr)
        return {}
    return {"comments": rows} if rows else {}


def legacy_payload(handle, video_id, result):
    """The pre-deep-read shape: at most three frames (first, middle, last) and no extra evidence."""
    frames = result["frames"]
    if len(frames) > 3:
        frames = [frames[0], frames[len(frames) // 2 + 1 if len(frames) == 5 else len(frames) // 2], frames[-1]]
    return {"handle": handle, "videoId": video_id, "mediaKind": result["mediaKind"], "frames": frames}


def main():
    queue = request_json(ENDPOINT, github_token())
    posts = queue.get("posts", [])
    if not isinstance(posts, list) or len(posts) > MAX_POSTS_PER_RUN:
        raise RuntimeError("Invalid visual inspection queue")
    print(f"Inspecting {len(posts)} public TikTok posts.")
    inspected = 0
    for post in posts:
        if not isinstance(post, dict):
            continue
        handle = post.get("handle")
        video_id = post.get("videoId")
        if not isinstance(handle, str) or not isinstance(video_id, str):
            continue
        try:
            result = inspect_post(handle, video_id)
        except UnsupportedMedia as exc:
            print(f"@{handle}/{video_id}: unsupported public media ({exc})", file=sys.stderr)
            try:
                request_json(ENDPOINT, github_token(), {"handle": handle, "videoId": video_id, "unavailable": True})
            except Exception as report_error:
                print(f"@{handle}/{video_id}: could not report unsupported media ({report_error})", file=sys.stderr)
        except Exception as exc:
            print(f"@{handle}/{video_id}: visual inspection deferred ({exc})", file=sys.stderr)
            try:
                request_json(ENDPOINT, github_token(), {"handle": handle, "videoId": video_id, "retryLater": True})
            except Exception as report_error:
                print(f"@{handle}/{video_id}: could not defer ({report_error})", file=sys.stderr)
            continue
        else:
            try:
                try:
                    saved = request_json(ENDPOINT, github_token(), {"handle": handle, "videoId": video_id, **result}, timeout=65)
                except RuntimeError as exc:
                    if "Invalid media payload" not in str(exc):
                        raise
                    # The live site is still on the older reader: send the three-frame
                    # payload it accepts so videos keep flowing until it is published.
                    saved = request_json(ENDPOINT, github_token(), legacy_payload(handle, video_id, result), timeout=65)
                    print(f"@{handle}/{video_id}: deep read not accepted yet, sent the basic read")
                if not saved.get("saved"):
                    raise RuntimeError("Visual analysis was not saved")
                inspected += 1
                print(f"@{handle}/{video_id}: {result['mediaKind']} inspected")
            except Exception as exc:
                # The server counts its own AI attempts. Do not mark a failed
                # upload as permanently unavailable or consume another retry.
                print(f"@{handle}/{video_id}: visual save deferred ({exc})", file=sys.stderr)
    print(f"Inspected {inspected}/{len(posts)} public posts this run.")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--whisper":
        print(transcribe_in_child(pathlib.Path(sys.argv[2])))
    else:
        main()
