import React from "react";
import { Link } from "react-router-dom";
import { Mail, Sparkles } from "lucide-react";

const APP_VERSION = "v1.0.0";

export default function Footer() {
  return (
    <footer className="border-t-2 border-ink bg-ink text-paper mt-20" data-testid="app-footer">
      <div className="max-w-7xl mx-auto px-5 md:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 bg-butter border-2 border-paper rounded-md flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-ink" />
              </div>
              <span className="font-heading font-black text-xl tracking-tight text-paper">LearnArchitect</span>
            </div>
            <p className="mt-4 text-paper/70 text-sm leading-relaxed max-w-md">
              Your AI Learning Architect. Type a topic — get a complete structured learning path with lessons,
              projects, quizzes and a roadmap. Powered by GPT-5.2, Claude Sonnet 4.5 & Gemini 3 Pro.
            </p>
          </div>

          <div>
            <div className="overline text-paper/60">Product</div>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/" className="hover:text-butter transition-colors" data-testid="footer-home">Home</Link></li>
              <li><Link to="/pricing" className="hover:text-butter transition-colors" data-testid="footer-pricing">Pricing</Link></li>
              <li><Link to="/generate" className="hover:text-butter transition-colors" data-testid="footer-generate">Generate</Link></li>
              <li><Link to="/dashboard" className="hover:text-butter transition-colors" data-testid="footer-dashboard">Dashboard</Link></li>
            </ul>
          </div>

          <div>
            <div className="overline text-paper/60">Contact</div>
            <a
              href="mailto:gomixings@gmail.com"
              className="mt-3 inline-flex items-center gap-2 text-sm hover:text-butter transition-colors"
              data-testid="footer-email"
            >
              <Mail className="w-4 h-4" /> gomixings@gmail.com
            </a>
            <div className="mt-4 text-xs text-paper/50 leading-relaxed">
              For Premium plan inquiries, please contact us directly.
            </div>
          </div>
        </div>

        <div className="border-t border-paper/15 mt-12 pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-paper/60">
          <div data-testid="footer-trademark">
            <span className="font-heading font-bold text-paper">DikSoft™</span> · LearnArchitect {APP_VERSION}
            <span className="mx-2">·</span>
            Proprietary License · © {new Date().getFullYear()} DikSoft. All rights reserved.
          </div>
          <div className="font-mono text-[10px] text-paper/40">build: stable · {APP_VERSION}</div>
        </div>
      </div>
    </footer>
  );
}
