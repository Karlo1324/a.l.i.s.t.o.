import unittest

from duplicate_detection import detect_duplicates


class DuplicateDescriptionTests(unittest.TestCase):
    def setUp(self):
        self.report = {
            "id": "new-report",
            "category": "flooding",
            "title": "Water by the market",
            "description": "Floodwater is covering the road in front of the public market.",
            "address": "Market road",
            "purok": "Purok 1",
            "latitude": 6.8,
            "longitude": 125.2,
            "created_at": "2026-01-01T10:00:00Z",
            "status": "pending",
        }

    def test_high_description_similarity_flags_candidate_even_below_overall_score(self):
        candidate = {
            **self.report,
            "id": "existing-report",
            "title": "Urgent street concern",
            "address": "Central district",
            "purok": "Purok 2",
        }

        result = detect_duplicates({"report": self.report, "candidates": [candidate]})
        match = result["suggestion"]["candidates"][0]

        self.assertEqual(match["candidate_id"], "existing-report")
        self.assertEqual(match["duplicate_level"], "high")
        self.assertEqual(match["description_similarity"], 1.0)

    def test_dissimilar_descriptions_are_not_flagged_high(self):
        candidate = {
            **self.report,
            "id": "existing-report",
            "description": "A fallen tree is blocking the road after strong winds.",
        }

        result = detect_duplicates({"report": self.report, "candidates": [candidate]})
        matches = result["suggestion"]["candidates"]

        self.assertTrue(all(match["duplicate_level"] != "high" for match in matches))


if __name__ == "__main__":
    unittest.main()
