import {hashDomain, sourceDomains} from './blocklist-core.mjs';

const sources = [
  new URL('./android-first-domains.txt', import.meta.url),
  new URL('./refreshed-domains.txt', import.meta.url),
  'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/multi-onlydomains.txt',
  'https://adguardteam.github.io/AdGuardSDNSFilter/Filters/filter.txt',
  'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
  'https://raw.githubusercontent.com/easylist/easylist/master/easylist/easylist_adservers.txt',
];

export async function loadSourceNames(hashes) {
  const feeds = await Promise.allSettled(sources.map(async url => {
    const response = await fetch(url, {credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('Source unavailable');
    return response.text();
  }));
  const matched = new Map();
  const ambiguous = new Set();
  for (const feed of feeds) {
    if (feed.status !== 'fulfilled') continue;
    for (const name of sourceDomains(feed.value)) {
      const hash = hashDomain(name);
      if (!hashes.has(hash) || ambiguous.has(hash)) continue;
      if (matched.has(hash) && matched.get(hash) !== name) {
        matched.delete(hash);
        ambiguous.add(hash);
      } else {
        matched.set(hash, name);
      }
    }
  }
  if (!feeds.some(feed => feed.status === 'fulfilled')) throw new Error('Sources are unavailable.');
  return {matched, available: feeds.filter(feed => feed.status === 'fulfilled').length, total: feeds.length};
}
