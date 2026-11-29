export const capacity = 250002;
const hashSpace = 2 ** 40;
const encoder = new TextEncoder();

export function domainName(input) {
  const domain = input.trim().toLowerCase().replace(/\.$/, '');
  const labels = domain.split('.');
  if (domain.length > 253 || labels.length < 2 || /^\d+$/.test(labels.at(-1)) ||
      labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new Error('Enter a domain name such as ads.example.com. Use ASCII or Punycode.');
  }
  return domain;
}

export function hashDomain(domain) {
  let hash = 0xe484222325;
  for (const byte of encoder.encode(domain)) {
    const low = hash % 256;
    // The FNV prime modulo 2^40 is 435. The product stays below 2^53.
    hash = ((hash - low + (low ^ byte)) * 435) % hashSpace;
  }
  return hash;
}

export function* sourceDomains(text) {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().toLowerCase();
    const filter = /^\|\|([a-z0-9.-]+)\^$/.exec(line);
    const fields = line.split('#', 1)[0].trim().split(/\s+/);
    const name = filter?.[1] || (['0.0.0.0', '127.0.0.1', '::', '::1'].includes(fields[0]) ? fields[1]
      : fields.length === 1 ? fields[0] : '');
    if (!name) continue;
    let domain;
    try { domain = domainName(name.replace(/^\*\./, '')); } catch { continue; }
    yield domain;
    if (domain.startsWith('www.')) yield domain.slice(4);
  }
}

export function decodeBlocklist(bytes) {
  if (!bytes.length || bytes.length % 5 || bytes.length > capacity * 5) {
    throw new Error('GitHub returned a blocklist outside the device’s supported size.');
  }
  const hashes = new Set();
  let previous = -1;
  for (let offset = 0; offset < bytes.length; offset += 5) {
    let hash = 0;
    for (let i = 4; i >= 0; i--) hash = hash * 256 + bytes[offset + i];
    if (hash <= previous) throw new Error('GitHub blocklist is unsorted or contains duplicate hashes.');
    hashes.add(hash);
    previous = hash;
  }
  return hashes;
}

export function encodeBlocklist(hashes) {
  if (!hashes.size || hashes.size > capacity) throw new Error('The ESP32-C3 list must contain 1 to 250,002 entries.');
  const bytes = new Uint8Array(hashes.size * 5);
  let offset = 0;
  for (let hash of [...hashes].sort((a, b) => a - b)) {
    for (let i = 0; i < 5; i++) {
      bytes[offset++] = hash % 256;
      hash = Math.floor(hash / 256);
    }
  }
  return bytes;
}

export function parentMatch(hashes, domain) {
  const labels = domain.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    if (hashes.has(hashDomain(candidate))) return candidate;
  }
  return null;
}

export function updateEntries(hashes, action, domain, replacement) {
  const before = hashDomain(domain);
  if (action === 'add') {
    if (hashes.has(before)) throw new Error('An exact hash for this domain is already in the list.');
    hashes.add(before);
    return [[domain, 'added']];
  }
  if (!hashes.has(before)) throw new Error('There is no exact hash for this domain in the list.');
  if (action === 'remove') {
    hashes.delete(before);
    return [[domain, 'removed']];
  }
  if (action !== 'rename') throw new Error('Unknown blocklist action.');
  const after = hashDomain(replacement);
  if (hashes.has(after)) throw new Error('The replacement domain’s hash is already in the list.');
  hashes.delete(before);
  hashes.add(after);
  return [[domain, 'removed'], [replacement, 'added']];
}
