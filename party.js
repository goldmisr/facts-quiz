/* تحدي الحقائق — اللعب مع أصحابك (لايف)
   المضيف هو المرجع: هو اللي بيبعت السؤال والوقت والنقط، والباقي بيعرض بس.
   الشبكة WebRTC عن طريق PeerJS (سيرفر تعريفي عام مجاني، من غير حساب).
   اللعب الفردي مالوش علاقة بالملف ده: مفيش أي اتصال بالنت غير لما تفتح غرفة. */
(function () {
  'use strict';

  /* مفتاح التشغيل: اللعب اللايف مش متأكد منه على أجهزة حقيقية لسه،
     فمخفي لحد ما يتجرّب. للتجربة: ?party=1 */
  var PARTY_CONFIG = { enabled: false };
  var PARTY_DEV = /[?&]party=1\b/.test(location.search);

  var PREFIX = 'hqfq2-';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var QN = 7, SECS = 15, REVEAL_MS = 5000;
  var CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

  var $ = function (id) { return document.getElementById(id); };
  var QUESTIONS = window.QUESTIONS || [];
  var me = { id: null, name: '', host: false, code: '' };
  var peer = null, conns = {}, host = null, client = null, answeredIdx = -1, state = null;

  function pid() {
    var k = 'hq_pid';
    var v = sessionStorage.getItem(k);
    if (!v) { v = 'p' + Math.random().toString(36).slice(2, 9); sessionStorage.setItem(k, v); }
    return v;
  }

  function showScreen(id) {
    ['scr-home', 'scr-play', 'scr-result', 'scr-party', 'scr-lobby', 'scr-pq', 'scr-rank'].forEach(function (s) {
      var e = $(s); if (e) e.classList.toggle('on', s === id);
    });
  }

  function msg(t) { var e = $('p-msg'); if (e) e.textContent = t || ''; }

  function loadPeer(cb) {
    if (window.Peer) { cb(); return; }
    var s = document.createElement('script');
    s.src = CDN;
    s.onload = function () { cb(); };
    s.onerror = function () { msg('مش قادر أحمّل مكتبة الاتصال. اتأكد من النت وجرب تاني.'); };
    document.head.appendChild(s);
  }

  function myName() {
    var v = ($('p-name').value || '').trim();
    if (v) localStorage.setItem('hq_pname', v);
    return v || 'لاعب';
  }

  /* ================= المضيف ================= */
  function randomCode() {
    var s = '';
    for (var i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return s;
  }

  function startHost() {
    var name = myName();
    loadPeer(function () {
      var code = randomCode();
      host = { code: code, players: {}, order: [], i: 0, phase: 'lobby', qs: [], endsAt: 0, tick: null, revealT: null };
      host.players[pid()] = { id: pid(), name: name, score: 0, connected: true, answered: -1 };
      host.order.push(pid());
      peer = new Peer(PREFIX + code, { debug: 0 });
      peer.on('open', function () {
        me = { id: pid(), name: name, host: true, code: code };
        $('l-code').textContent = 'كود الغرفة: ' + code;
        $('l-title').textContent = 'انت المضيف';
        $('l-sub').textContent = 'قول الكود لأصحابك يدخلوا بيه. لما الكل يبقى موجود اضغط ابدأ.';
        $('btn-start').hidden = false;
        $('l-msg').textContent = 'محتاج نت عشان الغرفة.';
        showScreen('scr-lobby');
        renderLobby();
      });
      peer.on('error', function (e) {
        if (e && e.type === 'unavailable-id') { try { peer.destroy(); } catch (x) {} startHost(); return; }
        $('l-msg').textContent = 'حصلت مشكلة في الاتصال: ' + (e && e.type ? e.type : 'خطأ');
      });
      peer.on('connection', function (conn) {
        conns[conn.peer] = conn;
        conn.on('data', function (d) { onHostData(conn, d); });
        conn.on('close', function () {
          var id = conn.pid;
          if (id && host && host.players[id]) { host.players[id].connected = false; broadcast(); renderLobby(); }
        });
      });
    });
  }

  function onHostData(conn, d) {
    if (!d || !d.t) return;
    if (d.t === 'join') {
      var id = String(d.id || conn.peer).slice(0, 24);
      var name = String(d.name || 'لاعب').slice(0, 14);
      conn.pid = id;
      var taken = Object.keys(host.players).some(function (k) { return k !== id && host.players[k].name === name; });
      if (taken) name = name + ' ٢';
      if (!host.players[id]) { host.players[id] = { id: id, name: name, score: 0, connected: true, answered: -1 }; host.order.push(id); }
      else { host.players[id].connected = true; host.players[id].name = name; }
      broadcast(); renderLobby();
      return;
    }
    if (d.t === 'answer') {
      var p = host.players[conn.pid];
      if (!p || host.phase !== 'q' || p.answered >= 0) return;
      p.answered = d.i | 0;
      var q = host.qs[host.i];
      if (p.answered === q.a) {
        var left = Math.max(0, Math.ceil((host.endsAt - Date.now()) / 1000));
        p.score += 100 + Math.round(100 * (left / SECS));
      }
    }
  }

  function playersArr() {
    return host.order.map(function (id) {
      var p = host.players[id];
      return { id: p.id, name: p.name, score: p.score, connected: p.connected, answered: p.answered >= 0 };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  function broadcast(extra) {
    var st = {
      t: 'state', code: host.code, phase: host.phase, i: host.i, n: QN,
      players: playersArr(), left: Math.max(0, Math.ceil((host.endsAt - Date.now()) / 1000))
    };
    if (host.phase === 'q' || host.phase === 'reveal') {
      var q = host.qs[host.i];
      st.q = { cat: q.cat, text: q.q, opts: q.o };
      if (host.phase === 'reveal') st.reveal = { ans: q.a, why: q.exp, src: q.src };
    }
    if (extra) for (var k in extra) st[k] = extra[k];
    Object.keys(conns).forEach(function (k) { try { conns[k].send(st); } catch (e) {} });
    renderState(st);
  }

  function startGame() {
    if (!host) return;
    var pool = QUESTIONS.slice();
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    host.qs = pool.slice(0, QN);
    host.i = 0; host.phase = 'q';
    Object.keys(host.players).forEach(function (k) { host.players[k].score = 0; host.players[k].answered = -1; });
    nextQuestion();
  }

  function nextQuestion() {
    if (host.i >= host.qs.length) { finishGame(); return; }
    host.phase = 'q';
    host.endsAt = Date.now() + SECS * 1000;
    Object.keys(host.players).forEach(function (k) { host.players[k].answered = -1; });
    broadcast();
    clearInterval(host.tick);
    host.tick = setInterval(function () {
      var left = Math.max(0, Math.ceil((host.endsAt - Date.now()) / 1000));
      broadcast({ t: 'tick', left: left });
      if (left <= 0) { clearInterval(host.tick); host.tick = null; revealNow(); }
    }, 1000);
  }

  function revealNow() {
    host.phase = 'reveal';
    broadcast();
    clearTimeout(host.revealT);
    host.revealT = setTimeout(function () {
      host.i++;
      if (host.i >= host.qs.length) finishGame(); else nextQuestion();
    }, REVEAL_MS);
  }

  function finishGame() {
    host.phase = 'end';
    clearInterval(host.tick);
    broadcast();
  }

  /* ================= اللاعب ================= */
  function joinGame() {
    var code = ($('p-code').value || '').trim().toUpperCase();
    var name = myName();
    if (code.length < 4) { msg('اكتب الكود اللي المضيف قاله (٥ حروف).'); return; }
    loadPeer(function () {
      me = { id: pid(), name: name, host: false, code: code };
      peer = new Peer(null, { debug: 0 });
      peer.on('open', function () {
        var c = peer.connect(PREFIX + code, { reliable: true });
        client = c;
        c.on('open', function () { c.send({ t: 'join', id: me.id, name: me.name }); msg(''); showScreen('scr-lobby'); $('l-code').textContent = 'كود الغرفة: ' + code; $('l-title').textContent = 'مستني المضيف يبدأ'; });
        c.on('data', function (d) { if (d && d.t) renderState(d); });
        c.on('close', function () { msg('الاتصال بالمضيف اتقطع. لو لسه في غرفة، جرّب تدخل تاني بنفس الكود.'); $('l-msg').textContent = 'الاتصال قطع.'; });
      });
      peer.on('error', function (e) {
        var t = e && e.type ? e.type : 'error';
        if (t === 'peer-unavailable') msg('الكود ده مش موجود. اتأكد من الحروف تاني.');
        else msg('مشكلة اتصال: ' + t);
      });
    });
  }

  function answerParty(i) {
    if (answeredIdx >= 0 || !state || state.phase !== 'q') return;
    answeredIdx = i;
    var btns = $('pq-opts').children;
    for (var k = 0; k < btns.length; k++) btns[k].disabled = true;
    btns[i].classList.add('sel');
    $('pq-verdict').textContent = 'جاوبت. مستني الباقي…';
    $('pq-verdict').className = 'verdict';
    $('pq-reveal').classList.add('on');
    if (me.host) {
      var p = host.players[me.id];
      if (p && p.answered < 0 && host.phase === 'q') {
        p.answered = i;
        var q = host.qs[host.i];
        if (i === q.a) { var left = Math.max(0, Math.ceil((host.endsAt - Date.now()) / 1000)); p.score += 100 + Math.round(100 * (left / SECS)); }
      }
    } else if (client) {
      client.send({ t: 'answer', i: i });
    }
  }

  /* ================= العرض ================= */
  function renderLobby() {
    if (!host) return;
    var arr = playersArr();
    var box = $('l-players');
    box.innerHTML = '';
    arr.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'prow' + (p.connected ? '' : ' gone');
      row.innerHTML = '<span class="pname">' + esc(p.name) + (p.id === pid() ? ' (انت)' : '') + '</span><span class="pscore">' + (p.connected ? '' : 'خرج') + '</span>';
      box.appendChild(row);
    });
    $('l-msg').textContent = arr.length < 2 ? 'محتاج لاعب تاني على الأقل، أو ابدأ وانت لوحدك.' : '';
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function scoreList(el, players, showAnswered) {
    el.innerHTML = '';
    players.forEach(function (p, k) {
      var row = document.createElement('div');
      row.className = 'prow' + (p.connected ? '' : ' gone');
      row.innerHTML = '<span class="pname">' + (k + 1) + '. ' + esc(p.name) + '</span><span class="pscore">' + p.score +
        (showAnswered ? (p.answered ? ' · جاوب' : ' · لسه') : '') + (p.connected ? '' : ' · خرج') + '</span>';
      el.appendChild(row);
    });
  }

  function renderState(st) {
    state = st;
    if (st.phase === 'lobby') {
      if (!me.host) { $('l-players').innerHTML = ''; scoreList($('l-players'), st.players, false); showScreen('scr-lobby'); }
      return;
    }
    if (st.phase === 'q' || st.phase === 'reveal') {
      if (st.i !== renderState._i) {
        renderState._i = st.i;
        answeredIdx = -1;
        $('pq-reveal').classList.remove('on');
        $('pq-cat').textContent = st.q.cat;
        $('pq-text').textContent = st.q.text;
        var box = $('pq-opts');
        box.innerHTML = '';
        st.q.opts.forEach(function (t, idx) {
          var b = document.createElement('button');
          b.className = 'opt';
          b.innerHTML = '<span class="k">' + 'أبجد'[idx] + '</span><span class="t">' + esc(t) + '</span>';
          b.addEventListener('click', function () { answerParty(idx); });
          box.appendChild(b);
        });
        showScreen('scr-pq');
      }
      $('pq-count').textContent = (st.i + 1) + ' / ' + st.n;
      $('pq-timer').textContent = st.left + 'ث';
      if (st.phase === 'reveal') {
        var btns = $('pq-opts').children;
        for (var k = 0; k < btns.length; k++) { btns[k].disabled = true; btns[k].classList.remove('sel'); }
        btns[st.reveal.ans].classList.add('right');
        $('pq-verdict').textContent = 'الإجابة الصح: ' + st.q.opts[st.reveal.ans];
        $('pq-verdict').className = 'verdict ok';
        $('pq-why').textContent = st.reveal.why;
        $('pq-reveal').classList.add('on');
        scoreList($('pq-scores'), st.players, true);
      }
      return;
    }
    if (st.phase === 'end') {
      scoreList($('rank-list'), st.players, false);
      var win = st.players[0];
      $('rank-title').textContent = win ? ('الفايز: ' + win.name) : 'الترتيب';
      $('rank-msg').textContent = me.host ? '' : 'استنى المضيف لو عايز جولة تانية.';
      showScreen('scr-rank');
    }
  }

  /* ================= ربط الأزرار ================= */
  function init() {
    if (!$('scr-party')) return;
    var saved = localStorage.getItem('hq_pname');
    if (saved) $('p-name').value = saved;

    if (!PARTY_CONFIG.enabled && !PARTY_DEV) {
      var pb = $('btn-party');
      if (pb) pb.hidden = true;
      return;
    }
    $('btn-party').addEventListener('click', function () { showScreen('scr-party'); msg(''); });
    $('btn-party-back').addEventListener('click', function () { showScreen('scr-home'); });
    $('btn-host').addEventListener('click', startHost);
    $('btn-join').addEventListener('click', joinGame);
    $('p-code').addEventListener('input', function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    $('btn-start').addEventListener('click', startGame);
    $('btn-leave').addEventListener('click', function () {
      try { if (peer) peer.destroy(); } catch (e) {}
      peer = null; conns = {}; host = null; client = null;
      showScreen('scr-party');
    });
    $('btn-rank-home').addEventListener('click', function () {
      try { if (peer) peer.destroy(); } catch (e) {}
      peer = null; conns = {}; host = null; client = null;
      showScreen('scr-home');
      if (window.FQRefreshHome) FQRefreshHome();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
