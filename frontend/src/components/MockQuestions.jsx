import React, { useEffect, useState } from "react";
import api, { formatApiErrorDetail } from "@/lib/api";
import { toast } from "sonner";
import {
  Lock, Briefcase, GraduationCap, Sparkles, Loader2,
  ChevronDown, ChevronUp, Lightbulb, ListChecks,
} from "lucide-react";

const TYPES = [
  { id: "interview", label: "Interview Mock", icon: <Briefcase className="w-4 h-4" /> },
  { id: "exam",      label: "Exam Mock",      icon: <GraduationCap className="w-4 h-4" /> },
];

const DIFF_BG = { Easy: "bg-mint", Medium: "bg-butter", Hard: "bg-rose/60" };

export default function MockQuestions({ pathId, model = "gpt-5.2", completionPct = 0 }) {
  const [active, setActive] = useState("interview");
  const [data, setData] = useState({ interview: null, exam: null });
  const [loading, setLoading] = useState({ interview: false, exam: false });
  const [generating, setGenerating] = useState({ interview: false, exam: false });
  const [revealed, setRevealed] = useState({}); // { "interview-0": true }

  const unlocked = completionPct >= 80;

  const fetchType = async (type) => {
    setLoading((s) => ({ ...s, [type]: true }));
    try {
      const { data: res } = await api.get(`/paths/${pathId}/mock-questions`, { params: { type } });
      setData((s) => ({ ...s, [type]: res }));
    } catch (e) {
      // ignore — show generate button
    } finally {
      setLoading((s) => ({ ...s, [type]: false }));
    }
  };

  useEffect(() => {
    fetchType("interview");
    fetchType("exam");
    // eslint-disable-next-line
  }, [pathId, completionPct]);

  const generate = async (type) => {
    if (!unlocked) {
      toast.error(`Complete 80% of lessons to unlock. Currently at ${completionPct}%.`);
      return;
    }
    setGenerating((s) => ({ ...s, [type]: true }));
    try {
      const { data: res } = await api.post(`/paths/${pathId}/mock-questions/generate`, { type, model });
      setData((s) => ({ ...s, [type]: res }));
      toast.success(`${type === "interview" ? "Interview" : "Exam"} questions ready`);
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail) || "Generation failed";
      toast.error(msg);
    } finally {
      setGenerating((s) => ({ ...s, [type]: false }));
    }
  };

  const toggleReveal = (type, i) => {
    const key = `${type}-${i}`;
    setRevealed((r) => ({ ...r, [key]: !r[key] }));
  };

  const current = data[active];
  const questions = current?.questions;

  return (
    <div data-testid="mock-questions-section">
      <h2 className="font-heading font-black text-2xl md:text-3xl mb-2 flex items-center gap-2">
        <ListChecks className="w-6 h-6" /> Mock questions
      </h2>
      <p className="text-sm text-ink/70 mb-5">
        {unlocked
          ? "Unlocked! Practice with AI-generated interview & exam questions tailored to your path."
          : `Unlocks at 80% completion · Currently at ${completionPct}%`}
      </p>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-5" role="tablist">
        {TYPES.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setActive(t.id)}
            className={`brut-btn text-sm py-2 px-4 ${active === t.id ? "bg-butter" : "bg-white"}`}
            data-testid={`mock-tab-${t.id}`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Locked state */}
      {!unlocked && (
        <div className="brut-card p-8 bg-paper text-center" data-testid="mock-locked">
          <Lock className="w-12 h-12 mx-auto" />
          <h3 className="font-heading font-black text-2xl mt-3">Locked</h3>
          <p className="mt-2 text-sm text-ink/70 max-w-md mx-auto">
            Finish at least 80% of the lessons to unlock interview & exam mock questions with full model answers.
          </p>
          <div className="mt-5 max-w-sm mx-auto">
            <div className="h-3 border-2 border-ink rounded-full bg-white overflow-hidden">
              <div className="h-full bg-ink" style={{ width: `${completionPct}%` }} />
            </div>
            <div className="text-xs mt-1.5 font-bold">{completionPct}% / 80%</div>
          </div>
        </div>
      )}

      {/* Unlocked: generator or questions */}
      {unlocked && (
        <>
          {loading[active] && (
            <div className="brut-card p-6 bg-white text-sm text-ink/70">Loading…</div>
          )}

          {!loading[active] && (!questions || questions.length === 0) && (
            <div className="brut-card p-7 bg-white text-center">
              <div className="overline">{active === "interview" ? "Interview" : "Exam"} mock</div>
              <h3 className="font-heading font-black text-2xl mt-1">
                Generate {active === "interview" ? "10 interview" : "10 exam"} questions
              </h3>
              <p className="mt-2 text-sm text-ink/70 max-w-md mx-auto">
                With complete model answers and {active === "interview" ? "interviewer tips" : "marking rubrics"}.
              </p>
              <button
                onClick={() => generate(active)}
                disabled={generating[active]}
                className="brut-btn-primary mt-5"
                data-testid={`generate-${active}-btn`}
              >
                {generating[active] ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Generating…</>
                ) : (
                  <><Sparkles className="w-4 h-4" /> Generate questions</>
                )}
              </button>
            </div>
          )}

          {!loading[active] && questions && questions.length > 0 && (
            <div className="space-y-3" data-testid={`${active}-questions-list`}>
              {questions.map((q, i) => {
                const key = `${active}-${i}`;
                const open = !!revealed[key];
                const diff = q.difficulty || "Medium";
                return (
                  <div key={i} className="brut-card bg-white p-5" data-testid={`${active}-q-${i}`}>
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="brut-tag bg-white">Q{i + 1}</span>
                        <span className={`brut-tag ${DIFF_BG[diff] || "bg-white"}`}>{diff}</span>
                        {q.category && <span className="brut-tag bg-lavender">{q.category}</span>}
                        {q.marks != null && <span className="brut-tag bg-mint">{q.marks} marks</span>}
                      </div>
                    </div>
                    <h4 className="font-heading font-bold text-base md:text-lg mt-3 leading-snug">{q.q}</h4>

                    <button
                      onClick={() => toggleReveal(active, i)}
                      className="brut-btn-ghost text-sm py-1.5 px-3 mt-4"
                      data-testid={`reveal-${active}-${i}`}
                    >
                      {open ? (<><ChevronUp className="w-4 h-4" /> Hide solution</>) : (<><ChevronDown className="w-4 h-4" /> Reveal solution</>)}
                    </button>

                    {open && (
                      <div className="mt-4 space-y-3" data-testid={`${active}-solution-${i}`}>
                        <div className="brut-card bg-paper p-4">
                          <div className="overline">Model answer</div>
                          <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap">{q.answer}</p>
                        </div>
                        {q.tips && (
                          <div className="brut-card bg-mint p-3 flex gap-2 text-sm">
                            <Lightbulb className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <div><span className="font-bold">Tip:</span> {q.tips}</div>
                          </div>
                        )}
                        {q.rubric && (
                          <div className="brut-card bg-butter p-3 flex gap-2 text-sm">
                            <ListChecks className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <div><span className="font-bold">Rubric:</span> {q.rubric}</div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
