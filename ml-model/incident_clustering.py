import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import numpy as np
from sklearn.cluster import DBSCAN

MODEL_VERSION = "2026-01-01"
DEFAULT_EPS_METERS = 200.0
DEFAULT_TIME_WINDOW_HOURS = 48.0
DEFAULT_MIN_SAMPLES = 3


def _parse_ts(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def cluster_incidents(
    payload: Dict[str, Any],
    model_version: str = MODEL_VERSION,
) -> Dict[str, Any]:
    """
    Expected payload keys:
      - reports: list[dict] (id, category, status, latitude, longitude, created_at, barangay, severity)
      - eps_meters: Optional[float] (default 200.0)
      - time_window_hours: Optional[float] (default 48.0)
      - min_samples: Optional[int] (default 3)
    """
    reports = payload.get("reports") or []
    eps_meters = float(payload.get("eps_meters") or DEFAULT_EPS_METERS)
    time_window_h = float(payload.get("time_window_hours") or DEFAULT_TIME_WINDOW_HOURS)
    min_samples = int(payload.get("min_samples") or DEFAULT_MIN_SAMPLES)

    if not reports:
        return _format_response([], 1.0, ["No reports provided for clustering."], model_version)

    # Group strictly by category first per ML_GUIDE.md
    by_category: Dict[str, List[Dict[str, Any]]] = {}
    for rep in reports:
        status = (rep.get("status") or "").strip().lower()
        if status in {"rejected", "duplicate"}:
            continue
        try:
            lat = float(rep["latitude"])
            lon = float(rep["longitude"])
        except (KeyError, TypeError, ValueError):
            continue
        ts = _parse_ts(rep.get("created_at"))
        if not ts:
            continue
        cat = (rep.get("category") or "uncategorized").strip()
        by_category.setdefault(cat, []).append({
            **rep,
            "_lat": lat,
            "_lon": lon,
            "_ts": ts,
        })

    clusters_out: List[Dict[str, Any]] = []

    for category, items in by_category.items():
        if len(items) < min_samples:
            continue

        n = len(items)
        # Precompute normalized spatial-temporal distance matrix
        # Distance <= 1.0 means both within eps_meters AND within time_window_hours
        dist_matrix = np.zeros((n, n), dtype=float)
        for i in range(n):
            for j in range(i + 1, n):
                spatial_d = _haversine_meters(
                    items[i]["_lat"], items[i]["_lon"],
                    items[j]["_lat"], items[j]["_lon"],
                )
                temporal_h = abs((items[i]["_ts"] - items[j]["_ts"]).total_seconds()) / 3600.0
                if spatial_d <= eps_meters and temporal_h <= time_window_h:
                    combined_norm = max(spatial_d / eps_meters, temporal_h / time_window_h)
                else:
                    combined_norm = 999.0
                dist_matrix[i, j] = combined_norm
                dist_matrix[j, i] = combined_norm

        labels = DBSCAN(eps=1.0, min_samples=min_samples, metric="precomputed").fit_predict(dist_matrix)

        grouped: Dict[int, List[Dict[str, Any]]] = {}
        for idx, label in enumerate(labels):
            if label == -1:
                continue
            grouped.setdefault(int(label), []).append(items[idx])

        for _, members in grouped.items():
            lats = [m["_lat"] for m in members]
            lons = [m["_lon"] for m in members]
            times = [m["_ts"] for m in members]
            barangays = sorted({str(m.get("barangay")).strip() for m in members if m.get("barangay")})

            clusters_out.append({
                "cluster_id": str(uuid.uuid4()),
                "category": category,
                "report_count": len(members),
                "centroid": {
                    "latitude": round(sum(lats) / len(lats), 6),
                    "longitude": round(sum(lons) / len(lons), 6),
                },
                "bounding_box": {
                    "min_lat": round(min(lats), 6),
                    "min_lon": round(min(lons), 6),
                    "max_lat": round(max(lats), 6),
                    "max_lon": round(max(lons), 6),
                },
                "time_range": {
                    "start": min(times).isoformat().replace("+00:00", "Z"),
                    "end": max(times).isoformat().replace("+00:00", "Z"),
                },
                "barangays": barangays,
                "member_report_ids": [str(m["id"]) for m in members if m.get("id")],
            })

    reasons = [
        f"Identified {len(clusters_out)} spatial-temporal cluster(s) using {int(eps_meters)}m radius, {int(time_window_h)}h window, and min {min_samples} reports."
    ]
    confidence = 0.88 if clusters_out else 0.82
    return _format_response(clusters_out, confidence, reasons, model_version)


def _format_response(
    clusters: List[Dict[str, Any]],
    confidence: float,
    reasons: List[str],
    model_version: str,
) -> Dict[str, Any]:
    return {
        "suggestion": {
            "clusters": clusters,
        },
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "model_version": model_version,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }