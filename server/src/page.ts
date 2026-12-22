const CSS = `
:root{color-scheme:light dark;--bg:#f2f4f7;--card:#fff;--text:#111827;--muted:#6b7280;--line:#e5e7eb;--accent:#1d4ed8;--danger-bg:#fee2e2;--danger-fg:#991b1b;--check-bg:#fef3c7;--check-fg:#92400e;--ok-bg:#dcfce7;--ok-fg:#166534}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#121a2b;--text:#e5e7eb;--muted:#94a3b8;--line:#243147;--accent:#93c5fd;--danger-bg:#4c1d1d;--danger-fg:#fecaca;--check-bg:#4a3410;--check-fg:#fde68a;--ok-bg:#14351f;--ok-fg:#bbf7d0}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;padding:10px 14px;background:var(--card);border-bottom:1px solid var(--line)}
header h1{font-size:18px;margin:0;flex:1}
header form{margin:0}
main{max-width:720px;margin:0 auto;padding:12px 12px 40px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:12px 0}
.card h2{font-size:16px;margin:0 0 8px}
.muted{color:var(--muted)}
.small{font-size:13px}
.note{font-size:13px;background:var(--bg);border-radius:8px;padding:8px;margin:8px 0}
.note.warn{background:var(--check-bg);color:var(--check-fg)}
.chips{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}
.chip{display:block;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:12px;padding:8px 6px;text-align:center;cursor:pointer;font:inherit}
.chip b{display:block;font-size:22px}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;white-space:nowrap}
.b-ok{background:var(--ok-bg);color:var(--ok-fg)}
.b-check{background:var(--check-bg);color:var(--check-fg)}
.b-dangerous{background:var(--danger-bg);color:var(--danger-fg)}
.filters{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;-webkit-overflow-scrolling:touch}
.filters button{flex:0 0 auto;font:inherit;font-size:13px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:999px;padding:6px 10px;cursor:pointer}
.filters button.on{background:var(--accent);border-color:var(--accent);color:#fff}
input[type=search],input[type=text]{width:100%;font:inherit;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);margin:6px 0}
.app{border-top:1px solid var(--line);padding:10px 0}
.app:first-child{border-top:0}
.app-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.app-name{font-size:15px}
.trustmark{font-size:11px;font-weight:600;color:var(--ok-fg);background:var(--ok-bg);border-radius:999px;padding:1px 6px;margin-left:4px}
.reason{margin:6px 0;font-size:14px}
.app-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.btn{font:inherit;font-size:14px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:10px;padding:8px 12px;cursor:pointer}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.small{font-size:13px;padding:5px 10px}
.btn.block{display:block;width:100%;text-align:center;margin:8px 0}
.btn:disabled{opacity:.5}
.warnlist{margin:6px 0;padding-left:20px}
.warnlist li{margin:4px 0}
.okline{color:var(--ok-fg);font-weight:600;margin:6px 0}
.hist{display:flex;width:100%;gap:8px;justify-content:space-between;align-items:center;font:inherit;font-size:13px;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:6px 0;cursor:pointer;text-align:left}
.key{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;word-break:break-all;background:var(--bg);border:1px dashed var(--accent);border-radius:10px;padding:10px;margin:8px 0;user-select:all}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#16a34a;margin-right:5px;vertical-align:middle}
.dot.off{background:#dc2626}
footer{font-size:12px;color:var(--muted);text-align:center;padding:0 12px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;z-index:20}
.modal.hidden{display:none}
.modal-box{background:var(--card);width:100%;max-width:720px;max-height:85vh;overflow:auto;border-radius:16px 16px 0 0;padding:14px}
.login{max-width:420px;margin:12vh auto;padding:0 16px}
.login .card{padding:22px}
.login h1{margin:0 0 4px;font-size:24px}
`;

const APP_JS = `
(function(){
  'use strict';
  var state = null;
  var version = -1;
  var filter = 'all';
  var query = '';
  var timer = null;
  var shownKey = null;
  var busy = false;

  function $(id){ return document.getElementById(id); }
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
    });
  }
  function labelName(l){ return l === 'dangerous' ? 'Dangerous' : l === 'check' ? 'Check' : 'No known problem'; }
  function badge(l){ return '<span class="badge b-' + l + '">' + labelName(l) + '</span>'; }
  function fmt(ts){
    if (!ts) return 'never';
    var d = new Date(ts);
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  function ago(ts){
    if (!ts) return 'never';
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return s + ' sec ago';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 48) return h + ' h ago';
    return Math.round(h / 24) + ' days ago';
  }
  function sourceText(a){
    if (a.installSource === 'system') return 'System app';
    if (a.installSource === 'play') return 'Google Play';
    if (!a.installer) return 'Outside Play Store (unknown source)';
    return 'Outside Play Store (' + a.installer + ')';
  }
  function setLive(on){
    var el = $('live');
    if (!el) return;
    el.innerHTML = '<span class="dot' + (on ? '' : ' off') + '"></span>' + (on ? 'Live' : 'Offline, retrying');
  }

  function renderSummary(){
    var s = state, c = s.counts, h = '';
    if (!s.latestScan) {
      h += '<p class="note">No scan has arrived yet. Open the MyGuard app on the phone and tap "Scan now".</p>';
    } else {
      h += '<p class="muted small">Last scan ' + esc(ago(s.latestScan.receivedAt)) + ' (' + esc(fmt(s.latestScan.receivedAt)) + ') &middot; ' + (s.latestScan.full ? 'full scan' : 'change check') + '</p>';
    }
    h += '<div class="chips">';
    h += '<button class="chip" data-filter="dangerous"><b>' + c.dangerous + '</b><span class="badge b-dangerous">Dangerous</span></button>';
    h += '<button class="chip" data-filter="check"><b>' + c.check + '</b><span class="badge b-check">Check</span></button>';
    h += '<button class="chip" data-filter="ok"><b>' + c.ok + '</b><span class="badge b-ok">No known problem</span></button>';
    h += '</div>';
    if (!s.vt.configured) {
      h += '<p class="note warn">VirusTotal is not set up on the server. Apps cannot be checked until the server has the VirusTotal API key.</p>';
    } else if (c.pendingVt > 0) {
      h += '<p class="note">' + c.pendingVt + ' app(s) wait for a VirusTotal result. The queue sends 4 lookups per minute, so this can take a while after a first scan.</p>';
    }
    $('summary').innerHTML = h;
  }

  function renderDevice(){
    var s = state, h = '';
    var d = s.latestScan ? s.latestScan.device : null;
    if (d) {
      var name = [d.manufacturer, d.model].filter(Boolean).join(' ');
      h += '<p class="small">' + esc(name || 'Unknown phone') + ' &middot; Android ' + esc(d.android || '?') + (d.securityPatch ? ' &middot; security patch ' + esc(d.securityPatch) : '') + '</p>';
    }
    if (s.deviceWarnings.length) {
      h += '<ul class="warnlist">';
      for (var i = 0; i < s.deviceWarnings.length; i++) h += '<li>' + esc(s.deviceWarnings[i].text) + '</li>';
      h += '</ul>';
    } else if (s.latestScan) {
      h += '<p class="okline">No device warnings.</p>';
    }
    if (s.deviceNotes.length) {
      for (var j = 0; j < s.deviceNotes.length; j++) h += '<p class="muted small">' + esc(s.deviceNotes[j]) + '</p>';
    }
    $('device').innerHTML = h;
  }

  function visibleApps(){
    var q = query.trim().toLowerCase();
    return state.apps.filter(function(a){
      if (filter === 'trusted') { if (!a.trusted) return false; }
      else if (filter !== 'all' && a.label !== filter) return false;
      if (q && (a.name + ' ' + a.package).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderApps(){
    var s = state, c = s.counts;
    $('c-all').textContent = c.total;
    $('c-dangerous').textContent = c.dangerous;
    $('c-check').textContent = c.check;
    $('c-ok').textContent = c.ok;
    $('c-trusted').textContent = c.trusted;
    var buttons = document.querySelectorAll('#filters button');
    for (var b = 0; b < buttons.length; b++) {
      buttons[b].className = buttons[b].getAttribute('data-filter') === filter ? 'on' : '';
    }
    if (!s.apps.length) { $('applist').innerHTML = '<p class="muted">No apps yet.</p>'; return; }
    var list = visibleApps(), h = '';
    if (!list.length) { $('applist').innerHTML = '<p class="muted">No app matches this filter.</p>'; return; }
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      h += '<article class="app">';
      h += '<div class="app-head">' + badge(a.label) + '<strong class="app-name">' + esc(a.name) + (a.trusted ? '<span class="trustmark">trusted</span>' : '') + '</strong></div>';
      h += '<div class="muted small">' + esc(a.package) + (a.versionName ? ' &middot; v' + esc(a.versionName) : '') + '</div>';
      h += '<p class="reason">' + esc(a.reason) + '</p>';
      h += '<div class="app-foot"><span class="muted small">' + esc(sourceText(a)) + (a.hashShort ? ' &middot; SHA-256 ' + esc(a.hashShort) + '&hellip;' : '') + '</span>';
      h += '<button class="btn small" data-trust="' + esc(a.package) + '" data-val="' + (a.trusted ? '0' : '1') + '">' + (a.trusted ? 'Untrust' : 'Trust') + '</button>';
      h += '</div></article>';
    }
    $('applist').innerHTML = h;
  }

  function renderHistory(){
    var s = state, h = '';
    if (!s.history.length) { $('history').innerHTML = '<p class="muted small">No scans yet.</p>'; return; }
    for (var i = 0; i < s.history.length; i++) {
      var x = s.history[i];
      h += '<button class="hist" data-scan="' + x.id + '"><span>' + esc(fmt(x.receivedAt)) + '<br><span class="muted">' + x.appCount + ' apps &middot; ' + (x.full ? 'full' : 'changed: ' + x.changed) + '</span></span>';
      h += '<span><span class="badge b-dangerous">' + x.dangerous + '</span> <span class="badge b-check">' + x.check + '</span> <span class="badge b-ok">' + x.ok + '</span></span></button>';
    }
    $('history').innerHTML = h;
  }

  function renderSettings(){
    var s = state, h = '';
    h += '<h2>Device key</h2>';
    if (s.deviceKey.set) h += '<p class="small">A device key is set' + (s.deviceKey.setAt ? ' (changed ' + esc(ago(s.deviceKey.setAt)) + ')' : '') + '. The phone must send this key with every scan.</p>';
    else h += '<p class="small note warn">No device key is set. Create one, then paste it into the MyGuard app on the phone.</p>';
    h += '<button class="btn primary block" id="newkey">' + (s.deviceKey.set ? 'Create a new key (rotate)' : 'Create a device key') + '</button>';
    h += '<input type="text" id="ownkey" placeholder="Or type your own key (16+ characters)" autocomplete="off" spellcheck="false">';
    h += '<button class="btn block" id="saveownkey">Use my own key</button>';
    h += '<div id="keybox"></div>';
    if (shownKey) {
      h += '<p class="note">Copy this key now. It is shown one time only. The server keeps only a hash of it.</p>';
      h += '<div class="key">' + esc(shownKey) + '</div>';
      h += '<button class="btn block" id="copykey">Copy key</button>';
    }
    h += '<h2 style="margin-top:16px">VirusTotal</h2>';
    if (s.vt.configured) {
      h += '<p class="small">API key is set on the server. It never goes to the phone or the web page.</p>';
      h += '<p class="small muted">Checked files (cached): ' + s.vt.cached + ' &middot; In queue: ' + s.vt.pending + ' &middot; Lookups today: ' + s.vt.dailyRequests + ' / ' + s.vt.dailyCap + '</p>';
      if (s.vt.pauseUntil && s.vt.pauseUntil > s.now) h += '<p class="note warn">Lookups are paused until ' + esc(fmt(s.vt.pauseUntil)) + ' (VirusTotal rate limit or error).</p>';
      if (s.vt.lastError) h += '<p class="note warn">' + esc(s.vt.lastError) + '</p>';
    } else {
      h += '<p class="small note warn">VirusTotal is not set up. The owner must add the VirusTotal API key to the server.</p>';
    }
    $('settings').innerHTML = h;
  }

  function render(){
    if (!state) return;
    $('who').textContent = 'Signed in as ' + state.signedInAs;
    renderSummary();
    renderDevice();
    renderApps();
    renderHistory();
    renderSettings();
  }

  function poll(){
    clearTimeout(timer);
    var url = '/api/state' + (version >= 0 ? '?since=' + version : '');
    fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      .then(function(res){
        if (res.status === 401) { location.href = '/login'; return null; }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function(data){
        if (!data) return;
        setLive(true);
        if (data.changed === false) return;
        state = data;
        version = data.version;
        render();
      })
      .catch(function(){ setLive(false); })
      .then(function(){ timer = setTimeout(poll, 5000); });
  }

  function refreshNow(){
    version = -1;
    clearTimeout(timer);
    poll();
  }

  function postJson(url, body){
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-myguard': 'web' },
      body: JSON.stringify(body || {})
    }).then(function(res){
      return res.json().catch(function(){ return {}; }).then(function(data){
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      });
    });
  }

  function createKey(custom){
    if (busy) return;
    if (state && state.deviceKey.set && !window.confirm('Create a new key? The phone stops sending scans until you paste the new key into the app.')) return;
    busy = true;
    postJson('/api/device-key', custom ? { key: custom } : {})
      .then(function(data){
        shownKey = data.key;
        state.deviceKey.set = true;
        state.deviceKey.setAt = Date.now();
        render();
        try { window.scrollTo(0, document.body.scrollHeight); } catch (e) {}
      })
      .catch(function(e){ window.alert('Could not create the key: ' + e.message); })
      .then(function(){ busy = false; refreshNow(); });
  }

  function openScan(id){
    var box = $('modal'), body = $('modal-body');
    box.className = 'modal';
    body.innerHTML = '<p class="muted">Loading scan&hellip;</p>';
    fetch('/api/scans/' + id, { credentials: 'same-origin', cache: 'no-store' })
      .then(function(res){ if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function(data){
        var h = '<h2>Scan ' + esc(fmt(data.scan.receivedAt)) + '</h2>';
        h += '<p class="muted small">' + data.scan.appCount + ' apps &middot; ' + (data.scan.full ? 'full scan' : 'change check') + ' &middot; at that time: ' + data.scan.dangerous + ' dangerous, ' + data.scan.check + ' check, ' + data.scan.ok + ' no known problem, ' + data.scan.pending + ' waiting for VirusTotal. Labels below are the latest known labels.</p>';
        for (var i = 0; i < data.apps.length; i++) {
          var a = data.apps[i];
          h += '<article class="app"><div class="app-head">' + badge(a.label) + '<strong class="app-name">' + esc(a.name) + '</strong></div>';
          h += '<div class="muted small">' + esc(a.package) + '</div><p class="reason">' + esc(a.reason) + '</p></article>';
        }
        if (!data.apps.length) h += '<p class="muted">No apps in this scan.</p>';
        body.innerHTML = h;
      })
      .catch(function(e){ body.innerHTML = '<p class="muted">Could not load this scan: ' + esc(e.message) + '</p>'; });
  }

  document.addEventListener('click', function(ev){
    var t = ev.target;
    if (!t || !t.closest) return;
    var f = t.closest('[data-filter]');
    if (f) {
      filter = f.getAttribute('data-filter');
      renderApps();
      var card = $('apps-card');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    var tr = t.closest('[data-trust]');
    if (tr) {
      var pkg = tr.getAttribute('data-trust');
      var val = tr.getAttribute('data-val') === '1';
      tr.disabled = true;
      postJson('/api/trust', { package: pkg, trusted: val })
        .then(function(){ return poll(); })
        .catch(function(e){ window.alert('Could not save: ' + e.message); });
      return;
    }
    var sc = t.closest('[data-scan]');
    if (sc) { openScan(sc.getAttribute('data-scan')); return; }
    if (t.id === 'newkey') { createKey(null); return; }
    if (t.id === 'saveownkey') {
      var v = ($('ownkey').value || '').trim();
      if (v.length < 16) { window.alert('Use at least 16 characters.'); return; }
      createKey(v);
      return;
    }
    if (t.id === 'copykey' && shownKey) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shownKey).then(function(){ t.textContent = 'Copied'; }, function(){ t.textContent = 'Select the key and copy it by hand'; });
      } else { t.textContent = 'Select the key and copy it by hand'; }
      return;
    }
    if (t.id === 'modal-close' || t.id === 'modal') { $('modal').className = 'modal hidden'; return; }
  });

  var search = $('search');
  if (search) search.addEventListener('input', function(){ query = search.value || ''; renderApps(); });

  document.addEventListener('visibilitychange', function(){ if (!document.hidden) { version = -1; poll(); } });

  poll();
})();
`;

