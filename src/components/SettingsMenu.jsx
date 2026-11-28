import { useEffect, useRef, useState } from "react";

export default function SettingsMenu({ embedMode, smoothStage, onToggleSmoothStage, desktopMode, onDownload, hiddenCount, onShowHidden }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const clickAway = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", clickAway);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", clickAway);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="settings-menu" ref={containerRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={triggerRef} type="button" className="icon-button settings-trigger" aria-label="Settings" title="Settings" aria-expanded={open} aria-controls="settings-dropdown" onClick={() => setOpen((previous) => !previous)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
      </button>
      {open && <div id="settings-dropdown" className="settings-dropdown" role="group" aria-label="App settings">
        <button type="button" className="settings-option" onClick={() => { setOpen(false); onShowHidden(triggerRef.current); }}>
          <span className="flex items-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
            Hidden games
          </span>
          <span>{hiddenCount}</span>
        </button>
        <button type="button" className="settings-option" disabled={!embedMode} aria-pressed={smoothStage} onClick={onToggleSmoothStage}>
          <span className="flex items-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="13" rx="2" /><path d="M8 21h8M12 16v5M6 10h3l2-4 2 7 2-3h3" /></svg>
            Smooth Stage
          </span>
          <span>{smoothStage ? "On" : "Off"}</span>
        </button>
        <button type="button" className="settings-option" onClick={() => { setOpen(false); onDownload(triggerRef.current); }}>
          <span className="flex items-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg>
            {desktopMode ? 'Download games for offline' : 'Install Windows'}
          </span>
        </button>
      </div>}
    </div>
  );
}
