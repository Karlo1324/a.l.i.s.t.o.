import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from shapely.geometry import Point, shape

MODEL_VERSION = "2026-01-01"
DEFAULT_DISTANCE_THRESHOLD_M = 300.0


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def validate_location(
    payload: Dict[str, Any],
    model_version: str = MODEL_VERSION,
) -> Dict[str, Any]:
    """
    Validates whether submitted coordinates, written address, and assigned barangay agree.
    Expected payload keys:
      - latitude: float
      - longitude: float
      - barangay: str
      - purok: Optional[str]
      - address: Optional[str]
      - barangay_polygon: Optional[dict] (GeoJSON Polygon or MultiPolygon)
      - geocoded_point: Optional[dict] ({"latitude": float, "longitude": float})
      - distance_threshold_m: Optional[float]
    """
    lat = payload.get("latitude")
    lon = payload.get("longitude")
    barangay = str(payload.get("barangay") or "").strip()
    polygon_geojson = payload.get("barangay_polygon")
    geocoded_point = payload.get("geocoded_point")
    threshold_m = float(payload.get("distance_threshold_m") or DEFAULT_DISTANCE_THRESHOLD_M)

    reasons: List[str] = []
    distance_m: Optional[float] = None

    # 1. Validate coordinate ranges
    if lat is None or lon is None:
        return _format_response(
            status="needs_review",
            distance_m=None,
            confidence=0.0,
            reasons=["Coordinates are missing or malformed."],
            model_version=model_version,
        )

    try:
        lat_f = float(lat)
        lon_f = float(lon)
    except (TypeError, ValueError):
        return _format_response(
            status="needs_review",
            distance_m=None,
            confidence=0.0,
            reasons=["Coordinates are missing or malformed."],
            model_version=model_version,
        )

    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0) or (lat_f == 0.0 and lon_f == 0.0):
        return _format_response(
            status="outside_area",
            distance_m=None,
            confidence=0.99,
            reasons=["Coordinates fall outside valid geographic bounds."],
            model_version=model_version,
        )

    point = Point(lon_f, lat_f)
    inside_polygon: Optional[bool] = None

    # 2. Point-in-polygon check against assigned barangay boundary
    if polygon_geojson:
        try:
            poly = shape(polygon_geojson)
            inside_polygon = bool(poly.contains(point) or poly.touches(point))
            if inside_polygon:
                reasons.append(f"Coordinates fall inside Barangay {barangay or 'assigned'} boundary.")
            else:
                exterior = getattr(poly, "exterior", None)
                nearest = exterior.interpolate(exterior.project(point)) if exterior is not None else poly.centroid
                distance_m = round(haversine_meters(lat_f, lon_f, float(nearest.y), float(nearest.x)), 1)
                reasons.append(
                    f"Coordinates are ~{distance_m}m outside Barangay {barangay or 'assigned'} boundary."
                )
        except Exception as exc:
            reasons.append(f"Boundary geometry could not be evaluated ({exc}); manual check advised.")
    else:
        reasons.append("No barangay boundary polygon provided; skipped polygon containment check.")
    # 3. Compare with cached/server geocoder result if available
    geocoder_mismatch = False
    if geocoded_point and "latitude" in geocoded_point and "longitude" in geocoded_point:
        geo_dist = round(
            haversine_meters(
                lat_f,
                lon_f,
                float(geocoded_point["latitude"]),
                float(geocoded_point["longitude"]),
            ),
            1,
        )
        distance_m = geo_dist if distance_m is None else max(distance_m, geo_dist)
        if geo_dist > threshold_m:
            geocoder_mismatch = True
            reasons.append(
                f"Submitted pin is {geo_dist}m away from the geocoded written address (threshold: {threshold_m}m)."
            )
        else:
            reasons.append(f"Submitted pin agrees with written address within {geo_dist}m.")

    # 4. Determine final reviewable status
    if inside_polygon is False:
        status = "outside_area"
        confidence = 0.92
    elif geocoder_mismatch or inside_polygon is None:
        status = "needs_review"
        confidence = 0.72 if geocoder_mismatch else 0.50
    else:
        status = "valid"
        confidence = 0.95

    return _format_response(
        status=status,
        distance_m=distance_m,
        confidence=confidence,
        reasons=reasons,
        model_version=model_version,
    )


def _format_response(
    status: str,
    distance_m: Optional[float],
    confidence: float,
    reasons: List[str],
    model_version: str,
) -> Dict[str, Any]:
    return {
        "suggestion": {
            "status": status,  # "valid" | "needs_review" | "outside_area"
            "distance_m": distance_m,
        },
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "model_version": model_version,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }