"""One-time, authenticated deletion of owner-approved waitlist test rows."""
import runpy

monitor = runpy.run_path("scripts/tiktok-monitor.py")
token = monitor["github_token"]()
result = monitor["request_json"](
    "https://abg.brawnyflour32.chatgpt.site/api/admin/cleanup-waitlist",
    token,
    {"confirm": "delete approved waitlist test rows"},
)
if result.get("deleted") != 4:
    raise RuntimeError(f"Expected four test rows; deleted {result.get('deleted')!r}")
print("Four approved test signups removed.")
