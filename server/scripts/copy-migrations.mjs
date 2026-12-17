// Cross-platform replacement for `cp -r` (works in Windows PowerShell and cmd too).
import { cpSync } from 'node:fs';
cpSync('src/db/migrations', 'dist/db/migrations', { recursive: true });
