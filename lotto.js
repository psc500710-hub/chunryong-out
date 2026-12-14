/* 🎱 로또 번호 만들기 (2026-12-15 사용자: "로또번호 자동생성 5개가 한세트니깐 만들어서 배다른민족에 넣어줘"
   · "그동안 가장 많이 나온순서대로, 랜덤, 이것도 추가해줘 더 있으면 추가해주고" · "가장많이 나온 순서대로 숫자를 보여줘")
   한 세트 = 5게임(A~E) · 1~45 중 6개 · 폰의 안전한 난수(crypto)
   방식: 🎲 랜덤 · 🏆 많이 나온 순서대로(1~30위를 6개씩) · 🔥 많이 나온 번호 위주 · ❄ 적게 나온 번호 위주 · 📈 최근 20회 많이 나온 · ⏳ 오래 안 나온 · ⚖ 균형 맞춤
   역대 당첨번호: lotto_data.js (앱에 담음) → 인터넷이 되면 일주일에 한 번 새 회차를 받아 이 폰에 저장 (smok95.github.io/lotto · 동행복권 공개 결과)
   만든 세트는 이 폰에만 저장 (최근 30세트) · 재미로 쓰는 것 — 당첨을 보장하지 않아요 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('tab-lotto')) return;
  var KEY = 'exclDanji.lotto.v1', DKEY = 'exclDanji.lotto.draws', hist, draws = window.LOTTO_DRAWS || [];
  try { hist = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { hist = []; }
  try { var sv = JSON.parse(localStorage.getItem(DKEY)); if (sv && sv.d && sv.d.length > draws.length) draws = sv.d; } catch (e) {}
  var fixed = [], banned = [], mode = 'fix', how = 'rand', cur = null, rankWin = 0, rankKind = 'main';
  var HOW = {
    rand: ['🎲 랜덤', '1~45 중 아무 번호나 똑같은 확률로'],
    top: ['🏆 많이 나온 순서대로', '역대 가장 많이 나온 번호 1~6위가 A, 7~12위가 B … 25~30위가 E (늘 같은 번호)'],
    hot: ['🔥 많이 나온 번호 위주', '역대 많이 나온 번호일수록 더 잘 뽑혀요'],
    cold: ['❄ 적게 나온 번호 위주', '역대 적게 나온 번호일수록 더 잘 뽑혀요'],
    recent: ['📈 최근 20회 많이 나온', '최근 20회에 자주 나온 번호일수록 더 잘 뽑혀요'],
    due: ['⏳ 오래 안 나온', '마지막으로 나온 지 오래된 번호일수록 더 잘 뽑혀요'],
    bal: ['⚖ 균형 맞춤', '랜덤이지만 홀짝 2:4~4:2 · 여섯 수의 합 100~175 · 연속 3개 이상 없음 · 끝자리 같은 수 3개 이상 없음']
  };
  function rnd(n) { var a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n, x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim); return x % n; }
  function rnd01() { return rnd(1000000) / 1000000; }
  function counts(last, kind) {   // 번호별 나온 횟수 · last = 최근 몇 회만 (0 = 전체) · kind: main 1등 번호 6개 · bonus 2등 보너스 · total 둘 다
    var c = new Array(46).fill(0), from = last ? Math.max(0, draws.length - last) : 0, a = kind === 'bonus' ? 7 : 1, b = kind === 'main' || !kind ? 6 : 7;
    for (var i = from; i < draws.length; i++) for (var j = a; j <= b; j++) c[draws[i][j]]++;
    return c;
  }
  function gaps() {   // 마지막으로 나온 뒤 몇 회 지났나
    var g = new Array(46).fill(draws.length);
    for (var i = draws.length - 1; i >= 0; i--) for (var j = 1; j <= 6; j++) { var n = draws[i][j]; if (g[n] === draws.length) g[n] = draws.length - 1 - i; }
    return g;
  }
  function rank(c) { var a = []; for (var n = 1; n <= 45; n++) a.push(n); return a.sort(function (x, y) { return c[y] - c[x] || x - y; }); }
  function weights() {
    var w = new Array(46).fill(1), c, mn, mx;
    if (how === 'hot' || how === 'cold') { c = counts(0); mn = Math.min.apply(null, c.slice(1)); mx = Math.max.apply(null, c.slice(1));
      for (var n = 1; n <= 45; n++) { var r = mx > mn ? (c[n] - mn) / (mx - mn) : 0.5; w[n] = Math.pow(how === 'hot' ? 0.2 + r : 1.2 - r, 2); } }
    if (how === 'recent') { c = counts(20); for (var k = 1; k <= 45; k++) w[k] = 0.3 + c[k]; }
    if (how === 'due') { var g = gaps(); for (var m = 1; m <= 45; m++) w[m] = 1 + g[m]; }
    return w;
  }
  function pick(w) {
    var g = fixed.slice(), pool = [];
    for (var i = 1; i <= 45; i++) if (g.indexOf(i) < 0 && banned.indexOf(i) < 0 && !(noLast() && lastSet().indexOf(i) >= 0)) pool.push(i);
    while (g.length < 6 && pool.length) {
      var tot = 0; pool.forEach(function (n) { tot += w[n]; });
      var r = rnd01() * tot, at = 0;
      for (; at < pool.length - 1; at++) { r -= w[pool[at]]; if (r < 0) break; }
      g.push(pool.splice(at, 1)[0]);
    }
    return g.sort(function (a, b) { return a - b; });
  }
  function balanced(g) {
    var odd = g.filter(function (n) { return n % 2; }).length, sum = g.reduce(function (a, b) { return a + b; }, 0), run = 1, mr = 1, ends = {};
    for (var i = 1; i < 6; i++) { run = g[i] === g[i - 1] + 1 ? run + 1 : 1; mr = Math.max(mr, run); }
    g.forEach(function (n) { ends[n % 10] = (ends[n % 10] || 0) + 1; });
    return odd >= 2 && odd <= 4 && sum >= 100 && sum <= 175 && mr < 3 && Math.max.apply(null, Object.keys(ends).map(function (k) { return ends[k]; })) < 3;
  }
  function lastSet() { var d = draws[draws.length - 1]; return d ? d.slice(1, 7) : []; }
  function noLast() { return $('ltNoLast').checked; }
  function game(w) {
    if (how !== 'bal') return pick(w);
    for (var t = 0; t < 300; t++) { var g = pick(w); if (balanced(g)) return g; }
    return pick(w);
  }
  function makeSet() {
    if (how === 'top') {   // 많이 나온 순서대로 6개씩 (뺄 번호 · 지난 회차 빼기는 건너뜀)
      var order = rank(counts(0)).filter(function (n) { return banned.indexOf(n) < 0 && fixed.indexOf(n) < 0 && !(noLast() && lastSet().indexOf(n) >= 0); }), out = [];
      for (var i = 0; i < 5; i++) { var g = fixed.slice(); while (g.length < 6 && order.length) g.push(order.shift()); out.push(g.sort(function (a, b) { return a - b; })); }
      return out;
    }
    var w = weights(), s = [];
    for (var k = 0; k < 5; k++) { var x, tries = 0; do { x = game(w); tries++; } while (tries < 20 && s.some(function (y) { return y.join() === x.join(); })); s.push(x); }
    return s;
  }
  function col(n) { return n <= 10 ? 'y' : n <= 20 ? 'b' : n <= 30 ? 'r' : n <= 40 ? 'g' : 'e'; }
  function ball(n) { return '<span class="lb ' + col(n) + '">' + n + '</span>'; }
  function when(t) { var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function fmt(n) { return (+n).toLocaleString('ko-KR'); }
  function drawRank() {
    var c = counts(rankWin, rankKind), r = rank(c), mx = c[r[0]] || 1, mn = c[r[44]] || 0, d = draws[draws.length - 1];
    $('ltLast').innerHTML = d ? '지난 회차 <b>' + fmt(d[0]) + '회</b> ' + d.slice(1, 7).map(ball).join('') + ' <span class="lplus">+</span>' + ball(d[7]) : '';
    $('ltRank').innerHTML = r.map(function (n, i) {
      return '<li title="' + n + '번 — ' + (rankWin ? '최근 ' + rankWin + '회 중 ' : '역대 ') + fmt(c[n]) + '번 나옴"><span class="lr-i">' + (i + 1) + '위</span>' + ball(n) +
        '<span class="lr-bar"><i style="width:' + (mx > mn ? Math.round(12 + 88 * (c[n] - mn) / (mx - mn)) : 100) + '%"></i></span><span class="lr-n">' + fmt(c[n]) + '번</span></li>';
    }).join('');
    $('ltRankNote').textContent = (rankWin ? '최근 ' + rankWin + '회' : '1회 ~ ' + fmt(draws.length) + '회 전체') + ' · ' + { main: '🥇 1등 번호(본번호 6개)만 셌어요', bonus: '🥈 2등 보너스 번호만 셌어요', total: '➕ 본번호 6개 + 보너스를 모두 셌어요' }[rankKind];
    // 자리별: 작은 수부터 줄 세웠을 때 첫째 ~ 여섯째 자리에 가장 많이 나온 번호
    var from = rankWin ? Math.max(0, draws.length - rankWin) : 0, pos = [];
    for (var p = 1; p <= 6; p++) { var pc = new Array(46).fill(0); for (var i = from; i < draws.length; i++) pc[draws[i][p]]++; var best = rank(pc).slice(0, 3); pos.push('<li><span class="lr-i">' + p + '번째</span>' + best.map(function (n) { return ball(n) + '<small>' + fmt(pc[n]) + '</small>'; }).join(' ') + '</li>'); }
    $('ltPos').innerHTML = pos.join('');
  }
  function draw() {
    $('ltHowNote').textContent = HOW[how][1];
    $('ltSet').innerHTML = cur ? '<div class="lhow">' + HOW[cur.h || 'rand'][0] + '</div>' + cur.g.map(function (g, i) { return '<div class="lrow"><b>' + 'ABCDE'[i] + '</b>' + g.map(ball).join('') + '</div>'; }).join('')
      : '<p class="note">방식을 고르고 아래 큰 단추를 누르면 5게임(한 세트)이 나와요.</p>';
    $('ltCopy').disabled = $('ltSave').disabled = !cur;
    $('ltPick').innerHTML = Array.from({ length: 45 }, function (_, i) {
      var n = i + 1, f = fixed.indexOf(n) >= 0, x = banned.indexOf(n) >= 0;
      return '<button type="button" data-n="' + n + '" class="' + (f ? 'fix' : x ? 'ban' : '') + '" title="' + n + '번 — ' + (f ? '꼭 넣기 (다시 누르면 풀어요)' : x ? '빼기 (다시 누르면 풀어요)' : mode === 'fix' ? '누르면 꼭 넣을 번호' : '누르면 뺄 번호') + '">' + n + '</button>';
    }).join('');
    $('ltPickN').textContent = '꼭 넣기 ' + fixed.length + '개 · 빼기 ' + banned.length + '개';
    $('ltHist').innerHTML = hist.length ? hist.map(function (h, i) {
      return '<li><div class="lh-t">' + when(h.t) + ' · ' + HOW[h.h || 'rand'][0] + ' <button type="button" class="mini" data-del="' + i + '" title="이 세트를 기록에서 지워요">지우기</button></div>' +
        h.g.map(function (g, j) { return '<div class="lrow sm"><b>' + 'ABCDE'[j] + '</b>' + g.map(ball).join('') + '</div>'; }).join('') + '</li>';
    }).join('') : '<li class="note">아직 저장한 세트가 없어요.</li>';
  }
  $('ltHow').innerHTML = Object.keys(HOW).map(function (k) { return '<button type="button" class="chip' + (k === how ? ' on' : '') + '" data-h="' + k + '" title="' + HOW[k][1] + '">' + HOW[k][0] + '</button>'; }).join('');
  $('ltHow').addEventListener('click', function (e) {
    var b = e.target.closest('[data-h]'); if (!b) return;
    how = b.dataset.h; this.querySelectorAll('[data-h]').forEach(function (x) { x.classList.toggle('on', x === b); }); draw();
  });
  $('ltGo').onclick = function () {
    if (45 - banned.length - (noLast() ? 6 : 0) < 6) return alert('뺄 번호가 너무 많아요 — 남는 번호가 6개는 있어야 해요.');
    cur = { t: Date.now(), h: how, g: makeSet() };
    if (navigator.vibrate) navigator.vibrate(25);
    draw();
  };
  $('ltCopy').onclick = function () {
    if (!cur) return;
    var txt = '🎱 로또 번호 · ' + HOW[cur.h].join(' — ').split(' — ')[0] + ' (' + when(cur.t) + ')\n' + cur.g.map(function (g, i) { return 'ABCDE'[i] + ': ' + g.join(', '); }).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { alert('복사했어요 — 카톡 · 메모에 붙여 넣으세요'); }, function () { prompt('길게 눌러 복사하세요', txt); });
  };
  $('ltSave').onclick = function () {
    if (!cur) return;
    if (hist.length && hist[0].t === cur.t) return alert('이미 저장했어요');
    hist.unshift(cur); hist = hist.slice(0, 30); localStorage.setItem(KEY, JSON.stringify(hist)); draw();
  };
  $('ltMode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]'); if (!b) return;
    mode = b.dataset.m; this.querySelectorAll('[data-m]').forEach(function (x) { x.classList.toggle('on', x === b); }); draw();
  });
  $('ltPick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-n]'); if (!b) return;
    var n = +b.dataset.n, fi = fixed.indexOf(n), bi = banned.indexOf(n);
    if (fi >= 0) fixed.splice(fi, 1);
    else if (bi >= 0) banned.splice(bi, 1);
    else if (mode === 'fix') { if (fixed.length >= 5) return alert('꼭 넣을 번호는 5개까지예요'); fixed.push(n); }
    else banned.push(n);
    draw();
  });
  $('ltReset').onclick = function () { fixed = []; banned = []; draw(); };
  $('ltHist').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    hist.splice(+b.dataset.del, 1); localStorage.setItem(KEY, JSON.stringify(hist)); draw();
  });
  $('ltRankKind').addEventListener('click', function (e) {
    var b = e.target.closest('[data-k]'); if (!b) return;
    rankKind = b.dataset.k; this.querySelectorAll('[data-k]').forEach(function (x) { x.classList.toggle('on', x === b); }); drawRank();
  });
  $('ltRankWin').addEventListener('click', function (e) {
    var b = e.target.closest('[data-w]'); if (!b) return;
    rankWin = +b.dataset.w; this.querySelectorAll('[data-w]').forEach(function (x) { x.classList.toggle('on', x === b); }); drawRank();
  });
  // 새 회차 받기 — 일주일에 한 번 (토요일 추첨) · 안 되면 앱에 담긴 자료 그대로
  (function update() {
    var last = 0; try { last = +localStorage.getItem(DKEY + '.t') || 0; } catch (e) {}
    if (!navigator.onLine || Date.now() - last < 6 * 3600 * 1000) return;
    fetch('https://smok95.github.io/lotto/results/latest.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (lt) {
      localStorage.setItem(DKEY + '.t', String(Date.now()));
      if (!lt || !(lt.draw_no > draws.length)) return;
      return fetch('https://smok95.github.io/lotto/results/all.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (all) {
        var d = all.map(function (x) { return [x.draw_no].concat(x.numbers.slice().sort(function (a, b) { return a - b; }), [x.bonus_no]); }).sort(function (a, b) { return a[0] - b[0]; });
        if (d.length <= draws.length || d.some(function (r, i) { return r[0] !== i + 1 || r.length !== 8; })) return;
        draws = d; localStorage.setItem(DKEY, JSON.stringify({ d: d })); drawRank();
      });
    }).catch(function () {});
  })();
  drawRank(); draw();
})();
