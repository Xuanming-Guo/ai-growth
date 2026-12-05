"""Remix bounded public TikTok footage into a ready-to-post creator video.

The handle and numeric post IDs come only from ABG's OIDC-protected queue. TikTok
URLs are constructed locally; no queued URL is fetched. If public media cannot
be retrieved, the output is labeled as a text-only fallback.

Editing rules (editor v3), taken from the hand-made Remotion cuts:
- Footage holds still. The only motion is the footage itself, one punch-in on the
  reveal and a speed ramp into the reveal clip. No slow zoom drift.
- On-screen text looks like text typed in TikTok: TikTok Sans, white, thin black
  outline and soft shadow, at most two short lines, inside the app's safe zone.
- When one of the creator's posts has music, that track is the soundtrack and the
  cuts land on its beats.
"""

import functools
import io
import json
import math
import os
import pathlib
import re
import runpy
import subprocess
import sys
import tempfile
import warnings

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps, ImageStat


HERE = pathlib.Path(__file__).resolve().parent
monitor = runpy.run_path(str(HERE / "tiktok-monitor.py"))
github_token = monitor["github_token"]
request_json = monitor["request_json"]
visual = runpy.run_path(str(HERE / "public-tiktok-visual.py"))
Image.MAX_IMAGE_PIXELS = 20_000_000

ENDPOINT = "https://abg.brawnyflour32.chatgpt.site/api/agent/prepared-video/worker"
WIDTH, HEIGHT, FPS, DURATION = 720, 1280, 30, 12
MAX_BYTES = 10_000_000
HANDLE = re.compile(r"[A-Za-z0-9._]{2,24}\Z")
JOB_ID = re.compile(r"[a-f0-9-]{36}\Z")
VIDEO_ID = re.compile(r"[0-9]{10,24}\Z")
BACKGROUND = "#100d17"
# TikTok's own typeface (SIL Open Font License, see scripts/fonts/OFL.txt).
FONT_FILE = HERE / "fonts" / "TikTokSans.ttf"
# The app covers roughly the top 90px, the right 100px and the bottom 280px of a 720x1280 frame.
TEXT_Y, STAMP_RIGHT, STAMP_Y, CARD_Y = 380, WIDTH - 110, HEIGHT - 360, 560
FAST, SLOW = 1.6, 0.5  # the reveal runs through its set-up fast, then eases into slow motion
CARD_SECONDS = 2.2
SAMPLE_RATE, HOP, WINDOW = 11025, 128, 512  # beat detection on the creator's own audio


def clean_text(value, limit):
    if not isinstance(value, str):
        raise ValueError("Invalid video script text")
    result = " ".join("".join(" " if ord(char) < 32 else char for char in value).split())
    if not result or len(result) > limit:
        raise ValueError("Video script text is empty or too long")
    return result


def validated_job(raw):
    if not isinstance(raw, dict):
        raise ValueError("Invalid video job")
    job_id, handle, generation = raw.get("id"), raw.get("handle"), raw.get("scanRequestedAt")
    if not isinstance(job_id, str) or not JOB_ID.fullmatch(job_id) or not isinstance(handle, str) or not HANDLE.fullmatch(handle):
        raise ValueError("Invalid video job identity")
    if not isinstance(generation, int) or isinstance(generation, bool) or generation < 1_700_000_000_000:
        raise ValueError("Invalid scan generation")
    script = raw.get("script")
    if not isinstance(script, dict) or not isinstance(script.get("lines"), list) or len(script["lines"]) != 3:
        raise ValueError("Invalid video script")
    source_ids = raw.get("sourceVideoIds")
    if not isinstance(source_ids, list) or len(source_ids) > 6 or any(
        not isinstance(video_id, str) or not VIDEO_ID.fullmatch(video_id) for video_id in source_ids
    ):
        raise ValueError("Invalid source post IDs")
    return {
        "id": job_id, "handle": handle, "scanRequestedAt": generation, "sourceVideoIds": source_ids,
        "script": {
            "hook": clean_text(script.get("hook"), 100),
            "lines": [clean_text(line, 110) for line in script["lines"]],
            "cta": clean_text(script.get("cta"), 80),
            "caption": clean_text(script.get("caption"), 1000),
            "topic": clean_text(script.get("topic"), 60),
            "sourceSummary": clean_text(script.get("sourceSummary"), 500),
            **recut_plan(script.get("recut"), source_ids),
            **end_card(script.get("endCard")),
        },
    }


def optional_text(value, limit):
    return clean_text(value, limit) if isinstance(value, str) and value.strip() else ""


