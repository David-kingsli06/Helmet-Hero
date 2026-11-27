"use client";

import { useEffect, useRef, useState } from "react";
import { SCENES, TOTAL_FRAMES, FRAME_PATH_PATTERN } from "./heroConfig";
import SceneTitles from "./SceneTitles";
import { createFrameStore, getDecodeWindowSize } from "@/lib/frameStore";
import { drawCover, fitCanvas } from "@/lib/canvas";

// Time constant of the easing toward the scroll position, in seconds.
const SMOOTHING_SECONDS = 0.12;

const getFrameUrl = (_folder: string, frameNumber: number) =>
  FRAME_PATH_PATTERN(frameNumber);

export default function ScrollVideoHero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // States
  const [progress, setProgress] = useState<number>(0);
  const [loadPercentage, setLoadPercentage] = useState<number>(0);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [mode, setMode] = useState<"frames" | "video">("frames");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check reduced motion preference
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  // Frame loading, canvas drawing and scroll playback
  useEffect(() => {
    const canvas = mode === "frames" ? canvasRef.current : null;
    const ctx = canvas?.getContext("2d", { alpha: false });

    let targetFrame = 0;
    let drawnBitmap: ImageBitmap | null = null;
    let drawRequest = 0;

    const store =
      canvas && ctx
        ? createFrameStore({
            scenes: [{ folder: "helmet", frameCount: TOTAL_FRAMES }],
            getUrl: getFrameUrl,
            windowSize: getDecodeWindowSize(),
            // Decodes finish in bursts, so draw at most once per screen refresh.
            onDecoded: () => {
              if (drawRequest) return;
              drawRequest = requestAnimationFrame(() => {
                drawRequest = 0;
                draw();
              });
            },
            onProgress: (percent, ready) => {
              setLoadPercentage(percent);
              if (ready) setIsLoaded(true);
            },
          })
        : null;

    // Draws the best available frame, skipping repeat draws.
    function draw() {
      if (!ctx || !store) return;
      const nearest = store.getNearest(targetFrame);
      if (!nearest || nearest.bitmap === drawnBitmap) return;
      drawCover(ctx, nearest.bitmap);
      drawnBitmap = nearest.bitmap;
    }

    const readScroll = () => {
      const container = containerRef.current;
      if (!container) return 0;
      const rect = container.getBoundingClientRect();
      const scrollable = rect.height - window.innerHeight;
      return scrollable > 0 ? Math.max(0, Math.min(1, -rect.top / scrollable)) : 0;
    };

    const render = (value: number) => {
      setProgress(value);
      if (store) {
        const frame = Math.round(value * (TOTAL_FRAMES - 1));
        if (frame !== targetFrame) {
          targetFrame = frame;
          store.setPlayhead(frame);
        }
        draw();
      } else {
        const video = videoRef.current;
        if (video?.duration) video.currentTime = value * video.duration;
      }
    };

    // Ease toward the scroll position so a wheel step plays through the frames
    // in between. The loop stops once it has caught up.
    let target = readScroll();
    let current = target;
    let loop = 0;
    let lastTime = 0;
    const tick = (time: number) => {
      const elapsed = Math.min(0.1, lastTime ? (time - lastTime) / 1000 : 1 / 60);
      lastTime = time;
      const ease = prefersReducedMotion ? 1 : 1 - Math.exp(-elapsed / SMOOTHING_SECONDS);
      current += (target - current) * ease;
      const settled = Math.abs(target - current) * TOTAL_FRAMES < 0.1;
      if (settled) current = target;
      render(current);
      loop = settled ? 0 : requestAnimationFrame(tick);
      if (settled) lastTime = 0;
    };

    const onScroll = () => {
      target = readScroll();
      if (!loop) loop = requestAnimationFrame(tick);
    };

    const resizeObserver = new ResizeObserver(() => {
      if (canvas && fitCanvas(canvas)) {
        drawnBitmap = null; // resizing clears the canvas
        draw();
      }
      onScroll();
    });
    if (canvas) {
      resizeObserver.observe(canvas);
      fitCanvas(canvas);
    }
    store?.start();
    // Start where the page already is, without animating from the top.
    if (store) {
      targetFrame = Math.round(current * (TOTAL_FRAMES - 1));
      store.setPlayhead(targetFrame);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    loop = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("scroll", onScroll);
      resizeObserver.disconnect();
      cancelAnimationFrame(loop);
      cancelAnimationFrame(drawRequest);
      store?.destroy();
    };
  }, [mode, prefersReducedMotion]);

  return (
    <section
      id="hero"
      ref={containerRef}
      className="relative w-full bg-[#050507]"
      // 800vh provides slow, deliberate scrub rate so captions don't run away
      style={{ height: prefersReducedMotion ? "100vh" : "800vh" }}
    >
      {/*
        Sticky Viewport occupies full 100vh directly from the top (top-0)
      */}
      <div className="sticky top-0 left-0 w-full h-screen overflow-hidden flex items-center justify-center bg-[#050507]">
        {/* Cinematic Canvas or Fallback Video - Clean, raw original frame with NO shadow overlay */}
        {mode === "frames" ? (
          <canvas
            ref={canvasRef}
            className="w-full h-full object-cover select-none pointer-events-none"
            style={{ display: "block" }}
          />
        ) : (
          <video
            ref={videoRef}
            src="/helmet-hero.mp4"
            muted
            playsInline
            preload="auto"
            className="w-full h-full object-cover select-none pointer-events-none"
          />
        )}

        {/* Narrative Scene Titles */}
        <SceneTitles scenes={SCENES} currentProgress={progress} />

        {/* Preload hairline progress */}
        {!isLoaded && (
          <div className="absolute top-0 left-0 right-0 z-40 h-[2px] bg-zinc-900">
            <div
              className="h-full bg-red-600 transition-[width] duration-200 ease-out shadow-[0_0_8px_#ef4444]"
              style={{ width: `${loadPercentage}%` }}
            />
          </div>
        )}

        {/* Source Switcher */}
        <div className="absolute bottom-4 right-6 z-30 hidden lg:flex items-center gap-3 text-[9px] font-mono tracking-widest text-zinc-600">
          <span>SOURCE:</span>
          <button
            onClick={() => setMode("frames")}
            className={`transition-colors ${
              mode === "frames" ? "text-red-400 font-bold" : "hover:text-zinc-400"
            }`}
          >
            240-WEBP
          </button>
          <span>/</span>
          <button
            onClick={() => setMode("video")}
            className={`transition-colors ${
              mode === "video" ? "text-red-400 font-bold" : "hover:text-zinc-400"
            }`}
          >
            MP4-SCRUB
          </button>
        </div>
      </div>
    </section>
  );
}
