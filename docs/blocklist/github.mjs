const repository = 'https://api.github.com/repos/thearticle/c3-adblock-blocklist';
const binaryPath = 'blocklist.bin';
const editsPath = 'blocklist-edits.json';

async function request(path, {method = 'GET', body, token} = {}) {
  const headers = {Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(repository + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', redirect: 'error',
  });
  if (!response.ok) {
    if ([401, 403].includes(response.status)) {
      throw new Error('GitHub denied access or rate-limited the request. Check the token and repository permissions.');
    }
    throw new Error('GitHub request failed (HTTP ' + response.status + ').');
  }
  return response.json();
}

function fromBase64(content) {
  return Uint8Array.from(atob(content.replace(/\s/g, '')), char => char.charCodeAt(0));
}

function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return btoa(binary);
}

async function getBlob(entry) {
  const result = await request('/git/blobs/' + entry.sha);
  if (result.encoding !== 'base64') throw new Error('Unsupported GitHub blob encoding.');
  return fromBase64(result.content);
}

export async function loadRepository() {
  const ref = await request('/git/ref/heads/main');
  const head = ref.object.sha;
  const commit = await request('/git/commits/' + head);
  const tree = commit.tree.sha;
  const directory = await request('/git/trees/' + tree);
  const blocklist = directory.tree.find(entry => entry.path === binaryPath && entry.type === 'blob');
  const history = directory.tree.find(entry => entry.path === editsPath && entry.type === 'blob');
  if (!blocklist) throw new Error('The GitHub repository is missing blocklist.bin.');
  const [bytes, saved] = await Promise.all([getBlob(blocklist), history ? getBlob(history) : null]);
  const edits = saved ? JSON.parse(new TextDecoder().decode(saved)) : [];
  if (!Array.isArray(edits) || edits.some(row => !Array.isArray(row) || row.length !== 2 ||
      typeof row[0] !== 'string' || !['added', 'removed'].includes(row[1]))) {
    throw new Error('The saved domain edits file is invalid.');
  }
  return {bytes, edits, head, tree};
}

export async function loadBlocklistUpdate(head) {
  const commits = await request('/commits?path=' + binaryPath + '&per_page=1&sha=' + encodeURIComponent(head));
  const value = commits[0]?.commit?.committer?.date;
  if (!value || Number.isNaN(Date.parse(value))) throw new Error('Blocklist update date unavailable.');
  return value;
}

export async function publishRepository(snapshot, bytes, edits, token) {
  const latest = await request('/git/ref/heads/main', {token});
  if (latest.object.sha !== snapshot.head) throw new Error('GitHub changed since this list was loaded. Reload and reapply the edits.');
  const blob = await request('/git/blobs', {method: 'POST', token,
    body: {content: toBase64(bytes), encoding: 'base64'}});
  const tree = await request('/git/trees', {method: 'POST', token, body: {
    base_tree: snapshot.tree,
    tree: [
      {path: binaryPath, mode: '100644', type: 'blob', sha: blob.sha},
      {path: editsPath, mode: '100644', type: 'blob', content: JSON.stringify(edits, null, 2) + '\n'},
    ],
  }});
  const commit = await request('/git/commits', {method: 'POST', token, body: {
    message: 'Update ESP32-C3 blocklist from dashboard', tree: tree.sha, parents: [snapshot.head],
  }});
  try {
    await request('/git/refs/heads/main', {method: 'PATCH', token, body: {sha: commit.sha, force: false}});
  } catch (error) {
    throw new Error('Could not confirm publication. Reload from GitHub before retrying. ' + error.message);
  }
  return {head: commit.sha, tree: tree.sha};
}
