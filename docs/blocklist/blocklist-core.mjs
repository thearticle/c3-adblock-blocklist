export const capacity = 250002;
const mask = (1n << 40n) - 1n;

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
  let hash = 0xcbf29ce484222325n & mask;
  for (const byte of new TextEncoder().encode(domain)) hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & mask;
  return Number(hash);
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
