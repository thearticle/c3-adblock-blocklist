import {decodeBlocklist, hashDomain} from '../blocklist/blocklist-core.mjs';
import {loadRepository, loadBlocklistUpdate} from '../blocklist/github.mjs';
import {loadSourceNames} from '../blocklist/source-names.mjs';

const $ = id => document.getElementById(id);
const count = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, {dateStyle:'long', timeZone:'Asia/Jakarta'});
const pageSize = 100;
const hex = hash => hash.toString(16).padStart(10, '0');
let hashes, ordered = [], filtered = [], page = 0, debounce;
const names = new Map();

function render() {
  const start = page * pageSize;
  const end = Math.min(start + pageSize, filtered.length);
  const list = $('entries');
  list.start = start + 1;
  list.replaceChildren(...filtered.slice(start, end).map(hash => {
    const row = document.createElement('li');
    const name = names.get(hash);
    row.textContent = name || hex(hash);
    if (name) row.title = hex(hash);
    return row;
  }));
  list.scrollTop = 0;
  $('range').textContent = end ? count.format(start + 1) + '–' + count.format(end) + ' / ' + count.format(filtered.length) : 'No matching entries';
  $('prev').disabled = page === 0;
  $('next').disabled = end >= filtered.length;
}

function filter() {
  const query = $('search').value.trim().toLowerCase();
  const hashQuery = /^(?:0x)?[a-f0-9]{2,10}$/.test(query);
  filtered = query ? ordered.filter(hash => names.get(hash)?.includes(query) ||
    (hashQuery && hex(hash).includes(query.replace(/^0x/, '')))) : ordered;
  page = 0;
  render();
}

function refreshOrder() {
  ordered = [...names.keys()].sort((a,b) => names.get(a).localeCompare(names.get(b)));
  for (const hash of hashes) if (!names.has(hash)) ordered.push(hash);
  filter();
}
$('search').oninput = () => {
  clearTimeout(debounce);
  debounce = setTimeout(filter, 100);
};
$('prev').onclick = () => { if (page > 0) { page--; render(); } };
$('next').onclick = () => { if ((page + 1) * pageSize < filtered.length) { page++; render(); } };

async function load() {
  let snapshot;
  try {
    snapshot = await loadRepository();
    hashes = decodeBlocklist(snapshot.bytes);
  } catch {
    $('range').textContent = 'The published list could not be loaded. Refresh to retry.';
    $('updated').textContent = 'Unavailable';
    return;
  }
  $('total').textContent = count.format(hashes.size);
  $('search').disabled = false;
  for (const [name, state] of snapshot.edits) {
    const hash = hashDomain(name);
    if (state === 'added' && hashes.has(hash)) names.set(hash, name);
  }
  refreshOrder();
  await Promise.allSettled([
    loadBlocklistUpdate(snapshot.head).then(value => {
      $('updated').dateTime = value;
      $('updated').textContent = date.format(new Date(value));
    }).catch(() => { $('updated').textContent = 'Unavailable'; }),
    loadSourceNames(hashes).then(({matched}) => {
      for (const [hash,name] of matched) if (!names.has(hash)) names.set(hash, name);
      $('names').textContent = count.format(names.size) + ' names matched. Remaining entries are shown as hashes.';
      refreshOrder();
    }).catch(() => { $('names').textContent = 'Public name sources are unavailable. Unmatched entries appear as hashes.'; })
  ]);
}
load();
