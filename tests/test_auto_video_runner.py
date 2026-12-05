"""Keep prepared-video shots aligned with the frames that were inspected."""

import importlib.util
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import imageio_ffmpeg
from PIL import Image


MODULE = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "auto_video_runner.py"
spec = importlib.util.spec_from_file_location("auto_video_runner", MODULE)
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class PreparedVideoSceneTests(unittest.TestCase):
    def test_slideshow_uses_only_inspected_opening_middle_and_ending(self):
        images = [Image.new("RGB", (1, 1), color) for color in ("red", "green", "blue")]
        with patch.object(runner, "FPS", 1):
            frames = list(runner.source_frames([{"kind": "slideshow", "id": "1234567890123456789", "images": images}]))
        self.assertEqual([frames[index].getpixel((0, 0)) for index in (0, 3, 6, 9)],
                         [(255, 0, 0), (255, 0, 0), (0, 128, 0), (0, 0, 255)])

    def test_video_cuts_cover_inspected_positions(self):
        starts = [runner.scene_start(30, scene) for scene in range(4)]
        self.assertEqual(starts, [0.0, 0.0, 13.5, 24.0])
        self.assertEqual(runner.scene_start(2, 3), 0.0)

    def test_exported_slideshow_shows_the_inspected_frames(self):
        images = [Image.new("RGB", (runner.WIDTH, runner.HEIGHT), color)
                  for color in ("red", "green", "blue")]
        job = {"handle": "mouse_house06", "script": {
            "topic": "Source check", "hook": "Opening shot", "lines": ["Opening again", "Middle shot", "Ending shot"],
            "cta": "Watch the next one"}}
        with tempfile.TemporaryDirectory() as directory:
            output = pathlib.Path(directory) / "post.mp4"
            size = runner.render(job, output, [{"kind": "slideshow", "id": "1234567890123456789", "images": images}])
            self.assertGreater(size, 1_000)
            for second, dominant in ((1, 0), (4, 0), (7, 1), (10, 2)):
                decoded = subprocess.run([
                    imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error",
                    "-ss", str(second), "-i", str(output), "-frames:v", "1", "-f", "rawvideo",
                    "-pix_fmt", "rgb24", "-"], capture_output=True, check=True)
                frame = Image.frombytes("RGB", (runner.WIDTH, runner.HEIGHT), decoded.stdout)
                pixel = frame.getpixel((20, 200))
                self.assertEqual(pixel.index(max(pixel)), dominant, f"scene at {second}s: {pixel}")

    def test_text_only_job_needs_no_media_source(self):
        job = runner.validated_job({
            "id": "dc718a1e-c22b-4aa9-8d23-4c064b003043", "handle": "mouse_house06",
            "scanRequestedAt": 1796465659278, "sourceVideoIds": [],
            "script": {"hook": "A clear start", "lines": ["First scene", "Second scene", "Third scene"],
                       "cta": "Try this next", "caption": "A practical next step", "topic": "A new post",
                       "sourceSummary": "No frames inspected"},
        })
        self.assertEqual(job["sourceVideoIds"], [])


if __name__ == "__main__":
    unittest.main()