export function appPage(email: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>MyGuard</title>
<style>${CSS}</style>
</head>
<body>
<header>
  <h1>MyGuard</h1>
  <span id="live" class="muted small"><span class="dot"></span>Live</span>
  <form method="post" action="/logout"><button class="btn small" type="submit">Log out</button></form>
</header>
<main>
  <p class="muted small" id="who" style="margin:0 2px 4px">Signed in as ${escapeHtml(email)}</p>

  <section class="card" id="summary" aria-live="polite"><p class="muted">Loading&hellip;</p></section>

  <section class="card" id="devcard">
    <h2>Phone check</h2>
    <div id="device"></div>
  </section>

  <section class="card" id="apps-card">
    <h2>Apps</h2>
    <div class="filters" id="filters">
      <button data-filter="all">All <span id="c-all"></span></button>
      <button data-filter="dangerous">Dangerous <span id="c-dangerous"></span></button>
      <button data-filter="check">Check <span id="c-check"></span></button>
      <button data-filter="ok">No known problem <span id="c-ok"></span></button>
      <button data-filter="trusted">Trusted <span id="c-trusted"></span></button>
    </div>
    <input id="search" type="search" placeholder="Search app name or package" autocomplete="off" spellcheck="false">
    <div id="applist"><p class="muted">Loading&hellip;</p></div>
  </section>

  <section class="card" id="histcard">
    <h2>Scan history</h2>
    <p class="muted small">The last 30 scans. Tap a scan to see its apps.</p>
    <div id="history"></div>
  </section>

  <section class="card" id="setcard">
    <h2>Settings</h2>
    <div id="settings"></div>
  </section>

  <footer>
    <p>MyGuard shows only what Android lets the app see. Trusted apps still show in the list, but they never send a notification.</p>
  </footer>
</main>

<div id="modal" class="modal hidden"><div class="modal-box"><button class="btn small" id="modal-close" type="button">Close</button><div id="modal-body"></div></div></div>
<script>${APP_JS}</script>
</body>
</html>`;
}

export function loginPage(configured: boolean): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MyGuard login</title>
<style>${CSS}</style>
</head>
<body>
<div class="login">
  <div class="card">
    <h1>MyGuard</h1>
    <p class="muted">Private security checker for one phone.</p>
    ${
      configured
        ? `<p>Sign in with the GitHub account that has the owner's email address. All other accounts are blocked.</p>
    <a class="btn primary block" href="/auth/github">Sign in with GitHub</a>
    <p class="muted small">There is no sign-up. Only the allowed email address can enter.</p>`
        : `<p class="note warn">This server is not set up yet. The owner must set <b>ALLOWED_EMAIL</b>, <b>GITHUB_CLIENT_ID</b>, <b>GITHUB_CLIENT_SECRET</b> and <b>SESSION_SECRET</b> on the server. There is no other way in.</p>`
    }
  </div>
</div>
</body>
</html>`;
}

export function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function messagePage(title: string, message: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} - MyGuard</title>
<style>${CSS}</style>
</head>
<body>
<div class="login">
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a class="btn block" href="/login">Go to the login page</a>
  </div>
</div>
</body>
</html>`;
}
