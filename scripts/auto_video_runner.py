"""Remix bounded public TikTok footage into a ready-to-post creator video.

The handle and numeric post IDs come only from ABG's OIDC-protected queue. TikTok
URLs are constructed locally; no queued URL is fetched. If public media cannot
be retrieved, the output is labeled as a text-only fallback.
"""

import json
import io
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
from PIL import Image, ImageDraw, ImageFont, ImageOps


HERE = pathlib.Path(__file__).resolve().parent
monitor = runpy.run_path(str(HERE / "tiktok-monitor.py"))
github_token = monitor["github_token"]
request_json = monitor["request_json"]
visual = runpy.run_path(str(HERE / "public-tiktok-visual.py"))
Image.MAX_IMAGE_PIXELS = 20_000_000

ENDPOINT = "https://abg.brawnyflour32.chatgpt.site/api/agent/prepared-video/worker"
WIDTH, HEIGHT, FPS, DURATION = 720, 1280, 15, 12
MAX_BYTES = 10_000_000
HANDLE = re.compile(r"[A-Za-z0-9._]{2,24}\Z")
JOB_ID = re.compile(r"[a-f0-9-]{36}\Z")
VIDEO_ID = re.compile(r"[0-9]{10,24}\Z")
COLORS = {"background": "#100d17", "pink": "#ff2e88", "white": "#f7f3f7", "muted": "#afa9b7"}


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


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    candidates = [
        pathlib.Path("/usr/share/fonts/truetype/dejavu") / name,
        pathlib.Path("C:/Windows/Fonts") / ("arialbd.ttf" if bold else "arial.ttf"),
    ]
    for path in candidates:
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


def scene_overlay(job, index, source_id):
    script = job["script"]
    image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    # Keep the reused source recognizable. All key text stays in TikTok's
    # central safe area, on a translucent caption card.
    draw.rounded_rectangle((34, 70, 686, 142), radius=20, fill=(16, 13, 23, 205))
    draw.text((58, 87), f"@{job['handle']}", font=font(26, True), fill=COLORS["white"])
    draw.rounded_rectangle((24, 735, 696, 1140), radius=30, fill=(16, 13, 23, 200))
    eyebrow = script["topic"].upper() if index == 0 else f"0{min(index, 3)} / 03"
    draw.text((55, 776), eyebrow[:55], font=font(23, True), fill=COLORS["pink"])
    draw.rounded_rectangle((55, 1109, 665, 1116), radius=3, fill="#514c57")
    draw.rounded_rectangle((55, 1109, 55 + int(610 * (index + 1) / 4), 1116), radius=3, fill=COLORS["pink"])
    card = script.get("endCard")
    if index == 3 and card:
        draw.rounded_rectangle((34, 170, 686, 420 if card.get("code") else 340), radius=28, fill=(255, 46, 136, 235))
        draw.text((62, 198), "MADE FOR", font=font(22, True), fill=COLORS["white"])
        name_face = font(48, True)
        for line_index, line in enumerate(wrapped_lines(draw, card["business"], name_face, WIDTH - 130, 1)):
            draw.text((62, 230 + line_index * 56), line, font=name_face, fill=COLORS["white"])
        for line_index, line in enumerate(wrapped_lines(draw, card["offer"], font(26, True), WIDTH - 130, 1)):
            draw.text((62, 296), line, font=font(26, True), fill=COLORS["white"])
        if card.get("code"):
            draw.rounded_rectangle((62, 344, 62 + 30 + int(draw.textlength(f"CODE {card['code']}", font=font(28, True))), 396), radius=14, fill=(16, 13, 23, 255))
            draw.text((77, 352), f"CODE {card['code']}", font=font(28, True), fill=COLORS["white"])
    if not source_id:
        draw.text((50, 1170), "TEXT-ONLY FALLBACK · NO ACCOUNT FOOTAGE", font=font(16, True), fill=COLORS["white"])
    return image


def ease_out_back(p):
    p = min(1.0, max(0.0, p))
    return 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2


def is_accent(word):
    """Numbers and multipliers pop in pink, like the launch film."""
    return bool(re.search(r"\d", word)) or word.strip(".,!?").lower() in {"free", "paid", "views", "viral", "breakout"}


