"""Editor helpers in scripts/auto_video_runner.py, checked without network or media tools."""
import functools
import importlib.util
import json
import pathlib
import re
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

SCRIPTS = pathlib.Path(__file__).resolve().parents[1] / "scripts"
SOURCE = (SCRIPTS / "auto_video_runner.py").read_text(encoding="utf-8")
helpers = {"functools": functools, "np": np, "re": re, "pathlib": pathlib, "HERE": SCRIPTS, "Image": Image, "ImageDraw": ImageDraw,
           "ImageEnhance": ImageEnhance, "ImageFilter": ImageFilter, "ImageFont": ImageFont}
exec(SOURCE[SOURCE.index("ENDPOINT = "):SOURCE.index("def clean_text(")], helpers)
exec(SOURCE[SOURCE.index("def clean_text("):SOURCE.index("# --- Edit helpers")], helpers)
exec(SOURCE[SOURCE.index("# --- Edit helpers"):SOURCE.index("# --- end of edit helpers")], helpers)


class EditorV3(unittest.TestCase):
    def test_end_card_keeps_business_offer_and_safe_code(self):
        card = helpers["end_card"]({"business": "Ancoats Coffee Co.", "offer": "20% off", "code": "ABG20"})
        self.assertEqual(card, {"endCard": {"business": "Ancoats Coffee Co.", "offer": "20% off", "code": "ABG20"}})
        self.assertEqual(helpers["end_card"]({"business": "X", "offer": "Y", "code": "<b>"}), {"endCard": {"business": "X", "offer": "Y"}})
        self.assertEqual(helpers["end_card"]({"business": "", "offer": "Y"}), {})
        self.assertEqual(helpers["end_card"](None), {})

    def test_a_job_keeps_both_the_recut_plan_and_the_end_card(self):
        ids = ["7100000000000000001", "7400000000000000001"]
        job = helpers["validated_job"]({
            "id": "dc718a1e-c22b-4aa9-8d23-4c064b003043", "handle": "mouse_house06", "scanRequestedAt": 1796465659278, "sourceVideoIds": ids,
            "script": {"hook": "far from my goal but", "lines": ["a", "b", "c"], "cta": "x", "caption": "x", "topic": "x", "sourceSummary": "x",
                       "endCard": {"business": "Ancoats Coffee Co.", "offer": "20% off"},
                       "recut": {"before": "far from my goal but", "after": "better than where i started", "shots": [
                           {"videoId": ids[0], "seconds": 1, "era": "then"}, {"videoId": ids[1], "seconds": 4, "era": "now", "speed": "slow"}]}}})
        self.assertEqual([shot["era"] for shot in job["script"]["recut"]["shots"]], ["then", "now"])
        self.assertEqual(job["script"]["endCard"]["business"], "Ancoats Coffee Co.")

    def test_never_a_wall_of_text(self):
        chunks = helpers["caption_chunks"]
        self.assertEqual(chunks("Leg day? Never heard of her"), ["Leg day? Never heard of her"])
        line = "My back took two years, not two weeks, and I only noticed when the photos came back from the trip"
        parts = chunks(line)
        self.assertEqual(" ".join(parts), line)
        self.assertTrue(all(len(part.split()) <= 6 for part in parts), parts)
        self.assertEqual(parts[0], "My back took two years,")

    def test_text_looks_like_tiktok_text_on_at_most_two_balanced_lines(self):
        tile = helpers["text_tile"]("Leg day? Never heard of her", 42)
        self.assertLess(tile.width, 720 - 100)
        self.assertLess(tile.height, 42 * 3.6)  # two lines plus padding
        solid = np.asarray(tile)[np.asarray(tile)[..., 3] == 255][:, :3]
        self.assertTrue((solid == 255).all(axis=1).any())  # white letters
        self.assertTrue((solid == 0).all(axis=1).any())  # black outline
        # Balanced wrap: the second line is never a single hanging word.
        face, draw = helpers["font"](58, 800), ImageDraw.Draw(Image.new("L", (1, 1)))
        greedy = helpers["wrapped_lines"](draw, "Ancoats Coffee Co.", face, 720 - 200, 2)
        balanced = helpers["balanced_lines"](draw, "Ancoats Coffee Co.", face, 720 - 200, 2)
        self.assertEqual(greedy[-1], "Co.")
        self.assertEqual(len(balanced), 2)
        self.assertGreater(len(balanced[-1].split()), 1)

    def test_beats_found_in_music_and_not_in_noise(self):
        rate = 11025 / 128
        envelope = np.zeros(int(rate * 20))
        period = rate * 60 / 120  # 120 BPM
        for beat in np.arange(0.3 * rate, len(envelope), period):
            envelope[int(beat)] = 1.0
        times, strength = helpers["beat_times"](envelope)
        self.assertAlmostEqual(float(np.median(np.diff(times))), 0.5, delta=0.02)
        self.assertGreater(strength, 0.5)
        self.assertLess(abs(times[0] - 0.3) % 0.5, 0.03)
        noise = np.abs(np.random.default_rng(1).normal(size=len(envelope)))
        self.assertIsNone(helpers["beat_times"](noise))

    def test_cuts_land_on_beats_in_order(self):
        beats = np.arange(0, 20, 0.56)
        lengths = helpers["snap_cuts"]([0.9, 0.8, 0.7, 0.7, 4.5], beats, limit=12.9)
        cuts = np.cumsum(lengths)
        self.assertTrue(all(np.min(np.abs(beats - cut)) < 1e-6 for cut in cuts), cuts)
        self.assertTrue(all(length >= 0.45 for length in lengths))
        self.assertLessEqual(cuts[-1], 12.9)
        self.assertEqual(helpers["snap_cuts"]([1.0, 2.0], None, limit=12), [1.0, 2.0])

    def test_reveal_ramps_from_fast_into_slow_motion(self):
        self.assertEqual(helpers["source_times"](3), [0, 1 / 30, 2 / 30])
        times = helpers["source_times"](135, slow=True, switch=1.6)
        steps = np.diff(times)
        self.assertTrue(all(step > 0 for step in steps))
        self.assertAlmostEqual(steps[0] * 30, 1.6, places=3)  # fast through the set-up
        self.assertAlmostEqual(steps[-1] * 30, 0.5, places=3)  # slow motion on the reveal

    def test_punch_is_short_and_keeps_frame_size(self):
        frame = Image.new("RGB", (720, 1280), "red")
        self.assertEqual(helpers["punch"](frame, 0).size, (720, 1280))
        self.assertIs(helpers["punch"](frame, 6), frame)  # no drift after the punch settles


