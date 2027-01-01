// The catalogs agree with the service list, the MCP tools and the 402 (see apply.mjs).
import { execFileSync } from 'node:child_process';
process.stdout.write(execFileSync(process.execPath, ['scripts/catalogs/apply.mjs', '--check'], { encoding: 'utf8' }));
