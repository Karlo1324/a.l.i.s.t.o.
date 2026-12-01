from datetime import datetime, timezone
from typing import Any, Dict, List

MODEL_VERSION = "2026-01-01"


def draft_broadcast(
    payload: Dict[str, Any],
    model_version: str = MODEL_VERSION,
) -> Dict[str, Any]:
    """
    Expected payload keys:
      - category: str
      - verified_status: str (e.g., "verified", "ongoing", "monitoring")
      - barangay: str
      - affected_area: Optional[str] (e.g., purok, street, landmark)
      - official_notes: Optional[str]
      - audience: Optional[str] (e.g., "All residents of Barangay Binaton")
      - expires_at: Optional[str] (ISO timestamp)
      - recommended_action: Optional[str]
    """
    category = (payload.get("category") or "").strip()
    verified_status = (payload.get("verified_status") or "").strip()
    barangay = (payload.get("barangay") or "").strip()
    affected_area = (payload.get("affected_area") or "").strip()
    official_notes = (payload.get("official_notes") or "").strip()
    audience = (payload.get("audience") or "").strip()
    expires_at = (payload.get("expires_at") or "").strip()
    recommended_action = (payload.get("recommended_action") or "").strip()

    facts_used: List[str] = []
    uncertainties: List[str] = []

    if category:
        facts_used.append(f"Incident category: {category}")
    else:
        uncertainties.append("Incident category was not specified.")

    if verified_status:
        facts_used.append(f"Official verification status: {verified_status}")
    else:
        uncertainties.append("Official verification status is unconfirmed.")

    location_label = ""
    if affected_area and barangay:
        location_label = f"{affected_area}, Barangay {barangay}"
        facts_used.append(f"Affected location: {location_label}")
    elif barangay:
        location_label = f"Barangay {barangay}"
        facts_used.append(f"Affected barangay: {barangay}")
        uncertainties.append("Specific street or purok within the barangay was not specified.")
    elif affected_area:
        location_label = affected_area
        facts_used.append(f"Affected area: {affected_area}")
        uncertainties.append("Barangay assignment was not specified.")
    else:
        location_label = "the reported area"
        uncertainties.append("Affected barangay and specific street/purok are unknown.")

    if official_notes:
        facts_used.append(f"Official notes: {official_notes}")
    else:
        uncertainties.append("No detailed official field notes were provided.")

    if audience:
        facts_used.append(f"Intended audience: {audience}")
    else:
        uncertainties.append("Target resident audience was not specified; official must confirm before publishing.")

    if expires_at:
        facts_used.append(f"Advisory expiry: {expires_at}")
    else:
        uncertainties.append("Expiry timestamp is not set; official must confirm before publishing.")

    if recommended_action:
        facts_used.append(f"Official recommended action: {recommended_action}")
        action_text = recommended_action
    else:
        uncertainties.append("No specific protective or evacuation instruction provided by officials.")
        action_text = "Please monitor official barangay channels for verified updates and exercise caution near the affected area."

    # Build factual, grounded title and body without inventing numbers or directives
    subject = category.capitalize() if category else "Incident"
    title = f"{subject} Advisory — {location_label}"

    body_lines = [
        f"An incident classified as {category or 'unclassified'} ({verified_status or 'under official review'}) has been logged in {location_label}."
    ]
    if audience:
        body_lines.append(f"Audience: {audience}.")
    if official_notes:
        body_lines.append(f"Verified details: {official_notes}")
    body_lines.append(f"Guidance: {action_text}")

    body = " ".join(body_lines)

    confidence = 0.90 if (category and barangay and verified_status) else 0.65
    reasons = [
        f"Draft generated strictly from {len(facts_used)} verified input fact(s).",
        f"Flagged {len(uncertainties)} missing detail(s) for mandatory official review before publishing.",
    ]

    return {
        "suggestion": {
            "title": title,
            "body": body,
            "recommended_action": action_text,
            "expires_at": expires_at or None,
            "facts_used": facts_used,
            "uncertainties": uncertainties,
        },
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "model_version": model_version,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }