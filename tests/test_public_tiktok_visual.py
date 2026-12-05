"""Media inspection checks that do not depend on TikTok availability."""

import importlib.util
import io
import json
import pathlib
import unittest
from unittest.mock import patch

from PIL import Image


MODULE = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "public-tiktok-visual.py"
spec = importlib.util.spec_from_file_location("public_tiktok_visual", MODULE)
visual = importlib.util.module_from_spec(spec)
spec.loader.exec_module(visual)


class VisualInspectionTests(unittest.TestCase):
    def test_allowed_hosts_do_not_accept_similar_domains_or_http(self):
        self.assertTrue(visual.safe_host("https://p16-common-sign.tiktokcdn-eu.com/a", "image"))
        self.assertFalse(visual.safe_host("http://p16-common-sign.tiktokcdn-eu.com/a", "image"))
        self.assertFalse(visual.safe_host("https://tiktokcdn-eu.com.attacker.test/a", "image"))
        self.assertFalse(visual.safe_host("https://tiktokcdn-eu.com:443/a", "image"))
        self.assertFalse(visual.safe_host("https://127.0.0.1/a", "image"))

    def test_parses_public_slideshow_and_samples_first_middle_last(self):
        urls = [f"https://p16-common-sign.tiktokcdn-eu.com/{index}" for index in range(5)]
        item = {"id": "7648246050255359254", "imagePost": {
            "images": [{"imageURL": {"urlList": [url]}} for url in urls],
        }}
        payload = {"__DEFAULT_SCOPE__": {"webapp.video-detail": {"itemInfo": {"itemStruct": item}}}}
        page = ('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
                + json.dumps(payload) + "</script>").encode()
        picture = io.BytesIO()
        Image.new("RGB", (1000, 800), "red").save(picture, format="PNG")

        def fake_fetch(url, *, kind, limit):
            return page if kind == "page" else picture.getvalue()

        comment_evidence = {"comments": [{"text": "Which shoes are these?", "likes": 12}]}
        with patch.object(visual, "fetch_bytes", side_effect=fake_fetch) as fetch, \
                patch.object(visual, "top_comments", return_value=comment_evidence) as comments:
            result = visual.inspect_post("mouse_house06", "7648246050255359254")
        self.assertEqual(result["mediaKind"], "slideshow")
        self.assertEqual([entry["position"] for entry in result["frames"]], ["opening", "middle", "ending"])
        self.assertEqual([call.args[0] for call in fetch.call_args_list[1:]], [urls[0], urls[2], urls[4]])
        self.assertTrue(all(len(frame["jpegBase64"]) < 100_000 for frame in result["frames"]))
        comments.assert_called_once_with("7648246050255359254")
        self.assertEqual(result["comments"], comment_evidence["comments"])

    def test_rejects_mismatched_public_post_id(self):
        payload = {"__DEFAULT_SCOPE__": {"webapp.video-detail": {"itemInfo": {"itemStruct": {"id": "1234567890123456789"}}}}}
        page = ('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">' + json.dumps(payload) + "</script>").encode()
        with patch.object(visual, "fetch_bytes", return_value=page), patch.object(visual, "video_frames") as download:
            with self.assertRaisesRegex(RuntimeError, "did not match"):
                visual.inspect_post("mouse_house06", "7648246050255359254")
            download.assert_not_called()

    def test_sampling_indices_cover_an_accessible_history(self):
        self.assertEqual(visual.sample_indices(216), [0, 107, 215])
        self.assertEqual(visual.sample_indices(0), [])

    def test_transient_media_error_is_deferred_not_marked_unavailable(self):
        payloads = []

        def request(url, token, data=None, timeout=25):
            if data is None:
                return {"posts": [{"handle": "mouse_house06", "videoId": "7648246050255359254"}]}
            payloads.append(data)
            return {"saved": True}

        with patch.object(visual, "request_json", side_effect=request), patch.object(visual, "github_token", return_value="token"), \
                patch.object(visual, "inspect_post", side_effect=RuntimeError("Temporary network error")):
            visual.main()
        self.assertEqual(payloads, [{"handle": "mouse_house06", "videoId": "7648246050255359254", "retryLater": True}])

    def test_unsupported_media_is_reported_without_retry(self):
        payloads = []

        def request(url, token, data=None, timeout=25):
            if data is None:
                return {"posts": [{"handle": "mouse_house06", "videoId": "7648246050255359254"}]}
            payloads.append(data)
            return {"saved": True}

        with patch.object(visual, "request_json", side_effect=request), patch.object(visual, "github_token", return_value="token"), \
                patch.object(visual, "inspect_post", side_effect=visual.UnsupportedMedia("Audio only")):
            visual.main()
        self.assertEqual(payloads, [{"handle": "mouse_house06", "videoId": "7648246050255359254", "unavailable": True}])


if __name__ == "__main__":
    unittest.main()
