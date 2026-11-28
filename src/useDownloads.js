import { useCallback, useEffect, useState } from 'react';
import { IS_DESKTOP, desktopCommand } from './desktop';

export default function useDownloads() {
  const [library, setLibrary] = useState([]);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const result = await desktopCommand('get_library');
    setLibrary(result);
  }, []);
  useEffect(() => {
    if (!IS_DESKTOP) return;
    let live = true;
    let unlisten;
    import('@tauri-apps/api/event').then(async ({ listen }) => {
      const stop = await listen('download-progress', event => { if (live) setLibrary(event.payload); });
      if (!live) { stop(); return; }
      unlisten = stop;
      const result = await desktopCommand('get_library');
      if (live) setLibrary(result);
    }).catch(reason => { if (live) setError(String(reason)); });
    return () => { live = false; unlisten?.(); };
  }, []);
  const run = async (command, args) => {
    setError('');
    try { await desktopCommand(command, args); await refresh(); }
    catch (reason) { setError(String(reason)); }
  };
  return {
    library, error,
    downloading: library.some(game => game.status === 'queued' || game.status === 'downloading'),
    start: ids => run('download_games', { ids }),
    cancel: () => run('cancel_downloads'),
    remove: id => run('remove_game', { id }),
  };
}
