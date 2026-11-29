// Disk Space viewer. Snapshots are ncdu JSON exports (gzipped); the browser unpacks one, builds
// the folder tree with sizes, and lets you walk it like ncdu. The scanner only serves the files,
// so the machine being looked at does no extra work. Optionally compares with an older snapshot.
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fmt = (b) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = Math.abs(b);
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return (b < 0 ? '−' : '') + (i && v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + u[i];
};
const num = (n) => n.toLocaleString();
const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

let snaps = [], tree = null, prev = null, path = [];
const cache = new Map();

// ncdu format: [1, 2, {meta}, root]; a folder is [info, ...children], a file is {name, dsize, ...};
// "(N smaller files)" entries carry other: N.
function build(arr) {
  const node = { n: arr[0].name, d: true, s: arr[0].dsize || 0, k: 0, c: [] };
  for (let i = 1; i < arr.length; i++) {
    const e = arr[i];
    const ch = Array.isArray(e) ? build(e) : { n: e.name, d: false, s: e.dsize || 0, k: e.other || 1, o: !!e.other };
    node.c.push(ch); node.s += ch.s; node.k += ch.k;
  }
  node.c.sort((a, b) => b.s - a.s);
  return node;
}
const child = (node, name) => {
  if (!node || !node.c) return null;
  if (!node.m) node.m = new Map(node.c.map((c) => [c.n, c]));
  return node.m.get(name) || null;
};
const at = (root, p) => p.reduce((n, name) => child(n, name), root);

async function load(name) {
  if (cache.has(name)) return cache.get(name);
  const r = await fetch('api/snapshots/' + encodeURIComponent(name));
  if (r.status === 401) throw new Error('locked');
  if (!r.ok) throw new Error(`couldn't load ${name} (${r.status})`);
  const data = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
  const t = build(data[3]);
  if (cache.size > 3) cache.delete(cache.keys().next().value);
  cache.set(name, t);
  return t;
}

function draw() {
  const node = at(tree, path) || tree;
  const old = prev ? at(prev, path) : null;
  // breadcrumbs
  const crumbs = $('#crumbs'); crumbs.replaceChildren();
  const names = [tree.n, ...path];
  names.forEach((n, i) => {
    if (i) crumbs.append(el('span', '', '›'));
    const a = el('a', '', n); a.href = '#' + encodeURI(path.slice(0, i).join('/'));
    crumbs.append(a);
  });
  const d = old ? node.s - old.s : null;
  $('#here').textContent = `${fmt(node.s)} · ${num(node.k)} files` + (d != null && Math.abs(d) >= 1e6 ? ` · ${d > 0 ? '+' : ''}${fmt(d)} since then` : '');
  const list = $('#list'); list.replaceChildren();
  const top = node.c[0]?.s || 1;
  for (const c of node.c.slice(0, 200)) {
    const li = el('li', c.d ? 'dir' : 'file');
    const b = el(c.d && c.c.length ? 'button' : 'div', 'item');
    b.append(el('span', 'name', c.n), el('span', 'size', fmt(c.s)));
    const sub = el('span', 'sub');
    const bar = el('span', 'bar'); const fill = el('i'); fill.style.width = Math.max(1, c.s / top * 100) + '%'; bar.append(fill);
    sub.append(bar, el('span', '', node.s ? Math.round(c.s / node.s * 100) + '%' : ''));
    if (c.d) sub.append(el('span', '', num(c.k) + ' files'));
    if (prev) {
      const o = child(old, c.n);
      if (!o) sub.append(el('span', 'delta up', 'new'));
      else if (Math.abs(c.s - o.s) >= 1e6) sub.append(el('span', 'delta ' + (c.s > o.s ? 'up' : 'down'), (c.s > o.s ? '+' : '') + fmt(c.s - o.s)));
    }
    b.append(sub);
    if (b.tagName === 'BUTTON') b.onclick = () => { location.hash = encodeURI([...path, c.n].join('/')); };
    li.append(b); list.append(li);
  }
  if (node.c.length > 200) list.append(el('li', 'muted', `and ${node.c.length - 200} smaller entries`));
}

