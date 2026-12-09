from datetime import datetime
import json
from pathlib import Path
import re
from typing import List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CHAMPIONS_DIR = BASE_DIR / "champions"

STATIC_DIR.mkdir(exist_ok=True)
CHAMPIONS_DIR.mkdir(exist_ok=True)

app = FastAPI(title="Evo Arena — Team Tech Titans")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class ChampionPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    generation: int = Field(..., ge=1)
    fitness: float
    laps: int = 0
    topology: List[int] = [9, 10, 6, 2]
    weights: List[float]


def sanitize_filename(raw_name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", raw_name.strip()).strip("_")
    return cleaned or f"champion_{datetime.now().strftime('%H%M%S')}"


@app.get("/")
def root():
    return RedirectResponse(url="/static/index.html")


@app.get("/champions")
def list_champions():
    items = []
    for path in sorted(CHAMPIONS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            items.append({
                "filename": path.stem,
                "name": data.get("name", path.stem),
                "generation": data.get("generation", 1),
                "fitness": round(float(data.get("fitness", 0.0)), 1),
                "laps": data.get("laps", 0),
                "saved_at": data.get("saved_at", ""),
            })
        except (json.JSONDecodeError, OSError):
            continue
    return {"champions": items}


@app.post("/save-champion")
def save_champion(payload: ChampionPayload):
    safe_name = sanitize_filename(payload.name)
    out_path = CHAMPIONS_DIR / f"{safe_name}.json"

    record = payload.model_dump()
    record["saved_at"] = datetime.now().isoformat(timespec="seconds")

    out_path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    return {
        "status": "saved",
        "filename": safe_name,
        "parameters": len(payload.weights),
    }


@app.get("/load-champion")
def load_champion(name: Optional[str] = None):
    if name:
        safe_name = sanitize_filename(name)
        target = CHAMPIONS_DIR / f"{safe_name}.json"
        if not target.exists():
            raise HTTPException(status_code=404, detail=f"Champion '{safe_name}' not found.")
    else:
        files = sorted(CHAMPIONS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        if not files:
            raise HTTPException(status_code=404, detail="No saved champions found yet.")
        target = files[0]

    try:
        return json.loads(target.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        raise HTTPException(status_code=500, detail=f"Failed to read champion file: {exc}")