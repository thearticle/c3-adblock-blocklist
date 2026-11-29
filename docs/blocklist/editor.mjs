import {capacity, domainName, decodeBlocklist, encodeBlocklist, parentMatch, updateEntries} from './blocklist-core.mjs';
import {loadRepository, publishRepository} from './github.mjs';

const $ = id => document.getElementById(id);
let snapshot;
let hashes;
let history = new Map();
let staged = new Map();
let busy = false;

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
  message('edit-status', '');
  message('status', 'Edits discarded.');
  render();
};
reload();
