import {capacity, domainName, hashDomain, sourceDomains, decodeBlocklist, encodeBlocklist, parentMatch, updateEntries} from './blocklist-core.mjs';
import {loadRepository, publishRepository} from './github.mjs';

const $ = id => document.getElementById(id);
let snapshot;
let hashes;
let history = new Map();
let staged = new Map();
let busy = false;
let sourceNames = new Map();
let entryNames = new Map();
let ordered = [];
let filtered = [];
let page = 0;
let searchTimer;
const pageSize = 200;
const sources = [
  'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/multi-onlydomains.txt',
  'https://adguardteam.github.io/AdGuardSDNSFilter/Filters/filter.txt',
  'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
  'https://raw.githubusercontent.com/easylist/easylist/master/easylist/easylist_adservers.txt',
];

function message(id, text, error = false) {
  $(id).textContent = text;
  $(id).classList.toggle('error', error);
}

function list(id, records) {
  $(id).replaceChildren(...[...records].map(([domain, action]) => {
    const item = document.createElement('li');
    item.textContent = domain + ' · ' + action;
    return item;
  }));
}

function rebuildDirectory() {
  entryNames = new Map();
  if (!hashes) return;
  for (const [hash, domain] of sourceNames) {
    if (hashes.has(hash)) entryNames.set(hash, domain);
  }
  for (const [domain, state] of [...history, ...staged]) {
    const hash = hashDomain(domain);
    if (state === 'added' && hashes.has(hash)) entryNames.set(hash, domain);
  }
  ordered = [...entryNames.keys()].sort((a, b) => entryNames.get(a).localeCompare(entryNames.get(b)));
  for (const hash of hashes) if (!entryNames.has(hash)) ordered.push(hash);
  filterEntries();
}

function formatHash(hash) {
  return '0x' + hash.toString(16).padStart(10, '0');
}

function filterEntries() {
  const query = $('entry-search').value.trim().toLowerCase();
  const hashQuery = /^(?:0x)?[a-f0-9]{2,10}$/.test(query);
  filtered = query ? ordered.filter(hash => entryNames.get(hash)?.includes(query) ||
    (hashQuery && formatHash(hash).includes(query))) : ordered;
  page = 0;
  renderDirectory();
}

function renderDirectory() {
  const start = page * pageSize;
  const end = Math.min(filtered.length, start + pageSize);
  const fragment = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const hash = filtered[i];
    const name = entryNames.get(hash);
    const row = document.createElement('tr');
    row.insertCell().textContent = name || formatHash(hash);
    const action = row.insertCell();
    if (name) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Edit';
      button.setAttribute('aria-label', 'Edit ' + name);
      button.onclick = () => {
        $('domain').value = name;
        $('action').value = 'rename';
        $('action').onchange();
        $('replacement').focus();
      };
      action.append(button);
    }
    fragment.append(row);
  }
  $('entry-rows').replaceChildren(fragment);
  $('entry-scroll').scrollTop = 0;
  $('entry-range').textContent = filtered.length
    ? (start + 1).toLocaleString() + '–' + end.toLocaleString() + ' of ' + filtered.length.toLocaleString()
    : 'No matching entries';
  $('entry-prev').disabled = start === 0;
  $('entry-next').disabled = end >= filtered.length;
}

async function matchNames() {
  if (!hashes || $('match-names').disabled) return;
  $('match-names').disabled = true;
  message('name-status', 'Matching names from public sources…');
  try {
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
    sourceNames = matched;
    rebuildDirectory();
    const available = feeds.filter(feed => feed.status === 'fulfilled').length;
    message('name-status', matched.size.toLocaleString() + ' names matched from ' + available + ' of ' + feeds.length +
      ' sources. Remaining entries are shown as hashes.');
  } catch {
    message('name-status', 'Could not match source names. The hash list is still available.', true);
  } finally {
    $('match-names').disabled = false;
  }
}

