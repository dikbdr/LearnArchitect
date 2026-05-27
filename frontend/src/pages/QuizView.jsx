import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import api, { formatApiErrorDetail } from "@/lib/api";
import { toast } from "sonner";
import { CheckCircle2, XCircle, ChevronLeft, Trophy, RefreshCw } from "lucide-react";

export default function QuizView() {
  const { pathId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [quiz, setQuiz] = useState(null); // { id, questions: [{q,options}] }
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [path, setPath] = useState(null);

  const fetchPath = async () => {
    try {
      const { data } = await api.get(`/paths/${pathId}`);
      setPath(data);
      return data;
    } catch {
      toast.error("Path not found");
      navigate("/dashboard");
    }
  };

  const fetchQuiz = async (p) => {
    setLoading(true);
    try {
      const { data } = await api.post("/quiz/generate", {
        path_id: pathId,
        level: p?.level || "Beginner",
        model: p?.model || "gpt-5.2",
      });
      setQuiz(data);
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail) || e.message;
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      const p = await fetchPath();
      if (p) await fetchQuiz(p);
    })();
    // eslint-disable-next-line
  }, [pathId]);

  const handleSelect = (qi, oi) => {
    if (result) return;
    setAnswers((prev) => ({ ...prev, [qi]: oi }));
  };

  const submit = async () => {
    if (!quiz) return;
    const total = quiz.questions.length;
    const ordered = [];
    for (let i = 0; i < total; i++) {
      if (answers[i] == null) {
        toast.error(`Please answer question ${i + 1}`);
        return;
      }
      ordered.push(answers[i]);
    }
    setSubmitting(true);
    try {
      const { data } = await api.post("/quiz/submit", { path_id: pathId, answers: ordered });
      setResult(data);
    } catch (e) {
      toast.error("Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const retake = () => {
    setAnswers({});
    setResult(null);
  };

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />
      <main className="max-w-3xl mx-auto px-5 md:px-8 py-10">
        <Link to={`/path/${pathId}`} className="inline-flex items-center gap-1.5 text-sm font-bold hover:underline" data-testid="back-to-path">
          <ChevronLeft className="w-4 h-4" /> Back to path
        </Link>

        <div className="brut-card p-6 md:p-8 bg-butter mt-4">
          <div className="overline">Quiz</div>
          <h1 className="font-heading font-black text-3xl md:text-5xl tracking-tighter mt-1">
            {path?.topic || "Test yourself"}
          </h1>
          <p className="mt-2 text-ink/80">{path?.level} level · 6 questions</p>
        </div>

        {loading || !quiz ? (
          <div className="brut-card p-8 mt-6 bg-white">Preparing quiz…</div>
        ) : (
          <>
            <div className="mt-6 space-y-5">
              {quiz.questions.map((q, qi) => {
                const r = result?.results?.[qi];
                return (
                  <div key={qi} className="brut-card bg-white p-5 md:p-6" data-testid={`question-${qi}`}>
                    <div className="overline">Question {qi + 1}</div>
                    <h3 className="font-heading font-black text-lg md:text-xl mt-1">{q.q}</h3>
                    <div className="mt-4 space-y-2">
                      {q.options.map((opt, oi) => {
                        const selected = answers[qi] === oi;
                        let bg = "bg-paper";
                        let icon = null;
                        if (r) {
                          if (oi === r.correct) { bg = "bg-mint"; icon = <CheckCircle2 className="w-5 h-5" />; }
                          else if (oi === r.user_answer && !r.is_correct) { bg = "bg-rose/40"; icon = <XCircle className="w-5 h-5" />; }
                        } else if (selected) {
                          bg = "bg-butter";
                        }
                        return (
                          <button
                            key={oi}
                            disabled={!!result}
                            onClick={() => handleSelect(qi, oi)}
                            className={`w-full text-left border-2 border-ink rounded-md p-3 flex items-center justify-between gap-3 transition-all ${bg} ${!result ? "hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brut" : ""}`}
                            data-testid={`q${qi}-option-${oi}`}
                          >
                            <span className="text-sm font-medium">{opt}</span>
                            {icon}
                          </button>
                        );
                      })}
                    </div>
                    {r && (
                      <div className="mt-3 text-sm brut-card bg-paper p-3">
                        <span className="overline">Explanation</span>
                        <p className="mt-1">{r.explanation}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!result ? (
              <button
                onClick={submit}
                disabled={submitting}
                className="brut-btn-primary mt-8 w-full text-base py-3.5"
                data-testid="submit-quiz-btn"
              >
                {submitting ? "Scoring…" : "Submit answers"}
              </button>
            ) : (
              <div className="brut-card mt-8 p-6 md:p-8 bg-mint text-center">
                <Trophy className="w-10 h-10 mx-auto" />
                <div className="font-heading font-black text-4xl md:text-5xl mt-2" data-testid="quiz-score">{result.score}%</div>
                <p className="mt-1 font-medium">{result.correct} of {result.total} correct</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button onClick={retake} className="brut-btn bg-white" data-testid="retake-quiz-btn">
                    <RefreshCw className="w-4 h-4" /> Retake
                  </button>
                  <Link to={`/path/${pathId}`} className="brut-btn bg-butter" data-testid="back-to-path-btn">
                    Back to path
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
