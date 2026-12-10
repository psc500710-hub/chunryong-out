// 제외 단지 확인 도우미 — 서버 없이 폰 안(localStorage)에만 저장
(function () {
  'use strict';
  var KEY = 'exclDanji.v1';
  var REASONS = ['오토바이 출입 금지', '걸어서 배달', '엘리베이터 없음(계단)', '엘리베이터 막힘(카드키)', '경비 통제·출입 신고',
    '정문만 출입', '주차·정차 불가', '오래 기다림', '기타'];
  var $ = function (id) { return document.getElementById(id); };
  var fmt = function (n) { return Number(n).toLocaleString('ko-KR'); };

  // ---------- 저장 ----------
  var items = load();
  function load() {
    try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(items)); }
    catch (e) { toast('저장하지 못했어요. 사생활 보호(시크릿) 창인지 확인하세요.'); }
    renderList();
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- 비슷하게 맞추기 ----------
  // 띄어쓰기·문장부호·'아파트/APT'·동/호/층 숫자를 지우고 비교
  // 배민 표기 예: "서울 강남구 도곡로 123 (도곡동, 래미안대치팰리스) 101동 1203호"
  //            "서울 강남구 도곡동 467-1 래미안대치팰리스아파트 101-1203"
  function norm(s) {
    s = String(s || '').normalize('NFKC').toLowerCase();          // 전각 숫자·글자도 보통 글자로
    s = s.replace(/https?:\/\/\S+/g, ' ')                            // 공유에 붙은 링크
         .replace(/\d{2,3}-\d{3,4}-\d{4}/g, ' ');                   // 전화번호
    s = s.replace(/a\.?\s*p\.?\s*t\.?/g, ' ').replace(/아파트|에이피티/g, ' ');
    s = s.replace(/\d+\s*-\s*\d+\s*호/g, ' ')          // 101-1203호
         .replace(/(^|[^\d])\d{2,4}\s*-\s*\d{3,4}(?!\d)/g, '$1 ') // 101-1203
         .replace(/[a-z]?\d+[a-z]?\s*(동|호|층)(?![가-힣])/g, ' ') // 101동 1203호 5층 B동 (역삼1동·동탄 등은 남김)
         .replace(/(^|\s)[a-z]\s*동(?![가-힣])/g, ' ');
    s = s.replace(/(\d)\s*-\s*(?=\d)/g, '$1·')          // 지번 467-1 → 467·1 (숫자끼리 붙지 않게)
         .replace(/(\d)\s+(?=\d)/g, '$1·')
         .replace(/(\d)번지/g, '$1');
    return s.replace(/[^0-9a-z가-힣·]/g, '');
  }
  function tokens(s) {
    return String(s || '').split(/[\s,]+/).map(norm).filter(Boolean);
  }
  // 숫자로 시작/끝나는 조각은 숫자가 이어 붙지 않아야 같다고 봄 (123 ≠ 1234)
  function has(A, x) {
    var dS = /^\d/.test(x), dE = /\d$/.test(x), i = A.indexOf(x);
    while (i >= 0) {
      if ((!dS || i === 0 || !/\d/.test(A[i - 1])) && (!dE || !/\d/.test(A[i + x.length] || ''))) return true;
      i = A.indexOf(x, i + 1);
    }
    return false;
  }
  // 주소에서 층 알아내기: "4층" · "401호" → 4 · "101동 1203호" → 12 · "101-402" → 4 · 지하/B01호 → 0
  function floorOf(raw) {
    var s = String(raw || '').normalize('NFKC').replace(/\d{2,3}-\d{3,4}-\d{4}/g, ' ');
    var m;
    if ((m = s.match(/(\d{1,2})\s*층/))) return +m[1];
    if (/지하|(^|[^a-z])b\s*\d{1,3}\s*호/i.test(s)) return 0;
    if ((m = s.match(/(\d{3,4})\s*호/))) return Math.floor(+m[1] / 100);
    if ((m = s.match(/(\d{1,2})\d{2}\s*호/))) return +m[1];
    if ((m = s.match(/\d{1,4}\s*-\s*(\d{3,4})(?!\d)/))) return Math.floor(+m[1] / 100);
    return null;
  }
  function match(addr) {
    var A = norm(addr), hits = [];
    if (!A) return hits;
    items.forEach(function (it) {
      var how = null;
      var names = [it.name].concat(String(it.alias || '').split(/[,，、]/));
      for (var i = 0; i < names.length && !how; i++) {
        var n = norm(names[i]);
        if (n.length >= 2 && A.indexOf(n) >= 0) how = '이름이 맞아요: ' + names[i].trim();
      }
      if (!how && it.addr) {
        var t = tokens(it.addr);
        var hasWord = t.some(function (x) { return /[가-힣a-z]/.test(x); });
        if (t.length && hasWord && t.every(function (x) { return has(A, x); })) how = '주소가 맞아요: ' + it.addr;
      }
      if (how) hits.push({ it: it, how: how });
    });
    return hits;
  }

  // ---------- 주소 확인 ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function check() {
    var v = $('addr').value.trim(), r = $('result');
    if (!v) { r.className = 'result idle'; r.textContent = '주소를 넣으면 여기에 결과가 크게 나와요.'; return; }
    var all = match(v), fl = floorOf(v);
    var bad = [], warn = [], low = [];
    all.forEach(function (h) {
      var mf = +h.it.minFloor || 0;
      if (!mf) bad.push(h);
      else if (fl == null) warn.push(h);
      else if (fl >= mf) bad.push(h);
      else low.push(h);
    });
    var mapQ = cleanForForm(v);
    var mapRow = '<div class="maps">' + mapLinks(mapQ) + '</div>';
    var flTxt = fl == null ? '' : '<div class="floor">🏢 이 주소는 ' + (fl === 0 ? '지하' : fmt(fl) + '층') + '</div>';
    var card = function (h) {
      var why = (h.it.reasons || []).join(' · ') || '이유 없음';
      var mf = +h.it.minFloor || 0;
      return '<div class="hit"><b>' + esc(h.it.name) + '</b><div class="why">' + esc(why) + '</div>' +
        (mf ? '<div class="memo">🪜 ' + fmt(mf) + '층부터 제외</div>' : '') +
        (h.it.memo ? '<div class="memo">📝 ' + esc(h.it.memo) + '</div>' : '') +
        '<div class="how">' + esc(h.how) + '</div>' +
        '<button type="button" data-edit="' + esc(h.it.id) + '" title="이 단지 내용을 고쳐요">고치기</button></div>';
    };
    if (bad.length) {
      r.className = 'result bad';
      r.innerHTML = '<div class="big">🔴 제외 단지</div>' + flTxt + mapRow + bad.map(card).join('');
    } else if (warn.length) {
      r.className = 'result warn';
      r.innerHTML = '<div class="big">🟡 층 확인</div><div>주소에 층(호수)이 없어요. 아래 층 이상이면 제외예요.</div>' + mapRow + warn.map(card).join('');
    } else if (low.length) {
      r.className = 'result ok';
      r.innerHTML = '<div class="big">🟢 괜찮음</div>' + flTxt + '<div>제외 층보다 낮아요.</div>' + mapRow + low.map(card).join('');
    } else {
      r.className = 'result ok';
      r.innerHTML = '<div class="big">🟢 괜찮음</div>' + flTxt + '<div>내 제외 단지 목록(' + fmt(items.length) + '곳)에 없어요.</div>' +
        mapRow +
        '<button type="button" id="btnAddFrom" title="이 주소를 새 제외 단지로 넣어요">＋ 이 주소를 제외 단지로 추가</button>';
    }
  }
  // 지도 열기: 네이버 지도 · 카카오맵 (폰에 앱이 있으면 앱으로 열려요)
  function mapLinks(q) {
    q = String(q || '').trim();
    if (!q) return '';
    var e = encodeURIComponent(q);
    return '<a class="mapbtn" target="_blank" rel="noopener" href="https://map.naver.com/p/search/' + e + '" title="네이버 지도에서 이 주소를 찾아요">🗺 네이버 지도</a>' +
      '<a class="mapbtn" target="_blank" rel="noopener" href="https://map.kakao.com/link/search/' + e + '" title="카카오맵에서 이 주소를 찾아요">🗺 카카오맵</a>';
  }
  function cleanForForm(s) { // 동·호수 빼고 주소 일부만
    return String(s).replace(/\d+\s*-\s*\d+\s*호?/g, '').replace(/[a-zA-Z]?\d+[a-zA-Z]?\s*(동|호|층)/g, '').replace(/\s+/g, ' ').trim();
  }
  $('result').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edit) openForm(items.find(function (x) { return x.id === b.dataset.edit; }));
    else if (b.id === 'btnAddFrom') openForm(null, { addr: cleanForForm($('addr').value) });
  });
  var timer;
  $('addr').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(check, 250); });
  $('btnCheck').onclick = check;
  $('btnClear').onclick = function () { $('addr').value = ''; check(); $('addr').focus(); };
  $('btnPaste').onclick = function () {
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) {
        if (!t || !t.trim()) { toast('복사된 글자가 없어요. 배달 앱에서 주소를 먼저 복사하세요.'); return; }
        $('addr').value = t.trim(); check();
      }).catch(manualPaste);
    } else manualPaste();
  };
  function manualPaste() { $('addr').focus(); toast('주소 칸을 길게 눌러 [붙여넣기]를 고르세요.'); }

  // ---------- 탭 ----------
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('on', t.dataset.tab === name); });
    document.querySelectorAll('.pane').forEach(function (p) { p.classList.toggle('on', p.id === 'tab-' + name); });
  }
  document.querySelectorAll('.tab').forEach(function (t) { t.onclick = function () { showTab(t.dataset.tab); }; });

  // ---------- 목록 ----------
  function renderList() {
    $('cnt').textContent = fmt(items.length);
    var q = norm($('q').value), ul = $('list');
    var show = items.filter(function (it) {
      return !q || norm([it.name, it.alias, it.addr, (it.reasons || []).join(' '), it.memo].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    ul.innerHTML = show.map(function (it) {
      return '<li data-id="' + esc(it.id) + '" title="눌러서 고치거나 지워요"><div class="nm">🔴 ' + esc(it.name) + '</div>' +
        (it.addr ? '<div class="ad"><a class="adlink" target="_blank" rel="noopener" href="https://map.naver.com/p/search/' +
          encodeURIComponent(it.addr + ' ' + it.name) + '" title="누르면 이 주소가 지도(네이버 지도)로 열려요">📍 ' + esc(it.addr) + '</a></div>' : '') +
        (+it.minFloor ? '<div class="ad">🪜 ' + fmt(it.minFloor) + '층부터 제외</div>' : '') +
        '<div class="maps">' + mapLinks(it.addr ? it.addr + ' ' + it.name : it.name) + '</div>' +
        '<div class="tags">' + (it.reasons || []).map(function (r) { return '<span class="tag">' + esc(r) + '</span>'; }).join('') + '</div></li>';
    }).join('');
    $('empty').style.display = items.length ? 'none' : '';
  }
  $('q').addEventListener('input', renderList);
  $('list').addEventListener('click', function (e) {
    if (e.target.closest('a')) return; // 지도 단추는 지도만 열기
    var li = e.target.closest('li'); if (!li) return;
    openForm(items.find(function (x) { return x.id === li.dataset.id; }));
  });

  // ---------- 추가/고치기 창 ----------
  var editing = null;
  $('reasons').innerHTML = REASONS.map(function (r) {
    return '<button type="button" class="chip" data-r="' + esc(r) + '" title="이유로 \'' + esc(r) + '\'를 넣거나 빼요">' + esc(r) + '</button>';
  }).join('');
  $('reasons').addEventListener('click', function (e) {
    var b = e.target.closest('.chip'); if (!b) return;
    b.classList.toggle('on');
    // '엘리베이터 없음'을 고르면 층 칸에 4를 먼저 넣어 줌 (바꿀 수 있음)
    if (b.dataset.r === '엘리베이터 없음(계단)' && b.classList.contains('on') && !$('fFloor').value) $('fFloor').value = '4';
  });
  $('fFloor').addEventListener('input', function () { this.value = this.value.replace(/[^\d]/g, '').slice(0, 2); });
  function openForm(it, pre) {
    editing = it || null;
    var d = it || pre || {};
    $('dlgTitle').textContent = it ? '단지 고치기' : '단지 추가';
    $('fName').value = d.name || ''; $('fAlias').value = d.alias || '';
    $('fAddr').value = d.addr || ''; $('fMemo').value = d.memo || '';
    $('fFloor').value = +d.minFloor ? String(d.minFloor) : '';
    document.querySelectorAll('#reasons .chip').forEach(function (c) {
      c.classList.toggle('on', (d.reasons || []).indexOf(c.dataset.r) >= 0);
    });
    $('btnDel').style.display = it ? '' : 'none';
    $('dlg').showModal();
    setTimeout(function () { $('fName').focus(); }, 50);
  }
  $('btnAdd').onclick = function () { openForm(null); };
  $('btnCancel').onclick = function () { $('dlg').close(); };
  $('frm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('fName').value.trim();
    if (!name) { toast('단지 이름을 적어 주세요.'); return; }
    var data = {
      name: name, alias: $('fAlias').value.trim(), addr: $('fAddr').value.trim(), memo: $('fMemo').value.trim(),
      minFloor: parseInt($('fFloor').value, 10) || 0,
      reasons: Array.prototype.map.call(document.querySelectorAll('#reasons .chip.on'), function (c) { return c.dataset.r; })
    };
    if (editing) Object.assign(editing, data, { at: Date.now() });
    else items.push(Object.assign({ id: uid(), at: Date.now() }, data));
    save(); $('dlg').close(); check();
    toast(editing ? '고쳤어요.' : '추가했어요. 모두 ' + fmt(items.length) + '곳');
  });
  $('btnDel').onclick = function () {
    if (!editing || !confirm('“' + editing.name + '”을(를) 목록에서 지울까요?')) return;
    items = items.filter(function (x) { return x !== editing; });
    save(); $('dlg').close(); check(); toast('지웠어요.');
  };

  // ---------- 나누기 ----------
  function payload() {
    return { app: '천룡인아웃', v: 1, at: new Date().toISOString().slice(0, 10),
      items: items.map(function (it) { return { name: it.name, alias: it.alias, addr: it.addr, reasons: it.reasons, memo: it.memo, minFloor: +it.minFloor || 0 }; }) };
  }
  function fileName() { return '천룡인아웃_제외단지_' + new Date().toISOString().slice(0, 10) + '.json'; }
  function blob() { return new Blob([JSON.stringify(payload(), null, 1)], { type: 'application/json' }); }
  function needItems() { if (!items.length) { toast('내보낼 목록이 없어요.'); return false; } return true; }
  $('btnExportFile').onclick = function () {
    if (!needItems()) return;
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob()); a.download = fileName();
    document.body.appendChild(a); a.click(); a.remove();
    toast(fmt(items.length) + '곳을 파일로 저장했어요.');
  };
  $('btnShareFile').onclick = function () {
    if (!needItems()) return;
    var f = new File([blob()], fileName(), { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: '천룡인아웃 제외 단지 목록' }).catch(function () {});
    } else toast('이 폰은 파일 공유가 안 돼요. [글자로 복사]를 쓰세요.');
  };
  $('btnCopyText').onclick = function () {
    if (!needItems()) return;
    var head = '[제외 단지 목록 ' + fmt(items.length) + '곳] ' + items.map(function (i) { return i.name; }).join(', ') +
      '\n※ 아래 글자를 통째로 "천룡인아웃" 앱 [나누기 → 가져오기] 칸에 붙여 넣으세요.\n';
    var text = head + JSON.stringify(payload());
    var done = function () { toast('복사했어요. 카톡 등에 붙여 넣어 보내세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    else { fallbackCopy(text); done(); }
  };
  function fallbackCopy(t) {
    var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {} ta.remove();
  }
  function importFrom(text) {
    var i = text.indexOf('{'), j = text.lastIndexOf('}');
    var arr;
    try { var o = JSON.parse(text.slice(i, j + 1)); arr = Array.isArray(o) ? o : o.items; } catch (e) { arr = null; }
    if (!Array.isArray(arr)) { try { arr = JSON.parse(text.slice(text.indexOf('['))); } catch (e) { arr = null; } }
    if (!Array.isArray(arr)) { toast('목록 글자를 읽지 못했어요. 통째로 붙여 넣었는지 확인하세요.'); return; }
    var added = 0, same = 0;
    arr.forEach(function (x) {
      if (!x || !x.name) return;
      var key = norm(x.name) + '|' + norm(x.addr);
      var old = items.find(function (it) { return norm(it.name) + '|' + norm(it.addr) === key; });
      if (old) { // 같은 단지: 이유만 합치기
        (x.reasons || []).forEach(function (r) { if ((old.reasons || []).indexOf(r) < 0) (old.reasons = old.reasons || []).push(r); });
        if (!+old.minFloor && +x.minFloor) old.minFloor = parseInt(x.minFloor, 10);
        same++; return;
      }
      items.push({ id: uid(), at: Date.now(), name: String(x.name), alias: String(x.alias || ''), addr: String(x.addr || ''),
        memo: String(x.memo || ''), minFloor: parseInt(x.minFloor, 10) || 0,
        reasons: Array.isArray(x.reasons) ? x.reasons.map(String) : [] });
      added++;
    });
    save(); check();
    toast('새로 ' + fmt(added) + '곳 추가 · 이미 있던 ' + fmt(same) + '곳 · 모두 ' + fmt(items.length) + '곳');
  }
  $('btnImportFile').onclick = function () { $('fileIn').click(); };
  $('fileIn').onchange = function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(importFrom); this.value = '';
  };
  $('btnImportText').onclick = function () {
    var t = $('importText').value.trim();
    if (!t) { toast('먼저 동료가 보낸 목록 글자를 붙여 넣으세요.'); return; }
    importFrom(t); $('importText').value = '';
  };
  $('btnWipe').onclick = function () {
    if (!items.length) { toast('지울 목록이 없어요.'); return; }
    if (!confirm('목록 ' + fmt(items.length) + '곳을 모두 지울까요? 되돌릴 수 없어요.\n(먼저 [파일로 저장]을 해 두면 안전해요)')) return;
    items = []; save(); check(); toast('모두 지웠어요.');
  };

  // ---------- 동료에게 앱 알려 주기 (QR) ----------
  var APP_URL = 'https://psc500710-hub.github.io/chunryong-out/';
  $('appUrl').textContent = APP_URL;
  try { $('qr').innerHTML = window.QR.svg(APP_URL); } catch (e) { $('qr').textContent = 'QR을 만들지 못했어요.'; }
  $('btnCopyUrl').onclick = function () {
    var done = function () { toast('앱 주소를 복사했어요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(APP_URL).then(done, function () { fallbackCopy(APP_URL); done(); });
    else { fallbackCopy(APP_URL); done(); }
  };
  $('btnShareUrl').onclick = function () {
    if (navigator.share) navigator.share({ title: '천룡인아웃', text: '배달 제외 단지 확인 앱 천룡인아웃', url: APP_URL }).catch(function () {});
    else $('btnCopyUrl').click();
  };

  // ---------- 알림 ----------
  var tt;
  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('show'); }, 2600); }

  // ---------- 공유하기로 받은 주소 ----------
  var p = new URLSearchParams(location.search);
  var shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ').trim();
  if (shared) { $('addr').value = shared; history.replaceState(null, '', location.pathname); }

  renderList(); check();

  // ---------- 오프라인 ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  window.__test = { norm: norm, match: match, floorOf: floorOf };
})();
