export default function FullscreenButton({ isFullscreen, onToggle }) {
  if (!IS_DESKTOP && !document.fullscreenEnabled) return null;
  return (
    <button type="button" className="icon-button" aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} onClick={onToggle}>
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={isFullscreen ? "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" : "M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6"} />
      </svg>
    </button>
  );
}
import { IS_DESKTOP } from '../desktop';

