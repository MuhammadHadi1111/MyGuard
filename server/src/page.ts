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
.badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;white-space:nowrap;background:var(--bg);color:var(--muted);border:1px solid var(--line)}
.b-ok{background:var(--ok-bg);color:var(--ok-fg);border-color:transparent}
.b-check{background:var(--check-bg);color:var(--check-fg);border-color:transparent}
.b-dangerous{background:var(--danger-bg);color:var(--danger-fg);border-color:transparent}
.b-main{background:var(--accent);color:#fff;border-color:transparent}
.filters{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;-webkit-overflow-scrolling:touch}
.filters button{flex:0 0 auto;font:inherit;font-size:13px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:999px;padding:6px 10px;cursor:pointer}
.filters button.on{background:var(--accent);border-color:var(--accent);color:#fff}
input[type=search],input[type=text],input[type=password],select{width:100%;font:inherit;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);margin:6px 0}
.app{border-top:1px solid var(--line);padding:10px 0}
.app:first-child{border-top:0}
.app-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.app-name{font-size:15px}
.trustmark{font-size:11px;font-weight:600;color:var(--ok-fg);background:var(--ok-bg);border-radius:999px;padding:1px 6px;margin-left:4px}
.reason{margin:6px 0;font-size:14px}
.app-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.btn{font:inherit;font-size:14px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:10px;padding:8px 12px;cursor:pointer;text-decoration:none;display:inline-block}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.danger{color:var(--danger-fg);border-color:var(--danger-fg)}
.btn.small{font-size:13px;padding:5px 10px}
.btn.block{display:block;width:100%;text-align:center;margin:8px 0}
.btn:disabled{opacity:.5}
.btnrow{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.warnlist{margin:6px 0;padding-left:20px}
.warnlist li{margin:4px 0}
.hint{font-size:13px;color:var(--muted);margin:2px 0 6px}
.okline{color:var(--ok-fg);font-weight:600;margin:6px 0}
.hist{display:flex;width:100%;gap:8px;justify-content:space-between;align-items:center;font:inherit;font-size:13px;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:6px 0;cursor:pointer;text-align:left}
.key{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;word-break:break-all;background:var(--bg);border:1px dashed var(--accent);border-radius:10px;padding:10px;margin:8px 0;user-select:all}
.paircode{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:24px;letter-spacing:2px;text-align:center;background:var(--bg);border:1px dashed var(--accent);border-radius:10px;padding:10px;margin:8px 0;user-select:all}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#16a34a;margin-right:5px;vertical-align:middle}
.dot.off{background:#dc2626}
.tabs{display:flex;gap:6px;overflow-x:auto;padding:8px 0 4px;-webkit-overflow-scrolling:touch}
.tabs button{flex:0 0 auto;font:inherit;font-size:14px;border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:999px;padding:7px 12px;cursor:pointer}
.tabs button.on{background:var(--accent);border-color:var(--accent);color:#fff}
.dev{border-top:1px solid var(--line);padding:12px 0}
.dev:first-child{border-top:0}
.dev-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.prob{margin:6px 0;font-size:14px}
.prob .hint{margin:1px 0 0}
.chat{display:flex;flex-direction:column;gap:8px;max-height:55vh;overflow:auto;margin:8px 0}
.msg{max-width:88%;padding:8px 10px;border-radius:12px;font-size:14px;white-space:pre-wrap}
.msg.me{align-self:flex-end;background:var(--accent);color:#fff}
.msg.bot{align-self:flex-start;background:var(--bg);border:1px solid var(--line)}
.msg .src{display:block;font-size:11px;opacity:.75;margin-top:4px}
.changes{margin:6px 0;padding-left:20px;font-size:14px}
footer{font-size:12px;color:var(--muted);text-align:center;padding:0 12px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;z-index:20}
.modal.hidden{display:none}
.modal-box{background:var(--card);width:100%;max-width:720px;max-height:85vh;overflow:auto;border-radius:16px 16px 0 0;padding:14px}
.login{max-width:420px;margin:8vh auto;padding:0 16px}
.login .card{padding:22px}
.login h1{margin:0 0 4px;font-size:24px}
`;

const APP_JS = `
(function(){
  'use strict';
  var state = null;
  var version = -1;
  var role = document.body.getAttribute('data-role') || 'user';
  var tab = 'dashboard';
  var filter = 'all';
  var query = '';
  var timer = null;
  var shownKey = null;
  var busy = false;
  var overview = null;
  var deviceSel = null;
  var pairOut = '';
  var adminKeyMsg = '';
  var helpMsgs = [];
  var userNote = '';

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

  function showTab(name){
    tab = name;
    var secs = document.querySelectorAll('.sec');
    for (var i = 0; i < secs.length; i++) secs[i].style.display = secs[i].id === 'sec-' + name ? '' : 'none';
    var bs = document.querySelectorAll('#tabs button');
    for (var j = 0; j < bs.length; j++) bs[j].className = bs[j].getAttribute('data-tab') === name ? 'on' : '';
    if (name === 'devices' || name === 'users') loadOverview();
    if (name === 'alerts') loadAlerts();
    if (name === 'settings') renderSettings();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function buildDevicePicker(){
    var el = $('devpicker');
    if (!el) return;
    if (role !== 'admin' || !state || state.devices.length < 2) { el.innerHTML = ''; return; }
    var cur = state.device ? state.device.id : 0;
    var h = '<label class="muted small" for="devsel">Device shown on this page</label><select id="devsel">';
    for (var i = 0; i < state.devices.length; i++) {
      var d = state.devices[i];
      h += '<option value="' + d.id + '"' + (d.id === cur ? ' selected' : '') + '>' + esc(d.name) + (d.isMain ? ' (Main)' : '') + (d.connected ? '' : ' (disconnected)') + '</option>';
    }
    h += '</select>';
    el.innerHTML = h;
    $('devsel').onchange = function(){
      deviceSel = $('devsel').value;
      version = -1;
      poll();
    };
  }

  function renderSummary(){
    var s = state, c = s.counts, h = '';
    if (!s.device) {
      h += '<p class="note">No device is connected to this account yet. ' + (role === 'admin' ? 'Open the Devices tab and create the main phone key or a pairing code.' : 'Ask the admin to connect your phone.') + '</p>';
      $('summary').innerHTML = h;
      return;
    }
    if (!s.latestScan) {
      h += '<p class="note">No scan has arrived yet for ' + esc(s.device.name) + '. Open the MyGuard app on the phone and tap "Scan now".</p>';
    } else {
      h += '<p class="muted small">Last scan ' + esc(ago(s.latestScan.receivedAt)) + ' (' + esc(fmt(s.latestScan.receivedAt)) + ') &middot; ' + (s.latestScan.full ? 'full scan' : 'change check') + '</p>';
    }
    if (role === 'admin' && s.signInAlerts && s.signInAlerts.unread > 0) {
      h += '<p class="note warn">Sign in alerts: ' + s.signInAlerts.unread + ' unread. Open the Alerts tab to see them.';
      var pend = 0;
      for (var ai = 0; ai < s.signInAlerts.items.length; ai++) if (s.signInAlerts.items[ai].status === 'pending') pend++;
      if (pend > 0) h += ' ' + pend + ' sign in(s) wait for Accept or Refuse.';
      h += '</p>';
    }
    h += '<div class="chips">';
    h += '<button class="chip" data-filter="dangerous"><b>' + c.dangerous + '</b><span class="badge b-dangerous">Dangerous</span></button>';
    h += '<button class="chip" data-filter="check"><b>' + c.check + '</b><span class="badge b-check">Check</span></button>';
    h += '<button class="chip" data-filter="ok"><b>' + c.ok + '</b><span class="badge b-ok">No known problem</span></button>';
    h += '</div>';
    if (s.hiddenCount > 0) h += '<p class="muted small">' + s.hiddenCount + ' hidden app(s) are not shown here. They are still scanned and checked.</p>';
    if (!s.vt.configured) {
      h += '<p class="note warn">VirusTotal is not set up on the server. Apps cannot be checked until the server has the VirusTotal API key.</p>';
    } else if (c.pendingVt > 0) {
      h += '<p class="note">' + c.pendingVt + ' app(s) wait for a VirusTotal result. The queue sends 4 lookups per minute, so this can take a while after a first scan.</p>';
    }
    $('summary').innerHTML = h;
  }

  function renderChanges(){
    var el = $('changes');
    if (!el) return;
    if (!state.device || !state.latestScan) { el.innerHTML = '<p class="muted small">No scan yet.</p>'; return; }
    var list = state.latestChanges || [];
    if (!list.length) { el.innerHTML = '<p class="muted small">No change in the last scan.</p>'; return; }
    var h = '<ul class="changes">';
    for (var i = 0; i < list.length && i < 20; i++) {
      var c = list[i], t = '';
      if (c.type === 'added') t = 'New app: ' + esc(c.name) + (c.to ? ' (' + labelName(c.to) + ')' : '');
      else if (c.type === 'removed') t = 'Removed: ' + esc(c.name);
      else if (c.type === 'updated') t = 'Updated: ' + esc(c.name) + (c.from ? ' (' + esc(c.from) + ' &rarr; ' + esc(c.to) + ')' : '');
      else if (c.type === 'label') t = 'Label changed: ' + esc(c.name) + ' (' + labelName(c.from) + ' &rarr; ' + labelName(c.to) + ')';
      h += '<li>' + t + '</li>';
    }
    h += '</ul>';
    if (list.length > 20) h += '<p class="muted small">And ' + (list.length - 20) + ' more changes.</p>';
    el.innerHTML = h;
  }

  function renderDevice(){
    var s = state, h = '';
    var d = s.latestScan ? s.latestScan.device : null;
    if (d) {
      var name = [d.manufacturer, d.model].filter(Boolean).join(' ');
      h += '<p class="small">' + esc(name || 'Unknown phone') + ' &middot; Android ' + esc(d.android || '?') + (d.securityPatch ? ' &middot; security patch ' + esc(d.securityPatch) : '') + (d.appVersion ? ' &middot; MyGuard ' + esc(d.appVersion) : '') + '</p>';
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
    if (!s.device) { $('applist').innerHTML = '<p class="muted">No device yet.</p>'; return; }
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
    if (role === 'admin') {
      h += '<h2>Device key</h2>';
      if (!s.device) {
        h += '<p class="small note warn">No device yet. Open the Devices tab to create the main phone key.</p>';
      } else {
        h += '<p class="small">Device: <b>' + esc(s.device.name) + '</b>' + (s.device.isMain ? ' (Main)' : '') + '. ';
        h += s.deviceKey.set ? 'A device key is set for this device.' : 'This device has no key yet.';
        h += '</p>';
        h += '<button class="btn primary block" id="newkey">' + (s.deviceKey.set ? 'Create a new key (rotate)' : 'Create a device key') + '</button>';
      }
      if (shownKey) {
        h += '<p class="note">Copy this key now. It is shown one time only. The server keeps only a hash of it. On the phone: Mode "Device key", paste the server URL and this key.</p>';
        h += '<div class="key">' + esc(shownKey) + '</div>';
        h += '<button class="btn block" id="copykey">Copy key</button>';
      }
    } else {
      h += '<h2>Your phone</h2>';
      if (s.device) h += '<p class="small">' + esc(s.device.name) + (s.device.isMain ? ' (Main)' : '') + '. Your device key and app settings are managed in the MyGuard app. Ask the admin for a new pairing code to connect another phone.</p>';
      else h += '<p class="small note warn">No phone is connected to your account yet. Ask the admin for a pairing code.</p>';
    }
    h += '<h2 style="margin-top:16px">Hidden apps</h2>';
    if (s.hiddenCount > 0) h += '<p class="small">' + s.hiddenCount + ' app(s) are hidden on this device. They are still scanned and checked. Change the list in the MyGuard app: Settings &rarr; Hidden apps.</p>';
    else h += '<p class="small muted">No hidden apps on this device. To hide apps, open the MyGuard app: Settings &rarr; Hidden apps.</p>';
    h += '<h2 style="margin-top:16px">VirusTotal</h2>';
    if (s.vt.configured) {
      h += '<p class="small">API key is set on the server. It never goes to the phone or the web page.</p>';
      h += '<p class="small muted">Checked files (cached): ' + s.vt.cached + ' &middot; In queue: ' + s.vt.pending + ' &middot; Lookups today: ' + s.vt.dailyRequests + ' / ' + s.vt.dailyCap + '</p>';
      if (s.vt.pauseUntil && s.vt.pauseUntil > s.now) h += '<p class="note warn">Lookups are paused until ' + esc(fmt(s.vt.pauseUntil)) + ' (VirusTotal rate limit or error).</p>';
      if (s.vt.lastError) h += '<p class="note warn">' + esc(s.vt.lastError) + '</p>';
    } else {
      h += '<p class="small note warn">VirusTotal is not set up. The owner must add the VirusTotal API key to the server.</p>';
    }
    h += '<h2 style="margin-top:16px">Help chat</h2><p class="small">Open the Help tab. It answers setup and how-to questions in simple English. ' + (aiConfigured ? '' : 'AI answers need the server key (GROQ_API_KEY or GEMINI_API_KEY); the built-in guide always works.') + '</p>';
    $('settings').innerHTML = h;
  }

  var aiConfigured = false;

  function render(){
    if (!state) return;
    role = state.role || role;
    aiConfigured = Boolean(state.aiConfigured);
    $('who').innerHTML = 'Signed in as ' + esc(state.signedInAs) + ' <span class="badge">' + (role === 'admin' ? 'Admin' : 'User') + '</span>';
    for (var i = 0; i < state.devices.length; i++) { /* keep DOM small */ }
    buildDevicePicker();
    renderSummary();
    renderChanges();
    renderDevice();
    renderApps();
    renderHistory();
    if (tab === 'settings') renderSettings();
  }

  function poll(){
    clearTimeout(timer);
    var url = '/api/state';
    if (role === 'admin' && deviceSel) url += '?device=' + encodeURIComponent(deviceSel);
    else if (version >= 0 && !deviceSel) url += '?since=' + version;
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
        if (tab === 'devices' || tab === 'users') loadOverview();
      })
      .catch(function(){ setLive(false); })
      .then(function(){ timer = setTimeout(poll, 5000); });
  }

  function refreshNow(){
    version = -1;
    clearTimeout(timer);
    poll();
    if (role === 'admin' && (tab === 'devices' || tab === 'users')) loadOverview();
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

  // ------------------------------------------------------------ admin tabs

  function loadOverview(){
    if (role !== 'admin') return;
    fetch('/api/admin/overview', { credentials: 'same-origin', cache: 'no-store' })
      .then(function(res){ return res.ok ? res.json() : null; })
      .then(function(data){
        if (!data) return;
        overview = data;
        renderDevices();
        renderUsers();
      })
      .catch(function(){});
  }

  function renderDevices(){
    if (!overview) return;
    var h = '';
    if (pairOut) h += pairOut;
    if (adminKeyMsg) h += adminKeyMsg;
    if (!overview.devices.length) {
      h += '<p class="note">No device yet. Tap "Create the main phone key" below, then paste the server URL and the key into the MyGuard app.</p>';
      h += '<button class="btn primary block" data-act="newmain">Create the main phone key</button>';
    }
    for (var i = 0; i < overview.devices.length; i++) {
      var d = overview.devices[i];
      h += '<div class="dev">';
      h += '<div class="dev-head"><strong>' + esc(d.name) + '</strong>';
      if (d.isMain) h += '<span class="badge b-main">Main</span>';
      h += d.connected ? '<span class="badge b-ok">Connected</span>' : '<span class="badge b-dangerous">Disconnected</span>';
      if (d.email || d.username) h += '<span class="badge">User: ' + esc(d.email || d.username) + (d.userDisabled ? ' (disabled)' : '') + '</span>';
      else h += '<span class="badge">No account (PIN lock only)</span>';
      h += '</div>';
      h += '<div class="muted small">' + esc(d.model || 'Model not reported') + (d.android ? ' &middot; Android ' + esc(d.android) : '') + ' &middot; MyGuard ' + esc(d.appVersion || 'unknown') + '</div>';
      h += '<div class="muted small">Last check-in: ' + esc(d.lastSeenAt ? ago(d.lastSeenAt) : 'never') + ' &middot; Last scan: ' + esc(d.lastScanAt ? ago(d.lastScanAt) : 'never') + '</div>';
      if (d.hiddenCount > 0) h += '<p class="muted small">' + d.hiddenCount + ' hidden app(s) on this phone.</p>';
      if (!d.connected) {
        h += '<p class="muted small">Disconnected. The old device key no longer works. Make a new pairing code to connect it again.</p>';
      } else if (d.problems.length) {
        for (var p = 0; p < d.problems.length; p++) {
          h += '<div class="prob"><b>&#9888; ' + esc(d.problems[p].text) + '</b><div class="hint">Fix: ' + esc(d.problems[p].hint) + '</div></div>';
        }
      } else {
        h += '<p class="okline">No problems reported.</p>';
      }
      h += '<div class="btnrow">';
      if (!d.isMain && d.connected) h += '<button class="btn small" data-act="main" data-id="' + d.id + '">Make main</button>';
      if (d.connected) h += '<button class="btn small" data-act="key" data-id="' + d.id + '">New device key</button>';
      h += '<button class="btn small" data-act="rename" data-id="' + d.id + '" data-name="' + esc(d.name) + '">Rename</button>';
      if (d.connected) h += '<button class="btn small danger" data-act="disconnect" data-id="' + d.id + '">Disconnect</button>';
      h += '</div></div>';
    }
    h += '<p class="note">' + esc(overview.honesty) + '</p>';
    $('devlist').innerHTML = h;

    var u = '';
    if (overview.trustedApps.length) {
      u += '<h2>Trusted apps</h2>';
      for (var t = 0; t < overview.trustedApps.length; t++) {
        var a = overview.trustedApps[t];
        u += '<div class="app"><div class="app-head"><span class="badge b-' + a.label + '">' + labelName(a.label) + '</span><strong class="app-name">' + esc(a.label === a.package ? a.package : a.package) + '</strong></div>';
        u += '<div class="muted small">' + esc(a.deviceName) + ' &middot; ' + esc(a.package) + '</div>';
        u += '<div class="app-foot"><span></span><button class="btn small" data-untrust="' + esc(a.package) + '" data-dev="' + a.deviceId + '" data-tval="' + a.trusted + '">' + (a.trusted ? 'Untrust' : 'Trust') + '</button></div></div>';
      }
    } else {
      u += '<h2>Trusted apps</h2><p class="muted small">No trusted apps yet. Trust an app in the dashboard to stop its notifications.</p>';
    }
    $('trusted').innerHTML = u;
  }

  function renderUsers(){
    if (!overview) return;
    var sel = $('pairuser');
    if (sel) {
      var cur = sel.value;
      var exists = false;
      for (var i = 0; i < overview.users.length; i++) if (String(overview.users[i].id) === String(cur)) exists = true;
      var o = '<option value="">No account (PIN lock only)</option>';
      for (var i = 0; i < overview.users.length; i++) {
        o += '<option value="' + overview.users[i].id + '">' + esc(overview.users[i].email || overview.users[i].username) + '</option>';
      }
      sel.innerHTML = o;
      if (cur && exists) sel.value = cur;
      else sel.value = '';
    }
    var h = '';
    if (userNote) { h += '<p class="note">' + esc(userNote) + '</p>'; userNote = ''; }
    if (!overview.users.length) {
      h += '<p class="muted small">No user accounts yet. Create one above. Users sign in on the website with the email and password.</p>';
    }
    for (var j = 0; j < overview.users.length; j++) {
      var u = overview.users[j];
      var uMail = u.email || u.username;
      h += '<div class="dev"><div class="dev-head"><strong>' + esc(uMail) + '</strong>';
      if (u.disabled) h += '<span class="badge b-dangerous">Disabled</span>';
      else h += '<span class="badge b-ok">Active</span>';
      if (u.devices.length) h += '<span class="badge">' + u.devices.length + ' device(s)</span>';
      h += '</div>';
      h += '<div class="muted small">Last login: ' + esc(u.lastLoginAt ? ago(u.lastLoginAt) : 'never') + ' &middot; Created: ' + esc(fmt(u.createdAt)) + '</div>';
      h += '<div class="btnrow">';
      h += '<button class="btn small" data-uact="pass" data-id="' + u.id + '" data-name="' + esc(uMail) + '">Reset password</button>';
      h += '<button class="btn small' + (u.disabled ? '' : ' danger') + '" data-uact="disable" data-id="' + u.id + '" data-val="' + (u.disabled ? '0' : '1') + '">' + (u.disabled ? 'Enable' : 'Disable') + '</button>';
      h += '<button class="btn small danger" data-uact="delete" data-id="' + u.id + '" data-name="' + esc(uMail) + '" data-phones="' + u.devices.length + '">Delete</button>';
      h += '</div></div>';
    }
    $('userlist').innerHTML = h;
  }

  // ---------------------------------------------------------- sign-in alerts

  function alertResultText(a){
    if (a.result === 'first_sign_in') return 'First password sign in (accepted)';
    if (a.result === 'pending') return a.status === 'accepted' ? 'Sign in accepted' : a.status === 'refused' ? 'Sign in refused' : 'Waiting for Accept or Refuse';
    if (a.result === 'wrong_password') return 'Wrong password try';
    if (a.result === 'github') return 'GitHub backup sign in (accepted)';
    if (a.result === 'refused') return 'Sign in refused';
    return a.result;
  }

  function renderAlerts(list, limit){
    var box = $('alertlist');
    if (!box) return;
    if (!list || !list.length) { box.innerHTML = '<p class="muted small">No sign in alerts yet.</p>'; return; }
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      h += '<div class="dev"><div class="dev-head"><strong>' + esc(a.email) + '</strong><span class="badge ' + (a.status === 'pending' ? 'b-check' : a.status === 'refused' ? 'b-dangerous' : 'b-ok') + '">' + esc(alertResultText(a)) + '</span></div>';
      h += '<div class="muted small">' + esc(fmt(a.at)) + ' &middot; IP ' + esc(a.ip || 'unknown') + (a.country ? ' (' + esc(a.country) + ')' : '') + '</div>';
      h += '<div class="muted small">' + esc(a.agent || 'Unknown device') + '</div>';
      if (a.status === 'pending' && i < (limit || 3)) {
        h += '<div class="btnrow"><button class="btn small primary" data-alert-ok="' + a.id + '">Accept</button><button class="btn small danger" data-alert-no="' + a.id + '">Refuse</button></div>';
      }
      h += '</div>';
    }
    box.innerHTML = h;
  }

  function loadAlerts(){
    if (role !== 'admin') return;
    fetch('/api/admin/alerts', { credentials: 'same-origin', cache: 'no-store' })
      .then(function(res){ return res.ok ? res.json() : null; })
      .then(function(data){
        if (!data) return;
        renderAlerts(data.alerts || [], data.limit || 3);
        postJson('/api/admin/alerts/seen', {}).catch(function(){});
      })
      .catch(function(){});
  }

  function decideAlert(id, accept){
    postJson('/api/admin/alerts/decide', { id: Number(id), accept: accept })
      .then(function(){ loadAlerts(); refreshNow(); })
      .catch(function(e){ window.alert('Could not save: ' + e.message); });
  }

  function createKey(custom){
    if (busy || !state) return;
    if (state.device && state.deviceKey.set && !window.confirm('Create a new key? The phone stops sending scans until you paste the new key into the app.')) return;
    busy = true;
    postJson('/api/device-key', state.device ? { deviceId: state.device.id } : {})
      .then(function(data){
        shownKey = data.key;
        state.deviceKey.set = true;
        renderSettings();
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
        h += '<p class="muted small">' + data.scan.appCount + ' apps &middot; ' + (data.scan.full ? 'full scan' : 'change check') + ' &middot; at that time: ' + data.scan.dangerous + ' dangerous, ' + data.scan.check + ' check, ' + data.scan.ok + ' no known problem, ' + data.scan.pending + ' waiting for VirusTotal. Labels below are the latest known labels. Hidden apps are not shown.</p>';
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

  // ---------------------------------------------------------------- help chat

  function renderChat(){
    var h = '';
    if (!helpMsgs.length) {
      h = '<p class="muted small">Ask a question in simple English, for example: How do I connect a new phone? Why do scans stop? What do the labels mean?</p>';
    }
    for (var i = 0; i < helpMsgs.length; i++) {
      var m = helpMsgs[i];
      h += '<div class="msg ' + (m.who === 'me' ? 'me' : 'bot') + '">' + esc(m.text) + (m.src ? '<span class="src">' + esc(m.src) + '</span>' : '') + '</div>';
    }
    var c = $('chat');
    c.innerHTML = h;
    c.scrollTop = c.scrollHeight;
  }

  function askHelp(){
    var input = $('helpq');
    var q = (input.value || '').trim();
    if (!q || busy) return;
    input.value = '';
    helpMsgs.push({ who: 'me', text: q });
    renderChat();
    busy = true;
    fetch('/api/help', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-myguard': 'web' },
      body: JSON.stringify({ question: q })
    }).then(function(res){ return res.json().catch(function(){ return {}; }).then(function(d){ if (!res.ok) throw new Error(d.error || ('HTTP ' + res.status)); return d; }); })
      .then(function(data){
        var src = data.source === 'ai' ? 'From the AI model' : (data.aiConfigured ? 'From the built-in guide (the model did not answer)' : 'From the built-in guide. AI answers need the server key (GROQ_API_KEY or GEMINI_API_KEY).');
        helpMsgs.push({ who: 'bot', text: data.answer || 'No answer.', src: src });
      })
      .catch(function(e){ helpMsgs.push({ who: 'bot', text: 'Could not get an answer: ' + e.message, src: '' }); })
      .then(function(){ busy = false; renderChat(); });
  }

  // ---------------------------------------------------------------- events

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
    var tb = t.closest('[data-tab]');
    if (tb) { showTab(tb.getAttribute('data-tab')); return; }
    var tr = t.closest('[data-trust]');
    if (tr && state && state.device) {
      var pkg = tr.getAttribute('data-trust');
      var val = tr.getAttribute('data-val') === '1';
      tr.disabled = true;
      postJson('/api/trust', { deviceId: state.device.id, package: pkg, trusted: val })
        .then(function(){ return poll(); })
        .catch(function(e){ window.alert('Could not save: ' + e.message); });
      return;
    }
    var ut = t.closest('[data-untrust]');
    if (ut) {
      var upkg = ut.getAttribute('data-untrust');
      var newVal = ut.getAttribute('data-tval') !== '1';
      ut.disabled = true;
      postJson('/api/trust', { deviceId: Number(ut.getAttribute('data-dev')), package: upkg, trusted: newVal })
        .then(function(){ loadOverview(); refreshNow(); })
        .catch(function(e){ window.alert('Could not save: ' + e.message); });
      return;
    }
    var sc = t.closest('[data-scan]');
    if (sc) { openScan(sc.getAttribute('data-scan')); return; }
    var aok = t.closest('[data-alert-ok]');
    if (aok) { decideAlert(aok.getAttribute('data-alert-ok'), true); return; }
    var ano = t.closest('[data-alert-no]');
    if (ano) { if (window.confirm('Refuse this sign in? That session is signed out at once.')) decideAlert(ano.getAttribute('data-alert-no'), false); return; }
    if (t.id === 'newkey') { createKey(null); return; }
    if (t.id === 'copykey' && shownKey) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shownKey).then(function(){ t.textContent = 'Copied'; }, function(){ t.textContent = 'Select the key and copy it by hand'; });
      } else { t.textContent = 'Select the key and copy it by hand'; }
      return;
    }
    if (t.id === 'modal-close' || t.id === 'modal') { $('modal').className = 'modal hidden'; return; }
    if (t.id === 'pairbtn') {
      var name = ($('pairname').value || '').trim();
      var uid = $('pairuser').value;
      postJson('/api/admin/devices/pair', { name: name, userId: uid ? Number(uid) : null })
        .then(function(data){
          var mins = Math.max(1, Math.round((data.expiresAt - Date.now()) / 60000));
          pairOut = '<div class="note"><b>Pairing code</b><div class="paircode">' + esc(data.code) + '</div>Valid for ' + mins + ' minutes, one use only. In the MyGuard app on that phone: type the server address and this code, then tap "Connect".</div>';
          adminKeyMsg = '';
          loadOverview();
        })
        .catch(function(e){ window.alert('Could not make the code: ' + e.message); });
      return;
    }
    if (t.id === 'newubtn') {
      var u = ($('newuname').value || '').trim();
      var p = $('newupass').value || '';
      postJson('/api/admin/users', { email: u, password: p })
        .then(function(){ $('newuname').value = ''; $('newupass').value = ''; loadOverview(); })
        .catch(function(e){ window.alert('Could not create the user: ' + e.message); });
      return;
    }
    var ua = t.closest('[data-uact]');
    if (ua) {
      var act = ua.getAttribute('data-uact');
      var id = Number(ua.getAttribute('data-id'));
      if (act === 'pass') {
        var np = window.prompt('New password for ' + ua.getAttribute('data-name') + ' (at least 8 characters):');
        if (!np) return;
        postJson('/api/admin/users/password', { id: id, password: np })
          .then(function(){ window.alert('Password changed. Old logins of this user stopped working.'); loadOverview(); })
          .catch(function(e){ window.alert('Could not reset: ' + e.message); });
      } else if (act === 'disable') {
        var dis = ua.getAttribute('data-val') === '1';
        if (dis && !window.confirm('Disable this user? The user cannot sign in and their phones stop sending scans.')) return;
        postJson('/api/admin/users/disabled', { id: id, disabled: dis })
          .then(function(){ loadOverview(); refreshNow(); })
          .catch(function(e){ window.alert('Could not change: ' + e.message); });
      } else if (act === 'delete') {
        var phones = Number(ua.getAttribute('data-phones') || '0');
        var dmsg = phones > 0
          ? 'Delete this user account and its ' + phones + ' phone(s)? This cannot be undone. You can create the same email again after this.'
          : 'Delete this user account? This cannot be undone. You can create the same email again after this.';
        if (!window.confirm(dmsg)) return;
        postJson('/api/admin/users/delete', { id: id })
          .then(function(){ userNote = 'User deleted.'; loadOverview(); refreshNow(); })
          .catch(function(e){ window.alert('Could not delete: ' + e.message); });
      }
      return;
    }
    var da = t.closest('[data-act]');
    if (da) {
      var dact = da.getAttribute('data-act');
      var did = da.getAttribute('data-id');
      if (dact === 'newmain') {
        postJson('/api/device-key', {})
          .then(function(){ adminKeyMsg = ''; loadOverview(); refreshNow(); })
          .catch(function(e){ window.alert('Could not create: ' + e.message); });
      } else if (dact === 'main') {
        postJson('/api/admin/devices/main', { id: Number(did) }).then(function(){ loadOverview(); refreshNow(); }).catch(function(e){ window.alert(e.message); });
      } else if (dact === 'key') {
        if (!window.confirm('Make a new device key? The phone with the old key stops sending scans until you paste the new key.')) return;
        postJson('/api/admin/devices/key', { id: Number(did) })
          .then(function(data){
            adminKeyMsg = '<div class="note"><b>New device key</b> (shown one time only)<div class="key">' + esc(data.key) + '</div>Paste the server address and this key in the MyGuard app on that phone.</div>';
            pairOut = '';
            loadOverview();
            refreshNow();
          })
          .catch(function(e){ window.alert(e.message); });
      } else if (dact === 'rename') {
        var rn = window.prompt('New name for this device:', da.getAttribute('data-name') || '');
        if (!rn) return;
        postJson('/api/admin/devices/rename', { id: Number(did), name: rn }).then(function(){ loadOverview(); refreshNow(); }).catch(function(e){ window.alert(e.message); });
      } else if (dact === 'disconnect') {
        if (!window.confirm('Disconnect this device? Its key stops working at once. The scan history stays on the server.')) return;
        postJson('/api/admin/devices/disconnect', { id: Number(did) }).then(function(){ loadOverview(); refreshNow(); }).catch(function(e){ window.alert(e.message); });
      }
      return;
    }
    if (t.id === 'helpbtn') { askHelp(); return; }
  });

  var search = $('search');
  if (search) search.addEventListener('input', function(){ query = search.value || ''; renderApps(); });
  var hq = $('helpq');
  if (hq) hq.addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); askHelp(); } });

  document.addEventListener('visibilitychange', function(){ if (!document.hidden) { version = -1; poll(); } });

  renderChat();
  poll();
})();
`;

export function appPage(opts: { role: 'admin' | 'user'; signedInAs: string }): string {
  const admin = opts.role === 'admin';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>MyGuard</title>
<style>${CSS}</style>
</head>
<body data-role="${admin ? 'admin' : 'user'}">
<header>
  <h1>MyGuard</h1>
  <span id="live" class="muted small"><span class="dot"></span>Live</span>
  <form method="post" action="/logout"><button class="btn small" type="submit">Log out</button></form>
</header>
<main>
  <p class="muted small" id="who" style="margin:0 2px 4px">Signed in as ${escapeHtml(opts.signedInAs)}</p>
  <nav class="tabs" id="tabs">
    <button data-tab="dashboard" class="on">Dashboard</button>
    ${admin ? '<button data-tab="devices">Devices</button><button data-tab="users">Users</button><button data-tab="alerts">Alerts</button>' : ''}
    <button data-tab="help">Help</button>
    <button data-tab="settings">Settings</button>
  </nav>

  <section class="sec" id="sec-dashboard">
    <div id="devpicker" style="margin:8px 0 0"></div>
    <section class="card" id="summary" aria-live="polite"><p class="muted">Loading&hellip;</p></section>
    <section class="card" id="changes-card">
      <h2>What changed in the last scan</h2>
      <div id="changes"><p class="muted small">Loading&hellip;</p></div>
    </section>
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
  </section>

  <section class="sec" id="sec-devices" style="display:none">
    <section class="card" id="paircard">
      <h2>Connect a new device</h2>
      <p class="muted small">Make a short pairing code. Type it in the MyGuard app on the new phone. The code works one time and for 15 minutes. Pick an account so the phone belongs to that user, or "No account" for a PIN-only phone.</p>
      <input type="text" id="pairname" placeholder="Phone name, for example Joshua phone" autocomplete="off">
      <label class="muted small" for="pairuser">Account for this phone</label>
      <select id="pairuser"><option value="">No account (PIN lock only)</option></select>
      <button class="btn primary block" id="pairbtn">Make pairing code</button>
    </section>
    <section class="card" id="devices-card">
      <h2>All devices</h2>
      <div id="devlist"><p class="muted">Loading&hellip;</p></div>
    </section>
    <section class="card" id="trusted-card">
      <div id="trusted"><p class="muted">Loading&hellip;</p></div>
    </section>
  </section>

  <section class="sec" id="sec-users" style="display:none">
    <section class="card" id="newuser">
      <h2>Create a user</h2>
      <p class="muted small">There is no self sign up. Only the admin makes accounts. A user signs in on the website with this email and password. Each user sees only their own phone and history.</p>
      <input type="text" id="newuname" placeholder="Email, for example joshua@example.com" autocomplete="off" autocapitalize="none" spellcheck="false">
      <input type="password" id="newupass" placeholder="Password (at least 8 characters)" autocomplete="new-password">
      <button class="btn primary block" id="newubtn">Create user</button>
    </section>
    <section class="card" id="users-card">
      <h2>Users</h2>
      <div id="userlist"><p class="muted">Loading&hellip;</p></div>
    </section>
  </section>

  <section class="sec" id="sec-alerts" style="display:none">
    <section class="card" id="alertcard">
      <h2>Sign in alerts</h2>
      <p class="muted small">Every sign in to an admin email, and every wrong password try. Newest first. A new sign in waits until you tap Accept or Refuse. You can decide the three newest alerts here, from a session you trust. No email is sent.</p>
      <div id="alertlist"><p class="muted">Loading&hellip;</p></div>
    </section>
  </section>

  <section class="sec" id="sec-help" style="display:none">
    <section class="card" id="helpcard">
      <h2>Help chat</h2>
      <p class="muted small">Simple answers about setup and how to use MyGuard. The built-in guide always works. AI answers need the server key (GROQ_API_KEY or GEMINI_API_KEY).</p>
      <div class="chat" id="chat"></div>
      <input type="text" id="helpq" placeholder="Type your question" autocomplete="off">
      <button class="btn primary block" id="helpbtn">Ask</button>
    </section>
  </section>

  <section class="sec" id="sec-settings" style="display:none">
    <section class="card" id="setcard">
      <h2>Settings</h2>
      <div id="settings"><p class="muted">Loading&hellip;</p></div>
    </section>
  </section>

  <footer>
    <p>MyGuard shows only what Android lets the app see. Trusted apps still show in the list, but they never send a notification. Hidden apps are still checked.</p>
  </footer>
</main>

<div id="modal" class="modal hidden"><div class="modal-box"><button class="btn small" id="modal-close" type="button">Close</button><div id="modal-body"></div></div></div>
<script>${APP_JS}</script>
</body>
</html>`;
}

