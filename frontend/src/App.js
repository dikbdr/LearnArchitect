import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import Chatbot from "@/components/Chatbot";
import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import Dashboard from "@/pages/Dashboard";
import Generator from "@/pages/Generator";
import PathView from "@/pages/PathView";
import QuizView from "@/pages/QuizView";
import Pricing from "@/pages/Pricing";
import Profile from "@/pages/Profile";
import Checkout from "@/pages/Checkout";

function GlobalChatbot() {
  const { user } = useAuth();
  if (!user) return null;
  return <Chatbot />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-right" richColors closeButton />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/generate" element={<ProtectedRoute><Generator /></ProtectedRoute>} />
          <Route path="/path/:id" element={<ProtectedRoute><PathView /></ProtectedRoute>} />
          <Route path="/quiz/:pathId" element={<ProtectedRoute><QuizView /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/checkout/success" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <GlobalChatbot />
      </BrowserRouter>
    </AuthProvider>
  );
}
