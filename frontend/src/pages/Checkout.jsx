import React, { useEffect, useState, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

export default function Checkout() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const { setUser } = useAuth();
  const [status, setStatus] = useState("pending");
  const [details, setDetails] = useState(null);
  const pollRef = useRef(null);
  const attemptsRef = useRef(0);

  useEffect(() => {
    if (!sessionId) {
      setStatus("error");
      return;
    }
    const poll = async () => {
      attemptsRef.current += 1;
      try {
        const { data } = await api.get(`/payments/status/${sessionId}`);
        setDetails(data);
        if (data.payment_status === "paid") {
          setStatus("paid");
          // refresh user
          try {
            const { data: u } = await api.get("/auth/me");
            setUser(u);
          } catch (err) { console.warn("Refresh user after payment failed", err); }
          if (pollRef.current) clearInterval(pollRef.current);
        } else if (data.status === "expired" || attemptsRef.current >= 10) {
          setStatus("failed");
          if (pollRef.current) clearInterval(pollRef.current);
        }
      } catch {
        if (attemptsRef.current >= 10) {
          setStatus("failed");
          if (pollRef.current) clearInterval(pollRef.current);
        }
      }
    };
    poll();
    pollRef.current = setInterval(poll, 2500);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [sessionId, setUser]);

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-2xl mx-auto px-5 md:px-8 py-16 w-full">
        {status === "pending" && (
          <div className="brut-card p-10 bg-white text-center" data-testid="checkout-pending">
            <Loader2 className="w-12 h-12 animate-spin mx-auto" />
            <h1 className="font-heading font-black text-3xl mt-4">Confirming your payment…</h1>
            <p className="mt-2 text-ink/70 text-sm">This usually takes just a moment.</p>
          </div>
        )}
        {status === "paid" && (
          <div className="brut-card p-10 bg-mint text-center" data-testid="checkout-success">
            <CheckCircle2 className="w-14 h-14 mx-auto" />
            <h1 className="font-heading font-black text-4xl mt-4">Payment successful 🎉</h1>
            <p className="mt-2 text-ink/80">
              ${(details?.amount_total / 100 || 0).toFixed(2)} {String(details?.currency || "").toUpperCase()} charged.
              Your credits have been added.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link to="/generate" className="brut-btn-primary" data-testid="checkout-generate-btn">Generate a path</Link>
              <Link to="/dashboard" className="brut-btn bg-white" data-testid="checkout-dashboard-btn">Go to dashboard</Link>
            </div>
          </div>
        )}
        {status === "failed" && (
          <div className="brut-card p-10 bg-white text-center" data-testid="checkout-failed">
            <XCircle className="w-14 h-14 mx-auto text-rose" />
            <h1 className="font-heading font-black text-3xl mt-4">Payment not completed</h1>
            <p className="mt-2 text-ink/70 text-sm">No charge was made. You can try again or contact support.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/pricing" className="brut-btn-primary" data-testid="checkout-retry-btn">Try again</Link>
              <a href="mailto:gomixings@gmail.com" className="brut-btn bg-white">Contact support</a>
            </div>
          </div>
        )}
        {status === "error" && (
          <div className="brut-card p-10 bg-white text-center" data-testid="checkout-error">
            <h1 className="font-heading font-black text-3xl">Missing session</h1>
            <p className="mt-2 text-ink/70 text-sm">Open pricing to try again.</p>
            <Link to="/pricing" className="brut-btn-primary mt-5">Back to pricing</Link>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
