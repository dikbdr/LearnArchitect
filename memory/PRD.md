# LearnArchitect by DikSoft™ — PRD

## Original Problem Statement
AI Learning Architect SaaS — teaches any topic from Beginner to Advanced. Users input a topic, pick a level (Beginner/Intermediate/Advanced), select an AI model (GPT-5.2, Claude Sonnet 4.5, or Gemini 3 Pro), and receive: overview, learning path (modules + lessons), 3–5 sample projects, resources, roadmap, MCQ quiz, project step-by-step solutions, AI-narrated chapter videos, and an in-app AI assistant. Email + password auth, save history, subscription credits (Free=1, Basic $5=6, Standard $15=20, Premium=contact), Stripe payments, Resend transactional emails, DikSoft branded footer.

## Architecture
- **Backend**: FastAPI + MongoDB (motor) + JWT cookies + emergentintegrations (LLM/Image/TTS/STT/Stripe) + Resend + APScheduler (daily reminders + weekly summaries).
- **Frontend**: React (CRA) + react-router v7 + Tailwind + custom neo-brutalist + shadcn primitives + framer-motion + sonner + lucide-react.
- **Auth**: JWT in httpOnly cookie + Authorization Bearer fallback.
- **AI**: All three LLMs via Emergent Universal LLM Key (`sk-emergent-...`).
- **Media**: Generated images & narration MP3s served from `/api/media/{kind}/{filename}`.

## User Personas
- **Self-learner** — wants a structured path on a specific topic.
- **Career switcher** — wants curated learning + portfolio projects with solutions.
- **Student** — wants quizzes, progress tracking, and a study assistant.

## Core Requirements (static)
1. AI-generated structured learning paths (multi-LLM choice).
2. Auto MCQ quizzes (6 questions) with explanations.
3. Project step-by-step solutions on demand.
4. AI chapter videos (slide image + TTS narration).
5. In-app AI chatbot — text + voice (Whisper STT, OpenAI TTS).
6. Email + password auth, profile page, credit-based plans, Stripe checkout, secure receipt + welcome + reminder emails.
7. DikSoft™ footer with version, license, contact `gomixings@gmail.com`.

## What's Implemented (2026-02)
**Backend** (`/app/backend/server.py` + `emails_svc.py`)
- Auth: `POST /api/auth/{register,login,logout}`, `GET /api/auth/me`, `PATCH /api/profile`.
- Plans: `GET /api/plans`, `GET /api/models`, `GET /api/config/voices`.
- Learning paths: `POST /api/paths/generate` (with credit decrement), `GET /api/paths`, `GET /api/paths/{id}`, `DELETE /api/paths/{id}`, `POST /api/paths/lesson/toggle`.
- Quizzes: `POST /api/quiz/generate`, `POST /api/quiz/submit`.
- Project solutions: `POST /api/projects/solution` (per-project cache).
- Chapter videos: `POST /api/paths/{id}/video/generate`, `GET /api/paths/{id}/video`, `GET /api/media/{kind}/{filename}` — uses `OpenAIImageGeneration(gpt-image-1)` + `OpenAITextToSpeech(tts-1)`.
- Chatbot: `POST /api/chat` (Claude Sonnet 4.5), `GET /api/chat/history`, `POST /api/chat/voice/transcribe` (Whisper), `POST /api/chat/voice/speak` (OpenAI TTS).
- Payments: `POST /api/payments/checkout`, `GET /api/payments/status/{session_id}` (polling), `POST /api/webhook/stripe`.
- Premium: `POST /api/premium/contact`.
- Scheduler: daily pending-reminder emails (09:00 UTC), weekly summary (Mon 09:30 UTC).
- Resend integration: welcome / pending-reminder / weekly-summary / purchase-receipt / premium-contact emails.

**Frontend**
- Landing (`/`), Login (`/login`), Register (`/register`), Pricing (`/pricing`).
- Dashboard (`/dashboard`) — credits stat, paths grid, delete, open.
- Generator (`/generate`) — topic, level, model, focus, sample chips, credit-aware.
- PathView (`/path/:id`) — overview, modules+lessons toggle, project list w/ solution modal, chapter video player, resources, roadmap, quiz CTA.
- QuizView (`/quiz/:pathId`) — 6 MCQs with submit + per-question explanations.
- Profile (`/profile`) — plan badge, credits, stats, voice picker (with preview), name edit.
- Checkout (`/checkout/success`) — polls Stripe status, refreshes user.
- Floating Chatbot — text + voice input + audio playback per message.
- Footer with DikSoft™, v1.0.0, Proprietary license, `gomixings@gmail.com`.

## Prioritized Backlog
**P1 — Polishing**
- Move long-running `/paths/generate` and `/paths/{id}/video/generate` into background jobs (avoid 502 timeouts at ~10%).
- Verify a Resend domain so emails reach all users (currently sandbox: only `gomixings@gmail.com`).
- Stripe webhook secret + signature validation hardening (current uses Emergent test webhook).

**P2 — Nice to haves**
- PayPal integration (deferred per user request).
- Real Sora 2 chapter videos as an upgrade above slide-narration.
- Export learning path to PDF / Markdown.
- Public path sharing (read-only) — strong viral / SEO play.
- Streak counter & gamified badges.

## Known Limitations
- Email send is best-effort (won't block API responses). Sandbox Resend only delivers to verified addresses until a custom domain is added.
- Stripe in TEST mode (`sk_test_emergent`); use card `4242 4242 4242 4242` to simulate paid checkout.
- AI generation can take 20–60s; FE shows loaders but no progress bar.

## Test Credentials
See `/app/memory/test_credentials.md`. Admin: `admin@learn.ai` / `admin123` (plan=premium, 999 credits).
