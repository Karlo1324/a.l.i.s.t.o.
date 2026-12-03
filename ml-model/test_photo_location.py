import base64
import io
import unittest
from unittest.mock import patch

from PIL import Image

import location_validation as location
import photo_assistance as photo


class PhotoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        buffer = io.BytesIO()
        Image.new("RGB", (32, 32), "green").save(buffer, format="PNG")
        cls.encoded = base64.b64encode(buffer.getvalue()).decode("ascii")

    def test_image_path_is_never_read(self):
        with patch.object(photo.Image, "open", side_effect=AssertionError("file access")):
            result = photo.analyze_photo({"image_path": __file__})
        self.assertEqual(result["suggestion"]["quality"], "unavailable")
        self.assertEqual(result["suggestion"]["labels"], [])

    def test_valid_data_url_remains_review_only(self):
        result = photo.analyze_photo({"image_base64": "data:image/png;base64," + self.encoded, "category": "flood"})
        self.assertIn(result["suggestion"]["quality"], ("low_resolution", "too_dark", "overexposed", "blurry", "usable"))
        self.assertIn("reasons", result)
        self.assertNotIn("status", result["suggestion"])

    def test_rejects_bad_or_oversized_encoded_input(self):
        for value in (None, [], "%%%", "data:text/plain;base64," + self.encoded,
                      "A" * (photo.MAX_BASE64_LENGTH + 1), base64.b64encode(b"not an image").decode()):
            with self.subTest(value=str(value)[:30]):
                self.assertEqual(photo.analyze_photo({"image_base64": value})["suggestion"]["quality"], "unavailable")

    def test_rejects_oversized_decoded_image_before_open(self):
        raw = b"x" * (photo.MAX_IMAGE_BYTES + 1)
        with patch.object(photo.Image, "open", side_effect=AssertionError("should not open")):
            result = photo.analyze_photo({"image_base64": base64.b64encode(raw).decode()})
        self.assertEqual(result["suggestion"]["quality"], "unavailable")

    def test_rejects_pixel_bomb_before_conversion(self):
        class LargeImage:
            size = (photo.MAX_IMAGE_PIXELS + 1, 1)
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def convert(self, mode):
                raise AssertionError("should not convert")

        with patch.object(photo.Image, "open", return_value=LargeImage()):
            result = photo.analyze_photo({"image_base64": self.encoded})
        self.assertEqual(result["suggestion"]["quality"], "unavailable")

    def test_non_string_category_does_not_crash(self):
        self.assertNotEqual(photo.analyze_photo({"image_base64": self.encoded, "category": []})["suggestion"]["quality"], "unavailable")


POLYGON = {"type": "Polygon", "coordinates": [[[120, 10], [121, 10], [121, 11], [120, 11], [120, 10]]]}
BASE = {"latitude": 10.5, "longitude": 120.5, "barangay_polygon": POLYGON}


class LocationTests(unittest.TestCase):
    def test_no_shapely_needs_review_even_with_matching_geocode(self):
        with patch.object(location, "shape", None):
            result = location.validate_location({**BASE, "geocoded_point": {"latitude": 10.5, "longitude": 120.5}})
        self.assertEqual(result["suggestion"]["status"], "needs_review")
        self.assertTrue(any("unavailable" in reason for reason in result["reasons"]))

    def test_missing_polygon_needs_review(self):
        result = location.validate_location({"latitude": 10.5, "longitude": 120.5})
        self.assertEqual(result["suggestion"]["status"], "needs_review")

    def test_hostile_geocoded_points_need_review(self):
        for value in ([], "latitude", {}, {"latitude": "nan", "longitude": 120},
                      {"latitude": 100, "longitude": 120}, {"latitude": 10, "longitude": float("inf")}):
            with self.subTest(value=value):
                result = location.validate_location({**BASE, "geocoded_point": value})
                self.assertEqual(result["suggestion"]["status"], "needs_review")
                self.assertIsNone(result["suggestion"]["distance_m"])

    def test_invalid_threshold_cannot_result_in_valid(self):
        for value in (0, -1, "nan", "inf", [], True, "bad"):
            with self.subTest(value=value):
                result = location.validate_location({**BASE, "distance_threshold_m": value})
                self.assertEqual(result["suggestion"]["status"], "needs_review")

    def test_invalid_coordinates_and_polygon_do_not_crash(self):
        for coords in ({"latitude": "nan", "longitude": 120},
                       {"latitude": 10, "longitude": float("inf")},
                       {"latitude": [], "longitude": 120}):
            self.assertEqual(location.validate_location({**BASE, **coords})["suggestion"]["status"], "needs_review")
        for polygon in ([], {}, {"type": "Point", "coordinates": [120, 10]},
                        {"type": "Polygon", "coordinates": "bad"}):
            self.assertEqual(location.validate_location({**BASE, "barangay_polygon": polygon})["suggestion"]["status"], "needs_review")

    def test_polygon_evaluation_when_geometry_available(self):
        class Boundary:
            is_empty = False
            is_valid = True
            boundary = object()
            def covers(self, point):
                return point.x <= 121

        class Point:
            def __init__(self, x, y):
                self.x, self.y = x, y

        with patch.object(location, "shape", return_value=Boundary()), patch.object(location, "Point", Point), \
             patch.object(location, "nearest_points", return_value=(None, Point(121, 10.5))):
            self.assertEqual(location.validate_location(BASE)["suggestion"]["status"], "valid")
            result = location.validate_location({**BASE, "longitude": 121.5})
            self.assertEqual(result["suggestion"]["status"], "outside_area")
            self.assertGreater(result["suggestion"]["distance_m"], 0)
            mismatch = location.validate_location({**BASE, "geocoded_point": {"latitude": 11, "longitude": 121}})
            self.assertEqual(mismatch["suggestion"]["status"], "needs_review")

    @unittest.skipUnless(location.shape is not None, "Shapely not installed")
    def test_polygon_inside_outside_and_boundary(self):
        for lat, lon, expected in ((10.5, 120.5, "valid"), (10.5, 121.5, "outside_area"),
                                   (10.5, 120, "valid")):
            with self.subTest(lat=lat, lon=lon):
                result = location.validate_location({**BASE, "latitude": lat, "longitude": lon})
                self.assertEqual(result["suggestion"]["status"], expected)


if __name__ == "__main__":
    unittest.main()
