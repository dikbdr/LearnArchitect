import React, { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import VideoPlayer from "@/components/VideoPlayer";
import ProjectSolutionModal from "@/components/ProjectSolutionModal";
import MockQuestions from "@/components/MockQuestions";
import api, { API } from "@/lib/api";
import { toast } from "sonner";
import {
  CheckCircle2, Circle, BookOpen, Wrench, Lightbulb, AlertTriangle, Trophy,
  ListChecks, ArrowRight, Sparkles, MapPin, Library, ChevronLeft, Code, Download,
} from "lucide-react";

const LEVEL_BG = { Beginner: "bg-mint", Intermediate: "bg-butter", Advanced: "bg-lavender" };

export default function PathView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [path, setPath] = useState(null);
  const [loading, setLoading] = useState(true);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [solutionProject, setSolutionProject] = useState({ index: 0, title: "" });
  const [exporting, setExporting] = useState(false);

  const exportFullPdf = async () => {
    setExporting(true);
    try {
      const token = localStorage.getItem("auth_token");
      const res = await fetch(`${API}/paths/${id}/export/pdf`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(path?.topic || "path").replace(/[^a-z0-9]+/gi, "_")}_full_path.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Full path PDF downloaded");
    } catch (e) {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/paths/${id}`);
        setPath(data);
      } catch {
        toast.error("Path not found");
        navigate("/dashboard");
      } finally {
        setLoading(false);
      }
    })();
  }, [id, navigate]);

  const toggleLesson = async (key, currentlyDone) => {
    try {
      const { data } = await api.post("/paths/lesson/toggle", {
        path_id: id,
        lesson_key: key,
        completed: !currentlyDone,
      });
      setPath((p) => ({ ...p, completed_lessons: data.completed_lessons }));
    } catch {
      toast.error("Could not update");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-paper">
        <Navbar />
        <div className="max-w-4xl mx-auto px-5 py-16">
          <div className="brut-card p-8 bg-white">Loading your learning path…</div>
        </div>
      </div>
    );
  }
  if (!path) return null;

  const content = path.content || {};
  const modules = content.modules || [];
  const projects = content.projects || [];
  const resources = content.resources || {};
  const roadmap = content.roadmap || [];
  const overview = content.overview || {};
  const completed = new Set(path.completed_lessons || []);

  const totalLessons = modules.reduce((s, m) => s + (m.lessons || []).length, 0);
  const doneCount = [...completed].length;
  const pct = totalLessons ? Math.round((doneCount / totalLessons) * 100) : 0;

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />
      <main className="max-w-5xl mx-auto px-5 md:px-8 py-10">
        <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-bold hover:underline" data-testid="back-to-dashboard">
          <ChevronLeft className="w-4 h-4" /> Back to dashboard
        </Link>

        {/* Header */}
        <div className={`brut-card p-8 mt-4 ${LEVEL_BG[path.level] || "bg-white"}`}>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex flex-wrap items-center gap-2">
              <span className="brut-tag bg-white">{path.level}</span>
              <span className="brut-tag bg-white">{path.model}</span>
              <span className="brut-tag bg-white">{path.focus}</span>
            </div>
            <button
              onClick={exportFullPdf}
              disabled={exporting}
              className="brut-btn bg-white text-xs py-1.5 px-3"
              data-testid="export-full-pdf-btn"
              title="Download the full learning path as a PDF"
            >
              <Download className="w-3.5 h-3.5" /> {exporting ? "Exporting…" : "Export full PDF"}
            </button>
          </div>
          <h1 className="font-heading font-black tracking-tighter text-4xl md:text-6xl mt-4">{path.topic}</h1>
          {overview.what && <p className="mt-4 text-base md:text-lg max-w-3xl text-ink/85 leading-relaxed">{overview.what}</p>}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview.why && (
              <div className="brut-card bg-white p-4">
                <div className="overline mb-1">Why it matters</div>
                <p className="text-sm leading-relaxed">{overview.why}</p>
              </div>
            )}
            {(overview.applications || []).length > 0 && (
              <div className="brut-card bg-white p-4">
                <div className="overline mb-1">Real‑world applications</div>
                <ul className="text-sm space-y-1 mt-1">
                  {(overview.applications || []).map((a, i) => (
                    <li key={i} className="flex gap-2"><ArrowRight className="w-4 h-4 mt-0.5 flex-shrink-0" /> {a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Progress + Quiz CTA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-8">
          <div className="md:col-span-2 brut-card p-6 bg-white">
            <div className="flex items-center justify-between">
              <div className="overline flex items-center gap-2"><ListChecks className="w-4 h-4" /> Progress</div>
              <div className="font-heading font-black text-xl" data-testid="progress-pct">{pct}%</div>
            </div>
            <div className="mt-3 h-4 border-2 border-ink rounded-full bg-paper overflow-hidden">
              <div className="h-full bg-ink transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 text-sm text-ink/70">{doneCount} of {totalLessons} lessons completed</div>
          </div>
          <div className="brut-card p-6 bg-butter flex flex-col justify-between">
            <div>
              <div className="overline flex items-center gap-2"><Trophy className="w-4 h-4" /> Test yourself</div>
              <p className="text-sm mt-2 leading-relaxed">Take the auto‑generated quiz to lock in what you've learned.</p>
              {path.quiz_score != null && (
                <div className="mt-2 font-heading font-black text-2xl">Last score: {path.quiz_score}%</div>
              )}
            </div>
            <Link to={`/quiz/${path.id}`} className="brut-btn bg-white mt-4 text-sm" data-testid="take-quiz-btn">
              <Sparkles className="w-4 h-4" /> {path.quiz_score != null ? "Retake quiz" : "Start quiz"}
            </Link>
          </div>
        </div>

        {/* Modules */}
        <h2 className="font-heading font-black text-2xl md:text-3xl mt-12 mb-5 flex items-center gap-2">
          <BookOpen className="w-6 h-6" /> Learning path
        </h2>
        <div className="space-y-6">
          {modules.map((m, mi) => (
            <div key={m.key || mi} className="brut-card bg-white p-6 md:p-7">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <div className="overline">Module {mi + 1}</div>
                  <h3 className="font-heading font-black text-xl md:text-2xl mt-1">{m.title}</h3>
                  {m.summary && <p className="mt-2 text-ink/80 max-w-2xl leading-relaxed">{m.summary}</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(m.key_terms || []).slice(0, 4).map((t, i) => (
                    <span key={i} className="brut-tag bg-lavender">{t}</span>
                  ))}
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {(m.lessons || []).map((l, li) => {
                  const k = l.key || `${m.key || mi}-l${li}`;
                  const done = completed.has(k);
                  return (
                    <div key={k} className={`border-2 border-ink rounded-md p-4 transition-colors ${done ? "bg-mint/40" : "bg-paper"}`} data-testid={`lesson-${k}`}>
                      <div className="flex items-start gap-3">
                        <button
                          onClick={() => toggleLesson(k, done)}
                          className="mt-0.5"
                          aria-label="Toggle lesson"
                          data-testid={`toggle-lesson-${k}`}
                        >
                          {done ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="font-bold">{l.title}</div>
                          {l.explanation && <p className="mt-1 text-sm leading-relaxed text-ink/85">{l.explanation}</p>}
                          {l.example && (
                            <div className="mt-2 text-sm border-l-4 border-ink pl-3 bg-white py-2 pr-3">
                              <span className="overline">Example</span>
                              <div className="mt-0.5 font-mono text-xs whitespace-pre-wrap">{l.example}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {m.exercise && (
                <div className="mt-4 brut-card bg-peach p-4">
                  <div className="overline flex items-center gap-2"><Lightbulb className="w-4 h-4" /> Exercise</div>
                  <p className="text-sm mt-1 leading-relaxed">{m.exercise}</p>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Projects */}
        {projects.length > 0 && (
          <>
            <h2 className="font-heading font-black text-2xl md:text-3xl mt-12 mb-5 flex items-center gap-2">
              <Wrench className="w-6 h-6" /> Sample projects
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {projects.map((p, pi) => (
                <div key={pi} className="brut-card brut-card-hover bg-white p-6">
                  <div className="overline">Project {pi + 1}</div>
                  <h3 className="font-heading font-black text-xl mt-1">{p.title}</h3>
                  {p.description && <p className="mt-2 text-sm text-ink/80 leading-relaxed">{p.description}</p>}
                  {(p.features || []).length > 0 && (
                    <div className="mt-3">
                      <div className="overline mb-1">Features</div>
                      <ul className="text-sm space-y-1">
                        {p.features.map((f, i) => <li key={i} className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />{f}</li>)}
                      </ul>
                    </div>
                  )}
                  {(p.tools || []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.tools.map((t, i) => <span key={i} className="brut-tag bg-mint">{t}</span>)}
                    </div>
                  )}
                  {(p.steps || []).length > 0 && (
                    <div className="mt-4">
                      <div className="overline mb-1">Build steps</div>
                      <ol className="text-sm space-y-1.5 list-decimal list-inside marker:font-bold">
                        {p.steps.map((s, i) => <li key={i} className="leading-relaxed">{s}</li>)}
                      </ol>
                    </div>
                  )}
                  <button
                    onClick={() => { setSolutionProject({ index: pi, title: p.title }); setSolutionOpen(true); }}
                    className="brut-btn bg-mint mt-4 text-sm"
                    data-testid={`view-solution-${pi}`}
                  >
                    <Code className="w-4 h-4" /> View full solution
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Resources */}
        <h2 className="font-heading font-black text-2xl md:text-3xl mt-12 mb-5 flex items-center gap-2">
          <Library className="w-6 h-6" /> Resources & gotchas
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {(resources.cheatsheet || []).length > 0 && (
            <ResourceCard title="Cheatsheet" items={resources.cheatsheet} bg="bg-butter" icon={<ListChecks className="w-4 h-4" />} />
          )}
          {(resources.tools || []).length > 0 && (
            <ResourceCard title="Tools" items={resources.tools} bg="bg-mint" icon={<Wrench className="w-4 h-4" />} />
          )}
          {(resources.libraries || []).length > 0 && (
            <ResourceCard title="Libraries" items={resources.libraries} bg="bg-lavender" icon={<Library className="w-4 h-4" />} />
          )}
          {(resources.best_practices || []).length > 0 && (
            <ResourceCard title="Best practices" items={resources.best_practices} bg="bg-white" icon={<CheckCircle2 className="w-4 h-4" />} />
          )}
          {(resources.mistakes_to_avoid || []).length > 0 && (
            <ResourceCard title="Mistakes to avoid" items={resources.mistakes_to_avoid} bg="bg-peach" icon={<AlertTriangle className="w-4 h-4" />} />
          )}
        </div>

        {/* Roadmap */}
        {roadmap.length > 0 && (
          <>
            <h2 className="font-heading font-black text-2xl md:text-3xl mt-12 mb-5 flex items-center gap-2">
              <MapPin className="w-6 h-6" /> Roadmap to mastery
            </h2>
            <ol className="relative border-l-2 border-ink ml-3 space-y-5">
              {roadmap.map((r, ri) => (
                <li key={ri} className="ml-5">
                  <span className="absolute -left-[10px] w-5 h-5 bg-butter border-2 border-ink rounded-full" />
                  <div className="brut-card bg-white p-5">
                    <div className="overline">Stage {ri + 1}</div>
                    <h3 className="font-heading font-black text-xl">{r.stage}</h3>
                    <ul className="mt-2 text-sm space-y-1">
                      {(r.goals || []).map((g, gi) => <li key={gi} className="flex gap-2"><ArrowRight className="w-4 h-4 mt-0.5 flex-shrink-0" />{g}</li>)}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}

        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 brut-card p-6 bg-white">
          <div>
            <div className="overline">Ready?</div>
            <div className="font-heading font-black text-xl">Lock it in with a quiz.</div>
          </div>
          <Link to={`/quiz/${path.id}`} className="brut-btn-primary" data-testid="take-quiz-btn-2">
            <Sparkles className="w-4 h-4" /> Take quiz
          </Link>
        </div>

        {/* Mock Questions (Interview + Exam) — locked until 80% completion */}
        <div className="mt-14">
          <MockQuestions pathId={path.id} model={path.model} completionPct={pct} />
        </div>

      </main>
      <Footer />
      <ProjectSolutionModal
        open={solutionOpen}
        onClose={() => setSolutionOpen(false)}
        pathId={path.id}
        projectIndex={solutionProject.index}
        projectTitle={solutionProject.title}
        model={path.model}
      />
    </div>
  );
}

function ResourceCard({ title, items, bg, icon }) {
  return (
    <div className={`brut-card p-5 ${bg}`}>
      <div className="overline flex items-center gap-2">{icon}{title}</div>
      <ul className="mt-2 text-sm space-y-1.5">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2"><ArrowRight className="w-4 h-4 mt-0.5 flex-shrink-0" />{t}</li>
        ))}
      </ul>
    </div>
  );
}
