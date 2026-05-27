import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Plus, Trash2, Trophy, BookOpen, Clock, Zap } from "lucide-react";
import { toast } from "sonner";

const LEVEL_BG = {
  Beginner: "bg-mint",
  Intermediate: "bg-butter",
  Advanced: "bg-lavender",
};

export default function Dashboard() {
  const { user } = useAuth();
  const [paths, setPaths] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/paths");
      setPaths(data);
    } catch (e) {
      toast.error("Could not load paths");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this learning path?")) return;
    try {
      await api.delete(`/paths/${id}`);
      setPaths((prev) => prev.filter((p) => p.id !== id));
      toast.success("Path deleted");
    } catch {
      toast.error("Delete failed");
    }
  };

  const totalLessons = paths.reduce((s, p) => s + (p.total_lessons || 0), 0);
  const doneLessons = paths.reduce((s, p) => s + (p.completed_lessons || 0), 0);
  const avgScore = paths.filter((p) => p.quiz_score != null).reduce((s, p, _, arr) => s + p.quiz_score / arr.length, 0);

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-7xl mx-auto px-5 md:px-8 py-10 w-full">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="overline">Dashboard</span>
            <h1 className="font-heading font-black tracking-tight text-3xl md:text-5xl mt-1">
              Hello, {user?.name || "learner"}.
            </h1>
            <p className="mt-2 text-ink/70">Your saved paths, progress, and quiz scores in one place.</p>
          </div>
          <Link to="/generate" className="brut-btn-primary" data-testid="dashboard-new-path-btn">
            <Plus className="w-4 h-4" /> New learning path
          </Link>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-5 mt-8">
          <div className="brut-card p-6 bg-white">
            <div className="flex items-center gap-2 overline"><BookOpen className="w-4 h-4" /> Paths</div>
            <div className="font-heading font-black text-4xl mt-1" data-testid="stat-paths">{paths.length}</div>
          </div>
          <div className="brut-card p-6 bg-lavender">
            <div className="flex items-center gap-2 overline"><Zap className="w-4 h-4" /> Credits left</div>
            <div className="font-heading font-black text-4xl mt-1" data-testid="stat-credits">{user?.path_credits ?? 0}</div>
            {(user?.path_credits ?? 0) === 0 && (
              <Link to="/pricing" className="text-xs font-bold underline mt-1 inline-block">Get more →</Link>
            )}
          </div>
          <div className="brut-card p-6 bg-mint">
            <div className="flex items-center gap-2 overline"><Clock className="w-4 h-4" /> Lessons done</div>
            <div className="font-heading font-black text-4xl mt-1" data-testid="stat-lessons">{doneLessons}/{totalLessons}</div>
          </div>
          <div className="brut-card p-6 bg-butter">
            <div className="flex items-center gap-2 overline"><Trophy className="w-4 h-4" /> Avg quiz score</div>
            <div className="font-heading font-black text-4xl mt-1" data-testid="stat-quiz">{Math.round(avgScore) || 0}%</div>
          </div>
        </div>

        {/* Paths */}
        <div className="mt-12">
          <h2 className="font-heading font-black text-2xl mb-5">Your paths</h2>
          {loading ? (
            <div className="brut-card p-6 bg-white">Loading…</div>
          ) : paths.length === 0 ? (
            <div className="brut-card p-10 bg-white text-center">
              <div className="font-heading font-black text-2xl">Nothing here yet.</div>
              <p className="mt-2 text-ink/70">Generate your first AI‑built learning path in seconds.</p>
              <Link to="/generate" className="brut-btn-primary mt-5" data-testid="empty-cta">
                <Plus className="w-4 h-4" /> Generate now
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {paths.map((p) => {
                const pct = p.total_lessons ? Math.round((p.completed_lessons / p.total_lessons) * 100) : 0;
                return (
                  <div key={p.id} className={`brut-card brut-card-hover p-6 ${LEVEL_BG[p.level] || "bg-white"}`} data-testid={`path-card-${p.id}`}>
                    <div className="flex items-center justify-between">
                      <span className="brut-tag bg-white">{p.level}</span>
                      <button
                        onClick={() => handleDelete(p.id)}
                        className="border-2 border-ink rounded-md p-1.5 bg-white hover:bg-rose/40 transition-colors"
                        title="Delete"
                        data-testid={`delete-path-${p.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <h3 className="font-heading font-black text-xl mt-3 line-clamp-2">{p.topic}</h3>
                    <div className="mt-3 text-sm text-ink/70">
                      {p.completed_lessons}/{p.total_lessons} lessons
                      {p.quiz_score != null && <> · Quiz {p.quiz_score}%</>}
                    </div>
                    <div className="mt-3 h-3 border-2 border-ink rounded-full bg-white overflow-hidden">
                      <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-5 flex items-center justify-between">
                      <span className="text-xs text-ink/60">{p.model}</span>
                      <Link to={`/path/${p.id}`} className="brut-btn bg-white text-sm py-1.5 px-3" data-testid={`open-path-${p.id}`}>
                        Open →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
