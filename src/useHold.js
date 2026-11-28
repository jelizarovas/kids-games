import { useEffect, useRef, useState } from "react";

// Complete on release so fullscreen retains the browser's user activation.
export default function useHold({ durationMs = 1500, onHold, slop = 18 }) {
  const [progress, setProgress] = useState(0);
  const gesture = useRef(null);
  const frame = useRef(null);
  const suppressClick = useRef(false);
  const cancel = () => {
    if (gesture.current) suppressClick.current = true;
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    setProgress(0);
  };
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancelAnimationFrame(frame.current);
    };
  }, []);
  const start = (input) => {
    if (gesture.current) return;
    suppressClick.current = false;
    gesture.current = { ...input, start: performance.now() };
    const tick = (now) => {
      if (!gesture.current) return;
      const ratio = Math.min(1, (now - gesture.current.start) / durationMs);
      setProgress(ratio);
      if (ratio < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };
  const finish = (event) => {
    const current = gesture.current;
    if (!current) return;
    const complete = performance.now() - current.start >= durationMs;
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    setProgress(0);
    if (complete) {
      suppressClick.current = true;
      onHold(event);
    }
  };
  return {
    progress,
    handlers: {
      onPointerDown: (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        start({ id: event.pointerId, x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove: (event) => {
        const current = gesture.current;
        if (current?.id !== event.pointerId) return;
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > slop) cancel();
      },
      onPointerUp: (event) => {
        if (gesture.current?.id === event.pointerId) finish(event);
      },
      onPointerCancel: cancel,
      onLostPointerCapture: () => { if (gesture.current) cancel(); },
      onBlur: cancel,
      onKeyDown: (event) => {
        if ((event.key !== " " && event.key !== "Enter") || !event.shiftKey) return;
        event.preventDefault();
        if (!event.repeat) start({ key: event.key });
      },
      onKeyUp: (event) => {
        if (gesture.current?.key === event.key) {
          event.preventDefault();
          finish(event);
        }
      },
      onClick: (event) => {
        if (!suppressClick.current) return false;
        event.preventDefault();
        event.stopPropagation();
        suppressClick.current = false;
        return true;
      },
      onContextMenu: (event) => event.preventDefault(),
    },
  };
}
