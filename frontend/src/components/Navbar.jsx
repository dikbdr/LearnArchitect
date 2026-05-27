import React from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { GraduationCap, LogOut, LayoutDashboard, Sparkles, CreditCard, User } from "lucide-react";

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-40 bg-paper border-b-2 border-ink">
      <div className="max-w-7xl mx-auto px-5 md:px-8 h-16 flex items-center justify-between">
        <Link to={user ? "/dashboard" : "/"} data-testid="nav-home-link" className="flex items-center gap-2">
          <div className="w-9 h-9 bg-butter border-2 border-ink rounded-md shadow-brut flex items-center justify-center">
            <GraduationCap className="w-5 h-5" strokeWidth={2.5} />
          </div>
          <span className="font-heading font-black text-xl tracking-tight">LearnArchitect</span>
        </Link>

        <nav className="flex items-center gap-2 md:gap-3">
          {user ? (
            <>
              <NavLink
                to="/dashboard"
                data-testid="nav-dashboard-link"
                className={({ isActive }) =>
                  `hidden md:inline-flex brut-btn-ghost text-sm py-2 px-3 ${isActive ? "bg-mint" : ""}`
                }
              >
                <LayoutDashboard className="w-4 h-4" /> Dashboard
              </NavLink>
              <NavLink
                to="/pricing"
                data-testid="nav-pricing-link"
                className={({ isActive }) =>
                  `hidden sm:inline-flex brut-btn-ghost text-sm py-2 px-3 ${isActive ? "bg-lavender" : ""}`
                }
              >
                <CreditCard className="w-4 h-4" /> Pricing
              </NavLink>
              <NavLink
                to="/generate"
                data-testid="nav-generate-link"
                className={({ isActive }) =>
                  `brut-btn-primary text-sm py-2 px-3 ${isActive ? "bg-mint" : ""}`
                }
              >
                <Sparkles className="w-4 h-4" /> New
              </NavLink>
              <NavLink
                to="/profile"
                data-testid="nav-profile-link"
                className="brut-btn-ghost text-sm py-2 px-2"
                title="Profile"
              >
                <User className="w-4 h-4" />
              </NavLink>
              <button
                onClick={handleLogout}
                data-testid="nav-logout-btn"
                className="brut-btn-ghost text-sm py-2 px-2"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <Link to="/pricing" data-testid="nav-pricing-link-guest" className="hidden sm:inline-flex brut-btn-ghost text-sm py-2 px-3">
                Pricing
              </Link>
              <Link to="/login" data-testid="nav-login-link" className="brut-btn-ghost text-sm py-2 px-3">
                Log in
              </Link>
              <Link to="/register" data-testid="nav-register-link" className="brut-btn-primary text-sm py-2 px-3">
                Start free
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
