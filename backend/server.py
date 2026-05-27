from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import json
import logging
import uuid
import asyncio
import tempfile
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Any, Dict

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, UploadFile, File
from fastapi.responses import FileResponse, JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.llm.openai.text_to_speech import OpenAITextToSpeech
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText
from emergentintegrations.llm.openai.image_generation import OpenAIImageGeneration
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout, CheckoutSessionRequest, CheckoutSessionResponse, CheckoutStatusResponse,
)

import emails_svc
import pdf_svc

# -------- Setup --------
mongo_url = os.environ["MONGO_URL"]
mongo_client = AsyncIOMotorClient(mongo_url)
db = mongo_client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "sk_test_emergent")
SUPPORT_EMAIL = os.environ.get("SUPPORT_EMAIL", "gomixings@gmail.com")
APP_VERSION = os.environ.get("APP_VERSION", "1.0.0")

# Cookie security settings
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "true").lower() == "true"
COOKIE_SAMESITE = os.environ.get("COOKIE_SAMESITE", "lax").lower()
COOKIE_MAX_AGE = 7 * 24 * 3600

# CSRF
CSRF_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
# Paths that legitimately can't carry our CSRF token (external callers / setup)
CSRF_EXEMPT_PATHS = {
    "/api/webhook/stripe",   # Stripe signs its own webhook
    "/api/auth/login",       # user has no cookie yet
    "/api/auth/register",    # user has no cookie yet
}

MEDIA_ROOT = ROOT_DIR / "media"
(MEDIA_ROOT / "images").mkdir(parents=True, exist_ok=True)
(MEDIA_ROOT / "audio").mkdir(parents=True, exist_ok=True)

app = FastAPI(title="LearnArchitect API")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


# -------- Plan config --------
MOCK_PLANS = {"standard", "premium"}  # Plans with access to Interview/Exam mocks

PLANS = {
    "free":     {"id": "free",     "label": "Free",     "credits": 1,  "price": 0.0,  "stripe_amount": None, "mocks": False},
    "basic":    {"id": "basic",    "label": "Basic",    "credits": 6,  "price": 5.0,  "stripe_amount": 5.0,  "mocks": False},
    "standard": {"id": "standard", "label": "Standard", "credits": 20, "price": 15.0, "stripe_amount": 15.0, "mocks": True},
    "premium":  {"id": "premium",  "label": "Premium",  "credits": 999,"price": None, "stripe_amount": None, "mocks": True},
}


# -------- Helpers --------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode("utf-8"), h.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email, "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "access"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access_token: str) -> str:
    """Set httpOnly access_token + JS-readable csrf_token cookies. Returns the csrf token."""
    import secrets as _secrets
    csrf = _secrets.token_urlsafe(32)
    response.set_cookie(
        "access_token", access_token,
        httponly=True, secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE,
        max_age=COOKIE_MAX_AGE, path="/",
    )
    response.set_cookie(
        "csrf_token", csrf,
        httponly=False,  # MUST be readable by JS for double-submit pattern
        secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE,
        max_age=COOKIE_MAX_AGE, path="/",
    )
    return csrf


def clear_auth_cookies(response: Response):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("csrf_token", path="/")


class CSRFMiddleware(BaseHTTPMiddleware):
    """Double-submit cookie CSRF protection.

    For state-changing requests that authenticate via cookie, require an
    X-CSRF-Token header that matches the csrf_token cookie value.

    Requests using Bearer auth (no cookie) are exempt — they are API
    callers, not browsers, and aren't vulnerable to CSRF.
    """

    async def dispatch(self, request: Request, call_next):
        if request.method in CSRF_SAFE_METHODS:
            return await call_next(request)
        if request.url.path in CSRF_EXEMPT_PATHS:
            return await call_next(request)

        # Only enforce when the caller is authenticating via the cookie.
        access_cookie = request.cookies.get("access_token")
        if not access_cookie:
            return await call_next(request)

        header = request.headers.get("X-CSRF-Token") or request.headers.get("x-csrf-token")
        cookie = request.cookies.get("csrf_token")
        if not header or not cookie or header != cookie:
            return JSONResponse(
                status_code=403,
                content={"detail": "CSRF token missing or invalid. Refresh the page and try again."},
            )
        return await call_next(request)


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def model_for(name: str):
    return {
        "gpt-5.2":            ("openai",    "gpt-5.2"),
        "claude-sonnet-4.5":  ("anthropic", "claude-sonnet-4-5-20250929"),
        "gemini-3-pro":       ("gemini",    "gemini-3.1-pro-preview"),
    }.get(name, ("openai", "gpt-5.2"))


def extract_json(text: str) -> Any:
    t = text.strip()
    if t.startswith("```"):
        nl = t.find("\n")
        if nl != -1:
            t = t[nl + 1:]
        if t.endswith("```"):
            t = t[:-3]
        t = t.strip()
    s, e = t.find("{"), t.rfind("}")
    if s != -1 and e != -1:
        t = t[s:e + 1]
    return json.loads(t)


def public_user(u: dict) -> dict:
    return {
        "id": u["id"], "email": u["email"], "name": u["name"], "role": u.get("role", "user"),
        "plan": u.get("plan", "free"), "path_credits": u.get("path_credits", 1),
        "voice_pref": u.get("voice_pref", "alloy"),
    }


# -------- Models --------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1, max_length=100)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GeneratePathIn(BaseModel):
    topic: str = Field(min_length=2, max_length=120)
    level: str
    model: str = "gpt-5.2"
    focus: str = "both"
    include_projects: bool = True


class GenerateQuizIn(BaseModel):
    path_id: str
    level: str
    model: str = "gpt-5.2"


class ToggleLessonIn(BaseModel):
    path_id: str
    lesson_key: str
    completed: bool


class SubmitQuizIn(BaseModel):
    path_id: str
    answers: List[int]


class ProjectSolutionIn(BaseModel):
    path_id: str
    project_index: int
    model: str = "gpt-5.2"