def recut_plan(raw, source_ids):
    """A trend recut: an ordered shot list over the creator's own posts, with the trend's two lines."""
    if not isinstance(raw, dict):
        return {}
    shots = []
    for shot in raw.get("shots") or []:
        if not isinstance(shot, dict) or shot.get("videoId") not in source_ids:
            continue
        seconds = shot.get("seconds")
        if not isinstance(seconds, (int, float)) or isinstance(seconds, bool) or not 0.5 <= seconds <= 4.5:
            continue
        shots.append({
            "videoId": shot["videoId"], "pick": shot.get("pick") if shot.get("pick") in ("first", "middle", "last") else "first",
            "seconds": float(seconds), "era": "then" if shot.get("era") == "then" else "now", "speed": "slow" if shot.get("speed") == "slow" else "normal",
        })
    if len(shots) < 2 or sum(shot["seconds"] for shot in shots) > 12.5:
        return {}
    return {"recut": {"shots": shots[:8], "before": optional_text(raw.get("before"), 60), "after": optional_text(raw.get("after"), 60),
                      "thenLabel": optional_text(raw.get("thenLabel"), 12), "nowLabel": optional_text(raw.get("nowLabel"), 12)}}


def end_card(raw):
    """Campaign videos name the business, its offer and the till code on the last scene."""
    if not isinstance(raw, dict):
        return {}
    try:
        card = {"business": clean_text(raw.get("business"), 60), "offer": clean_text(raw.get("offer"), 80)}
    except ValueError:
        return {}
    code = raw.get("code")
    if isinstance(code, str) and re.fullmatch(r"[A-Za-z0-9-]{2,20}", code):
        card["code"] = code
    return {"endCard": card}


# --- Edit helpers: no network or media tools, checked offline by tests/test_editor_v2.py ---

@functools.lru_cache(maxsize=32)
def font(size, weight=700, mono=False):
    if not mono:
        try:
            face = ImageFont.truetype(str(FONT_FILE), size)
            face.set_variation_by_axes([36, 100, weight, 0])  # optical size, width, weight, slant
            return face
        except (OSError, ValueError):
            pass
    name = "DejaVuSansMono-Bold.ttf" if mono else "DejaVuSans-Bold.ttf" if weight >= 600 else "DejaVuSans.ttf"
    windows = "consolab.ttf" if mono else "arialbd.ttf" if weight >= 600 else "arial.ttf"
    for path in (pathlib.Path("/usr/share/fonts/truetype/dejavu") / name, pathlib.Path("C:/Windows/Fonts") / windows):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size=size)


def wrapped_lines(draw, text, face, max_width, max_lines):
    lines, current = [], ""
    for word in text.split():
        candidate = f"{current} {word}".strip()
        if draw.textlength(candidate, font=face) > max_width and current:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    # The server bounds input, but still guard against unreadable text on screen.
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1]
        while last and draw.textlength(last + "…", font=face) > max_width:
            last = last[:-1]
        lines[-1] = last.rstrip() + "…"
    return lines


def balanced_lines(draw, text, face, max_width, max_lines):
    """Wrap, then even out two lines so a single word is never left hanging on the second."""
    lines, words = wrapped_lines(draw, text, face, max_width, max_lines), text.split()
    if len(lines) == 2 and not lines[-1].endswith("…"):
        lines = min(([" ".join(words[:split]), " ".join(words[split:])] for split in range(1, len(words))),
                    key=lambda pair: max(draw.textlength(line, font=face) for line in pair))
    return lines


def caption_chunks(text, most=5):
    """Split a line into short phrases shown one after another: the screen never holds more than six words."""
    chunks, current = [], []
    for word in text.split():
        current.append(word)
        if len(current) == most or (len(current) >= 3 and word[-1] in ",.;:!?"):
            chunks.append(current)
            current = []
    if current:
        if len(current) == 1 and chunks:
            chunks[-1].append(current[0])
        else:
            chunks.append(current)
    return [" ".join(chunk) for chunk in chunks]


