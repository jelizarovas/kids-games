import { invoke, isTauri } from '@tauri-apps/api/core';

export const IS_DESKTOP = isTauri();
export const desktopCommand = (command, args) => invoke(command, args);

export async function downloadWindowsInstaller() {
  const response = await fetch('https://api.github.com/repos/jelizarovas/kids-games/releases/latest', {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (response.status === 404) throw new Error("The Windows installer hasn't been published yet.");
  if (!response.ok) throw new Error('Could not check the Windows download. Try again shortly.');
  const release = await response.json();
  const asset = release.assets?.find(file => file.name === 'Sesame-Games-Setup.exe');
  if (!asset) throw new Error('This release does not have a Windows installer yet.');
  const url = new URL(asset.browser_download_url);
  if (url.origin !== 'https://github.com' || !url.pathname.startsWith('/jelizarovas/kids-games/releases/download/')) {
    throw new Error('The Windows download address is invalid.');
  }
  window.location.assign(url.href);
}
