import React, { useState } from "react";
import api from "@/lib/api";
import { toast } from "sonner";
import { Loader2, X, Code, CheckCircle2, Lightbulb, ChevronRight } from "lucide-react";

export default function ProjectSolutionModal({ open, onClose, pathId, projectIndex, projectTitle, model = "gpt-5.2" }) {
  const [solution, setSolution] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  React.useEffect(() => {
    if (open && !loaded) {
      (async () => {
        setLoading(true);
        try {
          const { data } = await api.post("/projects/solution", {
            path_id: pathId, project_index: projectIndex, model,
          });
          setSolution(data);
          setLoaded(true);
        } catch (e) {
          toast.error("Could not generate solution");
          onClose();
        } finally {
          setLoading(false);
        }
      })();
    }
  }, [open, loaded, pathId, projectIndex, model, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div
        className="brut-card bg-white max-w-3xl w-full my-8 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        data-testid="solution-modal"
      >
        <div className="sticky top-0 bg-butter border-b-2 border-ink px-6 py-4 flex items-center justify-between">
          <div>
            <div className="overline">Solution guide</div>
            <h2 className="font-heading font-black text-xl mt-0.5">{projectTitle}</h2>
          </div>
          <button onClick={onClose} className="border-2 border-ink rounded-md p-1.5 bg-white hover:bg-rose/40" data-testid="solution-close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {loading && (
            <div className="text-center py-10">
              <Loader2 className="w-10 h-10 animate-spin mx-auto" />
              <p className="mt-3 text-sm text-ink/70">Generating step-by-step solution…</p>
            </div>
          )}

          {solution && (
            <>
              {solution.overview && (
                <div className="brut-card bg-paper p-4">
                  <div className="overline">Overview</div>
                  <p className="mt-1 text-sm leading-relaxed">{solution.overview}</p>
                </div>
              )}

              {(solution.prerequisites || []).length > 0 && (
                <Section title="Prerequisites" items={solution.prerequisites} />
              )}
              {(solution.setup || []).length > 0 && (
                <Section title="Setup" items={solution.setup} />
              )}

              {(solution.steps || []).length > 0 && (
                <div className="mt-6">
                  <div className="overline mb-2">Step-by-step</div>
                  <ol className="space-y-3">
                    {solution.steps.map((s, i) => (
                      <li key={i} className="brut-card bg-paper p-4" data-testid={`step-${i}`}>
                        <div className="flex items-start gap-3">
                          <div className="flex-shrink-0 w-7 h-7 bg-butter border-2 border-ink rounded-full font-heading font-black text-sm flex items-center justify-center">{i + 1}</div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold">{s.title}</div>
                            {s.explanation && <p className="mt-1 text-sm leading-relaxed text-ink/85">{s.explanation}</p>}
                            {s.code && (
                              <div className="mt-2">
                                <div className="overline flex items-center gap-1 mb-1"><Code className="w-3 h-3" /> Code</div>
                                <pre className="bg-ink text-paper text-xs p-3 rounded-md border-2 border-ink overflow-x-auto font-mono whitespace-pre-wrap">{s.code}</pre>
                              </div>
                            )}
                            {s.tip && (
                              <div className="mt-2 flex gap-2 text-xs bg-mint border-2 border-ink rounded-md p-2">
                                <Lightbulb className="w-4 h-4 flex-shrink-0" />
                                <span className="leading-relaxed">{s.tip}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {(solution.verification || []).length > 0 && (
                <Section title="How to verify it works" items={solution.verification} icon={<CheckCircle2 className="w-4 h-4" />} />
              )}
              {(solution.extensions || []).length > 0 && (
                <Section title="Take it further" items={solution.extensions} icon={<ChevronRight className="w-4 h-4" />} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, items, icon }) {
  return (
    <div className="mt-6">
      <div className="overline mb-2 flex items-center gap-1.5">{icon}{title}</div>
      <ul className="space-y-1.5">
        {items.map((t, i) => (
          <li key={i} className="text-sm flex gap-2"><span className="text-ink/40">·</span>{t}</li>
        ))}
      </ul>
    </div>
  );
}
