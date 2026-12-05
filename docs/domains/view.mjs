import {capacity, decodeBlocklist, hashDomain, sourceDomains} from '../blocklist/blocklist-core.mjs';
import {loadRepository, loadBlocklistUpdate} from '../blocklist/github.mjs';

const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-GB', {dateStyle:'medium', timeZone:'Asia/Jakarta'});
const rawUrl = 'https://raw.githubusercontent.com/thearticle/c3-adblock-blocklist/';
const pageSize = 100;
const definitions = new Map([
  ['a', ['Android & game ads', 'Original mobile advertising and game ad SDK endpoints.']],
  ['c', ['ABPindo & ad networks', 'Indonesian ad hosts and other curated ad delivery rules.']],
  ['n', ['Indonesian news ads', 'Specific ad and tracking hosts observed on news sites.']],
  ['v', ['Video advertising', 'Dedicated video ad delivery hosts retained after review.']],
  ['t', ['Tracking & telemetry', 'Reviewed analytics, social tracking and device telemetry hosts.']],
  ['m', ['General ads & privacy', 'HaGeZi Pro Mini rules for ads, trackers and related nuisances.']],
  ['p', ['Pop-up ads', 'HaGeZi Pop-Up Ads rules for popup and redirect destinations.']],
  ['g', ['Gambling sites & ads', 'HaGeZi Gambling Mini rules for betting-related domains.']],
  ['u', ['Unclassified', 'Entries without a category in the coverage snapshot.']],
]);
let rows = [], filtered = [], selected = '', network = '', page = 0, debounce;
const categoryButtons = new Map();
const hex = hash => hash.toString(16).padStart(10, '0');

async function resource(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(18000)});
  if (!response.ok) throw new Error('Source unavailable');
  return response;
}
async function binary(ref) {
  return new Uint8Array(await (await resource(rawUrl + ref + '/blocklist.bin')).arrayBuffer());
}

function render() {
  const start = page * pageSize, end = Math.min(start + pageSize, filtered.length);
  const fragment = document.createDocumentFragment();
  for (const entry of filtered.slice(start, end)) {
    const row = fragment.appendChild(document.createElement('tr'));
    const domain = row.insertCell();
    domain.textContent = entry.name || hex(entry.hash);
    if (entry.name) domain.title = hex(entry.hash);
    const category = row.insertCell().appendChild(document.createElement('span'));
    category.className = 'badge';
    category.dataset.category = entry.code;
    category.textContent = entry.network || definitions.get(entry.code)[0];
  }
  if (!end) {
    const cell = fragment.appendChild(document.createElement('tr')).insertCell();
    cell.colSpan = 2;
    cell.textContent = 'No matching entries.';
  }
  $('entries').replaceChildren(fragment);
  $('entries').closest('.table-wrap').scrollTop = 0;
  $('range').textContent = end ? number.format(start + 1) + '–' + number.format(end) + ' of ' + number.format(filtered.length) : '0 matches';
  $('prev').disabled = page === 0;
  $('next').disabled = end >= filtered.length;
}

function selectCategory(code) {
  selected = code;
  network = '';
  const details = $('breakdown');
  details.replaceChildren();
  details.hidden = !code;
  if (code) {
    const summary = details.appendChild(document.createElement('p'));
    summary.textContent = definitions.get(code)[1];
  }
  if (code === 'a') {
    const counts = new Map();
    for (const row of rows) if (row.network) counts.set(row.network, (counts.get(row.network) || 0) + 1);
    const select = details.appendChild(document.createElement('select'));
    select.setAttribute('aria-label', 'Android ad network');
    select.add(new Option('All Android ad networks', ''));
    for (const [name, total] of [...counts].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0])))
      select.add(new Option(name + ' · ' + number.format(total), name));
    select.onchange = () => { network = select.value; filter(); };
  }
  filter();
}

function filter() {
  const query = $('search').value.trim().toLowerCase();
  const hashQuery = /^(?:0x)?[a-f0-9]{2,10}$/.test(query);
  const hashTerm = query.replace(/^0x/, '');
  filtered = rows.filter(row => (!selected || row.code === selected) && (!network || row.network === network) &&
    (!query || row.name?.includes(query) || (hashQuery && hex(row.hash).includes(hashTerm))));
  $('selection').textContent = definitions.get(selected)?.[0] || 'All published entries';
  $('reset').hidden = !selected && !query;
  for (const [code, button] of categoryButtons) button.setAttribute('aria-pressed', String(code === selected));
  page = 0;
  render();
}