const LOGIN_ERRORS: Record<string, string> = {
  bad: 'Wrong email or password.',
  rate: 'Too many tries. Wait 15 minutes and try again.',
  disabled: 'This account is disabled. Ask the admin.',
  refused: 'This sign in was refused. Sign in again if it was you.',
};

const SETUP_ERRORS: Record<string, string> = {
  short: 'Use at least 12 characters.',
  mismatch: 'The two passwords are not the same.',
  exists: 'This email already has a password. Sign in.',
  bad: 'That email cannot set a password here.',
  rate: 'Too many tries. Wait 15 minutes and try again.',
};

// The public login page shows only email and password. Admin sign-in with the
// GitHub backup stays at /auth/github (opened directly by the owner, not linked here).
export function loginPage(opts: { error?: string | null }): string {
  const err = opts.error ? LOGIN_ERRORS[opts.error] ?? 'Login failed. Try again.' : '';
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
    <p class="muted">Private security checker for your phones.</p>
    ${err ? `<p class="note warn">${escapeHtml(err)}</p>` : ''}
    <form method="post" action="/auth/login" autocomplete="on">
      <input type="email" name="email" placeholder="Email" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      <input type="password" name="password" placeholder="Password" autocomplete="current-password" required>
      <button class="btn block" type="submit">Sign in</button>
    </form>
    <p class="muted small">No self sign up. User accounts are made by an admin in the admin panel.</p>
  </div>
</div>
</body>
</html>`;
}

/** First sign in of one of the two admin emails: choose a password (12+ characters). */
export function setupPage(opts: { email?: string; error?: string | null }): string {
  const err = opts.error ? SETUP_ERRORS[opts.error] ?? 'Could not set the password. Try again.' : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MyGuard: set your password</title>
<style>${CSS}</style>
</head>
<body>

<div class="login">
  <div class="card">
    <h1>Set your password</h1>
    <p class="muted">First sign in for this admin email. Choose a password with at least 12 characters.</p>
    ${err ? `<p class="note warn">${escapeHtml(err)}</p>` : ''}
    <form method="post" action="/auth/setup" autocomplete="on">
      <input type="email" name="email" placeholder="Admin email" value="${escapeHtml(opts.email ?? '')}" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      <input type="password" name="password" placeholder="New password (12+ characters)" autocomplete="new-password" minlength="12" required>
      <input type="password" name="repeat" placeholder="Repeat password" autocomplete="new-password" minlength="12" required>
      <button class="btn block" type="submit">Save password and sign in</button>
    </form>
    <p class="muted small">Only the two admin emails can use this page. After this, sign in with the email and password like everyone else.</p>
    <a class="btn block" href="/login">Back to sign in</a>
  </div>
</div>
</body>
</html>`;
}

