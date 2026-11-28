import ParentDialog from './ParentDialog';

const formatBytes = bytes => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
const labels = { ready: 'Ready offline', available: 'Not downloaded', paused: 'Paused', queued: 'Queued', downloading: 'Downloading', error: 'Download failed' };

export default function DownloadsDialog({ downloads, onClose }) {
  const { library, error, downloading, start, cancel, remove } = downloads;
  const remaining = library.filter(game => game.status !== 'ready');
  const installed = library.filter(game => game.status === 'ready');
  const total = library.reduce((sum, game) => sum + game.totalBytes, 0);
  const downloaded = library.reduce((sum, game) => sum + game.downloadedBytes, 0);
  return (
    <ParentDialog title="Offline games" onClose={onClose}>
      {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
      {library.length === 0 ? <p>{error ? 'The download library could not be loaded.' : 'Loading games…'}</p> : <>
        <p className="mb-3 text-sm text-gray-300">{installed.length} of {library.length} games ready offline · {formatBytes(downloaded)} / {formatBytes(total)}</p>
        <div className="mb-4 flex flex-wrap gap-2">
          {downloading ? <button type="button" className="small-button" onClick={cancel}>Pause downloads</button> : <>
            <button type="button" className="small-button" disabled={remaining.length === 0} onClick={() => start(remaining.map(game => game.id))}>{downloaded > 0 ? 'Download remaining games' : 'Download all games'}</button>
            {installed.length > 0 && <button type="button" className="small-button" onClick={() => start(installed.map(game => game.id))}>Verify downloads</button>}
          </>}
        </div>
        <ul className="download-list">
          {library.map(game => <li key={game.id} className="download-row">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{game.name}</span>
              {game.status === 'ready'
                ? <button type="button" className="small-button text-sm" disabled={downloading} onClick={() => remove(game.id)} aria-label={`Remove download for ${game.name}`}>Remove</button>
                : <button type="button" className="small-button text-sm" disabled={downloading} onClick={() => start([game.id])} aria-label={`Download ${game.name}`}>{game.status === 'error' ? 'Retry' : 'Download'}</button>}
            </div>
            <p className="mt-1 text-xs text-gray-300">{labels[game.status] || game.status} · {formatBytes(game.downloadedBytes)} / {formatBytes(game.totalBytes)}</p>
            {game.status === 'downloading' && <progress className="download-progress" max={game.totalBytes || 1} value={game.downloadedBytes} aria-label={`${game.name} download progress`} />}
            {game.error && <p className="mt-1 break-words text-xs text-red-300">{game.error}</p>}
          </li>)}
        </ul>
      </>}
    </ParentDialog>
  );
}
