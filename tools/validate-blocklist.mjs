import { readFileSync } from 'node:fs';
import { capacity, decodeBlocklist } from '../docs/blocklist/blocklist-core.mjs';

const path = process.argv[2] ?? new URL('../blocklist.bin', import.meta.url);
try {
  const bytes = readFileSync(path);
  const hashes = decodeBlocklist(bytes);
  console.log(`ESP32-C3 blocklist valid: ${hashes.size}/${capacity} entries (${bytes.length} bytes)`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
