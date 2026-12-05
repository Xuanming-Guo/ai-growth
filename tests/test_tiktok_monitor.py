import importlib.util
import pathlib
import unittest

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


if __name__ == "__main__":
    unittest.main()