// folders that grew the most and whose growth isn't mostly one sub-folder's
function grew() {
  const out = [];
  const walk = (n, o, p) => {
    const delta = n.s - (o ? o.s : 0);
    if (delta < 5e7 || !n.d) return;
    let best = 0;
    for (const c of n.c) {
      const oc = child(o, c.n), cd = c.s - (oc ? oc.s : 0);
      if (cd > best) best = cd;
      if (c.d && cd >= 5e7) walk(c, oc, [...p, c.n]);
    }
    if (best < delta * 0.8) out.push({ p, delta });
  };
  walk(tree, prev, []);
  return out.sort((a, b) => b.delta - a.delta).slice(0, 10);
}

async function show() {
  const name = $('#snap').value, cmp = $('#cmp').value;
  $('#summary').textContent = 'Loading the snapshot…';
  try {
    tree = await load(name);
    prev = cmp ? await load(cmp) : null;
  } catch (e) {
    $('#summary').textContent = e.message === 'locked' ? 'Locked: open the sign-in link once on this device.' : e.message;
    return;
  }
  const m = snaps.find((s) => s.name === name);
  $('#summary').textContent = `${fmt(m.diskUsage)} used · ${num(m.files)} files in ${num(m.dirs)} folders · scanned ${when(m.started)} in ${Math.round(m.seconds)} s` + (m.errors ? ` · ${m.errors} folders couldn't be read` : '');
  $('#skipped').replaceChildren(...(m.skipped || []).map((s) => el('li', '', s)));
  const g = prev ? grew() : [];
  $('#grew-sec').hidden = !g.length;
  $('#grew').replaceChildren(...g.map((x) => {
    const li = el('li'); const a = el('a', '', '/' + x.p.join('/')); a.href = '#' + encodeURI(x.p.join('/'));
    li.append(a, ' ', el('span', 'delta up', '+' + fmt(x.delta))); return li;
  }));
  route();
}

function route() {
  if (!tree) return;
  path = decodeURI(location.hash.slice(1)).split('/').filter(Boolean);
  while (path.length && !at(tree, path)) path.pop();
  draw();
  window.scrollTo({ top: 0 });
}

async function status() {
  const st = await fetch('api/status').then((r) => r.json());
  $('#host').textContent = st.label;
  if (st.scanning) {
    const p = st.progress || {};
    $('#scan').disabled = true;
    $('#scanmsg').textContent = `Scanning… ${num(p.files || 0)} files, ${fmt(p.bytes || 0)} so far`;
    setTimeout(status, 4000);
    return st;
  }
  $('#scan').disabled = false;
  $('#scanmsg').textContent = st.nextScan ? 'Next scan ' + when(st.nextScan) : '';
  return st;
}

async function init() {
  const st = await status();
  const r = await fetch('api/snapshots');
  if (r.status === 401) { $('#summary').textContent = 'Locked: open the sign-in link once on this device.'; return; }
  snaps = await r.json();
  if (!snaps.length) { $('#summary').textContent = st.scanning ? 'The first scan is running.' : 'No snapshots yet.'; return; }
  const opt = (s) => { const o = el('option', '', when(s.started)); o.value = s.name; return o; };
  $('#snap').replaceChildren(...snaps.map(opt));
  $('#cmp').replaceChildren(el('option', '', 'nothing'), ...snaps.slice(1).map(opt));
  $('#cmp').firstChild.value = '';
  if (snaps[1]) $('#cmp').value = snaps[1].name;
  show();
}

$('#snap').onchange = show;
$('#cmp').onchange = show;
window.addEventListener('hashchange', route);
$('#scan').onclick = async () => {
  const r = await fetch('api/scan', { method: 'POST' });
  $('#scanmsg').textContent = r.ok ? 'Started' : (await r.text());
  const was = snaps[0]?.name;
  const wait = async () => { const s = await status(); if (s.scanning) setTimeout(wait, 4000); else if ((s.last || {}).name !== was) init(); };
  setTimeout(wait, 2000);
};
init();
