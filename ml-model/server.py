import hmac
import os
from typing import Any, Dict, Literal, Optional
from fastapi import FastAPI, Header, HTTPException

from pydantic import BaseModel, Field

from location_validation import validate_location
from duplicate_detection import detect_duplicates
from incident_clustering import cluster_incidents
from photo_assistance import analyze_photo
from broadcast_drafting import draft_broadcast

API_SECRET = os.getenv("ALISTO_ML_SECRET", "")
MIN_SECRET_LENGTH = 32

app = FastAPI(title="A.L.I.S.T.O. Incident Assist ML Service", version="2026-01-01")




class IncidentAssistRequest(BaseModel):
    task: Literal["duplicate", "location", "cluster", "broadcast", "photo"]
    report_id: Optional[str] = None
    input: Dict[str, Any] = Field(default_factory=dict)
    model_version: str = "2026-01-01"


@app.get("/health")
def health_check() -> Dict[str, str]:
    return {"status": "ok", "model_version": "2026-01-01"}


@app.post("/functions/v1/incident-assist")
def incident_assist(
    req: IncidentAssistRequest,
    x_ml_secret: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    if len(API_SECRET) < MIN_SECRET_LENGTH or not API_SECRET.isascii() or not API_SECRET.isprintable():
        raise HTTPException(status_code=503, detail="ML service secret is not configured securely.")
    if not x_ml_secret or not x_ml_secret.isascii() or not hmac.compare_digest(x_ml_secret, API_SECRET):
        raise HTTPException(status_code=401, detail="Unauthorized ML service request.")

    handlers = {
        "location": validate_location,
        "duplicate": detect_duplicates,
        "cluster": cluster_incidents,
        "photo": analyze_photo,
        "broadcast": draft_broadcast,
    }

    handler = handlers[req.task]
    result = handler(req.input, model_version=req.model_version)
    if req.report_id:
        result["report_id"] = req.report_id
    return result


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)