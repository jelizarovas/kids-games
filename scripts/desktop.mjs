import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import cli from '@tauri-apps/cli';

// rustup may be installed while the current terminal still has its old PATH.
const cargoBin = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'bin');
if (existsSync(cargoBin)) process.env.PATH = `${cargoBin}${delimiter}${process.env.PATH || ''}`;
await cli.run(process.argv.slice(2), 'npm run desktop');
