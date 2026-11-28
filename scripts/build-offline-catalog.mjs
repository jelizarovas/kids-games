// Development tool: inventories public game dependencies. Game bytes stay out of git.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from '@babel/parser';

const root = new URL('../', import.meta.url);
const games = JSON.parse(await fs.readFile(new URL('src/game-catalog.json', root)));
const cache = new URL('../.offline-cache/', import.meta.url);
const output = new URL('../src-tauri/catalog.json', import.meta.url);
const selected = process.argv.includes('--game') ? [Number(process.argv[process.argv.indexOf('--game') + 1])] : games.map((_, i) => i);
const extension = /\.(?:html?|js|css|json|png|jpe?g|gif|webp|svg|mp3|ogg|m4a|wav|fnt|atlas|skel|xml|txt|woff2?|ttf|otf|bin|mp4|webm)(?:[?#].*)?$/i;
const textual = /\.(?:html?|js|css|json|fnt|atlas|xml|txt)$/i;
await fs.mkdir(new URL('../src-tauri/', import.meta.url), { recursive: true });
let catalog;
try { catalog = JSON.parse(await fs.readFile(output)); } catch { catalog = { version: 1, games: [] }; }

for (const index of selected) {
  const game = games[index];
  const base = new URL('./', game.url);
  const pending = [];
  const seen = new Set();
  const found = new Map();
  const rejected = [];
  let knownMissing = new Set();
  try { knownMissing = new Set(JSON.parse(await fs.readFile(new URL(`${game.id}-rejected.json`, cache))).filter(f => f.status === 403 || f.status === 404).map(f => f.path)); } catch { /* First scan. */ }
  const gameDir = new URL(`${game.id}/`, cache);
  const variants = (value) => {
    let values = [value];
    for (const [source, replacements] of [['%season%', ['spring', 'summer', 'fall', 'winter']], ['\\{language\\}', ['en']], ['%(?:lang|language|locale)%', ['en']], ['%scale%', ['sd', 'tiny']]]) {
      values = values.flatMap(v => {
        const pattern = new RegExp(source, 'gi');
        return pattern.test(v) ? replacements.map(r => v.replace(new RegExp(source, 'gi'), r)) : [v];
      });
    }
    return values;
  };
  const enqueue = (value, relative = base, required = false) => {
    if (typeof value !== 'string') return;
    value = value.replaceAll('&amp;', '&').replaceAll('\\/', '/');
    if (!extension.test(value) || value.length > 400 || /[<>"]|^data:|^javascript:|package\.json|\.map$/.test(value)) return;
    for (const variant of variants(value)) {
      let url;
      try { url = new URL(variant, relative); } catch { continue; }
      if (url.protocol !== 'https:' || /(^|\.)(?:google-analytics\.com|googletagmanager\.com|doubleclick\.net)$/.test(url.hostname)) continue;
      let local;
      if (url.href.startsWith(base.href)) local = decodeURIComponent(url.pathname.slice(base.pathname.length));
      else if (url.origin !== base.origin) local = `__external/${url.host}${url.pathname}`;
      else continue;
      if (local.split('/').some(p => p === '..' || p === '.') || !local || local.includes('\\')) continue;
      if (seen.has(local)) continue;
      seen.add(local);
      if (knownMissing.has(local)) { rejected.push({ url: url.href, path: local, status: 404, required }); continue; }
      pending.push({ url: url.href, path: local, required });
      if (/\.mp3$/i.test(local)) for (const ext of ['ogg', 'webm', 'm4a']) enqueue(url.href.replace(/\.mp3$/i, `.${ext}`));
    }
  };
  const discover = (text, item) => {
    const current = new URL(item.url);
    const walk = (value, key = '') => {
      if ([2, 5].includes(index) && /^(?:PPC_|EG_|ED_|BGM_|SFX_)/.test(key)) enqueue(`audio/${key}.mp3`);
      if (key === 'frames' || key === 'animations' || key === 'bones' || key === 'skins') return;
        if (typeof value === 'string') {
        enqueue(value, current);
        if (value.includes('/') && !value.startsWith('../')) enqueue(value);
        if ((key === 'src' || key === 'sound') && /(?:^|\/)(?:sound|audio|vo|sfx|music|cutscenes)\//i.test(value) && !extension.test(value) && !value.includes('://')) enqueue(`${value}.mp3`);
        if (/\nsize\s*:/.test(value)) for (const match of value.matchAll(/^([^\r\n]+\.png)\r?$/gm)) {
          enqueue(match[1], current);
          for (const prefix of ['assets/animations/images/', 'assets/animations/', 'spine/']) enqueue(prefix + match[1]);
        }
      } else if (value && typeof value === 'object') {
        if (value.path && value.filename && value.ext) enqueue(`${value.path}/${value.localize ? 'en/' : ''}${value.filename}${value.ext}`);
        const soundDir = typeof value.path === 'string' ? value.path.replace(/\/?$/, '/') : '';
        if (soundDir && Array.isArray(value.sounds)) for (const name of value.sounds) if (typeof name === 'string') enqueue(`${soundDir}${name}.mp3`);
        if (soundDir && Array.isArray(value.soundManifest)) for (const entry of value.soundManifest) {
          const name = typeof entry === 'string' ? entry : entry?.src || entry?.id;
          if (typeof name === 'string' && !extension.test(name)) enqueue(`${soundDir}${name}.mp3`);
        }
        if (value.path && value.assets && typeof value.path === 'object' && typeof value.assets === 'object' && typeof value.path.sd === 'string') {
          for (const asset of Object.values(value.assets)) {
            if (!asset || typeof asset.src !== 'string') continue;
            for (const [scale, prefix] of Object.entries(value.path)) if (typeof prefix === 'string' && asset[scale] === true) enqueue(`${prefix}${asset.src}`);
          }
        }
        for (const [k, v] of Object.entries(value)) walk(v, k);
      }
    };
    if (item.path.endsWith('.json')) {
      try {
        const data = JSON.parse(text);
        walk(data);
        if (data.bones && data.skeleton) enqueue(current.href.replace(/\.json(?:\?.*)?$/, '.atlas'));
        return;
      } catch { /* Some engines use JavaScript-like config files. */ }
    }
    for (const match of text.matchAll(/(?:src|href)=["']([^"']+)["']/g)) enqueue(match[1], current, true);
    for (const match of text.matchAll(/url\(["']?([^\s"')]+)["']?\)/g)) enqueue(match[1], current);
    const strings = [];
    if (item.path.endsWith('.js')) {
      try {
        const stack = [parse(text, { sourceType: 'unambiguous', errorRecovery: true })];
        while (stack.length) {
          const node = stack.pop();
          if (!node || typeof node !== 'object') continue;
          if (node.type === 'StringLiteral') strings.push(node.value);
          else for (const value of Object.values(node)) {
            if (Array.isArray(value)) stack.push(...value);
            else if (value && typeof value === 'object') stack.push(value);
          }
        }
      } catch (error) { console.warn('Could not parse', item.path, error.message); }
    } else for (const match of text.matchAll(/(["'])([^"'\n\\]{2,240})\1/g)) strings.push(match[2]);
    for (const value of strings) {
      if (/\nsize\s*:/.test(value)) walk(value);
      if (value.startsWith('{') || value.startsWith('[')) {
        try { walk(JSON.parse(value)); } catch { /* Non-JSON engine strings. */ }
      }
      if ([2, 5].includes(index) && /^[\w.-]{3,100}$/.test(value) && /[_-]/.test(value) && !extension.test(value)) {
        enqueue(`audio/${value}.mp3`);
      }
      if (!extension.test(value)) continue;
      if (value.includes('/') && !value.startsWith('../')) enqueue(value);
      if (!value.startsWith('assets/') && value.includes('/') && !value.includes('://') && extension.test(value)) enqueue(`assets/gameplay/${value}`);
      // Root scripts, stylesheets, atlas pages and font texture pages.
      if (!item.path.endsWith('.js') || /\.(?:js|css)$/.test(value)) enqueue(value, current);
    }
    if (/\.(?:atlas|fnt)$/.test(item.path)) for (const m of text.matchAll(/(?:^|[="\s])([\w@.\/-]+\.png)(?=$|["\s])/gm)) enqueue(m[1], current);
    if (item.path.endsWith('.js') && text.includes('ssMetadata')) {
      for (const block of text.matchAll(/ssMetadata\s*=\s*\[[\s\S]*?\];/g)) {
        for (const match of block[0].matchAll(/name\s*:\s*["']([^"']+)["']/g)) enqueue(`images/${match[1]}.png`, current);
      }
    }
    if (text.includes('WMManifestDef')) {
      for (const match of text.matchAll(/WMManifestDef\([^,]+,\s*"([^"]+)"\)([\s\S]{0,800}?)(?=WMManifestDef\(|$)/g)) {
        for (const file of match[2].matchAll(/files\.push\("([^"]+)"\)/g)) enqueue(`assets/gameplay/${match[1]}/${file[1]}`);
      }
    }
  };
  enqueue('index.html', base, true);
  for (const file of catalog.games.find(entry => entry.id === game.id)?.files || []) enqueue(file.url);
  // A second pass can supply dependencies discovered by runtime validation.
  try { for (const value of JSON.parse(await fs.readFile(new URL(`${game.id}.json`, cache)))) enqueue(value); } catch { /* No supplemental manifest. */ }
  let active = 0;
  let checked = 0;
  const fetchItem = async (item) => {
    const file = new URL(item.path.split('/').map(encodeURIComponent).join('/'), gameDir);
    let body;
    try { body = await fs.readFile(file); } catch {
      let response;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { response = await fetch(item.url, { signal: AbortSignal.timeout(30000) }); break; } catch (error) { if (attempt === 2) throw error; }
      }
      if (!response.ok) { rejected.push({ ...item, status: response.status }); return; }
      body = Buffer.from(await response.arrayBuffer());
      await fs.mkdir(new URL('./', file), { recursive: true });
      await fs.writeFile(file, body);
    }
    found.set(item.path, { path: item.path, url: item.url, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') });
    if (textual.test(item.path)) discover(body.toString('utf8'), item);
  };
  await new Promise(resolve => {
    const pump = () => {
      while (active < 8 && pending.length) {
        active++;
        const item = pending.shift();
        fetchItem(item).catch(error => rejected.push({ ...item, error: error.message })).finally(() => {
          active--; checked++;
          if (checked % 250 === 0) console.log(`${index}: ${game.name}: ${found.size} files, ${pending.length} queued`);
          if (!active && !pending.length) resolve(); else pump();
        });
      }
    };
    pump();
  });
  const files = [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
  const entry = { id: game.id, name: game.name, source: game.url, files, bytes: files.reduce((sum, f) => sum + f.bytes, 0) };
  catalog.games = catalog.games.filter(g => g.id !== game.id);
  catalog.games.push(entry);
  catalog.games.sort((a, b) => games.findIndex(g => g.id === a.id) - games.findIndex(g => g.id === b.id));
  const body = JSON.stringify(catalog, null, 2) + '\n';
  let lastError;
  for (let attempt = 0; attempt < 6; attempt++) {
    try { await fs.writeFile(output, body); lastError = null; break; }
    catch (error) {
      lastError = error;
      if (!['UNKNOWN', 'EBUSY', 'EPERM'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  if (lastError) throw lastError;
  await fs.writeFile(new URL(`${game.id}-rejected.json`, cache), JSON.stringify(rejected, null, 2));
  console.log(`DONE ${index}: ${game.name}: ${files.length} files, ${(entry.bytes / 1048576).toFixed(1)} MiB, ${rejected.filter(r => r.required).length} missing HTML dependencies`);
}
