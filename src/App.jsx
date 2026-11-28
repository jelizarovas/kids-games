import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GAMES, canEmbedPbsGames } from "./games";
import GameCard from "./components/GameCard";
import GameModal from "./components/GameModal";
import FullscreenButton from "./components/FullscreenButton";
import ParentDialog from "./components/ParentDialog";
import SettingsMenu from "./components/SettingsMenu";
import DownloadsDialog from "./components/DownloadsDialog";
import useDownloads from "./useDownloads";
import { IS_DESKTOP, desktopCommand, downloadWindowsInstaller } from "./desktop";

function readSetting(key, fallback) {
  try {
    const raw = localStorage.getItem(`kids-games:${key}`);
    const value = raw === null ? fallback : JSON.parse(raw);
    return Array.isArray(fallback) ? (Array.isArray(value) ? value : fallback) : typeof value === typeof fallback ? value : fallback;
  } catch { return fallback; }
}
function saveSetting(key, value) {
  try { localStorage.setItem(`kids-games:${key}`, JSON.stringify(value)); } catch { /* Storage can be disabled. */ }
}

export default function App() {
  const embedMode = useMemo(() => IS_DESKTOP || canEmbedPbsGames(), []);
  const [activeGame, setActiveGame] = useState(null);
  const [hiddenUrls, setHiddenUrls] = useState(() => readSetting("hidden", []));
  const [smoothStage, setSmoothStage] = useState(() => readSetting("smooth-stage", true));
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showDownloads, setShowDownloads] = useState(false);
  const downloads = useDownloads();
  const [managedGame, setManagedGame] = useState(null);
  const [showHidden, setShowHidden] = useState(false);
  const [notice, setNotice] = useState("");
  const lastTriggerRef = useRef(null);
  const hiddenSet = useMemo(() => new Set(hiddenUrls), [hiddenUrls]);
  const hiddenGames = GAMES.filter((game) => hiddenSet.has(game.url));
  const availableGames = GAMES.filter((game) => !hiddenSet.has(game.url));

  useEffect(() => {
    const syncFullscreen = () => { if (!IS_DESKTOP) setIsFullscreen(Boolean(document.fullscreenElement)); };
    const syncOnline = () => setIsOnline(navigator.onLine);
    const preventPinchWheel = (event) => { if (event.ctrlKey) event.preventDefault(); };
    const preventContextMenu = (event) => event.preventDefault();
    document.addEventListener("fullscreenchange", syncFullscreen);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    window.addEventListener("wheel", preventPinchWheel, { passive: false });
    document.addEventListener("contextmenu", preventContextMenu);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("wheel", preventPinchWheel);
      document.removeEventListener("contextmenu", preventContextMenu);
    };
  }, []);
  useEffect(() => { saveSetting("hidden", hiddenUrls); }, [hiddenUrls]);
  useEffect(() => { saveSetting("smooth-stage", smoothStage); }, [smoothStage]);

  const handleLaunch = useCallback(async (game, trigger) => {
    if (!embedMode) return;
    lastTriggerRef.current = trigger;
    if (IS_DESKTOP) {
      try {
        const url = await desktopCommand('game_url', { id: game.id });
        setActiveGame({ ...game, url });
      } catch { setShowDownloads(true); }
    } else setActiveGame(game);
  }, [embedMode]);
  const restoreFocus = () => requestAnimationFrame(() => {
    const trigger = lastTriggerRef.current;
    if (trigger?.isConnected) trigger.focus();
    else document.querySelector(".game-card, .hold-button")?.focus();
  });
  const handleCloseModal = () => { setActiveGame(null); restoreFocus(); };
  const closeParentDialog = () => { setManagedGame(null); setShowHidden(false); restoreFocus(); };
  const toggleFullscreen = async () => {
    try {
      if (IS_DESKTOP) setIsFullscreen(await desktopCommand("toggle_fullscreen"));
      else if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setNotice("");
    } catch { setNotice("Fullscreen was blocked. Try clicking the fullscreen button again."); }
  };
  const handleDownload = async (trigger) => {
    lastTriggerRef.current = trigger;
    if (IS_DESKTOP) setShowDownloads(true);
    else {
      try { await downloadWindowsInstaller(); }
      catch (error) { setNotice(error.message); }
    }
  };

  return (
    <div className="min-h-screen select-none">
      <header className="launcher-header" inert={activeGame ? "" : undefined}>
        <h1 className="text-xl sm:text-2xl font-bold">Sesame Games</h1>
        <div className="header-status">
          {!isOnline && <span className="text-xs">{IS_DESKTOP ? "Offline" : "Offline, games need Wi-Fi"}</span>}
          <FullscreenButton isFullscreen={isFullscreen} onToggle={toggleFullscreen} />
          <SettingsMenu embedMode={embedMode} smoothStage={smoothStage} onToggleSmoothStage={() => setSmoothStage((previous) => !previous)} desktopMode={IS_DESKTOP} onDownload={handleDownload}
            hiddenCount={hiddenGames.length} onShowHidden={(trigger) => { lastTriggerRef.current = trigger; setShowHidden(true); }} />
        </div>
      </header>
      <main className="touch-pan-y" inert={activeGame ? "" : undefined}>
        {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
        <section aria-label="Games" className="game-gallery grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {availableGames.map((game) => <GameCard key={game.url} game={game} embedMode={embedMode} onLaunch={handleLaunch}
            onManage={(selected, trigger) => { lastTriggerRef.current = trigger; setManagedGame(selected); }} />)}
        </section>
        {availableGames.length === 0 && <p className="py-12 text-center">All games are hidden. Open Hidden games in the three-dot menu to restore them.</p>}
      </main>
      {activeGame && <GameModal game={activeGame} smoothStage={smoothStage}
        onClose={handleCloseModal} isFullscreen={isFullscreen} onToggleFullscreen={toggleFullscreen} notice={notice}
        embedMode={embedMode} onToggleSmoothStage={() => setSmoothStage((previous) => !previous)} desktopMode={IS_DESKTOP} onDownload={handleDownload}
        hiddenCount={hiddenGames.length} onShowHidden={(trigger) => { lastTriggerRef.current = trigger; setShowHidden(true); }} />}
      {showDownloads && <DownloadsDialog downloads={downloads} onClose={() => { setShowDownloads(false); restoreFocus(); }} />}
      {managedGame && <ParentDialog title={managedGame.name} onClose={closeParentDialog}>
        <img src={managedGame.thumbnail} alt="" className="mx-auto mb-4 w-48" />
        <div className="flex flex-wrap gap-3">
          <button type="button" className="small-button" onClick={() => {
            setHiddenUrls((previous) => [...new Set([...previous, managedGame.url])]);
            closeParentDialog();
          }}>Hide game</button>
        </div>
      </ParentDialog>}
      {showHidden && <ParentDialog title="Hidden games" onClose={closeParentDialog}>
        {hiddenGames.length === 0 ? <p>No hidden games. Hold a game card to hide it.</p> : <ul className="space-y-3">
          {hiddenGames.map((game) => <li key={game.url} className="flex items-center gap-3">
            <img src={game.thumbnail} alt="" className="w-20" /><span className="flex-1">{game.name}</span>
            <button type="button" className="small-button" aria-label={`Restore ${game.name}`} onClick={() => setHiddenUrls((previous) => previous.filter((url) => url !== game.url))}>Restore</button>
          </li>)}
        </ul>}
      </ParentDialog>}
    </div>
  );
}