class CheckoutIn(BaseModel):
    plan: str  # basic | standard
    origin: str


class ChatIn(BaseModel):
    message: str
    session_id: Optional[str] = None
    path_id: Optional[str] = None


class PremiumContactIn(BaseModel):
    message: str = Field(min_length=5, max_length=2000)


class UpdateProfileIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    voice_pref: Optional[str] = None


class VideoGenIn(BaseModel):
    voice: Optional[str] = "alloy"


class MockQuestionsIn(BaseModel):
    type: str  # "interview" | "exam"
    model: str = "gpt-5.2"


class TrackMockIn(BaseModel):
    type: str
    question_index: int
    revealed: Optional[bool] = None
    practiced: Optional[bool] = None
    time_seconds: Optional[int] = None


class EmailMockPdfIn(BaseModel):
    type: str


# ==========================================================
# AUTH ROUTES
# ==========================================================
@api_router.post("/auth/register")
async def register(payload: RegisterIn, request: Request, response: Response):
    email = payload.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id, "email": email, "name": payload.name,
        "password_hash": hash_password(payload.password),
        "role": "user", "plan": "free", "path_credits": PLANS["free"]["credits"],
        "voice_pref": "alloy",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    token = create_access_token(user_id, email)
    set_auth_cookies(response, token)
    # Welcome email (fire and forget)
    origin = str(request.headers.get("origin") or request.headers.get("referer") or "").rstrip("/").split("/api")[0]
    if not origin:
        origin = f"{request.url.scheme}://{request.url.netloc}"
    asyncio.create_task(emails_svc.send_welcome(email, payload.name, origin))
    return {**public_user(doc), "token": token}


@api_router.post("/auth/login")
async def login(payload: LoginIn, response: Response):
    email = payload.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user["id"], email)
    set_auth_cookies(response, token)
    return {**public_user(user), "token": token}


@api_router.post("/auth/logout")
async def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return public_user(user)


@api_router.patch("/profile")
async def update_profile(payload: UpdateProfileIn, user: dict = Depends(get_current_user)):
    updates: Dict[str, Any] = {}
    if payload.name:
        updates["name"] = payload.name
    if payload.voice_pref and payload.voice_pref in OpenAITextToSpeech.VOICES:
        updates["voice_pref"] = payload.voice_pref
    if updates:
        await db.users.update_one({"id": user["id"]}, {"$set": updates})
    refreshed = await db.users.find_one({"id": user["id"]})
    return public_user(refreshed)


@api_router.get("/profile/stats")
async def profile_stats(user: dict = Depends(get_current_user)):
    """Aggregate stats across all paths — including mock practice this week."""
    week_ago_iso = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()

    cursor = db.learning_paths.find(
        {"user_id": user["id"]},
        {"_id": 0, "content": 1, "completed_lessons": 1, "quiz_score": 1, "mock_progress": 1, "created_at": 1},
    )

    paths_count = 0
    total_lessons = 0
    lessons_done = 0
    quiz_scores: List[int] = []

    mocks_revealed_total = 0
    mocks_practiced_total = 0
    mocks_revealed_week = 0
    mocks_practiced_week = 0
    total_practice_seconds = 0

    async for p in cursor:
        paths_count += 1
        modules = (p.get("content") or {}).get("modules") or []
        total_lessons += sum(len(m.get("lessons", []) or []) for m in modules)
        lessons_done += len(p.get("completed_lessons") or [])
        if p.get("quiz_score") is not None:
            quiz_scores.append(int(p["quiz_score"]))

        mp = p.get("mock_progress") or {}
        for qtype in ("interview", "exam"):
            for entry in (mp.get(qtype) or {}).values():
                if entry.get("revealed"):
                    mocks_revealed_total += 1
                if entry.get("practiced"):
                    mocks_practiced_total += 1
                total_practice_seconds += int(entry.get("time_seconds") or 0)
                ts = entry.get("last_updated_at")
                if ts and ts >= week_ago_iso:
                    if entry.get("revealed"):
                        mocks_revealed_week += 1
                    if entry.get("practiced"):
                        mocks_practiced_week += 1

    return {
        "paths_count": paths_count,
        "total_lessons": total_lessons,
        "lessons_done": lessons_done,
        "avg_quiz_score": round(sum(quiz_scores) / len(quiz_scores)) if quiz_scores else 0,
        "mocks_revealed_total": mocks_revealed_total,
        "mocks_practiced_total": mocks_practiced_total,
        "mocks_revealed_week": mocks_revealed_week,
        "mocks_practiced_week": mocks_practiced_week,
        "total_practice_seconds": total_practice_seconds,
    }


# ==========================================================
# LEARNING PATH ROUTES
# ==========================================================
SYS_PATH = """You are an expert AI Learning Architect.
Given a TOPIC and LEVEL, produce a comprehensive learning path as STRICT JSON only.
Be practical, friendly, beginner-respectful. Use plain text (no markdown) inside fields.

REQUIRED JSON SHAPE (return ONLY this JSON, no commentary):
{
  "topic": "string",
  "level": "Beginner|Intermediate|Advanced",
  "overview": {"what":"...", "why":"...", "applications":["...","...","..."]},
  "modules": [
     {"key":"module-1","title":"...","summary":"...","key_terms":["..."],
      "lessons":[{"key":"m1-l1","title":"...","explanation":"3-5 sentences","example":"concrete example"}],
      "exercise":"hands-on exercise"}
  ],
  "projects": [
    {"title":"...","description":"...","features":["..."],"tools":["..."],"steps":["..."]}
  ],
  "resources": {
    "cheatsheet":["..."],"tools":["..."],"libraries":["..."],
    "best_practices":["..."],"mistakes_to_avoid":["..."]
  },
  "roadmap": [
    {"stage":"Beginner","goals":["..."]},
    {"stage":"Intermediate","goals":["..."]},
    {"stage":"Advanced","goals":["..."]},
    {"stage":"Mastery","goals":["..."]}
  ]
}

Guidance: 4-6 modules each with 3-5 lessons, 3-5 projects, progressive lessons. Output ONLY JSON.
"""