function renderCategories() {
  const totals = new Map();
  for (const row of rows) totals.set(row.code, (totals.get(row.code) || 0) + 1);
  for (const [code, [title, description]] of [['', ['All entries', 'Browse the complete published feed.']], ...definitions]) {
    const total = code ? totals.get(code) || 0 : rows.length;
    if (code && !total) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'category';
    const label = button.appendChild(document.createElement('strong'));
    label.textContent = title;
    const amount = button.appendChild(document.createElement('span'));
    amount.className = 'amount';
    amount.textContent = number.format(total);
    const detail = button.appendChild(document.createElement('small'));
    detail.textContent = description;
    const bar = button.appendChild(document.createElement('i'));
    bar.setAttribute('aria-hidden','true');
    bar.appendChild(document.createElement('span')).style.width = (100 * total / rows.length) + '%';
    button.onclick = () => selectCategory(code);
    categoryButtons.set(code, button);
    $('categories').append(button);
  }
}

function setDate(value) {
  const updated = $('updated');
  updated.dateTime = value;
  updated.textContent = date.format(new Date(value));
}

async function load() {
  const coverageRequest = resource('./coverage-index.json').then(response => response.json()).catch(() => null);
  const namesRequest = resource('../blocklist/android-first-domains.txt').then(response => response.text()).catch(() => '');
  let bytes, hashes;
  try {
    bytes = await binary('main');
    hashes = decodeBlocklist(bytes);
  } catch {
    try {
      ({bytes} = await loadRepository());
      hashes = decodeBlocklist(bytes);
    } catch {
      $('entries').rows[0].cells[0].textContent = 'The published feed could not be loaded. Refresh to retry.';
      $('range').textContent = 'Unavailable';
      $('updated').textContent = 'Unavailable';
      return;
    }
  }
  $('total').textContent = number.format(hashes.size);
  const used = hashes.size / capacity * 100;
  const ring = $('capacity-ring');
  ring.style.setProperty('--progress', used + '%');
  ring.setAttribute('aria-valuemax', String(capacity));
  ring.setAttribute('aria-valuenow', String(hashes.size));
  ring.setAttribute('aria-valuetext', used.toFixed(1) + '% used');
  $('capacity-percent').textContent = used.toFixed(1) + '%';
  $('capacity-detail').textContent = number.format(capacity - hashes.size) + ' slots free';
  $('size').textContent = (bytes.length / 1024).toFixed(1) + ' KiB';
  const coverage = await coverageRequest;
  const names = new Map(), ambiguous = new Set(), classifications = new Map();
  let currentSnapshot = false;
  try {
    if (coverage && /^[a-f0-9]{40}$/.test(coverage.revision)) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      currentSnapshot = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === coverage.sha256;
      const baseline = currentSnapshot ? hashes : decodeBlocklist(await binary(coverage.revision));
      if (baseline.size === coverage.codes.length) {
        let i = 0;
        for (const hash of baseline) {
          const code = coverage.codes[i++];
          if (hashes.has(hash) && definitions.has(code)) classifications.set(hash, code);
        }
      }
    }
  } catch { /* The directory remains available when coverage metadata is unavailable. */ }
  if (currentSnapshot && !Number.isNaN(Date.parse(coverage.updated))) setDate(coverage.updated);
  else loadBlocklistUpdate('main').then(setDate).catch(() => { $('updated').textContent = 'Unavailable'; });

  for (const name of sourceDomains(await namesRequest)) {
    const hash = hashDomain(name);
    if (!hashes.has(hash) || ambiguous.has(hash)) continue;
    if (names.has(hash) && names.get(hash) !== name) {
      names.delete(hash);
      ambiguous.add(hash);
    } else names.set(hash, name);
  }
  if (!currentSnapshot) {
    try {
      const {edits} = await loadRepository();
      for (const [name, state] of edits) {
        const hash = hashDomain(name);
        if (state === 'added' && hashes.has(hash)) names.set(hash, name);
      }
    } catch { /* Unmatched entries remain searchable by hash. */ }
  }
  rows = Array.from(hashes, hash => ({hash, name:names.get(hash), code:classifications.get(hash) || 'u', network:classifications.get(hash) === 'a' ? coverage.androidNetworks?.[hex(hash)] : null}));
  rows.sort((a,b) => a.name && b.name ? a.name.localeCompare(b.name) : a.name ? -1 : b.name ? 1 : a.hash - b.hash);
  $('matched').textContent = number.format(names.size);
  const remaining = hashes.size - names.size;
  $('names').textContent = remaining ? number.format(remaining) + ' entries appear as hashes while their domain names are unavailable.' : 'Every published entry has a matching domain name.';
  $('search').disabled = false;
  renderCategories();
  filter();
}

$('search').oninput = () => { clearTimeout(debounce); debounce = setTimeout(filter, 120); };
$('reset').onclick = () => { clearTimeout(debounce); $('search').value = ''; selectCategory(''); };
$('prev').onclick = () => { if (page > 0) { page--; render(); } };
$('next').onclick = () => { if ((page + 1) * pageSize < filtered.length) { page++; render(); } };
load();
