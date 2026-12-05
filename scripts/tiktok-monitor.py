"""Poll opted-in public TikTok profiles from GitHub Actions and send metadata to ABG."""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

SITE_URL = "https://abg.brawnyflour32.chatgpt.site"
ENDPOINT = f"{SITE_URL}/api/monitor/tiktok-discovery"
AUDIENCE = "sendwise-tiktok-monitor"


def request_json(url, token, data=None, timeout=25):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", token):
        raise RuntimeError("Invalid GitHub token format")
    payload = None if data is None else json.dumps(data, ensure_ascii=False)
    # The hosting edge blocks Python urllib from GitHub runners (1010), while
    # curl reaches the same Site. Keep the short-lived token out of argv/logs.
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", delete=False) as config:
        config.write(f'header = "Authorization: Bearer {token}"\n')
        config.write('header = "Accept: application/json"\n')
        config_path = config.name
    os.chmod(config_path, 0o600)
    try:
        command = ["curl", "--silent", "--show-error", "--max-time", str(timeout), "--config", config_path,
                   "--write-out", "\n%{http_code}", url]
        if payload is not None:
            command.extend(["--header", "Content-Type: application/json", "--data-binary", "@-"])
        result = subprocess.run(command, input=payload, capture_output=True, text=True, timeout=timeout + 5, check=False)
    finally:
        os.unlink(config_path)
    body, separator, status = result.stdout.rpartition("\n")
    if result.returncode or not separator or not status.isdigit() or not 200 <= int(status) < 300:
        host = urllib.parse.urlparse(url).hostname
        detail = (body or result.stderr)[:200]
        raise RuntimeError(f"{host} returned HTTP {status or 'unknown'}: {detail!r}")
    return json.loads(body)


def github_token():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    separator = "&" if "?" in url else "?"
    audience_url = f"{url}{separator}audience={urllib.parse.quote(AUDIENCE)}"
    request = urllib.request.Request(
        audience_url,
        headers={"Authorization": f"Bearer {os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']}"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        token = json.load(response).get("value")
    if not isinstance(token, str) or not token:
        raise RuntimeError("GitHub did not issue an OIDC token")
    return token


def timestamp_ms(item):
    for field in ("timestamp", "release_timestamp"):
        value = item.get(field)
        if isinstance(value, (int, float)) and 1_500_000_000 <= value <= 4_102_444_800:
            return int(value * 1000)
    upload_date = item.get("upload_date")
    if isinstance(upload_date, str) and len(upload_date) == 8 and upload_date.isdigit():
        try:
            return int(datetime.strptime(upload_date, "%Y%m%d").replace(tzinfo=timezone.utc).timestamp() * 1000)
        except ValueError:
            pass
    return None


def normalize_video(item):
    video_id = str(item.get("id", ""))
    if not video_id.isdigit() or not 10 <= len(video_id) <= 24:
        return None
    views = item.get("view_count")
    if isinstance(views, bool) or not isinstance(views, int) or not 0 <= views <= 100_000_000_000:
        views = None
    caption = item.get("description") or item.get("title") or ""
    if not isinstance(caption, str):
        caption = ""
    return {
        "videoId": video_id,
        # The receiving Zod validator counts UTF-16 units, not Python code points.
        "caption": caption.encode("utf-16-le")[:600].decode("utf-16-le", errors="ignore"),
        "views": views,
        "postedAt": timestamp_ms(item),
    }


def scan_profile(handle, limit=20, with_completion=False):
    if not isinstance(handle, str) or not 2 <= len(handle) <= 24 or not all(
        char.isascii() and (char.isalnum() or char in "._") for char in handle
    ):
        raise ValueError("Invalid profile handle")
    if not isinstance(limit, int) or not 1 <= limit <= 501:
        raise ValueError("Invalid profile scan limit")
    command = [
        sys.executable, "-m", "yt_dlp", "--flat-playlist", "--dump-json",
        "--playlist-end", str(limit), "--ignore-errors", "--no-warnings",
        f"https://www.tiktok.com/@{handle}",
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=180 if limit > 20 else 45, check=False)
    if result.returncode != 0 and not result.stdout.strip():
        raise RuntimeError(result.stderr.strip()[-300:] or "yt-dlp failed")
    videos = []
    for line in result.stdout.splitlines():
        try:
            video = normalize_video(json.loads(line))
        except json.JSONDecodeError:
            continue
        if video:
            videos.append(video)
    if not videos:
        raise RuntimeError("No public videos returned; scan was not recorded")
    normalized = list({video["videoId"]: video for video in videos}.values())[:limit]
    # yt-dlp can return useful rows and a nonzero exit status. Keep those rows,
    # but never describe an interrupted extraction as the end of the listing.
    listing_finished = result.returncode == 0 and "ERROR:" not in result.stderr and len(videos) < limit
    return (normalized, listing_finished) if with_completion else normalized


def main():
    token = github_token()
    watchlist = request_json(ENDPOINT, token)
    handles = watchlist.get("handles", [])
    if watchlist.get("truncated"):
        print("Watchlist is larger than this scan's limit.", file=sys.stderr)
    if not isinstance(handles, list):
        raise RuntimeError("Invalid watchlist response")
    print(f"Scanning {len(handles)} opted-in TikTok profiles.")
    succeeded = 0
    for handle in handles:
        try:
            videos = scan_profile(handle)
            result = request_json(ENDPOINT, github_token(), {"handle": handle, "videos": videos})
            if result.get("saved") != len(videos):
                raise RuntimeError("Save response did not match scan")
            print(f"@{handle}: {len(videos)} videos")
            succeeded += 1
        except Exception as exc:
            print(f"@{handle}: {exc}", file=sys.stderr)
        time.sleep(2)
    if handles and succeeded == 0:
        raise RuntimeError("All TikTok profile scans failed")
    print(f"Saved scans for {succeeded}/{len(handles)} profiles.")


if __name__ == "__main__":
    main()
