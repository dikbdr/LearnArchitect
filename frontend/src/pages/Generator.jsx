import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import api, { formatApiErrorDetail } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { Sparkles, Brain, Zap, ArrowRight } from "lucide-react";

const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const FOCUS = [
  { id: "both", label: "Theory + Practical" },
  { id: "theory", label: "Theory only" },
  { id: "practical", label: "Practical only" },
];

const SAMPLE_TOPICS = ["Python", "AI Agents", "Cloud Computing", "Digital Marketing", "DevOps", "UX Design"];

export default function Generator() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("Beginner");
  const [model, setModel] = useState("gpt-5.2");
  const [focus, setFocus] = useState("both");
  const [includeProjects, setIncludeProjects] = useState(true);
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState([]);

  useEffect(() => {
    api.get("/models").then(({ data }) => setModels(data)).catch(() => {});
  }, []);

  const generate = async (e) => {
    e.preventDefault();
    if (!topic.trim()) {
      toast.error("Please enter a topic");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/paths/generate", {
        topic: topic.trim(),
        level,
        model,
        focus,
        include_projects: includeProjects,
      });
      toast.success("Learning path ready!");
      navigate(`/path/${data.id}`);
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail) || e.message;
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-4xl mx-auto px-5 md:px-8 py-10 w-full">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <span className="overline">Generator</span>
          <div className="brut-tag bg-lavender" data-testid="credits-tag">
            <Zap className="w-3 h-3" /> {user?.path_credits ?? 0} credits left
          </div>
        </div>
        <h1 className="font-heading font-black tracking-tighter text-3xl md:text-5xl mt-1">
          What do you want to <span className="bg-butter px-2 border-2 border-ink shadow-brut inline-block rotate-[-1deg]">master?</span>
        </h1>
        <p className="mt-3 text-ink/70 max-w-2xl">
          Tell us a topic. Choose a level and AI model. We'll generate a complete
          learning path with lessons, projects, resources, and a roadmap.
        </p>

        {(user?.path_credits ?? 0) === 0 && (
          <div className="brut-card p-5 bg-rose/30 mt-6" data-testid="no-credits-banner">
            <div className="font-heading font-black text-lg">Out of credits</div>
            <p className="text-sm mt-1">You've used all your learning path credits. Get more to keep building.</p>
            <Link to="/pricing" className="brut-btn-primary mt-3 text-sm" data-testid="get-credits-btn">
              <Sparkles className="w-4 h-4" /> Buy credits <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        <form onSubmit={generate} className="mt-8 brut-card bg-white p-6 md:p-8 space-y-6">
          <div>
            <label className="text-xs font-bold uppercase tracking-widest">Topic</label>
            <input
              autoFocus
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Python, AI Agents, Cloud Computing…"
              className="brut-input mt-1 text-lg"
              data-testid="generator-topic-input"
              maxLength={120}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {SAMPLE_TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className="brut-tag hover:bg-butter transition-colors"
                  data-testid={`sample-topic-${t.replace(/\s+/g, "-").toLowerCase()}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Level</label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {LEVELS.map((lv) => (
                  <button
                    type="button"
                    key={lv}
                    onClick={() => setLevel(lv)}
                    className={`border-2 border-ink rounded-md py-2.5 font-bold text-sm transition-all ${
                      level === lv ? "shadow-brut bg-mint" : "bg-white hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brut"
                    }`}
                    data-testid={`level-btn-${lv.toLowerCase()}`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Focus</label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {FOCUS.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => setFocus(f.id)}
                    className={`border-2 border-ink rounded-md py-2.5 font-bold text-xs transition-all ${
                      focus === f.id ? "shadow-brut bg-lavender" : "bg-white hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brut"
                    }`}
                    data-testid={`focus-btn-${f.id}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-widest">AI Model</label>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(models.length ? models : [
                { id: "gpt-5.2", label: "GPT-5.2", provider: "OpenAI" },
                { id: "claude-sonnet-4.5", label: "Claude Sonnet 4.5", provider: "Anthropic" },
                { id: "gemini-3-pro", label: "Gemini 3 Pro", provider: "Google" },
              ]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModel(m.id)}
                  className={`text-left border-2 border-ink rounded-md p-4 transition-all ${
                    model === m.id ? "shadow-brut bg-butter" : "bg-white hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brut"
                  }`}
                  data-testid={`model-btn-${m.id}`}
                >
                  <Brain className="w-4 h-4 mb-2" />
                  <div className="font-heading font-black text-base">{m.label}</div>
                  <div className="text-xs text-ink/60 mt-0.5">{m.provider}</div>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 text-sm font-medium cursor-pointer" data-testid="include-projects-toggle">
            <input
              type="checkbox"
              checked={includeProjects}
              onChange={(e) => setIncludeProjects(e.target.checked)}
              className="w-5 h-5 border-2 border-ink rounded accent-ink"
            />
            Include 3–5 sample projects with step‑by‑step builds
          </label>

          <button
            type="submit"
            disabled={loading}
            className="brut-btn-primary w-full text-base py-3.5"
            data-testid="generate-path-btn"
          >
            <Sparkles className="w-4 h-4" /> {loading ? "Architecting your path… (~20–40s)" : "Generate my learning path"}
          </button>
          {loading && (
            <p className="text-center text-xs text-ink/60 -mt-3">
              The AI is structuring modules, lessons, projects & a roadmap. Hang tight.
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