def kinetic_caption(text, seconds, size):
    """Words pop in one after another (rise, fade, slight overshoot) inside the caption card."""
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    face = font(size, True)
    measure = ImageDraw.Draw(layer)
    lines, line = [], []
    for word in text.split():
        trial = " ".join(line + [word])
        if line and measure.textlength(trial, font=face) > WIDTH - 110:
            lines.append(line)
            line = [word]
        else:
            line.append(word)
    if line:
        lines.append(line)
    lines = lines[:5]
    order = 0
    for row, words in enumerate(lines):
        x = 55
        y = 828 + row * (size + 9)
        for word in words:
            progress = (seconds - 0.1 - order * 0.09) / 0.32
            order += 1
            width = int(measure.textlength(word, font=face)) + 4
            if progress > 0:
                amount = ease_out_back(progress)
                tile = Image.new("RGBA", (width, size + 16), (0, 0, 0, 0))
                ImageDraw.Draw(tile).text((2, 0), word, font=face, fill=COLORS["pink"] if is_accent(word) else COLORS["white"])
                scale = 0.7 + 0.3 * amount
                tile = tile.resize((max(1, int(tile.width * scale)), max(1, int(tile.height * scale))))
                if progress < 0.5:
                    tile.putalpha(tile.getchannel("A").point(lambda value: int(value * min(1.0, progress * 2))))
                lift = int((1 - min(1.0, progress)) * size * 0.3)
                layer.alpha_composite(tile, (x + (width - tile.width) // 2, y + lift + (size + 16 - tile.height) // 2))
            x += width + int(size * 0.22)
    return layer


def punch_in(frame, frame_in_scene):
    """A short zoom on each cut keeps the edit moving."""
    if frame_in_scene >= 4:
        return frame
    scale = 1.07 - 0.0175 * frame_in_scene
    width, height = int(WIDTH * scale), int(HEIGHT * scale)
    zoomed = frame.resize((width, height))
    left, top = (width - WIDTH) // 2, (height - HEIGHT) // 2
    return zoomed.crop((left, top, left + WIDTH, top + HEIGHT))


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


def scene_sample_index(scene_index, sample_count):
    if sample_count < 1:
        raise ValueError("No sampled frames")
    return min(sample_count - 1, (0, 0, 1, 2)[scene_index])


def scene_start(duration, scene_index):
    # Match the positions inspected by public-tiktok-visual.py. Keep each
    # three-second cut as close as possible to its sampled frame.
    fraction = (0.05, 0.05, 0.5, 0.85)[scene_index]
    return min(max(0.0, duration * fraction - 1.5), max(0.0, duration - 3))


def decoded_video_frames(source, scene_index):
    decoder = subprocess.Popen([
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-stream_loop", "-1",
        "-ss", f"{scene_start(source['duration'], scene_index):.3f}",
        "-i", str(source["path"]), "-an", "-vf",
        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},fps={FPS}",
        "-frames:v", str(FPS * 3), "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        frame_size = WIDTH * HEIGHT * 3
        for _ in range(FPS * 3):
            parts, remaining = [], frame_size
            while remaining:
                part = decoder.stdout.read(remaining)
                if not part:
                    raise RuntimeError("Source video ended before 12 seconds could be edited")
                parts.append(part)
                remaining -= len(part)
            yield Image.frombytes("RGB", (WIDTH, HEIGHT), b"".join(parts))
    finally:
        if decoder.poll() is None:
            decoder.kill()
        decoder.wait(timeout=10)
        decoder.stdout.close()
        decoder.stderr.close()


def source_frames(sources):
    streams = {}
    try:
        for number in range(FPS * DURATION):
            if not sources:
                yield Image.new("RGB", (WIDTH, HEIGHT), COLORS["background"])
                continue
            scene_index = number // (FPS * 3)
            # One scene per post when several inspected posts are available, opening on each post's hook.
            source = sources[scene_index % len(sources)]
            if source["kind"] == "video":
                if scene_index not in streams:
                    streams[scene_index] = decoded_video_frames(source, 0 if len(sources) > 1 else scene_index)
                yield next(streams[scene_index])
            else:
                images = source["images"]
                yield images[scene_sample_index(scene_index, len(images))]
    finally:
        for stream in streams.values():
            stream.close()


def render(job, destination, sources=None):
    sources = sources or []
    scenes = [scene_overlay(job, index, sources[0]["id"] if sources else None) for index in range(4)]
    script = job["script"]
    last = script["lines"][2] if script["lines"][2][-1:] in ".!?" else script["lines"][2] + "."
    words_for = [script["hook"], script["lines"][0], script["lines"][1], f'{last} {script["cta"]}']
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-", "-an",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-t", str(DURATION), str(destination),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for frame_number, background in enumerate(source_frames(sources)):
            scene_index = frame_number // (FPS * 3)
            in_scene = frame_number % (FPS * 3)
            image = Image.alpha_composite(punch_in(background, in_scene).convert("RGBA"), scenes[scene_index])
            image = Image.alpha_composite(image, kinetic_caption(words_for[scene_index], in_scene / FPS, 46 if scene_index == 0 else 42)).convert("RGB")
            draw = ImageDraw.Draw(image)
            # Small moving accent keeps the typography alive without a stock clip.
            x = 50 + ((frame_number * 11) % 600)
            draw.ellipse((x, 1180, x + 10, 1190), fill=COLORS["pink"])
            process.stdin.write(image.tobytes())
        process.stdin.close()
        if process.wait(timeout=90) != 0:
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


RECUT_FPS = 30


def then_look(image):
    """Older shots: warmer, faded, darker corners."""
    from PIL import ImageEnhance
    faded = ImageEnhance.Contrast(ImageEnhance.Color(image).enhance(0.75)).enhance(0.92)
    warm = Image.blend(faded, Image.new("RGB", image.size, (255, 196, 140)), 0.12)
    mask = Image.radial_gradient("L").resize(image.size)
    return Image.composite(Image.new("RGB", image.size, (0, 0, 0)), warm, mask.point(lambda value: int(value * 0.45)))


def shadowed_text(draw, text, y, size):
    face = font(size, True)
    for line_index, line in enumerate(wrapped_lines(draw, text, face, WIDTH - 120, 2)):
        width = draw.textlength(line, font=face)
        x, top = (WIDTH - width) / 2, y + line_index * (size + 8)
        for dx, dy in ((0, 2), (2, 2), (-1, 1), (1, 0)):
            draw.text((x + dx, top + dy), line, font=face, fill=(0, 0, 0))
        draw.text((x, top), line, font=face, fill=COLORS["white"])


def stamp(draw, label, then):
    if not label:
        return
    face = font(40 if then else 30, True)
    width = draw.textlength(label, font=face)
    text = f"> {label}" if then else label
    draw.text((WIDTH - width - 70, HEIGHT - 300), text, font=face, fill=(255, 179, 71) if then else COLORS["white"])


def clip_frames(source, pick, seconds, slow):
    """Decode one shot from a public video: slow shots play at a little over half speed."""
    duration = source["duration"]
    rate = 0.55 if slow else 1.0
    span = seconds * rate
    start = {"first": 0.2, "middle": duration * 0.45, "last": max(0.0, duration * 0.8 - span)}[pick]
    start = max(0.0, min(start, duration - span))
    count = max(1, round(seconds * RECUT_FPS))
    decoder = subprocess.Popen([
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-ss", f"{start:.3f}", "-i", str(source["path"]), "-an",
        "-vf", f"setpts={1 / rate:.4f}*PTS,scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},fps={RECUT_FPS}",
        "-frames:v", str(count), "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    frames, size = [], WIDTH * HEIGHT * 3
    try:
        for _ in range(count):
            data = decoder.stdout.read(size)
            if len(data) < size:
                break
            frames.append(Image.frombytes("RGB", (WIDTH, HEIGHT), data))
    finally:
        decoder.kill()
        decoder.wait(timeout=10)
        decoder.stdout.close()
        decoder.stderr.close()
    while frames and len(frames) < count:
        frames.append(frames[-1])
    return frames


def recut_frames(plan, sources):
    """Then shots first, then a white flash into the now shots; photos push in, clips play, the reveal can run slow."""
    by_id = {source["id"]: source for source in sources}
    shots = [shot for shot in plan["shots"] if shot["videoId"] in by_id]
    if len(shots) < 2 or not any(shot["era"] == "now" for shot in shots):
        raise RuntimeError("Not enough of the planned media could be retrieved")
    first_now = next(index for index, shot in enumerate(shots) if shot["era"] == "now")
    for index, shot in enumerate(shots):
        source = by_id[shot["videoId"]]
        count = max(1, round(shot["seconds"] * RECUT_FPS))
        if source["kind"] == "slideshow":
            images = source["images"]
            base = images[min(len(images) - 1, {"first": 0, "middle": 1, "last": 2}[shot["pick"]])]
            frames = []
            for number in range(count):
                zoom = (1.02 + 0.08 * number / count) * (1.06 - 0.015 * number if number < 4 else 1)
                width, height = int(WIDTH * zoom), int(HEIGHT * zoom)
                left, top = (width - WIDTH) // 2, (height - HEIGHT) // 2
                frames.append(base.resize((width, height)).crop((left, top, left + WIDTH, top + HEIGHT)))
        else:
            frames = clip_frames(source, shot["pick"], shot["seconds"], shot["speed"] == "slow")
        then = shot["era"] == "then"
        for number, frame in enumerate(frames[:count]):
            frame = then_look(frame) if then else frame
            draw = ImageDraw.Draw(frame)
            line = plan["before"] if then else plan["after"]
            if line:
                shadowed_text(draw, line, 370, 40)
            stamp(draw, plan["thenLabel"] if then else plan["nowLabel"], then)
            if index == first_now and number < 5:
                frame = Image.blend(frame, Image.new("RGB", frame.size, (255, 255, 255)), 0.95 * (1 - number / 5))
            yield frame
    return None


def render_recut(job, destination, sources):
    plan = job["script"]["recut"]
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(RECUT_FPS), "-i", "-", "-an",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(destination),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for frame in recut_frames(plan, sources):
            process.stdin.write(frame.convert("RGB").tobytes())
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
    used = []
    for shot in plan["shots"]:
        if shot["videoId"] in {source["id"] for source in sources} and shot["videoId"] not in used:
            used.append(shot["videoId"])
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
                candidates = [[source] for source in sources] + [[]]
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
