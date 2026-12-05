"""Checks the deep-read helpers in scripts/public-tiktok-visual.py without network or media tools."""
import pathlib
import re
import tempfile
import unittest
from unittest.mock import patch

SOURCE = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "public-tiktok-visual.py"
code = SOURCE.read_text(encoding="utf-8")
import json, subprocess, sys
helpers = {"re": re, "json": json, "subprocess": subprocess, "sys": sys, "__file__": str(SOURCE)}
exec(code[code.index("def read_transcript"):code.index("def inspect_post")], helpers)
exec(code[code.index("def parse_comments"):code.index("def top_comments")], helpers)
exec(code[code.index("def legacy_payload"):code.index("def main")], helpers)


class DeepReadHelpers(unittest.TestCase):
    def test_optional_transcription_timeout_does_not_hold_inspection(self):
        with patch.object(subprocess, "run", side_effect=subprocess.TimeoutExpired("whisper", 45)) as run:
            self.assertEqual(helpers["speech_to_text"](pathlib.Path("clip.mp4")), "")
        self.assertEqual(run.call_args.kwargs["timeout"], 45)

    def test_transcript_keeps_first_30_seconds_once(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder)
            (path / "clip.eng-US.vtt").write_text(
                "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nwait for it\n\n00:00:01.500 --> 00:00:03.000\nwait for it\n\n"
                "00:00:03.000 --> 00:00:05.000\n<c>no way</c> he did that\n\n00:00:40.000 --> 00:00:41.000\nlate line\n", encoding="utf-8")
            self.assertEqual(helpers["read_transcript"](path), "[0.0s] wait for it\n[3.0s] no way he did that")

    def test_no_caption_track_gives_empty_transcript(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(helpers["read_transcript"](pathlib.Path(folder)), "")

    def test_public_context_keeps_counts_and_sound(self):
        item = {"stats": {"playCount": "1000", "diggCount": 50, "shareCount": 7, "collectCount": None},
                "music": {"title": "original sound - x", "original": True}, "textExtra": [{"hashtagName": "fyp"}, {"x": 1}]}
        self.assertEqual(helpers["public_context"](item), {"context": {"plays": 1000, "likes": 50, "shares": 7,
                         "sound": "original sound - x", "soundIsOriginal": True, "hashtags": ["fyp"]}})


    def test_info_json_fills_counts_and_sound(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder)
            (path / "clip.info.json").write_text('{"view_count": 1100000000, "like_count": 9600000, "repost_count": 61100, '
                                                 '"save_count": 125508, "comment_count": -1, "track": "original sound", "artist": "Zach King"}', encoding="utf-8")
            self.assertEqual(helpers["read_info"](path), {"plays": 1100000000, "likes": 9600000, "shares": 61100,
                             "saves": 125508, "sound": "original sound - Zach King"})
            self.assertEqual(helpers["read_info"](pathlib.Path(tempfile.mkdtemp())), {})


    def test_comments_keep_text_and_likes_only(self):
        payload = {"comments": [{"text": " a  b ", "digg_count": 3, "user": {"nickname": "x"}}, {"text": "", "digg_count": 9}, {"text": "c", "digg_count": 5}]}
        self.assertEqual(helpers["parse_comments"](payload), [{"text": "c", "likes": 5}, {"text": "a b", "likes": 3}])
        self.assertEqual(helpers["parse_comments"]({"status_code": 1}), [])


    def test_legacy_payload_keeps_first_middle_last_only(self):
        frames = [{"position": label, "jpegBase64": "x"} for label in ("hook 0.3s", "hook 1s", "hook 2s", "middle", "ending")]
        result = {"mediaKind": "video", "frames": frames, "transcript": "t", "context": {"plays": 1}, "comments": []}
        payload = helpers["legacy_payload"]("a", "123", result)
        self.assertEqual([frame["position"] for frame in payload["frames"]], ["hook 0.3s", "middle", "ending"])
        self.assertEqual(set(payload), {"handle", "videoId", "mediaKind", "frames"})


if __name__ == "__main__":
    unittest.main()
