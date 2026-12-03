import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
try:
    from shapely.geometry import Point, shape
    from shapely.ops import nearest_points
except ImportError:
    Point = shape = nearest_points = None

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
    a = max(0.0, min(1.0, a))
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _coordinate(value: Any, minimum: float, maximum: float) -> Optional[float]:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) and minimum <= number <= maximum else None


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
    barangay_value = payload.get("barangay")
    barangay = barangay_value.strip()[:200] if isinstance(barangay_value, str) else ""
    polygon_geojson = payload.get("barangay_polygon")
    geocoded_point = payload.get("geocoded_point")
    threshold_value = payload.get("distance_threshold_m", DEFAULT_DISTANCE_THRESHOLD_M)
    try:
        threshold_m = float(threshold_value) if not isinstance(threshold_value, bool) else float("nan")
    except (TypeError, ValueError, OverflowError):
        threshold_m = float("nan")
    invalid_threshold = not math.isfinite(threshold_m) or threshold_m <= 0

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

    lat_f = _coordinate(lat, -90.0, 90.0)
    lon_f = _coordinate(lon, -180.0, 180.0)
    if lat_f is None or lon_f is None:
        return _format_response(
            status="needs_review",
            distance_m=None,
            confidence=0.0,
            reasons=["Coordinates are missing or malformed or outside valid geographic bounds."],
            model_version=model_version,
        )

    if lat_f == 0.0 and lon_f == 0.0:
        return _format_response(
            status="outside_area",
            distance_m=None,
            confidence=0.99,
            reasons=["Coordinates fall outside valid geographic bounds."],
            model_version=model_version,
        )

    inside_polygon: Optional[bool] = None

    # 2. Point-in-polygon check against assigned barangay boundary
    if polygon_geojson is not None:
        if shape is None or Point is None or nearest_points is None:
            reasons.append("Boundary validation is unavailable; manual check advised.")
        elif not isinstance(polygon_geojson, dict) or polygon_geojson.get("type") not in ("Polygon", "MultiPolygon"):
            reasons.append("Boundary geometry is malformed; manual check advised.")
        else:
            try:
                poly = shape(polygon_geojson)
                if poly.is_empty or not poly.is_valid:
                    raise ValueError("Invalid boundary")
                point = Point(lon_f, lat_f)
                inside_polygon = bool(poly.covers(point))
                if inside_polygon:
                    reasons.append(f"Coordinates fall inside Barangay {barangay or 'assigned'} boundary.")
                else:
                    nearest = nearest_points(point, poly.boundary)[1]
                    distance_m = round(haversine_meters(lat_f, lon_f, nearest.y, nearest.x), 1)
                    reasons.append(
                        f"Coordinates are ~{distance_m}m outside Barangay {barangay or 'assigned'} boundary."
                    )
            except Exception:
                inside_polygon = None
                distance_m = None
                reasons.append("Boundary geometry could not be evaluated; manual check advised.")
    else:
        reasons.append("No barangay boundary polygon provided; skipped polygon containment check.")
    # 3. Compare with cached/server geocoder result if available
    geocoder_mismatch = False
    invalid_geocoder = False
    if invalid_threshold:
        reasons.append("Distance threshold is missing or invalid; manual check advised.")
    if geocoded_point is not None:
        if isinstance(geocoded_point, dict):
            geo_lat = _coordinate(geocoded_point.get("latitude"), -90.0, 90.0)
            geo_lon = _coordinate(geocoded_point.get("longitude"), -180.0, 180.0)
        else:
            geo_lat = geo_lon = None
        if geo_lat is None or geo_lon is None:
            invalid_geocoder = True
            reasons.append("Geocoded point is malformed; manual check advised.")
        else:
            geo_dist = round(haversine_meters(lat_f, lon_f, geo_lat, geo_lon), 1)
            distance_m = geo_dist if distance_m is None else max(distance_m, geo_dist)
            if not invalid_threshold:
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
    elif geocoder_mismatch or inside_polygon is None or invalid_geocoder or invalid_threshold:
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