"""Editor v2 helpers in scripts/auto_video_runner.py, checked without network or media tools."""
import pathlib
import re
import unittest

from PIL import Image, ImageDraw, ImageFont

SOURCE = (pathlib.Path(__file__).resolve().parents[1] / "scripts" / "auto_video_runner.py").read_text(encoding="utf-8")
helpers = {"re": re, "pathlib": pathlib, "Image": Image, "ImageDraw": ImageDraw, "ImageFont": ImageFont, "WIDTH": 720, "HEIGHT": 1280,
           "COLORS": {"pink": "#ff2e88", "white": "#f7f3f7"}}
exec(SOURCE[SOURCE.index("def font("):SOURCE.index("def wrapped_lines(")], helpers)
exec(SOURCE[SOURCE.index("def ease_out_back("):SOURCE.index("def public_sources(")], helpers)
exec(SOURCE[SOURCE.index("def clean_text("):SOURCE.index("def validated_job(")], helpers)
exec(SOURCE[SOURCE.index("def end_card("):SOURCE.index("def font(")], helpers)


class EditorV2(unittest.TestCase):
    def test_pop_curve_starts_at_zero_and_settles_at_one(self):
        self.assertAlmostEqual(helpers["ease_out_back"](0), 0.0, places=6)
        self.assertAlmostEqual(helpers["ease_out_back"](1), 1.0, places=6)
        self.assertGreater(max(helpers["ease_out_back"](step / 20) for step in range(21)), 1.0)  # slight overshoot

    def test_numbers_and_money_words_are_pink(self):
        self.assertTrue(helpers["is_accent"]("13x"))
        self.assertTrue(helpers["is_accent"]("paid."))
        self.assertFalse(helpers["is_accent"]("hiding"))

    def test_words_appear_over_time(self):
        early = helpers["kinetic_caption"]("one two three four", 0.0, 42).getchannel("A").getbbox()
        late = helpers["kinetic_caption"]("one two three four", 2.0, 42).getchannel("A").getbbox()
        self.assertIsNone(early)
        self.assertIsNotNone(late)

    def test_punch_in_keeps_frame_size(self):
        frame = Image.new("RGB", (720, 1280), "red")
        self.assertEqual(helpers["punch_in"](frame, 0).size, (720, 1280))


    def test_end_card_keeps_business_offer_and_safe_code(self):
        card = helpers["end_card"]({"business": "Ancoats Coffee Co.", "offer": "20% off", "code": "ABG20"})
        self.assertEqual(card, {"endCard": {"business": "Ancoats Coffee Co.", "offer": "20% off", "code": "ABG20"}})
        self.assertEqual(helpers["end_card"]({"business": "X", "offer": "Y", "code": "<b>"}), {"endCard": {"business": "X", "offer": "Y"}})
        self.assertEqual(helpers["end_card"]({"business": "", "offer": "Y"}), {})
        self.assertEqual(helpers["end_card"](None), {})


if __name__ == "__main__":
    unittest.main()
