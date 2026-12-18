/* تحدي الحقائق — منطق اللعبة
   كل حاجة على الجهاز: localStorage بس، مفيش حساب ومفيش سيرفر. */
(function () {
  'use strict';

  /* ============ إعلان المكافأة (مش متوصل لحد ما ييجي معرّف الوحدة) ============
     لما ييجي معرّف وحدة الإعلان من AdMob/AdSense، اكتبه هنا وبس، والزرار يظهر لوحده.
     بعد كده اربط الـ SDK جوه showRewardedAd وخلّيها ترجّع true لو المستخدم خلّص الإعلان. */
  var ADS = { rewardedUnit: '' };
  function adsEnabled() { return !!ADS.rewardedUnit; }
  function showRewardedAd() {
    if (!adsEnabled()) return Promise.resolve(false);
    /* مكان استدعاء الإعلان الحقيقي. لحد ما يتوصل، مفيش مكافأة. */
    return Promise.resolve(false);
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
  /* تحدي اليوم: بنختار من الفئات بالتناوب عشان النصيب يبقى موزّع،
     ومفيش فئة بتتكرر أكتر من مرتين في نفس اليوم. */
  function buildDaily(dateStr) {
    var rand = rng(hash('daily|' + dateStr));
    var byCat = {}, cats = [];
    QUESTIONS.forEach(function (q) {
      if (!byCat[q.cat]) { byCat[q.cat] = []; cats.push(q.cat); }
      byCat[q.cat].push(q);
    });
    cats = shuffled(cats, rand);
    var pools = {};
    cats.forEach(function (c) { pools[c] = shuffled(byCat[c], rand); });
    var out = [], i = 0;
    while (out.length < DAILY_N && i < 500) {
      var c = cats[i % cats.length];
      if (pools[c] && pools[c].length) out.push(pools[c].shift());
      i++;
    }
    return out.map(prepare);
  }
  function buildEndless() {
    var rand = rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    return shuffled(QUESTIONS, rand).map(prepare);
  }

  /* ============ الرئيسية ============ */
  function renderHome() {
    var today = todayStr();
    var doneToday = state.lastDaily === today;
    $('h-streak').textContent = state.streak;
    $('h-best').textContent = state.best;
    $('h-hints').textContent = state.hints;
    $('bank-line').textContent = QUESTIONS.length + ' سؤال';
    var chips = $('chips');
    if (chips && !chips.childNodes.length) {
      var counts = {};
      QUESTIONS.forEach(function (q) { counts[q.cat] = (counts[q.cat] || 0) + 1; });
      Object.keys(counts).forEach(function (cat) {
        var s = el('span', 'chip', cat);
        var b = el('b', null, ' ' + counts[cat]);
        s.appendChild(b);
        chips.appendChild(s);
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
    run = {
      mode: mode,
      list: mode === 'daily' ? buildDaily(todayStr()) : buildEndless(),
      i: 0, score: 0, lives: LIVES, wrong: [], answered: false, hintUsed: false
    };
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
    if (run.mode === 'daily') {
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
    $('p-life').textContent = run.mode === 'endless' ? '♥'.repeat(Math.max(0, run.lives)) : 'سلسلة ' + state.streak;

    $('q-cat').textContent = q.cat;
    $('q-text').textContent = q.q;
    $('reveal').classList.remove('on');
    $('btn-next').style.display = 'none';
    $('hintrow').style.display = 'flex';
    var hb = $('btn-hint');
    hb.style.display = '';
    hb.disabled = state.hints < 1;
    hb.innerHTML = '<span class="lbl">مساعدة · ' + state.hints + '</span><span class="sub">تشيل إجابتين</span>';
    $('btn-ad').hidden = !adsEnabled();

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
    if (run.i >= run.list.length - 1 || outOfLives) { finish(); return; }
    run.i++;
    renderQuestion();
  }

  function finish() {
    clearTimeout(advanceTimer);
    var mode = run.mode, score = run.score, total = run.i + 1;
    var wasDaily = mode === 'daily';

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

    $('r-mode').textContent = wasDaily ? 'تحدي النهاردة' : 'لعب حر';
    $('r-score').innerHTML = score + '<small> من ' + (wasDaily ? DAILY_N : total) + '</small>';
    var msg;
    if (wasDaily) {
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
    $('btn-again').textContent = wasDaily ? 'لعب حر' : 'العب تاني';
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
    $('btn-again').addEventListener('click', function () {
      start(state.lastDaily === todayStr() ? 'endless' : 'daily');
    });
    $('btn-share').addEventListener('click', share);
    $('btn-home').addEventListener('click', function () { renderHome(); show('scr-home'); });
    $('btn-about').addEventListener('click', function () { $('sheet').classList.add('on'); });
    $('btn-close-sheet').addEventListener('click', function () { $('sheet').classList.remove('on'); });
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) $('sheet').classList.remove('on'); });
    $('btn-ad').addEventListener('click', function () {
      showRewardedAd().then(function (ok) {
        if (ok) { state.hints++; save(); var hb2 = $('btn-hint'); hb2.disabled = false; hb2.innerHTML = '<span class="lbl">مساعدة · ' + state.hints + '</span><span class="sub">تشيل إجابتين</span>'; toast('خدت مساعدة.'); }
        else { toast('الإعلان مش متاح دلوقتي.'); }
      });
    });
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
