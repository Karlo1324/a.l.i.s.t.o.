import base64
import io
import binascii
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import numpy as np
from PIL import Image, ImageStat

MODEL_VERSION = "2026-01-01"
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 4_000_000
MAX_BASE64_LENGTH = 4 * ((MAX_IMAGE_BYTES + 2) // 3)


def _load_image(payload: Dict[str, Any]) -> Optional[Image.Image]:
    image_b64 = payload.get("image_base64")
    if not isinstance(image_b64, str):
        return None
    if image_b64.startswith("data:"):
        header, separator, image_b64 = image_b64.partition(",")
        if not separator or not header.lower().startswith("data:image/") or not header.lower().endswith(";base64") or len(header) > 128:
            return None
    if not image_b64 or len(image_b64) > MAX_BASE64_LENGTH:
        return None

    try:
        raw = base64.b64decode(image_b64, validate=True)
        if len(raw) > MAX_IMAGE_BYTES:
            return None
        with Image.open(io.BytesIO(raw)) as image:
            width, height = image.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                return None
            return image.convert("RGB")
    except (ValueError, TypeError, OSError, SyntaxError, binascii.Error, Image.DecompressionBombError):
        return None


def analyze_photo(
    payload: Dict[str, Any],
    model_version: str = MODEL_VERSION,
) -> Dict[str, Any]:
    """
    Expected payload keys:
      - image_base64: Optional[str]

      - category: Optional[str]
      - description: Optional[str]
    """
    category_value = payload.get("category")
    category = category_value.strip().lower()[:200] if isinstance(category_value, str) else ""
    img = _load_image(payload)

    if img is None:
        return _format_response(
            labels=[],
            quality="unavailable",
            matches_report_category=None,
            safety_flags=[],
            confidence=0.0,
            reasons=["Photo was missing or could not be decoded."],
            model_version=model_version,
        )

    width, height = img.size
    reasons: List[str] = []
    safety_flags: List[str] = []

    # 1. Image quality assessment (resolution, brightness, contrast/sharpness proxy)
    gray = img.convert("L")
    stat = ImageStat.Stat(gray)
    mean_brightness = stat.mean[0]
    std_contrast = stat.stddev[0]

    # Simple Laplacian-like edge variance proxy using numpy
    arr = np.asarray(gray, dtype=np.float32)
    edge_var = float(np.var(np.diff(arr, axis=0)) + np.var(np.diff(arr, axis=1)))

    if width < 320 or height < 320:
        quality = "low_resolution"
        reasons.append(f"Image resolution ({width}x{height}) is low; details may be hard to verify.")
    elif mean_brightness < 35:
        quality = "too_dark"
        reasons.append("Image appears underexposed / very dark.")
    elif mean_brightness > 235:
        quality = "overexposed"
        reasons.append("Image appears washed out / overexposed.")
    elif std_contrast < 18 or edge_var < 60:
        quality = "blurry"
        reasons.append("Image has low edge contrast and may be blurry.")
    else:
        quality = "usable"
        reasons.append(f"Image resolution ({width}x{height}) and exposure are clear enough for review.")

    # 2. Color-distribution scene cues for incident categories (non-biometric, non-punitive)
    rgb = np.asarray(img.resize((160, 160)), dtype=np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    warm_fire_ratio = float(np.mean((r > 180) & (g > 80) & (g < 190) & (b < 90)))
    dark_smoke_ratio = float(np.mean((np.abs(r - g) < 18) & (np.abs(g - b) < 18) & (r > 50) & (r < 140)))
    muddy_water_ratio = float(np.mean((r > 85) & (g > 75) & (b > 55) & (np.abs(r - g) < 35)))
    foliage_ratio = float(np.mean((g > r + 12) & (g > b + 12)))

    labels: List[Dict[str, Any]] = []
    if warm_fire_ratio > 0.12:
        labels.append({"name": "bright flame / high-heat glow", "confidence": round(min(0.92, 0.55 + warm_fire_ratio), 2)})
    if dark_smoke_ratio > 0.25:
        labels.append({"name": "dense smoke / overcast haze", "confidence": round(min(0.88, 0.50 + dark_smoke_ratio * 0.6), 2)})
    if muddy_water_ratio > 0.30:
        labels.append({"name": "standing water / muddy surface", "confidence": round(min(0.86, 0.50 + muddy_water_ratio * 0.5), 2)})
    if foliage_ratio > 0.25:
        labels.append({"name": "trees / outdoor vegetation", "confidence": round(min(0.85, 0.50 + foliage_ratio * 0.5), 2)})

    if not labels:
        labels.append({"name": "general outdoor / street scene", "confidence": 0.55})

    # 3. Category alignment suggestion
    detected_names = " ".join(lbl["name"] for lbl in labels)
    matches_category: Optional[bool] = None
    if category:
        if any(k in category for k in ("flood", "water", "drain")):
            matches_category = "water" in detected_names
        elif any(k in category for k in ("fire", "smoke", "burn")):
            matches_category = ("flame" in detected_names) or ("smoke" in detected_names)
        elif any(k in category for k in ("tree", "landslide", "road", "debris")):
            matches_category = ("vegetation" in detected_names) or ("street" in detected_names)
        else:
            matches_category = quality == "usable"

        if matches_category:
            reasons.append(f"Visual cues are consistent with reported category '{category}'.")
        else:
            reasons.append(f"Visual cues do not strongly confirm '{category}'; official visual review recommended.")

    top_conf = max((lbl["confidence"] for lbl in labels), default=0.55)
    return _format_response(
        labels=labels,
        quality=quality,
        matches_report_category=matches_category,
        safety_flags=safety_flags,
        confidence=top_conf,
        reasons=reasons,
        model_version=model_version,
    )


def _format_response(
    labels: List[Dict[str, Any]],
    quality: str,
    matches_report_category: Optional[bool],
    safety_flags: List[str],
    confidence: float,
    reasons: List[str],
    model_version: str,
) -> Dict[str, Any]:
    return {
        "suggestion": {
            "labels": labels,
            "quality": quality,
            "matches_report_category": matches_report_category,
            "safety_flags": safety_flags,
        },
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "model_version": model_version,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }