import unittest

from fastapi.testclient import TestClient
import server


class MlServiceRouteTests(unittest.TestCase):
    def setUp(self):
        self.previous_secret = server.API_SECRET
        server.API_SECRET = "synthetic-integration-test-secret-32chars"
        self.client = TestClient(server.app)

    def tearDown(self):
        server.API_SECRET = self.previous_secret

    def test_duplicate_contract_with_synthetic_reports(self):
        payload = {
            "task": "duplicate",
            "input": {
                "report": {
                    "id": "synthetic-new",
                    "category": "flooding",
                    "title": "Water near bridge",
                    "description": "Synthetic flood report near bridge",
                    "latitude": 6.0,
                    "longitude": 125.0,
                    "created_at": "2026-01-01T00:00:00Z",
                    "status": "review",
                },
                "candidates": [{
                    "id": "synthetic-existing",
                    "category": "flooding",
                    "title": "Water near bridge",
                    "description": "Synthetic flood report near bridge",
                    "latitude": 6.0001,
                    "longitude": 125.0001,
                    "created_at": "2026-01-01T01:00:00Z",
                    "status": "review",
                }],
                "max_distance_m": 250,
                "time_window_hours": 24,
            },
        }
        response = self.client.post(
            "/functions/v1/incident-assist",
            json=payload,
            headers={"X-ML-Secret": server.API_SECRET},
        )
        self.assertEqual(response.status_code, 200)
        candidates = response.json()["suggestion"]["candidates"]
        self.assertTrue(all(item["candidate_id"] == "synthetic-existing" for item in candidates))

    def test_missing_or_wrong_secret_is_rejected_and_health_is_available(self):
        payload = {"task": "duplicate", "input": {}}
        self.assertEqual(self.client.post("/functions/v1/incident-assist", json=payload).status_code, 401)
        self.assertEqual(self.client.post(
            "/functions/v1/incident-assist", json=payload,
            headers={"X-ML-Secret": "wrong-secret"},
        ).status_code, 401)
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

    def test_missing_or_weak_configured_secret_fails_closed(self):
        self.client = TestClient(server.app)
        server.API_SECRET = "short"
        response = self.client.post(
            "/functions/v1/incident-assist",
            json={"task": "duplicate", "input": {}},
            headers={"X-ML-Secret": "short"},
        )
        self.assertEqual(response.status_code, 503)


if __name__ == "__main__":
    unittest.main()
