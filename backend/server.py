from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import json
import logging
import uuid
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Any, Dict

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, status
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

from emergentintegrations.llm.chat import LlmChat, UserMessage


# -------- Setup --------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"

app = FastAPI(title="AI Learning Architect")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


# -------- Helpers --------
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
        "type": "access",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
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
    """Map a user-friendly model selection to provider + model id."""
    mapping = {
        "gpt-5.2": ("openai", "gpt-5.2"),
        "claude-sonnet-4.5": ("anthropic", "claude-sonnet-4-5-20250929"),
        "gemini-3-pro": ("gemini", "gemini-3.1-pro-preview"),
    }
    return mapping.get(name, ("openai", "gpt-5.2"))


def extract_json(text: str) -> Any:
    """Strip code fences and parse JSON."""
    t = text.strip()
    if t.startswith("```"):
        # remove opening fence (e.g. ```json\n)
        first_newline = t.find("\n")
        if first_newline != -1:
            t = t[first_newline + 1:]
        if t.endswith("```"):
            t = t[:-3]
        t = t.strip()
    # find first { and last }
    start = t.find("{")
    end = t.rfind("}")
    if start != -1 and end != -1:
        t = t[start:end + 1]
    return json.loads(t)


# -------- Models --------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1, max_length=100)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: EmailStr
    name: str
    role: str = "user"


class GeneratePathIn(BaseModel):
    topic: str = Field(min_length=2, max_length=120)
    level: str  # Beginner | Intermediate | Advanced
    model: str = "gpt-5.2"
    focus: str = "both"  # theory | practical | both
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


# -------- Auth Routes --------
@api_router.post("/auth/register")
async def register(payload: RegisterIn, response: Response):
    email = payload.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "email": email,
        "name": payload.name,
        "password_hash": hash_password(payload.password),
        "role": "user",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    token = create_access_token(user_id, email)
    response.set_cookie("access_token", token, httponly=True, secure=False, samesite="lax", max_age=7 * 24 * 3600, path="/")
    return {"id": user_id, "email": email, "name": payload.name, "role": "user", "token": token}


@api_router.post("/auth/login")
async def login(payload: LoginIn, response: Response):
    email = payload.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user["id"], email)
    response.set_cookie("access_token", token, httponly=True, secure=False, samesite="lax", max_age=7 * 24 * 3600, path="/")
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user.get("role", "user"),
        "token": token,
    }


@api_router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {"id": user["id"], "email": user["email"], "name": user["name"], "role": user.get("role", "user")}


# -------- Learning Path Routes --------
SYS_PATH = """You are an expert AI Learning Architect.
Given a TOPIC and LEVEL, produce a comprehensive learning path as STRICT JSON only.
Be practical, friendly, beginner-respectful. Use plain text (no markdown) inside fields.

REQUIRED JSON SHAPE (return ONLY this JSON, no commentary):
{
  "topic": "string",
  "level": "Beginner|Intermediate|Advanced",
  "overview": {
    "what": "1-2 sentences describing the topic",
    "why": "Why this matters today",
    "applications": ["app1", "app2", "app3"]
  },
  "modules": [
     {
       "key": "module-1",
       "title": "Module title",
       "summary": "1-2 sentence summary",
       "key_terms": ["term1", "term2"],
       "lessons": [
          {"key":"m1-l1","title":"Lesson title","explanation":"3-5 sentences clear explanation","example":"concrete example"}
       ],
       "exercise": "A short hands-on exercise"
     }
  ],
  "projects": [
    {
      "title": "Project title",
      "description": "1-2 sentences",
      "features": ["feature1","feature2"],
      "tools": ["tool1","tool2"],
      "steps": ["step1","step2","step3"]
    }
  ],
  "resources": {
    "cheatsheet": ["tip1","tip2","tip3"],
    "tools": ["tool1","tool2"],
    "libraries": ["lib1","lib2"],
    "best_practices": ["bp1","bp2"],
    "mistakes_to_avoid": ["m1","m2"]
  },
  "roadmap": [
    {"stage":"Beginner","goals":["g1","g2"]},
    {"stage":"Intermediate","goals":["g1","g2"]},
    {"stage":"Advanced","goals":["g1","g2"]},
    {"stage":"Mastery","goals":["g1","g2"]}
  ]
}

Guidance:
- 4-6 modules, each with 3-5 lessons.
- 3-5 projects appropriate to the LEVEL.
- Lessons must be progressive.
- Output ONLY JSON. No prose, no markdown fences.
"""


