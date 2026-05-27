import React, { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { toast } from "sonner";
import { Play, Pause, SkipBack, SkipForward, Loader2, Volume2 } from "lucide-react";

export default function VideoPlayer({ pathId, voice = "alloy" }) {
  const [slides, setSlides] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/paths/${pathId}/video`);
        setSlides(data.slides || []);
      } catch {
        setSlides([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [pathId]);

  const generate = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post(`/paths/${pathId}/video/generate`, { voice });
      setSlides(data.slides || []);
      toast.success("Chapter videos ready");
    } catch (e) {
      toast.error("Generation failed. Try again.");
    } finally {
      setGenerating(false);
    }
  };

  const togglePlay = () => {
    if (!slides || !slides[index]) return;
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play();
      setPlaying(true);
    } else {
      audio.pause();
      setPlaying(false);
    }
  };

  const goNext = () => {
    if (!slides) return;
    if (index < slides.length - 1) {
      setIndex(index + 1);
      setPlaying(false);
    }
  };

  const goPrev = () => {
    if (index > 0) {
      setIndex(index - 1);
      setPlaying(false);
    }
  };

  // When index changes, load new audio
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.load();
      setPlaying(false);
    }
  }, [index]);

  if (loading) {
    return (
      <div className="brut-card p-6 bg-white">
        <div className="overline">Chapter videos</div>
        <p className="mt-2 text-sm text-ink/70">Loading…</p>
      </div>
    );
  }

  if (!slides || slides.length === 0) {
    return (
      <div className="brut-card p-6 bg-white">
        <div className="overline flex items-center gap-2"><Volume2 className="w-4 h-4" /> Chapter videos</div>
        <h3 className="font-heading font-black text-xl mt-1">Generate AI narrated chapter videos</h3>
        <p className="mt-2 text-sm text-ink/80 leading-relaxed">
          We'll create a slide image + voice narration for each module using Gemini Nano Banana and OpenAI TTS.
          Just one click. Takes ~30–60 seconds.
        </p>
        <button
          onClick={generate}
          disabled={generating}
          className="brut-btn-primary mt-4 text-sm"
          data-testid="generate-video-btn"
        >
          {generating ? (<><Loader2 className="w-4 h-4 animate-spin" /> Generating…</>) : "Generate chapter videos"}
        </button>
      </div>
    );
  }

  const current = slides[index];

  return (
    <div className="brut-card p-5 md:p-6 bg-white" data-testid="video-player">
      <div className="flex items-center justify-between">
        <div>
          <div className="overline">Chapter video</div>
          <h3 className="font-heading font-black text-xl mt-0.5">{current.title}</h3>
        </div>
        <div className="text-xs font-mono text-ink/60">{index + 1} / {slides.length}</div>
      </div>

      <div className="mt-4 relative aspect-video w-full border-2 border-ink rounded-md overflow-hidden bg-paper">
        {current.image_url ? (
          <img
            src={`${process.env.REACT_APP_BACKEND_URL}${current.image_url}`}
            alt={current.title}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-lavender">
            <div className="text-center px-6">
              <div className="overline">Module {index + 1}</div>
              <div className="font-heading font-black text-2xl mt-1">{current.title}</div>
            </div>
          </div>
        )}
        <div className="absolute bottom-0 left-0 right-0 bg-ink/85 text-paper p-4">
          <div className="text-xs font-bold uppercase tracking-widest mb-1">Module {index + 1}</div>
          <div className="font-heading font-black text-base md:text-lg leading-tight">{current.title}</div>
        </div>
      </div>

      {current.audio_url && (
        <audio
          ref={audioRef}
          src={`${process.env.REACT_APP_BACKEND_URL}${current.audio_url}`}
          onEnded={() => { setPlaying(false); if (index < slides.length - 1) { setIndex(index + 1); } }}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />
      )}

      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={goPrev} disabled={index === 0} className="brut-btn-ghost !p-2" data-testid="video-prev">
            <SkipBack className="w-4 h-4" />
          </button>
          <button onClick={togglePlay} className="brut-btn-primary !p-2.5" data-testid="video-play">
            {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
          </button>
          <button onClick={goNext} disabled={index === slides.length - 1} className="brut-btn-ghost !p-2" data-testid="video-next">
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
        <div className="text-xs text-ink/60 max-w-[60%] line-clamp-2 text-right hidden md:block">{current.summary}</div>
      </div>

      <details className="mt-4 group">
        <summary className="overline cursor-pointer">Narration transcript</summary>
        <p className="mt-2 text-sm text-ink/80 leading-relaxed">{current.narration}</p>
      </details>
    </div>
  );
}
