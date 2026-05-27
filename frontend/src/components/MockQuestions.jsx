import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api, { formatApiErrorDetail, API } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import {
  Lock, Briefcase, GraduationCap, Sparkles, Loader2, ChevronDown, ChevronUp,
  Lightbulb, ListChecks, Timer, Play, Pause, RotateCcw, CheckCircle2,
  Mail, Download, Eye, Crown,
} from "lucide-react";

const TYPES = [
  { id: "interview", label: "Interview Mock", icon: <Briefcase className="w-4 h-4" />, default_seconds: 120 },
  { id: "exam",      label: "Exam Mock",      icon: <GraduationCap className="w-4 h-4" />, default_seconds: 180 },
];

const DIFF_BG = { Easy: "bg-mint", Medium: "bg-butter", Hard: "bg-rose/60" };

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function MockQuestions({ pathId, model = "gpt-5.2", completionPct = 0 }) {
  const { user } = useAuth();
  const PAID_MOCK_PLANS = new Set(["standard", "premium"]);
  const hasPlanAccess = user && PAID_MOCK_PLANS.has(user.plan);

  const [active, setActive] = useState("interview");
  const [data, setData] = useState({ interview: null, exam: null });
  const [progress, setProgress] = useState({ interview: {}, exam: {} });
  const [progressStats, setProgressStats] = useState({ interview: {}, exam: {} });
  const [loading, setLoading] = useState({ interview: false, exam: false });
  const [generating, setGenerating] = useState({ interview: false, exam: false });
  const [revealed, setRevealed] = useState({});
  const [practiceMode, setPracticeMode] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const unlocked = hasPlanAccess && completionPct >= 80;

  const fetchType = async (type) => {
    if (!hasPlanAccess) return;
    setLoading((s) => ({ ...s, [type]: true }));
    try {
      const { data: res } = await api.get(`/paths/${pathId}/mock-questions`, { params: { type } });
      setData((s) => ({ ...s, [type]: res }));
      if (res.unlocked) {
        try {
          const { data: pr } = await api.get(`/paths/${pathId}/mock-questions/progress`, { params: { type } });
          setProgress((s) => ({ ...s, [type]: pr.per_question || {} }));
          setProgressStats((s) => ({ ...s, [type]: pr.stats || {} }));
          // Mark previously-revealed questions as revealed in UI
          const newRevealed = {};
          Object.entries(pr.per_question || {}).forEach(([idx, entry]) => {
            if (entry.revealed) newRevealed[`${type}-${idx}`] = true;
          });
          setRevealed((r) => ({ ...r, ...newRevealed }));
        } catch (err) { console.warn("Fetch mock progress failed", err); }
      }
    } catch (err) {
      console.warn("Fetch mock questions failed", err);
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

  const track = async (type, question_index, fields) => {
    try {
      await api.post(`/paths/${pathId}/mock-questions/track`, { type, question_index, ...fields });
      // refresh stats
      const { data: pr } = await api.get(`/paths/${pathId}/mock-questions/progress`, { params: { type } });
      setProgress((s) => ({ ...s, [type]: pr.per_question || {} }));
      setProgressStats((s) => ({ ...s, [type]: pr.stats || {} }));
    } catch { /* silent */ }
  };

  const toggleReveal = (type, i) => {
    const key = `${type}-${i}`;
    const willOpen = !revealed[key];
    setRevealed((r) => ({ ...r, [key]: willOpen }));
    if (willOpen) {
      track(type, i, { revealed: true });
    }
  };

  const emailPdf = async () => {
    setEmailing(true);
    try {
      const { data: res } = await api.post(`/paths/${pathId}/mock-questions/email-pdf`, { type: active });
      if (res.sent) {
        toast.success(`PDF emailed to ${res.to}`);
      } else {
        toast.warning("PDF generated but email could not be delivered (Resend sandbox restricts recipients). Use Download instead.");
      }
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail) || "Email failed";
      toast.error(msg);
    } finally {
      setEmailing(false);
    }
  };

  const downloadPdf = async () => {
    setDownloading(true);
    try {
      const url = `${API}/paths/${pathId}/mock-questions/download?type=${active}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const objUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `${active}_mock.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(objUrl);
      toast.success("PDF downloaded");
    } catch (err) {
      console.warn("PDF download failed", err);
      toast.error("Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const current = data[active];
  const questions = current?.questions;

  return (
    <div data-testid="mock-questions-section">
      <h2 className="font-heading font-black text-2xl md:text-3xl mb-2 flex items-center gap-2">
        <ListChecks className="w-6 h-6" /> Mock questions
      </h2>
      <p className="text-sm text-ink/70 mb-5">
        {!hasPlanAccess
          ? "Available on the Standard plan — unlock for every learning path."
          : unlocked
          ? "Unlocked! Practice with AI-generated interview & exam questions tailored to your path."
          : `Unlocks at 80% completion · Currently at ${completionPct}%`}
      </p>

      {/* Plan paywall — shown to free/basic users */}
      {!hasPlanAccess && (
        <div className="brut-card p-8 bg-lavender" data-testid="mock-plan-paywall">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1 min-w-[260px]">
              <span className="brut-tag bg-butter"><Crown className="w-3 h-3" /> Standard plan feature</span>
              <h3 className="font-heading font-black text-2xl md:text-3xl mt-3">
                Interview & Exam mocks — for <em>every</em> learning path.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-ink/85 max-w-xl">
                10 AI-tailored interview questions (with model answers + interviewer tips), 10 exam questions
                (with model answers + marking rubric), built-in practice mode with timers, progress tracking,
                and one-click PDF export.
              </p>
              <ul className="mt-4 space-y-1.5 text-sm">
                <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> 20 learning paths included</li>
                <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> Unlimited mock generation on every path</li>
                <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> Email/download PDFs of question sets</li>
                <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> Practice mode timer & resume tracking</li>
              </ul>
              <Link to="/pricing" className="brut-btn-primary mt-6 text-sm" data-testid="upgrade-to-standard-btn">
                <Sparkles className="w-4 h-4" /> Upgrade to Standard — $15
              </Link>
            </div>
            <div className="text-center">
              <div className="w-24 h-24 bg-butter border-2 border-ink rounded-md shadow-brut flex items-center justify-center rotate-[-4deg]">
                <Briefcase className="w-10 h-10" strokeWidth={2.5} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs + action bar */}
      {hasPlanAccess && (
      <div className="flex flex-wrap gap-2 mb-5 items-center justify-between">
        <div className="flex flex-wrap gap-2" role="tablist">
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
        {unlocked && questions && questions.length > 0 && (
          <div className="flex flex-wrap gap-2 items-center">
            <button
              onClick={() => setPracticeMode((v) => !v)}
              className={`brut-btn text-xs py-1.5 px-3 ${practiceMode ? "bg-mint" : "bg-white"}`}
              data-testid="toggle-practice-mode"
              title="Adds a timer to each question"
            >
              <Timer className="w-3.5 h-3.5" /> Practice mode {practiceMode ? "ON" : "OFF"}
            </button>
            <button onClick={downloadPdf} disabled={downloading} className="brut-btn-ghost text-xs py-1.5 px-3" data-testid="download-pdf-btn">
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} PDF
            </button>
            <button onClick={emailPdf} disabled={emailing} className="brut-btn-primary text-xs py-1.5 px-3" data-testid="email-pdf-btn">
              {emailing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />} Email me
            </button>
          </div>
        )}
      </div>
      )}

      {/* Locked state */}
      {hasPlanAccess && !unlocked && (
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

      {/* Unlocked */}
      {hasPlanAccess && unlocked && (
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
            <>
              {/* Progress stats bar */}
              <ProgressBar
                total={questions.length}
                stats={progressStats[active]}
              />
              <div className="space-y-3" data-testid={`${active}-questions-list`}>
                {questions.map((q, i) => (
                  <QuestionCard
                    key={`${active}-${i}-${(q.q || "").slice(0, 24)}`}
                    type={active}
                    index={i}
                    q={q}
                    pathId={pathId}
                    revealed={!!revealed[`${active}-${i}`]}
                    onToggleReveal={() => toggleReveal(active, i)}
                    practiceMode={practiceMode}
                    progressEntry={progress[active]?.[String(i)] || {}}
                    onTrack={(fields) => track(active, i, fields)}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ProgressBar({ total, stats }) {
  const revealed = stats?.revealed || 0;
  const practiced = stats?.practiced || 0;
  const time = stats?.total_time_seconds || 0;
  return (
    <div className="brut-card bg-white p-4 mb-4 flex flex-wrap items-center justify-between gap-3" data-testid="mock-progress-bar">
      <div className="flex items-center gap-4 text-sm">
        <span className="flex items-center gap-1.5"><Eye className="w-4 h-4" /> <strong>{revealed}</strong>/{total} revealed</span>
        <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> <strong>{practiced}</strong>/{total} practiced</span>
        <span className="flex items-center gap-1.5"><Timer className="w-4 h-4" /> <strong>{fmtTime(time)}</strong> total time</span>
      </div>
      <div className="h-2 border-2 border-ink rounded-full bg-paper overflow-hidden flex-1 max-w-[180px]">
        <div className="h-full bg-ink" style={{ width: `${Math.round((practiced / total) * 100)}%` }} />
      </div>
    </div>
  );
}

function QuestionCard({ type, index, q, revealed, onToggleReveal, practiceMode, progressEntry, onTrack }) {
  const defaultSeconds = type === "interview" ? 120 : 180;
  const [remaining, setRemaining] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0); // session-only seconds
  const intervalRef = useRef(null);

  const startTimer = () => {
    if (running) return;
    setRunning(true);
    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
          setRunning(false);
          // Persist time on time-up
          onTrack({ time_seconds: defaultSeconds - 0, practiced: true });
          setElapsed(defaultSeconds);
          toast(`Time! Question ${index + 1}.`, { description: "Check the model answer to compare." });
          return 0;
        }
        return r - 1;
      });
      setElapsed((e) => e + 1);
    }, 1000);
  };

  const pauseTimer = () => {
    if (!running) return;
    clearInterval(intervalRef.current);
    intervalRef.current = null;
    setRunning(false);
    if (elapsed > 0) {
      onTrack({ time_seconds: elapsed });
      setElapsed(0);
    }
  };

  const resetTimer = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
    setRunning(false);
    if (elapsed > 0) {
      onTrack({ time_seconds: elapsed });
      setElapsed(0);
    }
    setRemaining(defaultSeconds);
  };

  const markPracticed = () => onTrack({ practiced: !progressEntry.practiced });

  useEffect(() => () => { if (intervalRef.current) clearInterval(intervalRef.current); }, []);

  const diff = q.difficulty || "Medium";
  const isPracticed = !!progressEntry.practiced;
  const wasRevealed = !!progressEntry.revealed;
  const savedTime = progressEntry.time_seconds || 0;

  // Timer color: warning when <30s left
  const timerColor = remaining <= 30 ? "bg-rose text-paper" : remaining <= 60 ? "bg-butter" : "bg-mint";

  return (
    <div className="brut-card bg-white p-5" data-testid={`${type}-q-${index}`}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="brut-tag bg-white">Q{index + 1}</span>
          <span className={`brut-tag ${DIFF_BG[diff] || "bg-white"}`}>{diff}</span>
          {q.category && <span className="brut-tag bg-lavender">{q.category}</span>}
          {q.marks != null && <span className="brut-tag bg-mint">{q.marks} marks</span>}
          {wasRevealed && <span className="brut-tag bg-paper text-ink/60"><Eye className="w-3 h-3" /> seen</span>}
          {isPracticed && <span className="brut-tag bg-mint"><CheckCircle2 className="w-3 h-3" /> practiced</span>}
          {savedTime > 0 && <span className="brut-tag bg-white"><Timer className="w-3 h-3" /> {fmtTime(savedTime)}</span>}
        </div>
      </div>
      <h4 className="font-heading font-bold text-base md:text-lg mt-3 leading-snug">{q.q}</h4>

      {/* Practice mode timer */}
      {practiceMode && (
        <div className="mt-4 brut-card p-3 bg-paper flex flex-wrap items-center justify-between gap-3" data-testid={`${type}-timer-${index}`}>
          <div className={`px-3 py-1 border-2 border-ink rounded-md font-mono text-xl font-black ${timerColor}`}>
            {fmtTime(remaining)}
          </div>
          <div className="flex items-center gap-2">
            {!running ? (
              <button onClick={startTimer} className="brut-btn-primary text-xs py-1.5 px-3" data-testid={`timer-start-${type}-${index}`}>
                <Play className="w-3.5 h-3.5" /> Start
              </button>
            ) : (
              <button onClick={pauseTimer} className="brut-btn bg-butter text-xs py-1.5 px-3" data-testid={`timer-pause-${type}-${index}`}>
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            <button onClick={resetTimer} className="brut-btn-ghost text-xs py-1.5 px-3" data-testid={`timer-reset-${type}-${index}`}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <button
          onClick={onToggleReveal}
          className="brut-btn-ghost text-sm py-1.5 px-3"
          data-testid={`reveal-${type}-${index}`}
        >
          {revealed ? (<><ChevronUp className="w-4 h-4" /> Hide solution</>) : (<><ChevronDown className="w-4 h-4" /> Reveal solution</>)}
        </button>
        <button
          onClick={markPracticed}
          className={`brut-btn text-sm py-1.5 px-3 ${isPracticed ? "bg-mint" : "bg-white"}`}
          data-testid={`mark-practiced-${type}-${index}`}
        >
          <CheckCircle2 className="w-4 h-4" /> {isPracticed ? "Practiced" : "Mark practiced"}
        </button>
      </div>

      {revealed && (
        <div className="mt-4 space-y-3" data-testid={`${type}-solution-${index}`}>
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
}
