import React from "react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { useAuth } from "@/context/AuthContext";
import { ArrowRight, Sparkles, BookOpen, Trophy, Layers, Zap, CheckCircle2 } from "lucide-react";

const HERO_IMG = "https://static.prod-images.emergentagent.com/jobs/365233e2-b75f-430e-af7b-40f73d2db848/images/c031903c309eb9af2a2d3691f51e6b4096d188a6b7e198bd94a50bac3c8923c2.png";
const ABSTRACT_IMG = "https://images.unsplash.com/photo-1710244182004-1c708b3f146d?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzNTl8MHwxfHNlYXJjaHwzfHxhYnN0cmFjdCUyMDNkJTIwc2hhcGVzJTIwcGFzdGVsfGVufDB8fHx8MTc3OTg3MzIxNHww&ixlib=rb-4.1.0&q=85";

const TOPICS = [
  "Python", "Cloud Computing", "Digital Marketing", "AI Agents",
  "Machine Learning", "Cybersecurity", "Product Design", "DevOps",
];

export default function Landing() {
  const { user } = useAuth();
  const ctaTo = user ? "/generate" : "/register";

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* HERO */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pt-12 md:pt-20 pb-16 md:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 animate-fade-up">
            <span className="brut-tag bg-mint" data-testid="hero-eyebrow">
              <Sparkles className="w-3 h-3" /> AI Learning Architect
            </span>
            <h1 className="font-heading font-black tracking-tighter text-4xl sm:text-5xl lg:text-6xl mt-6 leading-[1.02]">
              Master any topic.<br />
              <span className="bg-butter px-2 border-2 border-ink shadow-brut inline-block mt-3 rotate-[-1deg]">
                Beginner → Mastery.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base md:text-lg leading-relaxed text-ink/80">
              Type a topic. Pick a level. We build a complete, structured learning path
              with lessons, projects, quizzes & a roadmap — powered by your choice of
              GPT‑5.2, Claude Sonnet 4.5, or Gemini 3 Pro.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={ctaTo}
                data-testid="hero-cta-start"
                className="brut-btn-primary text-base px-6 py-3"
              >
                Start learning free <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={user ? "/dashboard" : "/login"}
                data-testid="hero-cta-secondary"
                className="brut-btn-ghost text-base px-6 py-3"
              >
                {user ? "Open dashboard" : "I already have an account"}
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {TOPICS.slice(0, 8).map((t, i) => (
                <div key={t} className={`brut-tag justify-center py-2 ${i % 3 === 0 ? "bg-lavender" : i % 3 === 1 ? "bg-peach" : "bg-mint"}`}>
                  {t}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 animate-fade-up">
            <div className="relative">
              <div className="brut-card p-4 rotate-[2deg]">
                <img
                  src={HERO_IMG}
                  alt="3D pastel learning illustration"
                  className="w-full h-auto rounded"
                />
              </div>
              <div className="absolute -bottom-6 -left-6 brut-card p-4 bg-butter rotate-[-3deg] hidden md:block">
                <div className="overline">Today</div>
                <div className="font-heading font-black text-xl">+1 lesson done</div>
              </div>
              <div className="absolute -top-5 -right-5 brut-card p-3 bg-mint rotate-[5deg] hidden md:block">
                <Trophy className="w-6 h-6" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BENTO FEATURES */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <div className="overline mb-3">How it works</div>
        <h2 className="font-heading font-black tracking-tight text-3xl md:text-4xl mb-8">
          A workbook that builds itself.
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-7 brut-card brut-card-hover p-7 bg-white">
            <div className="flex items-center gap-2 overline mb-2"><Layers className="w-4 h-4" /> Step 1</div>
            <h3 className="font-heading font-black text-2xl md:text-3xl">Pick a topic & level.</h3>
            <p className="mt-3 text-ink/80 leading-relaxed">
              Anything from <em>"Cloud Computing"</em> to <em>"Calligraphy"</em>.
              Choose Beginner, Intermediate, or Advanced — and the AI tailors every lesson.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <span className="brut-tag bg-mint">Beginner</span>
              <span className="brut-tag bg-butter">Intermediate</span>
              <span className="brut-tag bg-lavender">Advanced</span>
            </div>
          </div>

          <div className="md:col-span-5 brut-card brut-card-hover p-7 bg-lavender">
            <div className="flex items-center gap-2 overline mb-2"><Sparkles className="w-4 h-4" /> Step 2</div>
            <h3 className="font-heading font-black text-2xl md:text-3xl">Choose your AI.</h3>
            <p className="mt-3 text-ink/80 leading-relaxed">
              GPT‑5.2, Claude Sonnet 4.5, or Gemini 3 Pro. Same structure — three teaching styles.
            </p>
            <ul className="mt-5 space-y-2 text-sm font-medium">
              <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5" /> Structured JSON output</li>
              <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5" /> Multi‑model switching</li>
              <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5" /> Universal LLM key</li>
            </ul>
          </div>

          <div className="md:col-span-4 brut-card brut-card-hover p-7 bg-butter">
            <div className="flex items-center gap-2 overline mb-2"><BookOpen className="w-4 h-4" /> Step 3</div>
            <h3 className="font-heading font-black text-2xl md:text-3xl">Learn step‑by‑step.</h3>
            <p className="mt-3 text-ink/80 leading-relaxed">
              Modules → Lessons → Examples → Exercises. Mark lessons complete and track progress.
            </p>
          </div>

          <div className="md:col-span-4 brut-card brut-card-hover p-7 bg-mint">
            <div className="flex items-center gap-2 overline mb-2"><Zap className="w-4 h-4" /> Step 4</div>
            <h3 className="font-heading font-black text-2xl md:text-3xl">Build real projects.</h3>
            <p className="mt-3 text-ink/80 leading-relaxed">
              Every path ships with 3–5 portfolio projects, complete with features, tools & step‑by‑step builds.
            </p>
          </div>

          <div className="md:col-span-4 brut-card brut-card-hover p-7 bg-peach">
            <div className="flex items-center gap-2 overline mb-2"><Trophy className="w-4 h-4" /> Step 5</div>
            <h3 className="font-heading font-black text-2xl md:text-3xl">Quiz yourself.</h3>
            <p className="mt-3 text-ink/80 leading-relaxed">
              Auto‑generated MCQs after every path. See where you stand, instantly.
            </p>
          </div>
        </div>
      </section>

      {/* CTA STRIP */}
      <section className="relative max-w-7xl mx-auto px-5 md:px-8 pb-24">
        <div className="brut-card p-8 md:p-14 bg-white relative overflow-hidden">
          <img src={ABSTRACT_IMG} alt="" className="absolute right-0 top-0 h-full w-1/3 object-cover opacity-50 hidden md:block" />
          <div className="relative">
            <div className="overline">Ready when you are</div>
            <h2 className="font-heading font-black tracking-tighter text-3xl md:text-5xl mt-3 max-w-2xl">
              Your next skill is one prompt away.
            </h2>
            <p className="mt-4 max-w-xl text-ink/80 leading-relaxed">
              Free to try. Save your paths. Come back any time.
            </p>
            <Link
              to={ctaTo}
              data-testid="footer-cta-start"
              className="brut-btn-primary mt-7 text-base px-6 py-3"
            >
              Generate my first path <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t-2 border-ink py-10">
        <div className="max-w-7xl mx-auto px-5 md:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="font-heading font-black tracking-tight">LearnArchitect.</div>
          <div className="text-sm text-ink/70">© {new Date().getFullYear()} — Built with care.</div>
        </div>
      </footer>
    </div>
  );
}
