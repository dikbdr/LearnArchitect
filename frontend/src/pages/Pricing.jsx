import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { Check, Sparkles, Mail, Crown } from "lucide-react";

const PLAN_META = {
  free:     { color: "bg-white",     features: ["1 learning path", "Auto-generated quizzes", "Progress tracking", "AI chat assistant"] },
  basic:    { color: "bg-mint",      features: ["6 learning paths", "Everything in Free", "Voice chat assistant", "Email reminders"] },
  standard: { color: "bg-butter",    badge: "Recruiter favorite", features: ["20 learning paths", "Everything in Basic", "Interview Mocks (10 Qs per path)", "Exam Mocks (10 Qs per path)", "Practice timer + PDF export", "AI chapter videos"] },
  premium:  { color: "bg-lavender",  features: ["Unlimited paths", "Everything in Standard", "Custom curricula", "Direct support line"] },
};

export default function Pricing() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [busy, setBusy] = useState(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactMessage, setContactMessage] = useState("");
  const [contactSending, setContactSending] = useState(false);

  useEffect(() => {
    api.get("/plans").then(({ data }) => setPlans(data)).catch(() => {});
  }, []);

  const handleSubscribe = async (planId) => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (planId === "free") {
      toast.info("You're already on the Free plan.");
      return;
    }
    if (planId === "premium") {
      setContactOpen(true);
      return;
    }
    setBusy(planId);
    try {
      const { data } = await api.post("/payments/checkout", {
        plan: planId,
        origin: window.location.origin,
      });
      window.location.href = data.url;
    } catch (e) {
      toast.error("Could not start checkout");
    } finally {
      setBusy(null);
    }
  };

  const sendContact = async (e) => {
    e.preventDefault();
    if (contactMessage.trim().length < 5) {
      toast.error("Please add a short message");
      return;
    }
    setContactSending(true);
    try {
      await api.post("/premium/contact", { message: contactMessage.trim() });
      toast.success("Message sent! We'll get back to you soon.");
      setContactOpen(false);
      setContactMessage("");
    } catch {
      toast.error("Send failed — please email gomixings@gmail.com directly.");
    } finally {
      setContactSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-7xl mx-auto px-5 md:px-8 py-14 w-full">
        <div className="text-center max-w-2xl mx-auto">
          <span className="overline">Pricing</span>
          <h1 className="font-heading font-black tracking-tighter text-4xl md:text-6xl mt-2">
            Simple, one‑time <span className="bg-butter px-2 border-2 border-ink shadow-brut inline-block rotate-[-1deg]">credits.</span>
          </h1>
          <p className="mt-4 text-ink/70">No subscriptions. Pay only for the paths you want. Secure checkout via Stripe.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mt-12">
          {plans.map((p) => {
            const meta = PLAN_META[p.id] || PLAN_META.free;
            const isCurrent = user && user.plan === p.id;
            return (
              <div key={p.id} className={`brut-card brut-card-hover p-6 ${meta.color} relative`} data-testid={`plan-${p.id}`}>
                {meta.badge && (
                  <div className="absolute -top-3 left-4 brut-tag bg-rose text-ink shadow-brut" data-testid={`plan-badge-${p.id}`}>
                    {meta.badge}
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="overline">{p.label}</div>
                  {p.id === "premium" && <Crown className="w-4 h-4" />}
                </div>
                <div className="mt-3 font-heading font-black tracking-tighter text-4xl">
                  {p.id === "premium" ? "Custom" : p.price === 0 ? "Free" : `$${p.price}`}
                </div>
                <div className="text-xs text-ink/60 mt-0.5">
                  {p.id === "premium" ? "contact us" : p.id === "free" ? "forever" : `for ${p.credits} learning paths`}
                </div>

                <ul className="mt-5 space-y-2 text-sm">
                  {meta.features.map((f, i) => (
                    <li key={i} className="flex gap-2"><Check className="w-4 h-4 mt-0.5 flex-shrink-0" />{f}</li>
                  ))}
                </ul>

                <button
                  onClick={() => handleSubscribe(p.id)}
                  disabled={busy === p.id || isCurrent}
                  className={`mt-6 w-full text-sm ${p.id === "premium" ? "brut-btn-lavender" : p.id === "standard" ? "brut-btn-primary" : "brut-btn bg-white"}`}
                  data-testid={`subscribe-${p.id}`}
                >
                  {isCurrent ? "Your current plan" :
                   busy === p.id ? "Redirecting…" :
                   p.id === "free" ? "Get started" :
                   p.id === "premium" ? (<><Mail className="w-4 h-4" /> Contact us</>) :
                   (<><Sparkles className="w-4 h-4" /> Get {p.credits} credits</>)}
                </button>
              </div>
            );
          })}
        </div>

        <p className="text-center mt-10 text-xs text-ink/60">
          Test mode is enabled — use any Stripe test card (e.g. 4242 4242 4242 4242).
        </p>
      </main>

      {contactOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setContactOpen(false)}>
          <form
            onSubmit={sendContact}
            onClick={(e) => e.stopPropagation()}
            className="brut-card bg-white p-7 max-w-md w-full"
            data-testid="premium-contact-modal"
          >
            <div className="overline">Premium plan</div>
            <h3 className="font-heading font-black text-2xl mt-1">Let's talk.</h3>
            <p className="mt-2 text-sm text-ink/70">Tell us about your needs. We'll get back within 24h.</p>
            <textarea
              required
              value={contactMessage}
              onChange={(e) => setContactMessage(e.target.value)}
              rows={5}
              placeholder="Hi! I'm interested in Premium because…"
              className="brut-input mt-4 resize-none"
              data-testid="premium-contact-message"
            />
            <div className="mt-5 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setContactOpen(false)} className="brut-btn-ghost text-sm">Cancel</button>
              <button type="submit" disabled={contactSending} className="brut-btn-primary text-sm" data-testid="premium-contact-send">
                {contactSending ? "Sending…" : "Send"}
              </button>
            </div>
          </form>
        </div>
      )}

      <Footer />
    </div>
  );
}
