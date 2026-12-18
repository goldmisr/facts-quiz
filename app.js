/* تحدي الحقائق — منطق اللعبة
   كل حاجة على الجهاز: localStorage بس، مفيش حساب ومفيش سيرفر. */
(function () {
  'use strict';

  /* ============ الإعلان المكافأة (rewarded) ============
     مفتاح واحد بس: AD_CONFIG.enabled. وهو مقفول لحد ما ييجي معرّف الوحدة.
     الويب: Google Ad Manager rewarded (لازم وحدة وتحطّها في webUnitId).
     الأندرويد: AdMob rewarded عن طريق جسر JS اسمه FactsQuizAds.showRewarded.
     ملاحظة: AdSense لوحده مابيديش callback لكل مشاهدة (الـ Offerwall بتاعه بيفتح محتوى،
     مش بيدي مكافأة جوّه اللعبة)، علشان كده الويب محتاج Ad Manager.
     للاختبار بس: ?devad=1 بيشغّل بديل بيgrant المكافأة على طول وبيكتب «وضع تجريبي». */
  var AD_CONFIG = {
    enabled: false,        // ← المفتاح
    provider: 'auto',      // auto | gam | admob
    webUnitId: '',         // Ad Manager rewarded unit
    androidUnitId: ''      // AdMob rewarded unit
  };
  var AD_SESSION_MAX = 3;  // أقصى عدد إعلانات في الجلسة
  var adViews = 0;
  var adDev = /[?&]devad=1\b/.test(location.search);

  function adAvailable() { return AD_CONFIG.enabled || adDev; }

  function requestReward(kind) {
    if (!adAvailable()) return Promise.resolve('unavailable');
    if (adViews >= AD_SESSION_MAX) return Promise.resolve('capped');
    return new Promise(function (resolve) {
      var done = false;
      function finish(r) {
        if (done) return;
        done = true;
        if (r === 'granted') adViews++;
        resolve(r);
      }
      /* ١) تطبيق الأندرويد (AdMob) */
      if (window.FactsQuizAds && typeof window.FactsQuizAds.showRewarded === 'function') {
        try { window.FactsQuizAds.showRewarded(kind, finish); } catch (e) { finish('error'); }
        return;
      }
      /* ٢) الويب (Ad Manager rewarded) */
      if (AD_CONFIG.provider !== 'admob' && window.googletag && AD_CONFIG.webUnitId) {
        try { showGamRewarded(finish); } catch (e) { finish('error'); }
        return;
      }
      /* ٣) بديل التطوير فقط */
      if (adDev) { setTimeout(function () { finish('granted'); }, 400); return; }
      finish('unavailable');
    });
  }

  /* Ad Manager rewarded: الاستدعاء الحقيقي لما تتحط الوحدة.
     لازم googletag يبقى محمّل في الصفحة، والوحدة تكون rewarded. */
  function showGamRewarded(finish) {
    googletag.cmd.push(function () {
      var slot = googletag.defineOutOfPageSlot(AD_CONFIG.webUnitId, googletag.enums.OutOfPageFormat.REWARDED);
      if (!slot) { finish('nofill'); return; }
      slot.addService(googletag.pubads());
      var granted = false;
      googletag.pubads().addEventListener('rewardedSlotGranted', function () { granted = true; });
      googletag.pubads().addEventListener('rewardedSlotClosed', function () { finish(granted ? 'granted' : 'skipped'); });
      googletag.pubads().addEventListener('rewardedSlotReady', function (e) { e.makeRewardedVisible(); });
      googletag.enableServices();
      googletag.display(slot);
    });
  }

  function grantReward(kind) {
    if (kind === 'hint') {
      state.hints += 1; save();
      var hb = $('btn-hint');
      if (hb) { hb.disabled = false; hb.innerHTML = '<span class="lbl">مساعدة · ' + state.hints + '</span><span class="sub">تشيل إجابتين</span>'; }
      toast('خدت مساعدة. عندك ' + state.hints + '.');
    } else if (kind === 'life' && run && run.mode === 'endless') {
      run.lives = Math.min(3, run.lives + 1);
      $('p-life').textContent = '♥'.repeat(run.lives);
      toast('خدت قلب زيادة.');
    }
    renderAdButtons();
  }

  function askAd(kind) {
    requestReward(kind).then(function (r) {
      if (r === 'granted') { grantReward(kind); return; }
      if (r === 'skipped') { toast('الإعلان ماتكمّلش، فمفيش مكافأة.'); return; }
      if (r === 'nofill') { toast('مفيش إعلان متاح دلوقتي. جرّب بعد شوية.'); return; }
      if (r === 'capped') { toast('وصلت حد الإعلانات في الجلسة (' + AD_SESSION_MAX + ').'); return; }
      if (r === 'unavailable') { toast('الإعلانات لسه مش متاحة.'); return; }
      toast('حصلت مشكلة في الإعلان. جرّب تاني.');
    });
    renderAdButtons();
  }

  function renderAdButtons() {
    var row = $('adrow');
    if (!row) return;
    var show = adAvailable() && !(run && run.answered);
    row.hidden = !show;
    if (!show) return;
    $('btn-ad-hint').hidden = false;
    $('btn-ad-life').hidden = !(run && run.mode === 'endless');
    var left = Math.max(0, AD_SESSION_MAX - adViews);
    $('ad-note').textContent = adDev ? 'وضع تجريبي — مفيش إعلان حقيقي' : ('باقي ' + left + ' إعلان في الجلسة');
  }

  /* ============ أدوات ============ */
  var $ = function (id) { return document.getElementById(id); };
  var QUESTIONS = window.QUESTIONS || [];
  var KEY = 'hq_state_v1';
  var DAILY_N = 7;
  var LIVES = 3;

  function todayStr(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }
  function dayBefore(s) {
    var p = s.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    d.setDate(d.getDate() - 1);
    return todayStr(d);
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* ============ تحدي صاحبك (لينك من غير سيرفر) ============
     الشكل: #c=<base64url> لفكرة "1|فهارس الأسئلة|نتيجة صاحبك" */
  function b64e(s) {
    return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64d(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return decodeURIComponent(escape(atob(s)));
  }
  function encodeChallenge(list, score) {
    var idx = list.map(function (q) {
      for (var i = 0; i < QUESTIONS.length; i++) if (QUESTIONS[i].id === q.id) return i;
      return -1;
    }).filter(function (i) { return i >= 0; });
    return b64e('1|' + idx.join('.') + '|' + score);
  }
  function parseChallenge() {
    var m = location.hash.match(/[#&]c=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    try {
      var raw = b64d(m[1]).split('|');
      if (raw[0] !== '1') return null;
      var idx = raw[1].split('.').map(Number);
      if (!idx.length || idx.length > 30) return null;
      for (var i = 0; i < idx.length; i++) if (!(idx[i] >= 0 && idx[i] < QUESTIONS.length)) return null;
      var score = parseInt(raw[2], 10);
      if (!(score >= 0 && score <= idx.length)) return null;
      return { idx: idx, score: score, n: idx.length };
    } catch (e) { return null; }
  }
  var incoming = parseChallenge();

  function challengeLink(list, score) {
    return location.origin + location.pathname + '#c=' + encodeChallenge(list, score);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ============ الحفظ ============ */
  var state = { streak: 0, lastDaily: '', dailyScore: null, best: 0, hints: 1, plays: 0 };
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); for (var k in state) if (k in o) state[k] = o[k]; }
    } catch (e) {}
    if (state.lastDaily && state.lastDaily !== todayStr() && state.lastDaily !== dayBefore(todayStr())) {
      state.streak = 0; /* السلسلة اتقطعت */
    }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  /* ============ صوت خفيف ============ */
  var actx = null;
  function beep(ok) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = actx || new AC();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.value = ok ? 660 : 190;
      g.gain.value = 0.05;
      o.connect(g); g.connect(actx.destination);
      var t = actx.currentTime;
      if (ok) { o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(880, t + 0.08); }
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.start(t); o.stop(t + 0.24);
    } catch (e) {}
  }

  /* ============ حالة الشاشة ============ */
  var run = null;      /* {mode, list, i, score, lives, wrong:[], answered} */
  var locked = false;
  var advanceTimer = null;

  function show(id) {
    ['scr-home', 'scr-play', 'scr-result'].forEach(function (s) { $(s).classList.toggle('on', s === id); });
    window.scrollTo(0, 0);
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ============ بناء الأسئلة ============ */
  /* ترتيب الإجابات ثابت لكل سؤال (بنفس البذرة) عشان تحدي اليوم يبقى واحد للكل */
  function prepare(q) {
    var rand = rng(hash(q.id + '|opts'));
    var idx = shuffled([0, 1, 2, 3], rand);
    var opts = idx.map(function (i) { return q.o[i]; });
    var answer = idx.indexOf(q.a);
    return { id: q.id, cat: q.cat, q: q.q, o: opts, a: answer, exp: q.exp, src: q.src, url: q.url };
  }
  /* تحدي اليوم: ٧ أقسام مختلفة كل يوم، ودورة أسبوعية بتلف على كل الأقسام.
     - الأقسام بتتخلط مرة واحدة في الأسبوع (بذرة ثابتة للأسبوع).
     - كل يوم بياخد ٧ أقسام ورا بعض في الترتيب ده، فمفيش قسم بيتكرر في نفس اليوم،
       وعلى مدى الأسبوع كل الأقسام بتظهر (٤٩ اختيار على ١٦ قسم). */
  function isoWeekKey(d) {
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var wk = Math.ceil(((t - y0) / 86400000 + 1) / 7);
    return t.getUTCFullYear() + '-W' + wk;
  }
  function buildDaily(dateStr) {
    var byCat = {}, cats = [];
    QUESTIONS.forEach(function (q) {
      if (!byCat[q.cat]) { byCat[q.cat] = []; cats.push(q.cat); }
      byCat[q.cat].push(q);
    });
    var parts = dateStr.split('-');
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var order = shuffled(cats, rng(hash('week|' + isoWeekKey(d))));
    var n = order.length;
    var dow = d.getDay(); /* 0 = الأحد */
    var picked = [], seen = {};
    for (var k = 0; k < n && picked.length < DAILY_N; k++) {
      var c = order[(dow * DAILY_N + k) % n];
      if (!seen[c]) { seen[c] = 1; picked.push(c); }
    }
    var rand = rng(hash('daily|' + dateStr));
    var out = picked.map(function (c) { return shuffled(byCat[c], rand)[0]; });
    if (out.length < DAILY_N) {
      var used = {};
      out.forEach(function (q) { used[q.id] = 1; });
      shuffled(QUESTIONS, rand).forEach(function (q) {
        if (out.length < DAILY_N && !used[q.id]) { used[q.id] = 1; out.push(q); }
      });
    }
    return out.map(prepare);
  }

  function buildEndless() {
    var rand = rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    return shuffled(QUESTIONS, rand).map(prepare);
  }

  /* ============ الرئيسية ============ */

  /* ============ المجموعات ============ */
  var GROUPS = [
    { n: 'عالم الحيوان', c: ['حيوانات', 'حشرات', 'الديناصورات'] },
    { n: 'البحار والطيور', c: ['بحار وطيور'] },
    { n: 'جسم الإنسان', c: ['جسم الإنسان'] },
    { n: 'الفضاء والكون', c: ['فضاء'] },
    { n: 'الطبيعة والأكل', c: ['عجائب الأرض', 'نباتات', 'فواكه وأكل'] },
    { n: 'العلوم والاختراعات', c: ['علوم واختراعات', 'سيارات وطيران', 'أرقام وحساب'] },
    { n: 'مصر والحضارة', c: ['مصر والعالم', 'الحضارة المصرية القديمة'] },
    { n: 'التاريخ والعالم', c: ['تاريخ', 'أعلام ودول'] },
    { n: 'الدين واللغة', c: ['معلومات إسلامية', 'لغة عربية'] },
    { n: 'الرياضة والفنون', c: ['رياضة', 'أفلام ومسلسلات'] }
  ];

  function catCounts() {
    var counts = {};
    QUESTIONS.forEach(function (q) { counts[q.cat] = (counts[q.cat] || 0) + 1; });
    return counts;
  }

  function openGroup(g) {
    var counts = catCounts();
    var list = $('cats-list');
    list.innerHTML = '';
    g.c.forEach(function (cat) {
      var n = counts[cat] || 0;
      var row = el('button', 'catrow');
      row.appendChild(el('span', 'lbl', cat));
      row.appendChild(el('span', 'sub', n + ' سؤال'));
      row.disabled = n === 0;
      row.addEventListener('click', function () {
        $('sheet-cats').classList.remove('on');
        startSection(cat);
      });
      list.appendChild(row);
    });
    $('cats-title').textContent = g.n;
    $('sheet-cats').classList.add('on');
  }

  function startSection(cat) {
    var pool = QUESTIONS.filter(function (q) { return q.cat === cat; });
    if (!pool.length) return;
    clearTimeout(advanceTimer);
    run = {
      mode: 'endless', section: cat,
      list: shuffled(pool, rng(hash('sec|' + cat + '|' + Date.now()))).map(prepare),
      i: 0, score: 0, lives: LIVES, wrong: [], answered: false, hintUsed: false, opp: null
    };
    hideContinue();
    if (window.FQBanner) FQBanner.hide();
    show('scr-play');
    renderQuestion();
  }

  function renderHome() {
    var today = todayStr();
    if (incoming) {
      $('invite').hidden = false;
      $('invite-text').textContent = 'صاحبك بعتلك تحدي: ' + incoming.n + ' أسئلة، نتيجته ' + incoming.score + ' من ' + incoming.n + '. نفس الأسئلة ونفس الترتيب.';
    }
    var doneToday = state.lastDaily === today;
    $('h-streak').textContent = state.streak;
    $('h-best').textContent = state.best;
    $('h-hints').textContent = state.hints;
    $('bank-line').textContent = QUESTIONS.length + ' سؤال';
    var chips = $('chips');
    if (chips && !chips.childNodes.length) {
      var counts = catCounts();
      GROUPS.forEach(function (g) {
        var total = 0;
        g.c.forEach(function (c) { total += counts[c] || 0; });
        if (!total) return;
        var tile = el('button', 'gtile');
        tile.appendChild(el('span', 'gname', g.n));
        tile.appendChild(el('span', 'gnum', total + ' سؤال'));
        tile.addEventListener('click', function () { openGroup(g); });
        chips.appendChild(tile);
      });
    }
    var b = $('btn-daily');
    b.disabled = doneToday;
    if (doneToday) {
      b.innerHTML = '<span class="lbl">خلصت تحدي النهاردة</span>';
      b.appendChild(el('span', 'sub', state.dailyScore != null ? 'نتيجتك ' + state.dailyScore + ' من ' + DAILY_N + ' — تعالى بكرة' : 'تعالى بكرة'));
    } else {
      b.innerHTML = '<span class="lbl">تحدي النهاردة</span>';
      b.appendChild(el('span', 'sub', DAILY_N + ' أسئلة · محاولة واحدة'));
    }
  }

  /* ============ اللعب ============ */
  function start(mode) {
    clearTimeout(advanceTimer);
    var list;
    if (mode === 'daily') list = buildDaily(todayStr());
    else if (mode === 'challenge') list = incoming.idx.map(function (i) { return prepare(QUESTIONS[i]); });
    else list = buildEndless();
    run = {
      mode: mode, list: list,
      i: 0, score: 0, lives: LIVES, wrong: [], answered: false, hintUsed: false,
      opp: (mode === 'challenge' && incoming) ? incoming.score : null
    };
    hideContinue();
    if (window.FQBanner) FQBanner.hide();
    show('scr-play');
    renderQuestion();
  }

  function renderQuestion() {
    var q = run.list[run.i];
    locked = false;
    run.answered = false;
    run.hintUsed = false;

    /* الدوائر */
    var dots = $('dots');
    dots.innerHTML = '';
    if (run.mode === 'daily' || run.mode === 'challenge') {
      for (var i = 0; i < run.list.length; i++) {
        var d = document.createElement('i');
        if (i < run.i) d.className = run.list[i]._ok ? 'ok' : 'no';
        else if (i === run.i) d.className = 'now';
        dots.appendChild(d);
      }
      dots.style.display = '';
    } else {
      dots.style.display = 'none';
    }

    $('p-count').innerHTML = '<b>' + (run.i + 1) + '</b> / ' + run.list.length;
    $('p-life').textContent = run.mode === 'endless' ? '♥'.repeat(Math.max(0, run.lives))
      : (run.mode === 'challenge' ? 'تحدي صاحبك' : 'سلسلة ' + state.streak);

    $('q-cat').textContent = q.cat;
    $('q-text').textContent = q.q;
    $('reveal').classList.remove('on');
    $('btn-next').style.display = 'none';
    $('hintrow').style.display = 'flex';
    var hb = $('btn-hint');
    hb.style.display = '';
    hb.disabled = state.hints < 1;
    hb.innerHTML = '<span class="lbl">مساعدة · ' + state.hints + '</span><span class="sub">تشيل إجابتين</span>';

    renderAdButtons();

    var box = $('opts');
    box.innerHTML = '';
    q.o.forEach(function (text, idx) {
      var b = el('button', 'opt');
      b.type = 'button';
      b.appendChild(el('span', 'k', ['أ', 'ب', 'ج', 'د'][idx]));
      b.appendChild(el('span', 't', text));
      b.addEventListener('click', function () { answer(idx); });
      box.appendChild(b);
    });
  }

  function answer(idx) {
    if (locked || run.answered) return;
    run.answered = true;
    locked = true;
    var q = run.list[run.i];
    var correct = idx === q.a;
    var btns = $('opts').children;

    for (var i = 0; i < btns.length; i++) {
      btns[i].disabled = true;
      if (i === q.a) btns[i].classList.add('right');
      if (i === idx && !correct) btns[i].classList.add('wrong');
    }

    if (correct) {
      run.score++;
      q._ok = true;
      beep(true);
    } else {
      q._ok = false;
      run.wrong.push(q);
      if (run.mode === 'endless') { run.lives--; $('p-life').textContent = '♥'.repeat(Math.max(0, run.lives)); }
      beep(false);
    }

    var v = $('verdict');
    v.className = 'verdict ' + (correct ? 'ok' : 'no');
    v.textContent = correct ? 'إجابة صح' : 'الغلط — الإجابة الصح: ' + q.o[q.a];
    $('why').textContent = q.exp;
    var link = $('q-src');
    link.href = q.url;
    link.textContent = 'المصدر: ويكيبيديا — ' + q.src;
    $('reveal').classList.add('on');
    $('hintrow').style.display = 'none';
    renderAdButtons();
    $('btn-next').style.display = '';

    var last = run.i === run.list.length - 1;
    var outOfLives = run.mode === 'endless' && run.lives <= 0;
    $('btn-next').textContent = (last || outOfLives) ? 'النتيجة' : 'التالي';

    /* عدّاد تقدّم تلقائي */
    var wait = correct ? 2600 : 3800;
    var bar = $('timer-bar');
    bar.style.transition = 'none';
    bar.style.width = '100%';
    void bar.offsetWidth;
    bar.style.transition = 'width ' + wait + 'ms linear';
    bar.style.width = '0%';
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(function () { next(); }, wait + 150);
  }

  function next() {
    clearTimeout(advanceTimer);
    if (!run) return;
    var outOfLives = run.mode === 'endless' && run.lives <= 0;
    /* قلب زيادة مقابل إعلان — مرة واحدة في الجولة، وبس لو فيه إعلان متاح */
    if (outOfLives && !run.continued && adAvailable()) { showContinue(); return; }
    if (run.i >= run.list.length - 1 || outOfLives) { finish(); return; }
    run.i++;
    renderQuestion();
  }

  function showContinue() {
    var box = $('cont');
    if (!box) { finish(); return; }
    $('btn-cont-ad').hidden = false;
    $('btn-cont-ad').innerHTML = '<span class="lbl">شوف إعلان وكمّل</span><span class="sub">حياة زيادة وتكمل من نفس المكان</span>';
    box.hidden = false;
    $('btn-next').style.display = 'none';
    $('hintrow').style.display = 'none';
    $('adrow').hidden = true;
  }

  function hideContinue() {
    var box = $('cont');
    if (box) box.hidden = true;
  }

  function continueWithAd() {
    var btn = $('btn-cont-ad');
    btn.disabled = true;
    requestReward('continue').then(function (r) {
      btn.disabled = false;
      if (r === 'granted') {
        run.continued = true;
        run.lives = 1;
        $('p-life').textContent = '♥';
        hideContinue();
        toast('خدت حياة زيادة. كمّل.');
        run.i++;
        renderQuestion();
        return;
      }
      if (r === 'skipped') { toast('الإعلان ماتكمّلش، فمفيش حياة.'); return; }
      if (r === 'nofill') { toast('مفيش إعلان متاح دلوقتي.'); return; }
      if (r === 'capped') { toast('وصلت حد الإعلانات في الجلسة (' + AD_SESSION_MAX + ').'); return; }
      if (r === 'unavailable') { toast('الإعلانات لسه مش متاحة.'); return; }
      toast('حصلت مشكلة في الإعلان. جرّب تاني.');
    });
  }

  function finish() {
    clearTimeout(advanceTimer);
    hideContinue();
    if (window.FQBanner) FQBanner.show('result');
    var mode = run.mode, score = run.score, total = run.i + 1;
    var wasDaily = mode === 'daily';

    var wasChallenge = mode === 'challenge';
    if (wasDaily) {
      var today = todayStr();
      if (state.lastDaily !== today) {
        state.streak = (state.lastDaily === dayBefore(today)) ? state.streak + 1 : 1;
        state.lastDaily = today;
        state.dailyScore = score;
        state.hints += 1;          /* مساعدة مجانية كل يوم */
      }
      if (score > state.best) state.best = score;
    } else {
      if (score > state.best) state.best = score;
    }
    state.plays = (state.plays || 0) + 1;
    save();

    $('r-mode').textContent = wasDaily ? 'تحدي النهاردة' : (wasChallenge ? 'تحدي صاحبك' : 'لعب حر');
    $('r-score').innerHTML = score + '<small> من ' + (wasDaily ? DAILY_N : total) + '</small>';
    var msg;
    if (wasChallenge) {
      var opp = run.opp || 0;
      msg = score > opp ? 'كسبت! انت ' + score + ' وصاحبك ' + opp + '.'
        : score < opp ? 'صاحبك كسب: هو ' + opp + ' وانت ' + score + '.'
        : 'تعادل: الاتنين ' + score + '.';
    } else if (wasDaily) {
      msg = score === DAILY_N ? 'كلهم صح! 🔥 سلسلتك بقت ' + state.streak + ' يوم.'
        : 'سلسلتك بقت ' + state.streak + ' يوم. كسبت مساعدة جديدة.' + (state.streak > 1 ? ' كمّلها بكرة.' : '');
    } else {
      msg = total < DAILY_N ? 'خلصت محاولاتك بعد ' + total + ' سؤال.' : 'خلصت ' + total + ' سؤال.';
    }
    $('r-sub').textContent = msg;

    var rev = $('r-review');
    rev.innerHTML = '';
    if (run.wrong.length) {
      var h = el('div', 'rev');
      h.style.background = 'transparent';
      h.style.border = '0';
      h.style.padding = '0';
      h.innerHTML = '<div class="qq" style="margin-bottom:2px">الأسئلة اللي غلطت فيها — دي الإجابة الصح:</div>';
      rev.appendChild(h);
      run.wrong.forEach(function (q) {
        var c = el('div', 'rev');
        c.appendChild(el('div', 'qq', q.q));
        var a = el('div', 'aa');
        a.innerHTML = '<b>' + q.o[q.a] + '</b>';
        c.appendChild(a);
        var l = el('a', 'src', 'المصدر: ' + q.src);
        l.href = q.url; l.target = '_blank'; l.rel = 'noopener noreferrer';
        l.style.marginTop = '8px';
        c.appendChild(l);
        rev.appendChild(c);
      });
    }
    $('btn-again').textContent = wasDaily ? 'لعب حر' : (wasChallenge ? 'تحدي تاني' : 'العب تاني');
    var cb = $('btn-challenge');
    if (cb) { cb.hidden = false; cb.onclick = function () { shareLink(challengeLink(run.list, run.score)); }; }
    show('scr-result');
  }

  /* ============ المساعدة ============ */
  function useHint() {
    if (!run || run.answered || run.hintUsed) return;
    if (state.hints < 1) { toast('مفيش مساعدات. اكسب واحدة بتحدي اليوم.'); return; }
    state.hints--; save();
    run.hintUsed = true;
    var q = run.list[run.i];
    var btns = $('opts').children, removed = 0;
    var order = shuffled([0, 1, 2, 3], rng(hash(q.id + '|hint' + run.i)));
    for (var i = 0; i < order.length && removed < 2; i++) {
      var k = order[i];
      if (k !== q.a) { btns[k].classList.add('gone'); btns[k].disabled = true; removed++; }
    }
    $('btn-hint').innerHTML = '<span class="lbl">استخدمت المساعدة</span>';
    $('btn-hint').disabled = true;
    toast(state.hints > 0 ? 'اتشالت إجابتين. باقي عندك ' + state.hints + ' مساعدة.' : 'اتشالت إجابتين. مفيش مساعدات باقية — اكسب غيرها بتحدي اليوم.');
  }

  function shareLink(link) {
    var txt = 'تحدي الحقائق — ' + DAILY_N + ' أسئلة. جرب تغلبني:';
    if (navigator.share) { navigator.share({ text: txt, url: link }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt + ' ' + link).then(function () { toast('اللينك اتنسخ. ابعته لصاحبك.'); },
        function () { toast(link); });
    } else { toast(link); }
  }

  /* ============ المشاركة ============ */
  function share() {
    var wasDaily = $('r-mode').textContent === 'تحدي النهاردة';
    var score = run.score;
    var txt = wasDaily
      ? 'تحدي الحقائق — ' + score + '/' + DAILY_N + ' 🔥 سلسلة ' + state.streak + ' يوم'
      : 'لعب حر في تحدي الحقائق — ' + score + ' إجابة صح';
    var url = location.href.split('#')[0];
    if (navigator.share) { navigator.share({ text: txt, url: url }).catch(function () {}); return; }
    var full = txt + '\n' + url;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(full).then(function () { toast('اتنسخت. ابعتها لأصحابك.'); },
        function () { toast(full); });
    } else { toast(full); }
  }

  /* ============ ربط الأزرار ============ */
  function bind() {
    $('btn-daily').addEventListener('click', function () { start('daily'); });
    $('btn-accept').addEventListener('click', function () { start('challenge'); });
    $('btn-endless').addEventListener('click', function () { start('endless'); });
    $('btn-next').addEventListener('click', next);
    $('btn-hint').addEventListener('click', useHint);
    $('btn-quit').addEventListener('click', function () {
      clearTimeout(advanceTimer);
      if (run && !run.answered && run.i > 0) { /* خروج من غير ما يتحسب */ }
      run = null;
      renderHome();
      show('scr-home');
    });
    $('btn-again').addEventListener('click', function () { if (window.FQBanner) FQBanner.hide();
      start(state.lastDaily === todayStr() ? 'endless' : 'daily');
    });
    $('btn-share').addEventListener('click', share);
    $('btn-home').addEventListener('click', function () { if (window.FQBanner) FQBanner.hide(); renderHome(); show('scr-home'); });
    $('btn-about').addEventListener('click', function () { $('sheet').classList.add('on'); });
    $('btn-close-sheet').addEventListener('click', function () { $('sheet').classList.remove('on'); });
    $('btn-close-cats').addEventListener('click', function () { $('sheet-cats').classList.remove('on'); });
    $('sheet-cats').addEventListener('click', function (e) { if (e.target === $('sheet-cats')) $('sheet-cats').classList.remove('on'); });
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) $('sheet').classList.remove('on'); });
    $('btn-ad-hint').addEventListener('click', function () { askAd('hint'); });
    $('btn-ad-life').addEventListener('click', function () { askAd('life'); });
    $('btn-cont-ad').addEventListener('click', continueWithAd);
    $('btn-cont-end').addEventListener('click', function () { hideContinue(); finish(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && run && run.answered) next();
    });
  }

  /* ============ تشغيل ============ */
  load();
  bind();
  renderHome();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
