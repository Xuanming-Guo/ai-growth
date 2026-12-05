"""Read a bounded public TikTok scan queue from ABG using GitHub OIDC."""
import runpy
import time

monitor = runpy.run_path("scripts/tiktok-monitor.py")
endpoint = "https://abg.brawnyflour32.chatgpt.site/api/agent/public-tiktok/worker"
request_json = monitor["request_json"]
github_token = monitor["github_token"]
scan_profile = monitor["scan_profile"]

queue = request_json(endpoint, github_token())
jobs = queue.get("jobs", [])
if not isinstance(jobs, list) or len(jobs) > 2:
    raise RuntimeError("Invalid creator scan queue")
print(f"Scanning {len(jobs)} queued public TikTok profiles.")
for job in jobs:
    handle = job.get("handle") if isinstance(job, dict) else None
    requested_at = job.get("requestedAt") if isinstance(job, dict) else None
    next_batch = job.get("nextBatchIndex") if isinstance(job, dict) else None
    if not isinstance(handle, str) or not isinstance(requested_at, int) or not isinstance(next_batch, int) or not 0 <= next_batch <= 13:
        raise RuntimeError("Invalid creator scan job")
    try:
        listed, listing_finished = scan_profile(handle, limit=501, with_completion=True)
    except Exception as exc:
        print(f"@{handle}: public listing unavailable ({exc})")
        try:
            request_json(endpoint, github_token(), {"handle": handle, "requestedAt": requested_at, "videos": [], "batchIndex": 0,
                "isFinal": True, "listingFinished": False, "unavailable": True})
        except Exception as save_exc:
            print(f"@{handle}: could not record unavailability ({save_exc})")
        continue
    try:
        videos = listed[:500]
        if next_batch >= (len(videos) + 39) // 40:
            next_batch = 0  # The public listing shrank while a prior run was interrupted.
        for index in range(next_batch, (len(videos) + 39) // 40):
            offset = index * 40
            batch = videos[offset:offset + 40]
            result = request_json(endpoint, github_token(), {
                "handle": handle, "requestedAt": requested_at, "videos": batch, "batchIndex": index,
                "isFinal": offset + 40 >= len(videos),
                "listingFinished": listing_finished and len(listed) < 501,
            })
            if result.get("saved") != len(batch):
                raise RuntimeError("Scan save count did not match")
        print(f"@{handle}: {len(videos)} accessible public posts" + (" (capped)" if len(listed) >= 501 else ""))
    except Exception as exc:
        print(f"@{handle}: unavailable ({exc})")
        # A failed batch remains queued for retry. Do not erase a partial scan.
    time.sleep(2)
