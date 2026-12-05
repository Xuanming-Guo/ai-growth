"""Read a bounded public TikTok scan queue from ABG using GitHub OIDC."""
import runpy
import time

monitor = runpy.run_path("scripts/tiktok-monitor.py")
endpoint = "https://abg.brawnyflour32.chatgpt.site/api/agent/public-tiktok/worker"
request_json = monitor["request_json"]
github_token = monitor["github_token"]
scan_profile = monitor["scan_profile"]

queue = request_json(endpoint, github_token())
handles = queue.get("handles", [])
if not isinstance(handles, list) or len(handles) > 5:
    raise RuntimeError("Invalid creator scan queue")
print(f"Scanning {len(handles)} queued public TikTok profiles.")
for handle in handles:
    try:
        videos = scan_profile(handle)
        result = request_json(endpoint, github_token(), {"handle": handle, "videos": videos})
        if result.get("saved") != len(videos):
            raise RuntimeError("Scan save count did not match")
        print(f"@{handle}: {len(videos)} public posts")
    except Exception as exc:
        print(f"@{handle}: unavailable ({exc})")
        try:
            request_json(endpoint, github_token(), {"handle": handle, "videos": [], "unavailable": True})
        except Exception as save_exc:
            print(f"@{handle}: could not record unavailability ({save_exc})")
    time.sleep(2)
