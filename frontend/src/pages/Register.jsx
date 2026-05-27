import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { useAuth, formatApiErrorDetail } from "@/context/AuthContext";
import { toast } from "sonner";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      await register(name, email, password);
      toast.success("Account created");
      navigate("/dashboard");
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail) || e.message;
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />
      <div className="max-w-md mx-auto px-5 py-16">
        <div className="brut-card p-8 bg-butter">
          <span className="overline">Create account</span>
          <h1 className="font-heading font-black text-3xl mt-1">Start learning.</h1>
          <p className="mt-2 text-ink/70">Free forever. No credit card required.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="brut-input mt-1"
                placeholder="Ada Lovelace"
                data-testid="register-name-input"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="brut-input mt-1"
                placeholder="you@example.com"
                data-testid="register-email-input"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="brut-input mt-1"
                placeholder="At least 6 characters"
                data-testid="register-password-input"
              />
            </div>
            {err && (
              <div className="brut-card bg-rose/60 p-3 text-sm font-medium" data-testid="register-error">
                {err}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="brut-btn bg-white w-full"
              data-testid="register-submit-btn"
            >
              {loading ? "Creating account…" : "Create account"}
            </button>
          </form>

          <div className="mt-6 text-sm text-ink/70">
            Already have one?{" "}
            <Link to="/login" className="font-bold underline" data-testid="register-to-login">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