@api_router.post("/paths/generate")
async def generate_path(payload: GeneratePathIn, user: dict = Depends(get_current_user)):
    # Enforce credit
    credits = int(user.get("path_credits", 0))
    if credits <= 0:
        raise HTTPException(status_code=402, detail="No path credits remaining. Upgrade your plan to continue.")

    provider, model_id = model_for(payload.model)
    chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"path-{uuid.uuid4()}", system_message=SYS_PATH).with_model(provider, model_id)
    prompt = (f"TOPIC: {payload.topic}\nLEVEL: {payload.level}\nFOCUS: {payload.focus}\n"
              f"INCLUDE_PROJECTS: {payload.include_projects}\nReturn the JSON now.")
    try:
        raw = await chat.send_message(UserMessage(text=prompt))
        data = extract_json(raw)
    except Exception as e:
        logger.exception("Path generation failed")
        raise HTTPException(status_code=502, detail=f"Generation failed: {e}")

    path_id = str(uuid.uuid4())
    doc = {
        "id": path_id, "user_id": user["id"], "topic": payload.topic, "level": payload.level,
        "focus": payload.focus, "model": payload.model, "content": data,
        "completed_lessons": [], "quiz_score": None,
        "project_solutions": {},  # { project_index_str: solution_dict }
        "video_slides": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "last_activity_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.learning_paths.insert_one(doc)
    # Decrement credit
    await db.users.update_one({"id": user["id"]}, {"$inc": {"path_credits": -1}})
    doc.pop("_id", None)
    return doc


@api_router.get("/paths")
async def list_paths(user: dict = Depends(get_current_user)):
    cursor = db.learning_paths.find({"user_id": user["id"]}, {"_id": 0, "content": 1, "id": 1, "topic": 1, "level": 1, "model": 1, "created_at": 1, "completed_lessons": 1, "quiz_score": 1}).sort("created_at", -1)
    items = await cursor.to_list(200)
    out = []
    for p in items:
        modules = (p.get("content") or {}).get("modules") or []
        total = sum(len(m.get("lessons", []) or []) for m in modules)
        done = len(p.get("completed_lessons") or [])
        out.append({
            "id": p["id"], "topic": p["topic"], "level": p["level"], "model": p.get("model"),
            "created_at": p.get("created_at"), "total_lessons": total, "completed_lessons": done,
            "quiz_score": p.get("quiz_score"),
        })
    return out


@api_router.get("/paths/{path_id}")
async def get_path(path_id: str, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")
    return p


@api_router.delete("/paths/{path_id}")
async def delete_path(path_id: str, user: dict = Depends(get_current_user)):
    res = await db.learning_paths.delete_one({"id": path_id, "user_id": user["id"]})
    await db.quizzes.delete_many({"path_id": path_id, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Path not found")
    return {"ok": True}


@api_router.post("/paths/lesson/toggle")
async def toggle_lesson(payload: ToggleLessonIn, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": payload.path_id, "user_id": user["id"]})
    if not p:
        raise HTTPException(404, "Path not found")
    completed = set(p.get("completed_lessons") or [])
    if payload.completed:
        completed.add(payload.lesson_key)
    else:
        completed.discard(payload.lesson_key)
    await db.learning_paths.update_one(
        {"id": payload.path_id, "user_id": user["id"]},
        {"$set": {"completed_lessons": list(completed), "last_activity_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {"ok": True, "completed_lessons": list(completed)}


# ==========================================================
# QUIZ ROUTES
# ==========================================================
SYS_QUIZ = """You are a quiz creator.
Generate a 6-question multiple-choice quiz for the given TOPIC and LEVEL.
Return STRICT JSON only:
{"questions":[{"q":"...","options":["A","B","C","D"],"correct":0,"explanation":"..."}]}
Rules: 6 questions exactly, "correct" is 0-indexed, 4 options per question. Output ONLY JSON.
"""


@api_router.post("/quiz/generate")
async def generate_quiz(payload: GenerateQuizIn, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    existing = await db.quizzes.find_one({"path_id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if existing:
        return {"id": existing["id"], "path_id": existing["path_id"],
                "questions": [{"q": q["q"], "options": q["options"]} for q in existing["questions"]],
                "last_score": existing.get("last_score")}

    provider, model_id = model_for(payload.model)
    chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"quiz-{uuid.uuid4()}", system_message=SYS_QUIZ).with_model(provider, model_id)
    try:
        raw = await chat.send_message(UserMessage(text=f"TOPIC: {p['topic']}\nLEVEL: {payload.level}\nGenerate the JSON now."))
        data = extract_json(raw)
    except Exception as e:
        logger.exception("Quiz generation failed")
        raise HTTPException(status_code=502, detail=f"Generation failed: {e}")

    quiz_id = str(uuid.uuid4())
    doc = {"id": quiz_id, "path_id": payload.path_id, "user_id": user["id"],
           "questions": data.get("questions", []), "last_score": None,
           "created_at": datetime.now(timezone.utc).isoformat()}
    await db.quizzes.insert_one(doc)
    return {"id": quiz_id, "path_id": payload.path_id,
            "questions": [{"q": q["q"], "options": q["options"]} for q in doc["questions"]], "last_score": None}


@api_router.post("/quiz/submit")
async def submit_quiz(payload: SubmitQuizIn, user: dict = Depends(get_current_user)):
    quiz = await db.quizzes.find_one({"path_id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if not quiz:
        raise HTTPException(404, "Quiz not found")
    questions = quiz["questions"]
    if len(payload.answers) != len(questions):
        raise HTTPException(400, "Answer count mismatch")

    results = []
    correct_count = 0
    for i, q in enumerate(questions):
        ok = int(payload.answers[i]) == int(q["correct"])
        if ok:
            correct_count += 1
        results.append({"q": q["q"], "options": q["options"], "user_answer": payload.answers[i],
                        "correct": q["correct"], "is_correct": ok, "explanation": q.get("explanation", "")})
    score = round((correct_count / len(questions)) * 100)
    await db.quizzes.update_one({"id": quiz["id"]},
        {"$set": {"last_score": score, "last_submitted_at": datetime.now(timezone.utc).isoformat()}})
    await db.learning_paths.update_one({"id": payload.path_id, "user_id": user["id"]},
        {"$set": {"quiz_score": score, "last_activity_at": datetime.now(timezone.utc).isoformat()}})
    return {"score": score, "correct": correct_count, "total": len(questions), "results": results}


# ==========================================================
# PROJECT SOLUTION ROUTES
# ==========================================================
SYS_SOLUTION = """You are an expert tutor creating a complete, step-by-step SOLUTION for a learning project.
Return STRICT JSON only:
{
  "overview": "1-2 sentence solution summary",
  "prerequisites": ["..."],
  "setup": ["..."],
  "steps": [
     {"title":"Step title","explanation":"detailed clear explanation 2-4 sentences","code":"OPTIONAL code snippet or empty string","tip":"OPTIONAL practical tip or empty string"}
  ],
  "verification": ["How to confirm the project works"],
  "extensions": ["Optional enhancements to take it further"]
}
Output ONLY JSON. Be precise, complete, and beginner-friendly. 6-12 steps with real code where applicable.
"""


@api_router.post("/projects/solution")
async def generate_project_solution(payload: ProjectSolutionIn, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")
    projects = (p.get("content") or {}).get("projects") or []
    if payload.project_index < 0 or payload.project_index >= len(projects):
        raise HTTPException(400, "Invalid project index")

    cache = p.get("project_solutions") or {}
    key = str(payload.project_index)
    if key in cache:
        return cache[key]

    proj = projects[payload.project_index]
    provider, model_id = model_for(payload.model)
    chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"sol-{uuid.uuid4()}", system_message=SYS_SOLUTION).with_model(provider, model_id)
    prompt = (f"PROJECT TITLE: {proj.get('title')}\n"
              f"DESCRIPTION: {proj.get('description')}\n"
              f"FEATURES: {', '.join(proj.get('features', []))}\n"
              f"TOOLS: {', '.join(proj.get('tools', []))}\n"
              f"TOPIC CONTEXT: {p['topic']} ({p['level']})\n"
              "Write the complete solution JSON now.")
    try:
        raw = await chat.send_message(UserMessage(text=prompt))
        sol = extract_json(raw)
    except Exception as e:
        logger.exception("Solution generation failed")
        raise HTTPException(502, f"Generation failed: {e}")

    await db.learning_paths.update_one(
        {"id": payload.path_id, "user_id": user["id"]},
        {"$set": {f"project_solutions.{key}": sol}},
    )
    return sol


# ==========================================================
# MOCK INTERVIEW / EXAM QUESTIONS — unlocked at 80% completion
# ==========================================================
SYS_INTERVIEW = """You are an expert technical interviewer.
Generate 10 realistic INTERVIEW questions for the given TOPIC and LEVEL.
Mix question types: ~60% technical/conceptual, ~25% practical/scenario, ~15% behavioral situated in the topic context.
Return STRICT JSON only:
{
  "questions": [
    {
      "q": "interview question text",
      "category": "Technical|Scenario|Behavioral",
      "difficulty": "Easy|Medium|Hard",
      "answer": "a complete, structured model answer (3-6 sentences). Include real-world reasoning.",
      "tips": "1 sentence interview tip — what the interviewer is really looking for"
    }
  ]
}
Output ONLY JSON, exactly 10 questions, progressively harder.
"""

SYS_EXAM = """You are a university exam-setter.
Generate 10 EXAM questions for the given TOPIC and LEVEL.
Mix: ~30% short-answer, ~40% explain/define, ~20% problem-solving, ~10% compare/contrast.
Return STRICT JSON only:
{
  "questions": [
    {
      "q": "exam question text",
      "marks": 5,
      "difficulty": "Easy|Medium|Hard",
      "answer": "a complete model answer (4-8 sentences), structured like a marker's expected response. Include key terms.",
      "rubric": "1 sentence describing what earns full marks"
    }
  ]
}
Output ONLY JSON, exactly 10 questions, varied difficulty.
"""


def _completion_pct(p: dict) -> float:
    modules = (p.get("content") or {}).get("modules") or []
    total = sum(len(m.get("lessons", []) or []) for m in modules)
    if total == 0:
        return 0.0
    done = len(p.get("completed_lessons") or [])
    return done / total


def _require_mock_access(user: dict):
    plan = user.get("plan", "free")
    if plan not in MOCK_PLANS:
        raise HTTPException(
            status_code=402,
            detail="Interview & Exam mocks are a Standard plan feature. Upgrade to unlock.",
        )


@api_router.get("/paths/{path_id}/mock-questions")
async def get_mock_questions(path_id: str, type: str, user: dict = Depends(get_current_user)):
    if type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")
    pct = _completion_pct(p)
    has_access = user.get("plan", "free") in MOCK_PLANS
    key = "interview_questions" if type == "interview" else "exam_questions"
    return {
        "plan_access": has_access,
        "user_plan": user.get("plan", "free"),
        "unlocked": has_access and pct >= 0.8,
        "completion_pct": round(pct * 100),
        "type": type,
        "questions": p.get(key) if (has_access and pct >= 0.8) else None,
    }


@api_router.post("/paths/{path_id}/mock-questions/generate")
async def generate_mock_questions(path_id: str, payload: MockQuestionsIn, user: dict = Depends(get_current_user)):
    if payload.type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    _require_mock_access(user)

    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    pct = _completion_pct(p)
    if pct < 0.8:
        raise HTTPException(
            status_code=403,
            detail=f"Locked. Complete at least 80% of the path to unlock {payload.type} questions. Currently at {round(pct*100)}%.",
        )

    key = "interview_questions" if payload.type == "interview" else "exam_questions"
    cached = p.get(key)
    if cached:
        return {"unlocked": True, "completion_pct": round(pct * 100), "type": payload.type, "questions": cached}

    sys_msg = SYS_INTERVIEW if payload.type == "interview" else SYS_EXAM
    provider, model_id = model_for(payload.model)
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"{payload.type}-{uuid.uuid4()}",
        system_message=sys_msg,
    ).with_model(provider, model_id)
    prompt = f"TOPIC: {p['topic']}\nLEVEL: {p['level']}\nGenerate the JSON now."
    try:
        raw = await chat.send_message(UserMessage(text=prompt))
        data = extract_json(raw)
    except Exception as e:
        logger.exception("%s questions generation failed", payload.type)
        raise HTTPException(502, f"Generation failed: {e}")

    questions = data.get("questions", [])
    await db.learning_paths.update_one(
        {"id": path_id, "user_id": user["id"]},
        {"$set": {key: questions, f"{key}_generated_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {"unlocked": True, "completion_pct": round(pct * 100), "type": payload.type, "questions": questions}


@api_router.get("/paths/{path_id}/mock-questions/progress")
async def get_mock_progress(path_id: str, type: str, user: dict = Depends(get_current_user)):
    if type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    _require_mock_access(user)
    p = await db.learning_paths.find_one(
        {"id": path_id, "user_id": user["id"]},
        {"_id": 0, "id": 1, "mock_progress": 1},
    )
    if p is None:
        raise HTTPException(404, "Path not found")
    progress = (p.get("mock_progress") or {}).get(type) or {}
    # Aggregate stats
    revealed_count = sum(1 for v in progress.values() if v.get("revealed"))
    practiced_count = sum(1 for v in progress.values() if v.get("practiced"))
    total_time = sum(int(v.get("time_seconds") or 0) for v in progress.values())
    return {
        "type": type,
        "per_question": progress,
        "stats": {
            "revealed": revealed_count,
            "practiced": practiced_count,
            "total_time_seconds": total_time,
        },
    }


@api_router.post("/paths/{path_id}/mock-questions/track")
async def track_mock(path_id: str, payload: TrackMockIn, user: dict = Depends(get_current_user)):
    if payload.type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    _require_mock_access(user)

    p = await db.learning_paths.find_one(
        {"id": path_id, "user_id": user["id"]},
        {"_id": 0, "id": 1, "mock_progress": 1},
    )
    if p is None:
        raise HTTPException(404, "Path not found")

    current = (p.get("mock_progress") or {}).get(payload.type) or {}
    key = str(payload.question_index)
    entry = dict(current.get(key) or {})

    if payload.revealed is not None:
        entry["revealed"] = bool(payload.revealed)
    if payload.practiced is not None:
        entry["practiced"] = bool(payload.practiced)
    if payload.time_seconds is not None:
        # accumulate time spent
        entry["time_seconds"] = int(entry.get("time_seconds") or 0) + max(0, int(payload.time_seconds))
    entry["last_updated_at"] = datetime.now(timezone.utc).isoformat()

    await db.learning_paths.update_one(
        {"id": path_id, "user_id": user["id"]},
        {"$set": {f"mock_progress.{payload.type}.{key}": entry}},
    )
    return {"ok": True, "entry": entry}


@api_router.post("/paths/{path_id}/mock-questions/email-pdf")
async def email_mock_pdf(path_id: str, payload: EmailMockPdfIn, user: dict = Depends(get_current_user)):
    if payload.type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    _require_mock_access(user)
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    key = "interview_questions" if payload.type == "interview" else "exam_questions"
    questions = p.get(key)
    if not questions:
        raise HTTPException(400, "Generate the questions first")

    pct = _completion_pct(p)
    if pct < 0.8:
        raise HTTPException(403, f"Locked. Complete at least 80% of the path. Currently {round(pct*100)}%.")

    try:
        pdf_bytes = pdf_svc.render_questions_pdf(p["topic"], p["level"], payload.type, questions)
    except Exception as e:
        logger.exception("PDF render failed")
        raise HTTPException(500, f"PDF generation failed: {e}")

    # Send email (best-effort) — note: in sandbox Resend, only verified addresses receive
    result = await emails_svc.send_mock_pdf(user["email"], user["name"], p["topic"], payload.type, pdf_bytes)

    return {
        "ok": True,
        "sent": bool(result),
        "to": user["email"],
        "size_bytes": len(pdf_bytes),
    }


@api_router.get("/paths/{path_id}/mock-questions/download")
async def download_mock_pdf(path_id: str, type: str, user: dict = Depends(get_current_user)):
    """Direct PDF download (no email) — same gating as the email endpoint."""
    if type not in ("interview", "exam"):
        raise HTTPException(400, "type must be 'interview' or 'exam'")
    _require_mock_access(user)
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    key = "interview_questions" if type == "interview" else "exam_questions"
    questions = p.get(key)
    if not questions:
        raise HTTPException(400, "Generate the questions first")

    pct = _completion_pct(p)
    if pct < 0.8:
        raise HTTPException(403, f"Locked. Currently {round(pct*100)}%.")

    pdf_bytes = pdf_svc.render_questions_pdf(p["topic"], p["level"], type, questions)
    safe_topic = "".join(c if c.isalnum() else "_" for c in p["topic"])[:40]
    fname = f"{safe_topic}_{type}_mock.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@api_router.get("/paths/{path_id}/export/pdf")
async def export_full_path_pdf(path_id: str, user: dict = Depends(get_current_user)):
    """Export full path (overview + lessons + projects + solutions + mocks if available)."""
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    # If user is not on Standard+, strip mocks before rendering
    if user.get("plan", "free") not in MOCK_PLANS:
        p = {**p, "interview_questions": None, "exam_questions": None}

    try:
        pdf_bytes = pdf_svc.render_full_path_pdf(p)
    except Exception as e:
        logger.exception("Full path PDF render failed")
        raise HTTPException(500, f"PDF generation failed: {e}")

    safe_topic = "".join(c if c.isalnum() else "_" for c in p["topic"])[:40]
    fname = f"{safe_topic}_full_path.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# ==========================================================
# VIDEO / SLIDE GENERATION ROUTES
# ==========================================================
@api_router.post("/paths/{path_id}/video/generate")
async def generate_video(path_id: str, payload: VideoGenIn, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    if p.get("video_slides"):
        return {"slides": p["video_slides"]}

    voice = payload.voice if payload.voice in OpenAITextToSpeech.VOICES else "alloy"
    modules = (p.get("content") or {}).get("modules") or []
    topic = p["topic"]

    img_gen = OpenAIImageGeneration(api_key=EMERGENT_LLM_KEY)
    tts = OpenAITextToSpeech(api_key=EMERGENT_LLM_KEY)

    slides = []
    for mi, m in enumerate(modules[:6]):  # cap at 6 to keep generation fast & cheap
        title = m.get("title", f"Module {mi+1}")
        summary = m.get("summary", "")
        # Narration text
        lessons_text = "  ".join([f"{ls.get('title','')}: {ls.get('explanation','')}" for ls in (m.get("lessons") or [])[:3]])
        narration = f"Module {mi+1}: {title}. {summary} {lessons_text}"[:3800]

        # Image prompt
        img_prompt = (
            f"Educational slide illustration for the topic '{topic}'. Module: '{title}'. "
            f"Style: soft pastel colors (butter yellow, mint, lavender, peach), neo-brutalist composition with thick black outlines, friendly geometric shapes. "
            f"Theme: {summary}. No text labels, illustration only."
        )
        # Generate image
        try:
            imgs = await img_gen.generate_images(prompt=img_prompt, model="gpt-image-1", number_of_images=1, quality="low")
            img_bytes = imgs[0] if imgs else None
        except Exception as e:
            logger.warning("Image gen failed for slide %s: %s", mi, e)
            img_bytes = None

        img_filename = None
        if img_bytes:
            img_filename = f"{uuid.uuid4()}.png"
            with open(MEDIA_ROOT / "images" / img_filename, "wb") as f:
                f.write(img_bytes)

        # Generate narration audio
        audio_filename = None
        try:
            audio_bytes = await tts.generate_speech(text=narration, model="tts-1", voice=voice, response_format="mp3")
            audio_filename = f"{uuid.uuid4()}.mp3"
            with open(MEDIA_ROOT / "audio" / audio_filename, "wb") as f:
                f.write(audio_bytes)
        except Exception as e:
            logger.warning("TTS failed for slide %s: %s", mi, e)

        slides.append({
            "index": mi,
            "title": title,
            "summary": summary,
            "narration": narration,
            "image_url": f"/api/media/images/{img_filename}" if img_filename else None,
            "audio_url": f"/api/media/audio/{audio_filename}" if audio_filename else None,
        })

    await db.learning_paths.update_one(
        {"id": path_id, "user_id": user["id"]},
        {"$set": {"video_slides": slides, "video_voice": voice}},
    )
    return {"slides": slides}


@api_router.get("/paths/{path_id}/video")
async def get_video(path_id: str, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": path_id, "user_id": user["id"]}, {"_id": 0, "video_slides": 1})
    if not p:
        raise HTTPException(404, "Path not found")
    return {"slides": p.get("video_slides") or []}


# Serve media files (images / audio)
@api_router.get("/media/{kind}/{filename}")
async def serve_media(kind: str, filename: str):
    if kind not in ("images", "audio"):
        raise HTTPException(404, "Not found")
    # strip any path traversal
    fname = Path(filename).name
    fp = MEDIA_ROOT / kind / fname
    if not fp.exists():
        raise HTTPException(404, "File not found")
    media_type = "image/png" if kind == "images" else "audio/mpeg"
    return FileResponse(str(fp), media_type=media_type)


# ==========================================================
# CHATBOT (text + voice)
# ==========================================================
SYS_CHAT = """You are LearnArchitect's friendly in-app learning assistant.
You help users with:
- Clarifying concepts in their current learning path
- Project guidance and debugging
- Study tips, study plans, and motivation
- Quick technical answers

Style: friendly mentor, concise (2-6 sentences), plain text (no markdown headers).
If a user references a specific path/topic, tailor the answer to that context.
"""


@api_router.post("/chat")
async def chat(payload: ChatIn, user: dict = Depends(get_current_user)):
    session_id = payload.session_id or f"u-{user['id']}-{uuid.uuid4()}"

    # Build context if path_id provided
    context = ""
    if payload.path_id:
        p = await db.learning_paths.find_one({"id": payload.path_id, "user_id": user["id"]}, {"_id": 0, "topic": 1, "level": 1})
        if p:
            context = f"\n[User's current learning path: {p['topic']} — {p['level']} level]\n"

    chat_obj = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYS_CHAT + context,
    ).with_model("anthropic", "claude-sonnet-4-5-20250929")

    try:
        response = await chat_obj.send_message(UserMessage(text=payload.message))
    except Exception as e:
        logger.exception("Chat failed")
        raise HTTPException(502, f"Chat failed: {e}")

    # Store turn for history
    await db.chat_messages.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "session_id": session_id,
        "user_message": payload.message, "assistant_message": response,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"reply": response, "session_id": session_id}


@api_router.get("/chat/history")
async def chat_history(session_id: str, user: dict = Depends(get_current_user)):
    cursor = db.chat_messages.find({"user_id": user["id"], "session_id": session_id}, {"_id": 0}).sort("created_at", 1)
    items = await cursor.to_list(200)
    return items


@api_router.post("/chat/voice/transcribe")
async def voice_transcribe(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    if not (file.content_type or "").startswith("audio/"):
        raise HTTPException(400, "Audio file required")
    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(400, "Empty audio")
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(413, "Audio too large (max 25 MB)")

    # Determine extension
    ext = "webm"
    fname = (file.filename or "").lower()
    for e in ("webm", "mp3", "wav", "mp4", "m4a", "mpga", "mpeg"):
        if fname.endswith(f".{e}"):
            ext = e
            break
        if e in (file.content_type or "").lower():
            ext = e
            break

    tmp_path = Path(tempfile.gettempdir()) / f"voice-{uuid.uuid4()}.{ext}"
    tmp_path.write_bytes(raw)
    try:
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        # Open as binary file — litellm/OpenAI client expects bytes/IOBase, not a str path
        with open(tmp_path, "rb") as fh:
            result = await stt.transcribe(file=fh, model="whisper-1", response_format="json")
        # litellm transcription returns object with .text
        text = getattr(result, "text", None) or (result.get("text") if isinstance(result, dict) else str(result))
        return {"text": text or ""}
    except Exception as e:
        logger.exception("Transcribe failed")
        raise HTTPException(502, f"Transcription failed: {e}")
    finally:
        try:
            tmp_path.unlink(missing_ok=True)
        except Exception:
            pass


@api_router.post("/chat/voice/speak")
async def voice_speak(body: Dict[str, Any], user: dict = Depends(get_current_user)):
    text = (body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "text required")
    voice = body.get("voice") or user.get("voice_pref") or "alloy"
    if voice not in OpenAITextToSpeech.VOICES:
        voice = "alloy"
    try:
        tts = OpenAITextToSpeech(api_key=EMERGENT_LLM_KEY)
        audio_b64 = await tts.generate_speech_base64(text=text[:4096], model="tts-1", voice=voice, response_format="mp3")
        return {"audio_base64": audio_b64, "mime": "audio/mpeg"}
    except Exception as e:
        logger.exception("TTS failed")
        raise HTTPException(502, f"TTS failed: {e}")


# ==========================================================
# PAYMENTS — Stripe Checkout
# ==========================================================
@api_router.get("/plans")
async def plans():
    return list(PLANS.values())


@api_router.post("/payments/checkout")
async def create_checkout(payload: CheckoutIn, request: Request, user: dict = Depends(get_current_user)):
    if payload.plan not in ("basic", "standard"):
        raise HTTPException(400, "Plan not purchasable via checkout")
    plan = PLANS[payload.plan]
    amount = float(plan["stripe_amount"])

    host_url = str(request.base_url)
    webhook_url = f"{host_url.rstrip('/')}/api/webhook/stripe"
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    origin = payload.origin.rstrip("/")
    success_url = f"{origin}/checkout/success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/pricing"

    req = CheckoutSessionRequest(
        amount=amount, currency="usd",
        success_url=success_url, cancel_url=cancel_url,
        metadata={"user_id": user["id"], "plan": payload.plan, "credits": str(plan["credits"])},
    )
    try:
        session: CheckoutSessionResponse = await stripe.create_checkout_session(req)
    except Exception as e:
        logger.exception("Stripe checkout creation failed")
        raise HTTPException(502, f"Checkout failed: {e}")

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.session_id,
        "user_id": user["id"], "user_email": user["email"],
        "plan": payload.plan, "amount": amount, "currency": "usd",
        "payment_status": "initiated",
        "credits_added": False,
        "metadata": {"plan": payload.plan, "credits": plan["credits"]},
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"url": session.url, "session_id": session.session_id}


@api_router.get("/payments/status/{session_id}")
async def payment_status(session_id: str, request: Request, user: dict = Depends(get_current_user)):
    tx = await db.payment_transactions.find_one({"session_id": session_id, "user_id": user["id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaction not found")

    host_url = str(request.base_url)
    webhook_url = f"{host_url.rstrip('/')}/api/webhook/stripe"
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
    try:
        status: CheckoutStatusResponse = await stripe.get_checkout_status(session_id)
    except Exception as e:
        logger.exception("Stripe status check failed")
        raise HTTPException(502, f"Status check failed: {e}")

    # Update transaction
    await db.payment_transactions.update_one(
        {"session_id": session_id},
        {"$set": {"payment_status": status.payment_status, "stripe_status": status.status,
                  "updated_at": datetime.now(timezone.utc).isoformat()}},
    )

    # If paid and not yet credited, add credits (idempotent)
    if status.payment_status == "paid" and not tx.get("credits_added", False):
        plan = PLANS[tx["plan"]]
        await db.users.update_one(
            {"id": tx["user_id"]},
            {"$set": {"plan": plan["id"]}, "$inc": {"path_credits": plan["credits"]}},
        )
        await db.payment_transactions.update_one(
            {"session_id": session_id}, {"$set": {"credits_added": True}}
        )
        # Receipt email
        u = await db.users.find_one({"id": tx["user_id"]})
        origin = request.headers.get("origin") or request.headers.get("referer", "").rstrip("/")
        if origin and "/checkout" in origin:
            origin = origin.split("/checkout")[0]
        if u:
            asyncio.create_task(emails_svc.send_purchase_receipt(
                u["email"], u["name"], plan["label"], plan["credits"], tx["amount"], origin or "",
            ))

    return {"payment_status": status.payment_status, "status": status.status,
            "amount_total": status.amount_total, "currency": status.currency,
            "credits_added": status.payment_status == "paid"}


@api_router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    sig = request.headers.get("Stripe-Signature", "")
    host_url = str(request.base_url)
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=f"{host_url.rstrip('/')}/api/webhook/stripe")
    try:
        ev = await stripe.handle_webhook(body, sig)
    except Exception as e:
        logger.warning("Webhook parse failed: %s", e)
        return {"received": False}

    if ev.event_type in ("checkout.session.completed", "payment_intent.succeeded") and ev.session_id:
        tx = await db.payment_transactions.find_one({"session_id": ev.session_id})
        if tx and not tx.get("credits_added", False) and ev.payment_status == "paid":
            plan = PLANS.get(tx["plan"])
            if plan:
                await db.users.update_one(
                    {"id": tx["user_id"]},
                    {"$set": {"plan": plan["id"]}, "$inc": {"path_credits": plan["credits"]}},
                )
                await db.payment_transactions.update_one(
                    {"session_id": ev.session_id},
                    {"$set": {"credits_added": True, "payment_status": "paid"}},
                )
    return {"received": True}


@api_router.post("/premium/contact")
async def premium_contact(payload: PremiumContactIn, user: dict = Depends(get_current_user)):
    await emails_svc.send_premium_contact(user["name"], user["email"], payload.message)
    await db.premium_inquiries.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "name": user["name"],
        "email": user["email"], "message": payload.message,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"ok": True}


# ==========================================================
# MISC
# ==========================================================
@api_router.get("/")
async def root():
    return {"message": "LearnArchitect API", "version": APP_VERSION}


@api_router.get("/models")
async def list_models():
    return [
        {"id": "gpt-5.2", "label": "GPT-5.2", "provider": "OpenAI"},
        {"id": "claude-sonnet-4.5", "label": "Claude Sonnet 4.5", "provider": "Anthropic"},
        {"id": "gemini-3-pro", "label": "Gemini 3 Pro", "provider": "Google"},
    ]


@api_router.get("/config/voices")
async def list_voices():
    return [{"id": v, "label": v.capitalize()} for v in OpenAITextToSpeech.VOICES]


# ==========================================================
# Scheduler (reminders + weekly summary)
# ==========================================================
async def _send_pending_reminders():
    """Daily: for users with unfinished paths and no activity in 24h+, send a reminder (max 1 per path per 3 days)."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    cooldown = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
    cursor = db.learning_paths.find({"last_activity_at": {"$lt": cutoff}}, {"_id": 0})
    async for p in cursor:
        modules = (p.get("content") or {}).get("modules") or []
        total = sum(len(m.get("lessons", []) or []) for m in modules)
        done = len(p.get("completed_lessons") or [])
        if done >= total or total == 0:
            continue
        last_reminded = p.get("last_reminded_at")
        if last_reminded and last_reminded > cooldown:
            continue
        u = await db.users.find_one({"id": p["user_id"]})
        if not u:
            continue
        try:
            await emails_svc.send_pending_reminder(u["email"], u["name"], p["topic"], p["id"], "", total - done)
            await db.learning_paths.update_one({"id": p["id"]}, {"$set": {"last_reminded_at": datetime.now(timezone.utc).isoformat()}})
        except Exception as e:
            logger.warning("Reminder failed for %s: %s", u.get("email"), e)


async def _send_weekly_summaries():
    """Weekly: send each user a summary of their learning."""
    cursor = db.users.find({})
    async for u in cursor:
        paths = await db.learning_paths.find({"user_id": u["id"]}, {"_id": 0, "completed_lessons": 1}).to_list(500)
        if not paths:
            continue
        total_done = sum(len(p.get("completed_lessons") or []) for p in paths)
        try:
            await emails_svc.send_weekly_summary(u["email"], u.get("name", "learner"), len(paths), total_done, "")
        except Exception as e:
            logger.warning("Weekly summary failed for %s: %s", u.get("email"), e)


# Include router & CORS / CSRF
app.include_router(api_router)
# Note: middleware runs in REVERSE order of registration.
# We want CORS to run FIRST so preflights succeed before CSRF kicks in.
# Register CSRF first, then CORS — execution order will be CORS → CSRF.
app.add_middleware(CSRFMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-CSRF-Token"],
)


_scheduler = None


@app.on_event("startup")
async def on_startup():
    global _scheduler
    await db.users.create_index("email", unique=True)
    await db.learning_paths.create_index([("user_id", 1), ("created_at", -1)])
    await db.quizzes.create_index([("path_id", 1), ("user_id", 1)])
    await db.payment_transactions.create_index("session_id", unique=True)
    await db.chat_messages.create_index([("user_id", 1), ("session_id", 1), ("created_at", 1)])

    # Seed admin — always set canonical fields so migrations can't downgrade
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@learn.ai").lower()
    admin_password = os.environ.get("ADMIN_PASSWORD", "admin123")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "id": str(uuid.uuid4()), "email": admin_email, "name": "Admin",
            "password_hash": hash_password(admin_password), "role": "admin",
            "plan": "premium", "path_credits": 999, "voice_pref": "alloy",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    else:
        admin_updates: Dict[str, Any] = {"role": "admin", "plan": "premium", "path_credits": 999}
        if not verify_password(admin_password, existing["password_hash"]):
            admin_updates["password_hash"] = hash_password(admin_password)
        await db.users.update_one({"email": admin_email}, {"$set": admin_updates})

    # Migrate existing users (skip admin so we don't ever downgrade)
    await db.users.update_many(
        {"plan": {"$exists": False}, "email": {"$ne": admin_email}},
        {"$set": {"plan": "free", "path_credits": 1, "voice_pref": "alloy"}},
    )

    # Start scheduler
    try:
        from apscheduler.schedulers.asyncio import AsyncIOScheduler
        from apscheduler.triggers.cron import CronTrigger
        _scheduler = AsyncIOScheduler(timezone="UTC")
        # Daily reminders at 09:00 UTC
        _scheduler.add_job(_send_pending_reminders, CronTrigger(hour=9, minute=0))
        # Weekly summary on Monday at 09:30 UTC
        _scheduler.add_job(_send_weekly_summaries, CronTrigger(day_of_week="mon", hour=9, minute=30))
        _scheduler.start()
        logger.info("Scheduler started.")
    except Exception as e:
        logger.warning("Scheduler not started: %s", e)


@app.on_event("shutdown")
async def on_shutdown():
    if _scheduler:
        try:
            _scheduler.shutdown(wait=False)
        except Exception:
            pass
    mongo_client.close()