function render() {
  const count = hashes?.size ?? 0;
  $('counts').textContent = snapshot
    ? count.toLocaleString() + ' / ' + capacity.toLocaleString() + ' entries · ' + (count * 5).toLocaleString() + ' bytes'
    : 'No blocklist loaded.';
  $('counts').classList.toggle('error', count > capacity);
  $('staged-count').textContent = staged.size ? staged.size + ' domain(s) staged.' : 'No staged changes.';
  $('history-empty').hidden = history.size !== 0;
  list('staged', staged);
  list('history-list', history);
  $('publish').disabled = busy || !staged.size || !count || count > capacity;
  $('discard').disabled = busy || !staged.size;
  $('apply').disabled = busy || !snapshot;
  $('reload').disabled = busy;
}

async function reload() {
  if (busy || (staged.size && !confirm('Discard staged edits and reload from GitHub?'))) return;
  busy = true;
  render();
  message('status', 'Loading from GitHub…');
  try {
    const next = await loadRepository();
    const validated = decodeBlocklist(next.bytes);
    snapshot = next;
    hashes = validated;
    history = new Map(next.edits);
    staged.clear();
    rebuildDirectory();
    message('edit-status', '');
    message('status', 'Loaded GitHub revision ' + next.head.slice(0, 8) + '.');
  } catch (error) {
    message('status', error.message, true);
  } finally {
    busy = false;
    render();
  }
}

$('action').onchange = () => {
  const replace = $('action').value === 'rename';
  $('replacement-label').hidden = !replace;
  $('replacement').required = replace;
};
$('edit-form').onsubmit = event => {
  event.preventDefault();
  if (busy || !snapshot) return;
  try {
    const domain = domainName($('domain').value);
    const action = $('action').value;
    if (action === 'check') {
      const found = parentMatch(hashes, domain);
      message('edit-status', found === domain ? 'Exact entry found.' : found
        ? 'Blocked by parent domain ' + found + '.' : 'No exact or parent match in this GitHub list.');
      return;
    }
    const replacement = action === 'rename' ? domainName($('replacement').value) : null;
    for (const [name, state] of updateEntries(hashes, action, domain, replacement)) staged.set(name, state);
    rebuildDirectory();
    const parent = action === 'add' ? null : parentMatch(hashes, domain);
    message('edit-status', (parent ? 'Staged. ' + domain + ' is still covered by ' + parent + '.' : 'Change staged.') +
      (hashes.size > capacity ? ' Remove an entry before publishing.' : ''));
    render();
  } catch (error) {
    message('edit-status', error.message, true);
  }
};
$('publish-form').onsubmit = async event => {
  event.preventDefault();
  if (busy || !staged.size) return;
  const token = $('token').value.trim();
  if (!token) {message('status', 'Enter the GitHub token.', true); return;}
  if (!confirm('Publish ' + staged.size + ' staged domain edit(s) to the live ESP32 blocklist?')) return;
  $('token').value = '';
  busy = true;
  render();
  message('status', 'Publishing to GitHub…');
  try {
    const bytes = encodeBlocklist(hashes);
    const edits = new Map([...history, ...staged]);
    const result = await publishRepository(snapshot, bytes, [...edits], token);
    snapshot = {...result, bytes, edits: [...edits]};
    history = edits;
    staged.clear();
    rebuildDirectory();
    message('status', 'Published GitHub revision ' + result.head.slice(0, 8) + '. Boards pick it up on their next fetch.');
  } catch (error) {
    message('status', error.message, true);
  } finally {
    busy = false;
    render();
  }
};
$('reload').onclick = reload;
$('discard').onclick = () => {
  if (busy || !staged.size || !confirm('Discard all staged edits?')) return;
  hashes = decodeBlocklist(snapshot.bytes);
  staged.clear();
  rebuildDirectory();
  message('edit-status', '');
  message('status', 'Edits discarded.');
  render();
};
$('entry-search').oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(filterEntries, 120);
};
$('entry-prev').onclick = () => { if (page > 0) { page--; renderDirectory(); } };
$('entry-next').onclick = () => { if ((page + 1) * pageSize < filtered.length) { page++; renderDirectory(); } };
$('match-names').onclick = matchNames;
renderDirectory();
reload().then(matchNames);