@api_router.post("/paths/generate")
async def generate_path(payload: GeneratePathIn, user: dict = Depends(get_current_user)):
    provider, model_id = model_for(payload.model)
    session_id = f"path-{uuid.uuid4()}"
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYS_PATH,
    ).with_model(provider, model_id)

    user_prompt = (
        f"TOPIC: {payload.topic}\n"
        f"LEVEL: {payload.level}\n"
        f"FOCUS: {payload.focus}\n"
        f"INCLUDE_PROJECTS: {payload.include_projects}\n"
        "Return the JSON now."
    )
    try:
        raw = await chat.send_message(UserMessage(text=user_prompt))
        data = extract_json(raw)
    except Exception as e:
        logger.exception("Path generation failed")
        raise HTTPException(status_code=502, detail=f"Generation failed: {e}")

    path_id = str(uuid.uuid4())
    doc = {
        "id": path_id,
        "user_id": user["id"],
        "topic": payload.topic,
        "level": payload.level,
        "focus": payload.focus,
        "model": payload.model,
        "content": data,
        "completed_lessons": [],
        "quiz_score": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.learning_paths.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api_router.get("/paths")
async def list_paths(user: dict = Depends(get_current_user)):
    cursor = db.learning_paths.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1)
    items = await cursor.to_list(200)
    # return summary list
    summary = []
    for p in items:
        content = p.get("content", {}) or {}
        modules = content.get("modules", []) or []
        total_lessons = sum(len(m.get("lessons", []) or []) for m in modules)
        done = len(p.get("completed_lessons", []) or [])
        summary.append({
            "id": p["id"],
            "topic": p["topic"],
            "level": p["level"],
            "model": p.get("model"),
            "created_at": p.get("created_at"),
            "total_lessons": total_lessons,
            "completed_lessons": done,
            "quiz_score": p.get("quiz_score"),
        })
    return summary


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
    completed = set(p.get("completed_lessons", []) or [])
    if payload.completed:
        completed.add(payload.lesson_key)
    else:
        completed.discard(payload.lesson_key)
    await db.learning_paths.update_one(
        {"id": payload.path_id, "user_id": user["id"]},
        {"$set": {"completed_lessons": list(completed)}},
    )
    return {"ok": True, "completed_lessons": list(completed)}


# -------- Quiz Routes --------
SYS_QUIZ = """You are a quiz creator.
Generate a 6-question multiple-choice quiz for the given TOPIC and LEVEL.
Return STRICT JSON only:
{
  "questions": [
    {
      "q": "question text",
      "options": ["A","B","C","D"],
      "correct": 0,
      "explanation": "1-2 sentences why correct"
    }
  ]
}
Rules:
- 6 questions exactly.
- "correct" is the 0-indexed index of the correct option in options array.
- 4 options per question.
- Output ONLY JSON.
"""


@api_router.post("/quiz/generate")
async def generate_quiz(payload: GenerateQuizIn, user: dict = Depends(get_current_user)):
    p = await db.learning_paths.find_one({"id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Path not found")

    # If quiz already exists, return it
    existing = await db.quizzes.find_one({"path_id": payload.path_id, "user_id": user["id"]}, {"_id": 0})
    if existing:
        # return without leaking correct answer keys? Keep correct hidden until submit
        return {
            "id": existing["id"],
            "path_id": existing["path_id"],
            "questions": [
                {"q": q["q"], "options": q["options"]} for q in existing["questions"]
            ],
            "last_score": existing.get("last_score"),
        }

    provider, model_id = model_for(payload.model)
    session_id = f"quiz-{uuid.uuid4()}"
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYS_QUIZ,
    ).with_model(provider, model_id)

    prompt = f"TOPIC: {p['topic']}\nLEVEL: {payload.level}\nGenerate the JSON now."
    try:
        raw = await chat.send_message(UserMessage(text=prompt))
        data = extract_json(raw)
    except Exception as e:
        logger.exception("Quiz generation failed")
        raise HTTPException(status_code=502, detail=f"Generation failed: {e}")

    quiz_id = str(uuid.uuid4())
    doc = {
        "id": quiz_id,
        "path_id": payload.path_id,
        "user_id": user["id"],
        "questions": data.get("questions", []),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "last_score": None,
    }
    await db.quizzes.insert_one(doc)
    return {
        "id": quiz_id,
        "path_id": payload.path_id,
        "questions": [{"q": q["q"], "options": q["options"]} for q in doc["questions"]],
        "last_score": None,
    }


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
        is_correct = int(payload.answers[i]) == int(q["correct"])
        if is_correct:
            correct_count += 1
        results.append({
            "q": q["q"],
            "options": q["options"],
            "user_answer": payload.answers[i],
            "correct": q["correct"],
            "is_correct": is_correct,
            "explanation": q.get("explanation", ""),
        })
    score = round((correct_count / len(questions)) * 100)
    await db.quizzes.update_one(
        {"id": quiz["id"]}, {"$set": {"last_score": score, "last_submitted_at": datetime.now(timezone.utc).isoformat()}}
    )
    await db.learning_paths.update_one(
        {"id": payload.path_id, "user_id": user["id"]}, {"$set": {"quiz_score": score}}
    )
    return {"score": score, "correct": correct_count, "total": len(questions), "results": results}


# -------- Misc --------
@api_router.get("/")
async def root():
    return {"message": "AI Learning Architect API"}


@api_router.get("/models")
async def list_models():
    return [
        {"id": "gpt-5.2", "label": "GPT-5.2", "provider": "OpenAI"},
        {"id": "claude-sonnet-4.5", "label": "Claude Sonnet 4.5", "provider": "Anthropic"},
        {"id": "gemini-3-pro", "label": "Gemini 3 Pro", "provider": "Google"},
    ]


# Include router & CORS
app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.learning_paths.create_index([("user_id", 1), ("created_at", -1)])
    await db.quizzes.create_index([("path_id", 1), ("user_id", 1)])
    # Seed admin
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@learn.ai").lower()
    admin_password = os.environ.get("ADMIN_PASSWORD", "admin123")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "id": str(uuid.uuid4()),
            "email": admin_email,
            "name": "Admin",
            "password_hash": hash_password(admin_password),
            "role": "admin",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email}, {"$set": {"password_hash": hash_password(admin_password)}}
        )


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