@functools.lru_cache(maxsize=64)
def text_tile(text, size, weight=700, max_lines=2):
    """TikTok's own text look: white, a thin black outline and a soft shadow. No box, no colour accents."""
    face = font(size, weight)
    measure = ImageDraw.Draw(Image.new("L", (1, 1)))
    lines = balanced_lines(measure, text, face, WIDTH - 200, max_lines)
    stroke, pad, leading = max(2, size // 16), size // 2, round(size * 1.18)
    width = round(max(measure.textlength(line, font=face) for line in lines)) + 2 * pad
    ink = Image.new("RGBA", (width, leading * len(lines) + 2 * pad), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ink)
    for row, line in enumerate(lines):
        draw.text(((width - draw.textlength(line, font=face)) / 2, pad + row * leading), line, font=face,
                  fill="white", stroke_width=stroke, stroke_fill="black")
    shadow = Image.new("RGBA", ink.size, (0, 0, 0, 0))
    shadow.putalpha(ink.getchannel("A").filter(ImageFilter.GaussianBlur(max(2, size // 9))).point(lambda value: value * 6 // 10))
    tile = Image.new("RGBA", ink.size, (0, 0, 0, 0))
    tile.alpha_composite(shadow, (0, max(1, size // 18)))
    tile.alpha_composite(ink)
    return tile


@functools.lru_cache(maxsize=8)
def one_line_size(text, size, weight, floor):
    """Shrink a short name until it fits on one line (down to `floor`), so it never breaks mid-name."""
    measure = ImageDraw.Draw(Image.new("L", (1, 1)))
    while size > floor and measure.textlength(text, font=font(size, weight)) > WIDTH - 200:
        size -= 2
    return size


@functools.lru_cache(maxsize=8)
def pill_tile(text, size):
    """TikTok's boxed text style, black on white, for the till code."""
    face = font(size, 800)
    width = round(ImageDraw.Draw(Image.new("L", (1, 1))).textlength(text, font=face) + size * 1.3)
    height = round(size * 1.75)
    tile = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(tile)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=round(size * 0.4), fill="white")
    draw.text((width / 2, height / 2), text, font=face, fill="black", anchor="mm")
    return tile


@functools.lru_cache(maxsize=8)
def stamp_tile(label, then):
    """Old shots carry an amber camcorder date with a play mark; once it's now, a plain white year."""
    if not then:
        return text_tile(label, 34, 700, 1)
    amber, face, mark = (255, 179, 71), font(40, mono=True), 24
    width = round(mark + 14 + ImageDraw.Draw(Image.new("L", (1, 1))).textlength(label, font=face)) + 40
    ink = Image.new("RGBA", (width, 80), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ink)
    draw.polygon([(20, 28), (20, 28 + mark), (20 + mark * 0.85, 40)], fill=amber)
    draw.text((20 + mark + 14, 40), label, font=face, fill=amber, anchor="lm")
    tile = Image.new("RGBA", ink.size, (0, 0, 0, 0))
    shadow = Image.new("RGBA", ink.size, (0, 0, 0, 0))
    shadow.putalpha(ink.getchannel("A").point(lambda value: value // 2))
    tile.alpha_composite(shadow, (2, 2))
    glow = ink.filter(ImageFilter.GaussianBlur(6))
    tile.alpha_composite(glow)
    tile.alpha_composite(glow)
    tile.alpha_composite(ink)
    return tile


def appear(frames_in):
    """Text arrives over four frames, a fade with a small lift, like text popping on in TikTok."""
    return 0.0 if frames_in < 0 else min(1.0, (frames_in + 1) / 4)


def overlay(frame, tile, centre_y, shown=1.0, left=None):
    if shown <= 0:
        return frame
    if shown < 1:
        tile = tile.copy()
        tile.putalpha(tile.getchannel("A").point(lambda value: int(value * shown)))
    left = (WIDTH - tile.width) // 2 if left is None else left
    frame.alpha_composite(tile, (max(0, left), max(0, round(centre_y - tile.height / 2 + (1 - shown) * 10))))
    return frame


def punch(frame, frame_in_shot, strength=0.09, frames=6):
    """One deliberate punch-in on the cut that matters: starts zoomed and settles in six frames."""
    if frame_in_shot >= frames:
        return frame
    scale = 1 + strength * (1 - frame_in_shot / frames) ** 3
    width, height = round(WIDTH * scale), round(HEIGHT * scale)
    left, top = (width - WIDTH) // 2, (height - HEIGHT) // 2
    return frame.resize((width, height), Image.BILINEAR).crop((left, top, left + WIDTH, top + HEIGHT))


def then_look(image):
    """Older shots: warmer, faded, darker corners."""
    faded = ImageEnhance.Contrast(ImageEnhance.Color(image).enhance(0.75)).enhance(0.92)
    warm = Image.blend(faded, Image.new("RGB", image.size, (255, 196, 140)), 0.12)
    mask = Image.radial_gradient("L").resize(image.size)
    return Image.composite(Image.new("RGB", image.size, (0, 0, 0)), warm, mask.point(lambda value: int(value * 0.45)))


def beat_times(envelope, rate=SAMPLE_RATE / HOP, until=30.0):
    """Beat grid from an onset envelope: tempo by autocorrelation (70-180 BPM, leaning to ~110), phase by the strongest
    comb. Returns (times in seconds, strength), or None when there is no steady pulse (speech, silence, noise)."""
    centred = envelope - envelope.mean()
    lags = np.arange(int(rate * 60 / 180), int(rate * 60 / 70) + 1)
    if len(centred) <= lags[-1] * 2:
        return None
    autocorrelation = np.correlate(centred, centred, "full")[len(centred) - 1:]
    if autocorrelation[0] <= 0:
        return None
    weight = np.exp(-0.5 * (np.log2(60 * rate / lags / 110) / 0.9) ** 2)
    lag = int(lags[np.argmax(autocorrelation[lags] * weight)])
    strength = float(autocorrelation[lag] / autocorrelation[0])
    # Measured: speech and noise sit near 0.05, music from creators' posts at 0.2-0.3, a click track at 0.95.
    if strength < 0.15:
        return None
    phase = int(np.argmax([envelope[offset::lag].mean() for offset in range(lag)]))
    return np.arange(phase, until * rate, lag) / rate, strength


def snap_cuts(lengths, beats, limit, shortest=0.45):
    """Move every cut onto the nearest beat, keeping shots in order, at least `shortest` long and ending by `limit`."""
    if beats is None or not len(beats):
        return list(lengths)
    snapped, planned, previous = [], 0.0, 0.0
    for length in lengths:
        planned += length
        options = [float(beat) for beat in beats if previous + shortest <= beat <= limit]
        if not options:
            return list(lengths)
        cut = min(options, key=lambda beat: abs(beat - planned))
        snapped.append(cut - previous)
        previous = cut
    return snapped


def source_times(count, slow=False, switch=None):
    """Where in the source clip each output frame comes from, in seconds. A slow shot is the reveal: it runs fast
    through the set-up, then eases into slow motion at `switch` seconds into the shot (on a beat when there is one)."""
    if not slow:
        return [number / FPS for number in range(count)]
    switch = count / FPS * 0.4 if switch is None else switch
    times, at = [], 0.0
    for number in range(count):
        times.append(at)
        x = min(1.0, max(0.0, (number / FPS - switch + 0.15) / 0.3))
        at += (FAST + (SLOW - FAST) * x * x * (3 - 2 * x)) / FPS
    return times


# --- end of edit helpers ---


def public_sources(job, directory):
    """Find up to four usable sources from posts of the entered account."""
    found = []
    for video_id in job["sourceVideoIds"]:
        url = f"https://www.tiktok.com/@{job['handle']}/video/{video_id}"
        try:
            try:
                page = visual["fetch_bytes"](url, kind="page", limit=visual["MAX_PAGE_BYTES"])
                item = visual["parse_public_post"](page)
            except (OSError, ValueError, KeyError, json.JSONDecodeError, RuntimeError):
                item = None
            if item is not None:
                if str(item.get("id")) != video_id:
                    raise RuntimeError("Public post ID did not match")
                author = item.get("author")
                unique_id = author.get("uniqueId") if isinstance(author, dict) else None
                if isinstance(unique_id, str) and unique_id.casefold() != job["handle"].casefold():
                    raise RuntimeError("Public post belongs to another creator")
            if item is not None and item.get("imagePost"):
                all_urls = visual["slideshow_urls"](item)
                # The visual analysis saw exactly these three positions.
                urls = [all_urls[index] for index in visual["sample_indices"](len(all_urls))]
                images = []
                for image_url in urls:
                    data = visual["fetch_bytes"](image_url, kind="image", limit=4_000_000)
                    with warnings.catch_warnings():
                        warnings.simplefilter("error", Image.DecompressionBombWarning)
                        with Image.open(io.BytesIO(data)) as original:
                            images.append(ImageOps.fit(ImageOps.exif_transpose(original).convert("RGB"), (WIDTH, HEIGHT)))
                if images:
                    found.append({"kind": "slideshow", "id": video_id, "images": images})
                    continue
                raise RuntimeError("Slideshow has no usable images")
            destination = directory / f"source-{video_id}.%(ext)s"
            command = [
                sys.executable, "-m", "yt_dlp", "--no-playlist", "--no-warnings", "--max-filesize", "30M",
                "--write-info-json", "-f", "best[ext=mp4]/best", "-o", str(destination), url,
            ]
            result = subprocess.run(command, capture_output=True, text=True, timeout=75, check=False)
            videos = list(directory.glob(f"source-{video_id}.mp4"))
            info_path = directory / f"source-{video_id}.info.json"
            if result.returncode or len(videos) != 1 or videos[0].stat().st_size > 30_000_000 or not info_path.is_file():
                raise RuntimeError("Bounded public MP4 was unavailable")
            if info_path.stat().st_size > 2_000_000:
                raise RuntimeError("Public post metadata exceeded its size limit")
            info = json.loads(info_path.read_text(encoding="utf-8"))
            if str(info.get("id")) != video_id or str(info.get("uploader", "")).casefold() != job["handle"].casefold():
                raise RuntimeError("Downloaded video is not from the entered creator")
            duration = info.get("duration")
            if not isinstance(duration, (int, float)) or isinstance(duration, bool) or not math.isfinite(duration) or not 0 < duration < 1800:
                raise RuntimeError("Downloaded video has no usable duration")
            with videos[0].open("rb") as media:
                if b"ftyp" not in media.read(32):
                    raise RuntimeError("Downloaded media was not MP4")
            found.append({"kind": "video", "id": video_id, "path": videos[0], "duration": duration})
        except Exception as exc:
            print(f"@{job['handle']}/{video_id}: source unavailable ({exc})", file=sys.stderr)
    return found


def onset_envelope(path, seconds=20):
    """How sharply the sound changes, about 86 times a second (spectral flux), from the first `seconds` of a post."""
    pcm = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-i", str(path), "-t", str(seconds),
        "-vn", "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "s16le", "-",
    ], capture_output=True, timeout=60, check=False).stdout
    samples = np.frombuffer(pcm[: len(pcm) // 2 * 2], np.int16).astype(np.float32) / 32768
    if len(samples) < SAMPLE_RATE * 4 or np.abs(samples).max() < 0.01:
        return None
    frames = np.lib.stride_tricks.sliding_window_view(samples, WINDOW)[::HOP] * np.hanning(WINDOW)
    spectrum = np.log1p(100 * np.abs(np.fft.rfft(frames, axis=1)))
    flux = np.maximum(0, np.diff(spectrum, axis=0)).sum(axis=1)
    return np.maximum(0, flux - np.convolve(flux, np.ones(16) / 16, "same"))


def music_bed(sources):
    """The creator's own post with the steadiest beat becomes the soundtrack, so cuts can land on it. None if no post has music."""
    best = None
    for source in sources:
        if source["kind"] != "video" or source["duration"] < 6:
            continue
        try:
            envelope = onset_envelope(source["path"])
        except (OSError, subprocess.SubprocessError):
            continue
        found = beat_times(envelope) if envelope is not None else None
        if found and (best is None or found[1] > best["strength"]):
            # Each analysis window reports an onset as soon as it starts to overlap it.
            beats = found[0] + WINDOW / SAMPLE_RATE
            # Start the track on a beat, so the first frame and every cut sit on the grid.
            best = {"path": source["path"], "offset": float(beats[0]), "beats": beats - beats[0], "strength": found[1]}
    return best


def clip_frames(source, start, times):
    """Decode a public clip from `start` and yield a frame for each source time, blending neighbours in slow motion."""
    span = times[-1] + 2 / FPS
    decoder = subprocess.Popen([
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-stream_loop", "-1", "-ss", f"{start:.3f}",
        "-i", str(source["path"]), "-an", "-t", f"{span:.3f}",
        "-vf", f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},fps={FPS}",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    size, window, decoded = WIDTH * HEIGHT * 3, {}, 0
    try:
        for time in times:
            position = time * FPS
            lower = int(position)
            while decoded <= lower + 1:
                data = decoder.stdout.read(size)
                if len(data) < size:
                    break
                window[decoded] = Image.frombytes("RGB", (WIDTH, HEIGHT), data)
                window.pop(decoded - 3, None)
                decoded += 1
            if not window:
                raise RuntimeError("Source video had no decodable frames")
            first = window.get(lower, window[max(window)])
            second = window.get(lower + 1)
            fraction = position - lower
            # Never blend across a jump cut inside the creator's clip: that makes a ghosted double frame.
            if second is None or fraction < 0.2 or sum(ImageStat.Stat(ImageChops.difference(first.reduce(16), second.reduce(16))).mean) > 36:
                yield first
            elif fraction > 0.8:
                yield second
            else:
                yield Image.blend(first, second, fraction)
    finally:
        if decoder.poll() is None:
            decoder.kill()
        decoder.wait(timeout=10)
        decoder.stdout.close()
        decoder.stderr.close()


def scene_sample_index(scene_index, sample_count):
    if sample_count < 1:
        raise ValueError("No sampled frames")
    return min(sample_count - 1, (0, 0, 1, 2)[scene_index])


def scene_start(duration, scene_index):
    # Match the positions inspected by public-tiktok-visual.py. Keep each
    # three-second cut as close as possible to its sampled frame.
    fraction = (0.05, 0.05, 0.5, 0.85)[scene_index]
    return min(max(0.0, duration * fraction - 1.5), max(0.0, duration - 3))


def source_frames(sources, lengths=None):
    """Footage for the four campaign scenes. One post: its inspected opening, the opening carried on, the middle and the
    ending. Several posts: each scene opens on the next post's hook; a post that comes round again carries on 3s later."""
    lengths = lengths or [DURATION / 4] * 4
    bounds = [round(sum(lengths[:scene]) * FPS) for scene in range(5)]
    for scene in range(4):
        count = bounds[scene + 1] - bounds[scene]
        if not sources:
            background = Image.new("RGB", (WIDTH, HEIGHT), BACKGROUND)
            yield from (background for _ in range(count))
            continue
        source = sources[scene % len(sources)]
        if source["kind"] == "slideshow":
            still = source["images"][scene_sample_index(scene, len(source["images"]))]
            yield from (still for _ in range(count))
            continue
        duration = source["duration"]
        if len(sources) > 1:
            start = scene_start(duration, 0) + 3 * (scene // len(sources))
        else:
            start = scene_start(duration, scene) + (lengths[0] if scene == 1 else 0)
        yield from clip_frames(source, max(0.0, min(start, duration - count / FPS)), source_times(count))


def encode(frames, destination, frame_count, bed=None):
    """Pipe frames into x264; with a music bed, the creator's own track plays underneath, faded at both ends."""
    seconds = frame_count / FPS
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
    ]
    if bed:
        command += ["-ss", f"{bed['offset']:.3f}", "-i", str(bed["path"]), "-map", "0:v", "-map", "1:a:0", "-c:a", "aac", "-b:a", "128k",
                    "-af", f"afade=t=in:d=0.03,afade=t=out:st={max(0.0, seconds - 0.6):.3f}:d=0.6"]
    else:
        command.append("-an")
    command += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                "-movflags", "+faststart", "-t", f"{seconds:.3f}", str(destination)]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for frame in frames:
            process.stdin.write(frame.tobytes())
        process.stdin.close()
        if process.wait(timeout=120) != 0:
            raise RuntimeError("Video encoder failed: " + process.stderr.read().decode("utf-8", "replace")[-200:])
    except Exception:
        process.kill()
        process.wait()
        raise
    finally:
        if process.stderr:
            process.stderr.close()
    size = destination.stat().st_size if destination.exists() else 0
    if not 1_000 < size <= MAX_BYTES:
        raise RuntimeError("Rendered video exceeded its size limit or was empty")
    with destination.open("rb") as video:
        if b"ftyp" not in video.read(32):
            raise RuntimeError("Encoder did not produce an MP4")
    return size


def campaign_lengths(script, beats=None):
    """Four footage scenes (and the 'made for' card on campaigns) filling 12 seconds, cuts on the beat when there is one."""
    card = bool(script.get("endCard"))
    footage = DURATION - (CARD_SECONDS if card else 0)
    cuts = snap_cuts([footage / 4] * (4 if card else 3), beats, limit=DURATION - (1.6 if card else 1.5))
    return cuts + [DURATION - sum(cuts)]


def card_frame(frame, card, number):
    """'Made for' card over the dimmed last shot: the business, the offer and the till code in TikTok's own text styles."""
    frame = Image.blend(frame, Image.new("RGBA", frame.size, (0, 0, 0, 255)), 0.6 * min(1.0, (number + 1) / 6))
    business = text_tile(card["business"], one_line_size(card["business"], 58, 800, 44), 800)
    # (tile, frames before it pops on, space above it)
    parts = [(text_tile("MADE FOR", 26, 650, 1), 0, 0), (business, 3, -14), (text_tile(card["offer"], 34, 600), 8, -16)]
    if card.get("code"):
        parts.append((pill_tile(f"CODE {card['code']}", 36), 14, 10))
    top = CARD_Y - sum(tile.height + space for tile, _, space in parts) / 2
    for tile, delay, space in parts:
        top += space
        overlay(frame, tile, top + tile.height / 2, appear(number - delay))
        top += tile.height
    return frame


def campaign_frames(job, sources, lengths):
    """Hard cuts on the beat, one short TikTok-style line at a time, a punch-in on the payoff and the end card."""
    script = job["script"]
    card = script.get("endCard")
    bounds = [round(sum(lengths[:scene]) * FPS) for scene in range(len(lengths) + 1)]
    card_from = bounds[4] if card else bounds[-1]
    footage = source_frames(sources, lengths[:3] + [sum(lengths[3:])])
    fallback = None if sources else text_tile("TEXT-ONLY FALLBACK · NO ACCOUNT FOOTAGE", 18, 600, 1)
    texts = [script["hook"], *script["lines"]]
    for scene in range(4):
        first, last = bounds[scene], (bounds[-1] if scene == 3 else bounds[scene + 1])
        chunks = caption_chunks(texts[scene]) + (caption_chunks(script["cta"]) if scene == 3 else [])
        # Each phrase gets screen time in proportion to its words.
        words = [len(chunk.split()) for chunk in chunks]
        starts = [round((min(last, card_from) - first) * sum(words[:index]) / sum(words)) for index in range(len(chunks))]
        for number in range(last - first):
            frame = next(footage)
            frame = (punch(frame, number) if scene == 3 else frame).convert("RGBA")
            if first + number < card_from:
                current = max(index for index, start in enumerate(starts) if start <= number)
                overlay(frame, text_tile(chunks[current], 48 if scene == 0 else 42), TEXT_Y, appear(number - starts[current]))
            else:
                frame = card_frame(frame, card, first + number - card_from)
            if fallback:
                overlay(frame, fallback, 1170)
            yield frame.convert("RGB")


def render(job, destination, sources=None):
    sources = sources or []
    bed = music_bed(sources)
    lengths = campaign_lengths(job["script"], bed["beats"] if bed else None)
    return encode(campaign_frames(job, sources, lengths), destination, round(DURATION * FPS), bed)


def worker_request(token, *, job, video_path=None, source_ids=None, error=None):
    """Send a binary MP4 or a bounded failure to the OIDC-protected Site worker."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", token):
        raise RuntimeError("Invalid GitHub token format")
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", delete=False) as config:
        config.write(f'header = "Authorization: Bearer {token}"\n')
        config.write('header = "Accept: application/json"\n')
        config_path = config.name
    os.chmod(config_path, 0o600)
    try:
        command = ["curl", "--silent", "--show-error", "--max-time", "90", "--config", config_path,
                   "--write-out", "\n%{http_code}", "--request", "POST"]
        payload = None
        if error is None:
            command.extend(["--header", "Content-Type: video/mp4", "--header", f"x-job-id: {job['id']}",
                            "--header", f"x-scan-requested-at: {job['scanRequestedAt']}",
                            "--header", f"x-media-source: {'recycled' if source_ids else 'text-only-fallback'}",
                            "--data-binary", f"@{video_path}"])
            if source_ids:
                command.extend(["--header", f"x-source-video-ids: {','.join(source_ids)}"])
        else:
            command.extend(["--header", "Content-Type: application/json", "--data-binary", "@-"])
            payload = json.dumps({"id": job["id"], "scanRequestedAt": job["scanRequestedAt"], "error": str(error)[:200]})
        command.append(ENDPOINT)
        result = subprocess.run(command, input=payload, capture_output=True, text=True, timeout=95, check=False)
    finally:
        os.unlink(config_path)
    body, separator, status = result.stdout.rpartition("\n")
    if result.returncode or not separator or not status.isdigit() or not 200 <= int(status) < 300:
        detail = (body or result.stderr)[:200]
        raise RuntimeError(f"Upload endpoint returned HTTP {status or 'unknown'}: {detail!r}")
    reply = json.loads(body)
    if not isinstance(reply, dict) or reply.get("saved") is not True:
        raise RuntimeError("Worker did not confirm the video was saved")


def recut_timeline(plan, sources, beats=None):
    """The planned shots we could fetch, each with its length after snapping the cuts to the beat."""
    by_id = {source["id"]: source for source in sources}
    shots = [shot for shot in plan["shots"] if shot["videoId"] in by_id]
    if len(shots) < 2 or not any(shot["era"] == "now" for shot in shots):
        raise RuntimeError("Not enough of the planned media could be retrieved")
    lengths = snap_cuts([shot["seconds"] for shot in shots], beats, limit=12.9)
    return [(by_id[shot["videoId"]], shot, length) for shot, length in zip(shots, lengths)]


def recut_frames(plan, timeline, beats=None):
    """Then shots (warm, faded, camcorder date) cut hard on the beat, then a white flash and one punch-in into the now
    shots, with a speed ramp on the reveal clip. Photos hold still."""
    first_now = next(index for index, (_, shot, _) in enumerate(timeline) if shot["era"] == "now")
    bounds = [round(sum(length for _, _, length in timeline[:index]) * FPS) for index in range(len(timeline) + 1)]
    line_from = {"then": 0, "now": bounds[first_now] + 2}  # the payoff waits for the flash
    for index, (source, shot, length) in enumerate(timeline):
        era, then, count = shot["era"], shot["era"] == "then", bounds[index + 1] - bounds[index]
        if source["kind"] == "slideshow":
            images = source["images"]
            still = images[min(len(images) - 1, {"first": 0, "middle": 1, "last": 2}[shot["pick"]])]
            still = then_look(still) if then else still
            frames = (still for _ in range(count))
        else:
            shot_start = bounds[index] / FPS
            ahead = [] if beats is None else [beat - shot_start for beat in beats if shot_start + 0.35 * length <= beat <= shot_start + 0.65 * length]
            times = source_times(count, shot["speed"] == "slow", ahead[0] if ahead else None)
            span, duration = times[-1] + 1 / FPS, source["duration"]
            start = {"first": 0.2, "middle": duration * 0.45, "last": duration * 0.8 - span}[shot["pick"]]
            frames = clip_frames(source, max(0.0, min(start, duration - span)), times)
            frames = map(then_look, frames) if then else frames
        line = plan["before" if then else "after"]
        line = text_tile(line, 42) if line else None
        label = plan["thenLabel" if then else "nowLabel"]
        stamp = stamp_tile(label, then) if label else None
        for number, frame in enumerate(frames):
            frame = (punch(frame, number) if index == first_now else frame).convert("RGBA")
            if line:
                overlay(frame, line, TEXT_Y, appear(bounds[index] + number - line_from[era]))
            if stamp:
                overlay(frame, stamp, STAMP_Y, left=STAMP_RIGHT - stamp.width)
            frame = frame.convert("RGB")
            if index == first_now and number < 5:
                frame = Image.blend(frame, Image.new("RGB", frame.size, "white"), 0.95 * (1 - number / 5))
            yield frame


def render_recut(job, destination, sources):
    plan = job["script"]["recut"]
    planned = {shot["videoId"] for shot in plan["shots"]}
    bed = music_bed([source for source in sources if source["id"] in planned])
    beats = bed["beats"] if bed else None
    timeline = recut_timeline(plan, sources, beats)
    frame_count = round(sum(length for _, _, length in timeline) * FPS)
    size = encode(recut_frames(plan, timeline, beats), destination, frame_count, bed)
    used = []
    for source, _, _ in timeline:
        if source["id"] not in used:
            used.append(source["id"])
    return size, used


def main():
    queue = request_json(ENDPOINT, github_token())
    jobs = queue.get("jobs")
    if not isinstance(jobs, list) or len(jobs) > 2:
        raise RuntimeError("Invalid prepared-video queue")
    print(f"Rendering {len(jobs)} queued original videos.")
    for raw in jobs:
        try:
            job = validated_job(raw)
        except ValueError as exc:
            print(f"Rejected malformed queued job: {exc}", file=sys.stderr)
            continue
        try:
            with tempfile.TemporaryDirectory(prefix="abg-video-") as directory:
                directory = pathlib.Path(directory)
                path = directory / "post.mp4"
                sources = public_sources(job, directory)
                if job["script"].get("recut"):
                    size, used = render_recut(job, path, sources)
                    worker_request(github_token(), job=job, video_path=path, source_ids=used)
                    print(f"@{job['handle']}: trend recut saved ({size} bytes, {len(used)} posts)")
                    continue
                # All fetched posts together first (scene N opens on post N), then each post alone, then text only.
                candidates = ([sources[:4]] if len(sources) > 1 else []) + [[source] for source in sources] + [[]]
                for selected in candidates:
                    try:
                        size = render(job, path, selected)
                        break
                    except Exception as source_error:
                        if not selected:
                            raise
                        print(f"@{job['handle']}: source edit failed ({source_error}); trying next source", file=sys.stderr)
                worker_request(github_token(), job=job, video_path=path, source_ids=[source["id"] for source in selected])
                print(f"@{job['handle']}: {DURATION}s {'remix' if selected else 'text fallback'} MP4 saved ({size} bytes)")
        except Exception as exc:
            print(f"@{job['handle']}: video failed ({exc})", file=sys.stderr)
            try:
                worker_request(github_token(), job=job, error=str(exc))
            except Exception as report_error:
                print(f"@{job['handle']}: failure report was not saved ({report_error})", file=sys.stderr)


if __name__ == "__main__":
    main()
