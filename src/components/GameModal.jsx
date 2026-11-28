import { useEffect, useRef, useState } from "react";

import HoldButton from "./HoldButton";
import FullscreenButton from "./FullscreenButton";
import SettingsMenu from "./SettingsMenu";

export default function GameModal({
  game,
  smoothStage,
  onClose,
  isFullscreen,
  onToggleFullscreen,
  notice,
  embedMode,
  onToggleSmoothStage,
  desktopMode,
  onDownload,
  hiddenCount,
  onShowHidden,
}) {
  const iframeRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  useEffect(() => {
    setLoaded(false);
  }, [game.url]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Lock body scroll while the game modal is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // In Smooth Stage mode, cap the iframe's logical CSS viewport to ~1120x740
  // while keeping the exact screen aspect ratio, then upscale via GPU transform.
  // On a 4500x3000 Surface Studio this cuts canvas pixel work by 4x-6x.
  const scale = smoothStage
    ? Math.max(1, viewport.w / 1120, viewport.h / 740)
    : 1;
  const logicalWidth = Math.ceil(viewport.w / scale);
  const logicalHeight = Math.ceil(viewport.h / scale);

  const handleLoad = () => {
    setLoaded(true);
    try {
      iframeRef.current?.focus();
    } catch {
      // Cross-origin focus is best-effort
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={game.name}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-50 overflow-hidden bg-black select-none"
    >
      {/* Scaled or native game stage */}
      <div
        className="absolute left-0 top-0 overflow-hidden bg-black"
        style={
          scale > 1
            ? {
                width: `${logicalWidth}px`,
                height: `${logicalHeight}px`,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }
            : {
                width: "100%",
                height: "100%",
              }
        }
      >
        <iframe
          ref={iframeRef}
          src={game.url}
          title={game.name}
          onLoad={handleLoad}
          allow="autoplay; fullscreen; gamepad"
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          className={`block h-full w-full border-0 transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>

      {/* Poster loading splash (no text needed for toddlers) */}
      <div
        aria-hidden={loaded}
        className={`pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-8 bg-[#111214] transition-opacity duration-300 ${
          loaded ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="w-[min(70vw,560px)] rounded-[28px] border-2 border-[#33363D] bg-[#1C1E22] p-4 shadow-[0_12px_0_0_#000000]">
          <img
            src={game.thumbnail}
            alt=""
            draggable={false}
            className="block h-auto w-full rounded-[18px]"
          />
        </div>
        <div className="flex items-center gap-3">
          <span
            className="loading-dot h-4 w-4 rounded-full bg-[#00B4A6]"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="loading-dot h-4 w-4 rounded-full bg-[#68CFC5]"
            style={{ animationDelay: "150ms" }}
          />
          <span
            className="loading-dot h-4 w-4 rounded-full bg-[#FF6B6B]"
            style={{ animationDelay: "300ms" }}
          />
        </div>
      </div>

      <div aria-label="Parent controls" className="fixed top-1 right-1 z-[60] flex items-center gap-1">
        <FullscreenButton isFullscreen={isFullscreen} onToggle={onToggleFullscreen} />
        <SettingsMenu embedMode={embedMode} smoothStage={smoothStage} onToggleSmoothStage={onToggleSmoothStage} desktopMode={desktopMode} onDownload={onDownload} hiddenCount={hiddenCount} onShowHidden={onShowHidden} />
      </div>
      <div className="fixed top-1 left-1/2 z-[60] -translate-x-1/2">
        <HoldButton
          durationMs={2000}
          label="Hold 2 seconds to return to games"
          onComplete={onClose}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-7 w-7 fill-none stroke-white"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </HoldButton>
      </div>
      {notice && <p role="status" className="absolute top-16 left-1/2 -translate-x-1/2 z-[60] rounded-xl bg-[#1C1E22] px-4 py-2 text-sm text-[#E9EDF2]">{notice}</p>}
    </div>
  );
}
