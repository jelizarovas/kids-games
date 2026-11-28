import useHold from "../useHold";

export default function HoldButton({ label, onComplete, children, active = false, durationMs = 1500 }) {
  const { progress, handlers } = useHold({ durationMs, onHold: onComplete });
  return (
    <button type="button" {...handlers}
      onClick={(event) => { handlers.onClick(event); event.preventDefault(); }}
      className={`hold-button ${active ? "hold-button-active" : ""}`}
      aria-label={label} title={`${label}. Hold, then release. Keyboard: hold Shift + Enter.`}>
      <svg viewBox="0 0 48 48" className="hold-ring" aria-hidden="true">
        <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
        <circle cx="24" cy="24" r="21" fill="none" stroke="#68CFC5" strokeWidth="3" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} />
      </svg>
      {children}
      {progress > 0 && <span className="hold-hint">{progress >= 1 ? "Release to confirm" : label}</span>}
    </button>
  );
}
