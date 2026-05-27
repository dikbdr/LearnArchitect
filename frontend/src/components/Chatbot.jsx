import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { MessageCircle, X, Send, Mic, Volume2, Loader2, Square } from "lucide-react";

export default function Chatbot() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi! I'm your learning assistant. Ask me anything about your path, projects, or any concept." },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const scrollRef = useRef(null);
  const audioRef = useRef(null);

  // Get current path_id from URL if on a path/quiz page
  const pathIdMatch = location.pathname.match(/\/(?:path|quiz)\/([^/]+)/);
  const pathId = pathIdMatch ? pathIdMatch[1] : null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open]);

  if (!user) return null;

  const sendText = async (text) => {
    if (!text.trim() || sending) return;
    setMessages((prev) => [...prev, { role: "user", text }]);
    setInput("");
    setSending(true);
    try {
      const { data } = await api.post("/chat", { message: text, session_id: sessionId, path_id: pathId });
      if (data.session_id && !sessionId) setSessionId(data.session_id);
      setMessages((prev) => [...prev, { role: "assistant", text: data.reply }]);
    } catch (e) {
      setMessages((prev) => [...prev, { role: "assistant", text: "Sorry, I couldn't reply right now." }]);
    } finally {
      setSending(false);
    }
  };

  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      audioChunksRef.current = [];
      mr.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await handleTranscribe(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (e) {
      alert("Microphone access denied. Please allow microphone in your browser.");
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleTranscribe = async (blob) => {
    setTranscribing(true);
    try {
      const fd = new FormData();
      fd.append("file", blob, "voice.webm");
      const { data } = await api.post("/chat/voice/transcribe", fd, { headers: { "Content-Type": "multipart/form-data" } });
      if (data.text && data.text.trim()) {
        await sendText(data.text);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", text: "I couldn't hear that. Try again?" }]);
      }
    } catch (e) {
      setMessages((prev) => [...prev, { role: "assistant", text: "Voice transcription failed. Please type instead." }]);
    } finally {
      setTranscribing(false);
    }
  };

  const handleSpeak = async (text) => {
    if (speaking) {
      if (audioRef.current) audioRef.current.pause();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const { data } = await api.post("/chat/voice/speak", { text });
      const audio = new Audio(`data:${data.mime};base64,${data.audio_base64}`);
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onpause = () => setSpeaking(false);
      audio.play();
    } catch (e) {
      setSpeaking(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-50 brut-btn-primary !rounded-full !p-0 w-14 h-14 shadow-brutLg"
          aria-label="Open chat"
          data-testid="open-chat-btn"
        >
          <MessageCircle className="w-6 h-6" />
        </button>
      )}

      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-[92vw] sm:w-[400px] h-[560px] brut-card bg-white flex flex-col overflow-hidden" data-testid="chat-panel">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b-2 border-ink bg-butter">
            <div>
              <div className="font-heading font-black text-lg">Learning Assistant</div>
              <div className="text-[11px] uppercase tracking-widest font-bold text-ink/70">Claude Sonnet 4.5 · Voice ready</div>
            </div>
            <button onClick={() => setOpen(false)} className="p-1 hover:bg-white border-2 border-ink rounded-md" data-testid="close-chat-btn">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-paper">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] border-2 border-ink rounded-md p-3 text-sm leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-mint" : "bg-white"}`}>
                  {m.text}
                  {m.role === "assistant" && i > 0 && (
                    <button
                      onClick={() => handleSpeak(m.text)}
                      className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest hover:underline"
                      data-testid={`speak-msg-${i}`}
                    >
                      {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />} {speaking ? "Stop" : "Listen"}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {(sending || transcribing) && (
              <div className="flex items-center gap-2 text-xs text-ink/60">
                <Loader2 className="w-3 h-3 animate-spin" /> {transcribing ? "Transcribing…" : "Thinking…"}
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => { e.preventDefault(); sendText(input); }}
            className="border-t-2 border-ink p-3 bg-white flex items-center gap-2"
          >
            <button
              type="button"
              onClick={recording ? handleStopRecording : handleStartRecording}
              className={`border-2 border-ink rounded-md p-2 ${recording ? "bg-rose animate-pulse" : "bg-white hover:bg-mint"}`}
              data-testid="chat-mic-btn"
              title={recording ? "Stop recording" : "Voice input"}
            >
              <Mic className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={recording ? "Recording… click stop when done" : "Ask anything…"}
              className="flex-1 border-2 border-ink rounded-md px-3 py-2 text-sm focus:outline-none focus:shadow-brut transition-shadow"
              disabled={recording}
              data-testid="chat-input"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="brut-btn-primary !p-2 !shadow-brut"
              data-testid="chat-send-btn"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
