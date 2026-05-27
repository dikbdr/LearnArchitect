import React, { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { User, Sparkles, Crown, Volume2, CheckCircle2 } from "lucide-react";

const PLAN_BG = { free: "bg-white", basic: "bg-mint", standard: "bg-butter", premium: "bg-lavender" };

export default function Profile() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [voice, setVoice] = useState(user?.voice_pref || "alloy");
  const [voices, setVoices] = useState([]);
  const [stats, setStats] = useState({ paths: 0, lessons_done: 0, total_lessons: 0, avg_quiz: 0 });
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    api.get("/config/voices").then(({ data }) => setVoices(data)).catch(() => {});
    api.get("/paths").then(({ data }) => {
      const totalDone = data.reduce((s, p) => s + (p.completed_lessons || 0), 0);
      const totalL = data.reduce((s, p) => s + (p.total_lessons || 0), 0);
      const scored = data.filter((p) => p.quiz_score != null);
      const avg = scored.length ? Math.round(scored.reduce((s, p) => s + p.quiz_score, 0) / scored.length) : 0;
      setStats({ paths: data.length, lessons_done: totalDone, total_lessons: totalL, avg_quiz: avg });
    }).catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch("/profile", { name: name.trim() || undefined, voice_pref: voice });
      setUser((prev) => ({ ...prev, ...data }));
      toast.success("Profile updated");
    } catch {
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  const previewVoice = async () => {
    setPreviewing(true);
    try {
      const { data } = await api.post("/chat/voice/speak", { text: `Hi, I'm your ${voice} voice. Ready to help you learn!`, voice });
      const audio = new Audio(`data:${data.mime};base64,${data.audio_base64}`);
      audio.onended = () => setPreviewing(false);
      audio.play();
    } catch {
      toast.error("Preview failed");
      setPreviewing(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-5xl mx-auto px-5 md:px-8 py-10 w-full">
        <span className="overline">Account</span>
        <h1 className="font-heading font-black tracking-tighter text-3xl md:text-5xl mt-1">Profile & settings</h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-10">
          {/* Current plan */}
          <div className={`brut-card p-6 ${PLAN_BG[user?.plan || "free"]} lg:col-span-1`}>
            <div className="overline flex items-center gap-2">
              {user?.plan === "premium" ? <Crown className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />} Current plan
            </div>
            <div className="font-heading font-black text-3xl mt-1 capitalize" data-testid="current-plan">{user?.plan || "free"}</div>
            <div className="mt-2 text-sm">
              <strong data-testid="path-credits">{user?.path_credits ?? 0}</strong> path credits remaining
            </div>
            <Link to="/pricing" className="brut-btn-ghost mt-5 text-sm w-full justify-center" data-testid="manage-plan-btn">
              <Sparkles className="w-4 h-4" /> Upgrade or buy credits
            </Link>
          </div>

          {/* Stats */}
          <div className="brut-card p-6 bg-white lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Stat label="Paths" value={stats.paths} />
            <Stat label="Lessons done" value={`${stats.lessons_done}/${stats.total_lessons}`} />
            <Stat label="Avg quiz" value={`${stats.avg_quiz}%`} />
            <Stat label="Member" value={user?.role === "admin" ? "Admin" : "User"} />
          </div>

          {/* Profile form */}
          <form onSubmit={save} className="brut-card p-6 bg-white lg:col-span-2 space-y-5">
            <div className="overline flex items-center gap-2"><User className="w-4 h-4" /> Personal info</div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Email</label>
              <input value={user?.email || ""} disabled className="brut-input mt-1 opacity-60" data-testid="profile-email" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Display name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="brut-input mt-1"
                data-testid="profile-name"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Assistant voice</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {(voices.length ? voices : [{ id: "alloy", label: "Alloy" }]).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVoice(v.id)}
                    className={`border-2 border-ink rounded-md py-2 px-3 text-xs font-bold transition-all ${voice === v.id ? "bg-butter shadow-brut" : "bg-white hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brut"}`}
                    data-testid={`voice-${v.id}`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={previewVoice} disabled={previewing} className="mt-3 brut-btn-ghost text-xs py-1.5 px-3" data-testid="preview-voice-btn">
                <Volume2 className="w-3 h-3" /> {previewing ? "Playing…" : "Preview voice"}
              </button>
            </div>
            <button type="submit" disabled={saving} className="brut-btn-primary text-sm" data-testid="save-profile-btn">
              <CheckCircle2 className="w-4 h-4" /> {saving ? "Saving…" : "Save changes"}
            </button>
          </form>

          {/* Subscription/billing info */}
          <div className="brut-card p-6 bg-paper lg:col-span-1">
            <div className="overline">Billing</div>
            <div className="mt-3 text-sm space-y-3 text-ink/85 leading-relaxed">
              <p>Credits are one‑time purchases — no auto‑renewal.</p>
              <p>Receipts arrive via email after each payment.</p>
              <p>Questions? <a href="mailto:gomixings@gmail.com" className="underline font-bold">gomixings@gmail.com</a></p>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="overline">{label}</div>
      <div className="font-heading font-black text-2xl mt-0.5">{value}</div>
    </div>
  );
}