/** A new admin sign in waits here until the admin taps Accept or Refuse. */
export function approvalPage(opts: {
  alert: { id: number; at: number; email: string; ip: string; country: string | null; agent: string };
}): string {
  const a = opts.alert;
  const when = new Date(a.at).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MyGuard: new sign in</title>
<style>${CSS}</style>
</head>
<body>
<div class="login">
  <div class="card">
    <h1>New sign in to your admin email</h1>
    <p class="muted">This sign in waits for your decision. If it was you, tap Accept. If not, tap Refuse: that signs this session out and records it.</p>
    <p class="small"><b>Account:</b> ${escapeHtml(a.email)}<br>
    <b>Time:</b> ${escapeHtml(when)}<br>
    <b>IP address:</b> ${escapeHtml(a.ip || 'unknown')}${a.country ? ' (' + escapeHtml(a.country) + ')' : ''}<br>
    <b>Device:</b> ${escapeHtml(a.agent || 'Unknown device')}</p>
    <form method="post" action="/auth/approve">
      <input type="hidden" name="id" value="${a.id}">
      <button class="btn primary block" type="submit" name="decision" value="accept">Accept</button>
      <button class="btn danger block" type="submit" name="decision" value="refuse">Refuse</button>
    </form>
    <p class="muted small">No email is sent for this. A phone alert goes to the main device. You can also accept or refuse from the Alerts tab in the admin panel.</p>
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