# --- End to end: each edit mode's queued job JSON through main(), with only the network swapped out ---

def load_runner():
    spec = importlib.util.spec_from_file_location("auto_video_runner_e2e", SCRIPTS / "auto_video_runner.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def queued(script, ids, slot=0):
    """The job shape the worker GET returns (app/api/agent/prepared-video/worker/route.ts), after a JSON round trip."""
    return json.loads(json.dumps({"id": "dc718a1e-c22b-4aa9-8d23-4c064b003043", "handle": "mouse_house06",
                                  "scanRequestedAt": 1796465659278 + slot, "script": script, "sourceVideoIds": ids[:6]}))


def run_queue(runner, job, media):
    """main() end to end: TikTok fetches return local media, the upload is captured instead of sent."""
    uploads = []

    def upload(token, *, job, video_path=None, source_ids=None, error=None):
        uploads.append({"error": error, "ids": source_ids, "mp4": pathlib.Path(video_path).read_bytes() if video_path else b""})
    with patch.object(runner, "request_json", return_value={"jobs": [job]}), patch.object(runner, "github_token", return_value="token"),             patch.object(runner, "public_sources", side_effect=lambda job, directory: [media[i] for i in job["sourceVideoIds"] if i in media]),             patch.object(runner, "worker_request", side_effect=upload):
        runner.main()
    return uploads


class EditModesEndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runner = load_runner()
        cls.directory = tempfile.TemporaryDirectory()
        clip = pathlib.Path(cls.directory.name) / "clip.mp4"
        subprocess.run([cls.runner.imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=8",
                        "-f", "lavfi", "-i", r"aevalsrc=0.8*sin(2*PI*880*t)*exp(-30*mod(t\,0.5)):d=8", "-c:v", "libx264", "-preset", "ultrafast",
                        "-c:a", "aac", "-shortest", str(clip)], check=True)
        photo = Image.new("RGB", (720, 1280), (90, 120, 160))
        cls.ids = {"clip": "7400000000000000001", "clip2": "7400000000000000002", "photo": "7100000000000000001"}
        cls.media = {cls.ids["clip"]: {"kind": "video", "id": cls.ids["clip"], "path": clip, "duration": 8.0},
                     cls.ids["clip2"]: {"kind": "video", "id": cls.ids["clip2"], "path": clip, "duration": 8.0},
                     cls.ids["photo"]: {"kind": "slideshow", "id": cls.ids["photo"], "images": [photo]}}

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def assert_one_mp4(self, uploads, ids):
        self.assertEqual(len(uploads), 1)
        self.assertIsNone(uploads[0]["error"])
        self.assertEqual(uploads[0]["mp4"][4:8], b"ftyp")
        self.assertEqual(uploads[0]["ids"], ids)

    def test_prepared_video_and_footage_upgrade(self):
        # app/api/agent/prepared-video/route.ts: slot +0, and +1 for the footage upgrade.
        script = {"hook": "Leg day? Never heard of her", "lines": ["My back took two years", "Fuel first, lift after", "Same order every morning"],
                  "cta": "Follow for day two", "caption": "Two years of back day", "topic": "Back day",
                  "sourceSummary": "12 accessible public TikTok posts; median 992 views. 2 posts were visually sampled as candidate footage."}
        ids = [self.ids["clip"], self.ids["photo"]]
        for slot in (0, 1):
            self.assert_one_mp4(run_queue(self.runner, queued(script, ids, slot), self.media), ids)

    def test_campaign_video_with_made_for_card(self):
        # app/api/campaigns/[id]/video/route.ts: main post plus extraSourceVideoIds, and the business end card.
        script = {"hook": "Where I refuel after back day", "lines": ["Back first", "Then a flat white", "Same table every time"],
                  "cta": "Show the code at the till", "caption": "My post-gym stop", "topic": "Gym and coffee",
                  "endCard": {"business": "Ancoats Coffee Co.", "offer": "20% off your first flat white", "code": "ABG20"},
                  "sourceSummary": "Campaign for Ancoats Coffee Co.; remix of one inspected post from @mouse_house06."}
        job = queued(script, [self.ids["clip"], self.ids["clip2"], self.ids["photo"]])
        self.assertEqual(self.runner.validated_job(job)["script"]["endCard"]["code"], "ABG20")
        self.assert_one_mp4(run_queue(self.runner, job, self.media), job["sourceVideoIds"])

    def test_trend_recut(self):
        # app/api/agent/trend-recut/route.ts: the plan rides in script.recut, the text slots are filled from it.
        plan = {"trendName": "Creep progress", "trendSourceUrl": "https://www.tiktok.com/discover/creep", "sound": "Creep", "caption": "",
                "before": "far from my goal but", "after": "better than where i started", "thenLabel": "2016", "nowLabel": "2026", "why": "",
                "shots": [{"videoId": self.ids["photo"], "pick": "first", "seconds": 1.2, "era": "then", "speed": "normal"},
                          {"videoId": self.ids["clip"], "pick": "first", "seconds": 4.5, "era": "now", "speed": "slow"}]}
        script = {"hook": plan["before"], "lines": [plan["after"], plan["trendName"], plan["sound"]], "cta": 'Add "Creep" in TikTok',
                  "caption": plan["after"], "topic": plan["trendName"], "sourceSummary": "Trend recut of 2 posts from @mouse_house06: Creep progress.", "recut": plan}
        job = queued(script, [self.ids["photo"], self.ids["clip"]], 2)
        self.assertEqual(len(self.runner.validated_job(job)["script"]["recut"]["shots"]), 2)
        self.assert_one_mp4(run_queue(self.runner, job, self.media), [self.ids["photo"], self.ids["clip"]])


if __name__ == "__main__":
    unittest.main()
