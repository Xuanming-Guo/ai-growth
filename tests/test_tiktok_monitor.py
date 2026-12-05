import importlib.util
import pathlib
import unittest
from unittest.mock import patch
from types import SimpleNamespace

MODULE = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "tiktok-monitor.py"
spec = importlib.util.spec_from_file_location("tiktok_monitor", MODULE)
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


class MetadataTests(unittest.TestCase):
    def test_normalizes_views_and_post_time(self):
        result = monitor.normalize_video({
            "id": "7381234567890123456",
            "view_count": 12500,
            "timestamp": 1796466000,
            "description": "Three beginner lifts",
        })
        self.assertEqual(result["views"], 12500)
        self.assertEqual(result["postedAt"], 1796466000000)
        self.assertEqual(result["caption"], "Three beginner lifts")

    def test_rejects_bad_ids_and_unknown_counts(self):
        self.assertIsNone(monitor.normalize_video({"id": "bad"}))
        self.assertIsNone(monitor.normalize_video({"id": "7381234567890123456", "view_count": True})["views"])

    def test_caption_fits_worker_limit_with_emoji(self):
        result = monitor.normalize_video({"id": "7381234567890123456", "description": "a" * 299 + "😀"})
        self.assertLessEqual(len(result["caption"].encode("utf-16-le")) // 2, 300)
        self.assertEqual(result["caption"], "a" * 299)

    def test_profile_listing_uses_requested_limit_without_changing_monitor_default(self):
        row = '{"id":"7381234567890123456","view_count":120,"description":"test"}\n'
        with patch.object(monitor.subprocess, "run", return_value=SimpleNamespace(returncode=0, stdout=row, stderr="")) as run:
            self.assertEqual(len(monitor.scan_profile("mouse_house06", limit=501)), 1)
            self.assertEqual(run.call_args.args[0][run.call_args.args[0].index("--playlist-end") + 1], "501")
            monitor.scan_profile("mouse_house06")
            self.assertEqual(run.call_args.args[0][run.call_args.args[0].index("--playlist-end") + 1], "20")
        with self.assertRaises(ValueError):
            monitor.scan_profile("mouse_house06", limit=502)

    def test_partial_extraction_retains_posts_without_claiming_complete_history(self):
        row = '{"id":"7381234567890123456","view_count":120,"description":"test"}\n'
        for exit_code, stderr in [(1, "interrupted"), (0, "ERROR: one listing page failed")]:
            with patch.object(monitor.subprocess, "run", return_value=SimpleNamespace(returncode=exit_code, stdout=row, stderr=stderr)):
                posts, finished = monitor.scan_profile("mouse_house06", limit=501, with_completion=True)
                self.assertEqual(len(posts), 1)
                self.assertFalse(finished)
        with patch.object(monitor.subprocess, "run", return_value=SimpleNamespace(returncode=0, stdout=row, stderr="")):
            self.assertTrue(monitor.scan_profile("mouse_house06", limit=501, with_completion=True)[1])


if __name__ == "__main__":
    unittest.main()
