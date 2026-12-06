import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MODEL_VERSION = "2026-01-01"
DEFAULT_MAX_DISTANCE_M = 250.0
DEFAULT_TIME_WINDOW_HOURS = 72.0
DEFAULT_MIN_SCORE = 0.65
HIGH_DESCRIPTION_SIMILARITY = 0.80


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


def _parse_ts(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _compose_text(report: Dict[str, Any]) -> str:
    parts = [
        str(report.get("title") or ""),
        str(report.get("description") or ""),
        str(report.get("address") or ""),
        str(report.get("purok") or ""),
    ]
    return " ".join(p.strip() for p in parts if p.strip())


def detect_duplicates(
    payload: Dict[str, Any],
    model_version: str = MODEL_VERSION,
) -> Dict[str, Any]:
    """
    Expected payload keys:
      - report: dict (id, category, latitude, longitude, created_at, title, description, address, purok)
      - candidates: list[dict] (existing reports with the same fields + status)
      - max_distance_m: Optional[float] (default 250.0)
      - time_window_hours: Optional[float] (default 72.0)
      - min_score: Optional[float] (default 0.65)
    """
    target = payload.get("report") or {}
    existing_reports = payload.get("candidates") or []
    max_dist_m = float(payload.get("max_distance_m") or DEFAULT_MAX_DISTANCE_M)
    time_window_h = float(payload.get("time_window_hours") or DEFAULT_TIME_WINDOW_HOURS)
    min_score = float(payload.get("min_score") or DEFAULT_MIN_SCORE)

    target_id = str(target.get("id") or "")
    target_cat = str(target.get("category") or "").strip().lower()
    target_ts = _parse_ts(target.get("created_at"))

    try:
        t_lat = float(target["latitude"])
        t_lon = float(target["longitude"])
    except (KeyError, TypeError, ValueError):
        return _format_response([], 0.0, ["Target report is missing valid coordinates."], model_version)

    # 1. Deterministic candidate filter (same category, non-rejected, within distance & time window)
    filtered: List[Dict[str, Any]] = []
    for cand in existing_reports:
        cand_id = str(cand.get("id") or "")
        if not cand_id or cand_id == target_id:
            continue
        status = str(cand.get("status") or "").strip().lower()
        if status in {"rejected", "duplicate"}:
            continue
        cand_cat = str(cand.get("category") or "").strip().lower()
        if target_cat and cand_cat != target_cat:
            continue

        try:
            c_lat = float(cand["latitude"])
            c_lon = float(cand["longitude"])
        except (KeyError, TypeError, ValueError):
            continue

        dist_m = haversine_meters(t_lat, t_lon, c_lat, c_lon)
        if dist_m > max_dist_m:
            continue

        cand_ts = _parse_ts(cand.get("created_at"))
        hours_apart = 0.0
        if target_ts and cand_ts:
            hours_apart = abs((target_ts - cand_ts).total_seconds()) / 3600.0
            if hours_apart > time_window_h:
                continue

        filtered.append({
            "report": cand,
            "distance_m": round(dist_m, 1),
            "hours_apart": round(hours_apart, 2),
        })

    if not filtered:
        return _format_response(
            [],
            0.85,
            ["No existing non-rejected reports matched category, distance, and time constraints."],
            model_version,
        )

    # 2. Text similarity using TF-IDF (char n-grams for multilingual English/Bisaya/Tagalog resilience)
    target_text = _compose_text(target)
    cand_texts = [_compose_text(item["report"]) for item in filtered]

    text_scores = [0.0] * len(filtered)
    description_scores = [0.0] * len(filtered)
    target_description = str(target.get("description") or "").strip()
    candidate_descriptions = [str(item["report"].get("description") or "").strip() for item in filtered]
    try:
        vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), lowercase=True)
        if target_text and any(cand_texts):
            matrix = vectorizer.fit_transform([target_text] + cand_texts)
            sims = cosine_similarity(matrix[:1], matrix[1:])[0]  # type: ignore[index]
            text_scores = [float(s) for s in sims]
        if target_description and any(candidate_descriptions):
            description_matrix = vectorizer.fit_transform([target_description] + candidate_descriptions)
            description_sims = cosine_similarity(description_matrix[:1], description_matrix[1:])[0]  # type: ignore[index]
            description_scores = [float(s) for s in description_sims]
    except ValueError:
        pass

    # 3. Combine distance, time, category, and text scores
    scored_candidates: List[Dict[str, Any]] = []
    for idx, item in enumerate(filtered):
        cand = item["report"]
        dist_m = item["distance_m"]
        hours_apart = item["hours_apart"]
        text_sim = text_scores[idx]
        description_sim = description_scores[idx]
        is_high_duplicate = description_sim >= HIGH_DESCRIPTION_SIMILARITY

        dist_score = max(0.0, 1.0 - (dist_m / max_dist_m))
        time_score = max(0.0, 1.0 - (hours_apart / time_window_h))
        purok_bonus = (
            0.05
            if target.get("purok")
            and str(target.get("purok")).strip().lower() == str(cand.get("purok") or "").strip().lower()
            else 0.0
        )

        combined = min(1.0, round(0.45 * text_sim + 0.35 * dist_score + 0.20 * time_score + purok_bonus, 4))

        if combined >= min_score or is_high_duplicate:
            cand_reasons = [
                f"Same category ({target.get('category')}).",
                f"Located {dist_m}m apart (within {int(max_dist_m)}m threshold).",
                f"Reported {hours_apart}h apart (within {int(time_window_h)}h window).",
                f"Overall text similarity score: {round(text_sim, 2)}.",
                f"Description similarity score: {round(description_sim, 2)}.",
            ]
            if is_high_duplicate:
                cand_reasons.append("High duplicate flag: report descriptions are at least 80% similar.")
            if purok_bonus > 0:
                cand_reasons.append(f"Matching purok ({target.get('purok')}).")

            scored_candidates.append({
                "candidate_id": str(cand["id"]),
                "score": combined,
                "distance_m": dist_m,
                "hours_apart": hours_apart,
                "text_similarity": round(text_sim, 4),
                "description_similarity": round(description_sim, 4),
                "duplicate_level": "high" if is_high_duplicate else "possible",
                "reasons": cand_reasons,
            })

    scored_candidates.sort(key=lambda x: (x["duplicate_level"] == "high", x["description_similarity"], x["score"]), reverse=True)
    top_candidates = scored_candidates[:5]

    top_conf = top_candidates[0]["score"] if top_candidates else 0.80
    summary_reasons = (
        [f"Found {len(top_candidates)} candidate duplicate(s) above {min_score} threshold."]
        if top_candidates
        else [f"Evaluated {len(filtered)} nearby report(s); none exceeded the {min_score} duplicate threshold."]
    )

    return _format_response(top_candidates, top_conf, summary_reasons, model_version)


def _format_response(
    candidates: List[Dict[str, Any]],
    confidence: float,
    reasons: List[str],
    model_version: str,
) -> Dict[str, Any]:
    return {
        "suggestion": {
            "candidates": candidates,
        },
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "model_version": model_version,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }