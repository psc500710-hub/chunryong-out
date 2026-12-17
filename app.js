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
  // 🔑 공동현관 비밀번호 (따로 저장 · 이 폰에만)
  var CKEY = 'exclDanji.codes.v1';
  var codes = (function () { try { var a = JSON.parse(localStorage.getItem(CKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  function saveCodes() {
    try { localStorage.setItem(CKEY, JSON.stringify(codes)); } catch (e) { toast('저장하지 못했어요.'); }
    renderCodes();
  }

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
  function match(addr, list) {
    var A = norm(addr), hits = [];
    if (!A) return hits;
    (list || items).forEach(function (it) {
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
    // 이 주소의 공동현관 비밀번호가 있으면 같이 보여 줌 (가려진 채로)
    var ch = match(v, codes);
    if (ch.length) r.innerHTML += ch.map(function (h) { return codeHtml(h.it); }).join('');
  }
  function codeHtml(c) {
    return '<div class="codebox">🔑 <b>' + esc(c.name) + '</b> 공동현관 ' +
      '<span class="code" data-code="' + esc(c.id) + '">●●●●</span> ' +
      '<button type="button" class="mini" data-show="' + esc(c.id) + '" title="가려진 비밀번호를 잠깐 보여 줘요">보기</button>' +
      (c.memo ? '<div class="memo">📝 ' + esc(c.memo) + '</div>' : '') + '</div>';
  }
  // 보기 단추: 8초 동안만 보여 주고 다시 가림
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-show]'); if (!b) return;
    e.stopPropagation();
    var c = codes.find(function (x) { return x.id === b.dataset.show; }); if (!c) return;
    var sp = b.parentNode.querySelector('[data-code="' + c.id + '"]');
    if (!sp) return;
    if (sp.textContent !== '●●●●') { sp.textContent = '●●●●'; b.textContent = '보기'; return; }
    sp.textContent = c.code; b.textContent = '가리기';
    setTimeout(function () { sp.textContent = '●●●●'; b.textContent = '보기'; }, 8000);
  }, true);
  // 지도 열기: 네이버 지도 · 카카오맵 (폰에 앱이 있으면 앱으로 열려요)
  // it(저장한 단지)에 위치가 있으면 그 자리로 바로 열어요
  function mapUrl(kind, q, it) {
    var e = encodeURIComponent(q);
    if (it && it.lat) {
      if (kind === 'kakao') {
        var nm = encodeURIComponent(String(it.name || '제외 단지').replace(/,/g, ' '));
        return 'https://map.kakao.com/link/map/' + nm + ',' + it.lat + ',' + it.lng;
      }
      if (!it.addr) { // 네이버는 주소 검색이 더 정확해서, 주소가 없을 때만 좌표로
        var x = it.lng * 20037508.34 / 180, y = Math.log(Math.tan((90 + it.lat) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
        return 'https://map.naver.com/p?c=' + x.toFixed(2) + ',' + y.toFixed(2) + ',18,0,0,0,dh';
      }
    }
    return kind === 'naver' ? 'https://map.naver.com/p/search/' + e : 'https://map.kakao.com/link/search/' + e;
  }
  function mapLinks(q, it) {
    q = String(q || '').trim();
    if (!q && !(it && it.lat)) return '';
    var nv = NAVS[navPick()];
    return '<a class="mapbtn navbtn" href="#" data-nav="1" data-q="' + esc(q) + '"' + (it && it.id ? ' data-id="' + esc(it.id) + '"' : '') +
      ' title="' + (nv ? nv.name + '으로 이 곳 길안내를 바로 시작해요' : '네이버지도 · 카카오맵 · 티맵 중 골라서 길안내해요') + '">🧭 ' + (nv ? nv.name + ' ' : '') + '길안내</a>' +
      '<a class="mapbtn" target="_blank" rel="noopener" href="' + mapUrl('naver', q, it) + '" title="네이버 지도에서 이 곳을 열어요">🗺 네이버 지도</a>' +
      '<a class="mapbtn" target="_blank" rel="noopener" href="' + mapUrl('kakao', q, it) + '" title="카카오맵에서 이 곳을 열어요">🗺 카카오맵</a>';
  }
  // ---------- 🧭 원터치 길안내 (티맵 · 카카오맵 · 네이버지도 앱을 열어 길안내만 시작) ----------
  var NAVS = {
    tmap: { name: '티맵', pkg: 'com.skt.tmap.ku', scheme: 'tmap' },
    kakao: { name: '카카오맵', pkg: 'net.daum.android.map', scheme: 'kakaomap' },
    naver: { name: '네이버지도', pkg: 'com.nhn.android.nmap', scheme: 'nmap' }
  };
  function navPick() { var v = localStorage.getItem('exclDanji.nav'); return NAVS[v] ? v : 'ask'; } // 'ask' = 누를 때마다 고르기
  // 주소 → 위치 (건물·번지까지 정확히 찾았을 때만. 길 이름 정도면 null → 내비 앱에서 검색)
  function geocode(q) {
    var full = q.replace(/^서울(시)?\s/, '서울특별시 ').replace(/^(부산|대구|인천|광주|대전|울산)(시)?\s/, '$1광역시 ');
    var u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=kr&limit=1&accept-language=ko&q=' + encodeURIComponent(full);
    var job = fetch(u).then(function (r) { return r.ok ? r.json() : []; }).then(function (a) {
      var j = a && a[0]; if (!j) return null;
      var nums = q.match(/\d+(-\d+)?/g), last = nums && nums[nums.length - 1];
      if (last && (j.display_name || '').indexOf(last) < 0) return null; // 번지·건물 번호가 맞을 때만
      if (j.category === 'highway' || /^(road|city|county|town|village|suburb|quarter|neighbourhood|state|municipality|city_district)$/.test(j.addresstype || '')) return null;
      return { lat: +(+j.lat).toFixed(6), lng: +(+j.lon).toFixed(6) };
    }).catch(function () { return null; });
    return Promise.race([job, new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })]);
  }
  function navUrl(kind, q, pos, name) {
    var n = NAVS[kind], E = encodeURIComponent, app = E(location.hostname || 'baedareun');
    var path = pos
      ? (kind === 'tmap' ? 'route?goalname=' + E(name || q) + '&goalx=' + pos.lng + '&goaly=' + pos.lat
        : kind === 'kakao' ? 'route?ep=' + pos.lat + ',' + pos.lng + '&by=CAR'
          : 'navigation?dlat=' + pos.lat + '&dlng=' + pos.lng + '&dname=' + E(name || q) + '&appname=' + app)
      : (kind === 'tmap' ? 'search?name=' + E(q) : kind === 'kakao' ? 'search?q=' + E(q) : 'search?query=' + E(q) + '&appname=' + app);
    if (!/android/i.test(navigator.userAgent)) return n.scheme + '://' + path;
    return 'intent://' + path + '#Intent;scheme=' + n.scheme + ';package=' + n.pkg +
      ';S.browser_fallback_url=' + E('https://play.google.com/store/apps/details?id=' + n.pkg) + ';end';
  }
  var navWant = null; // 고르기 창에서 고를 때 기억해 둘 주소
  function navGo(q, it, kind) {
    q = cleanForForm(String(q || '').replace(/https?:\/\/\S+/g, '').replace(/\d{2,3}-\d{3,4}-\d{4}/g, ''));
    if (!q && !(it && it.lat)) { toast('길안내할 주소가 없어요.'); return; }
    kind = kind || navPick();
    if (!NAVS[kind]) { // 누를 때마다 고르기
      navWant = { q: q, it: it };
      $('navTo').textContent = (it && it.name ? it.name + ' · ' : '') + (q || '저장한 위치');
      $('navDlg').showModal(); return;
    }
    var go = function (pos) {
      toast('🧭 ' + NAVS[kind].name + (pos ? ' 길안내를 시작해요' : '에서 주소를 찾아요 (목적지를 눌러 주세요)'));
      location.href = navUrl(kind, q, pos, it && it.name);
    };
    if (it && it.lat) go({ lat: it.lat, lng: it.lng });
    else { toast('🧭 주소 찾는 중…'); geocode(q).then(go); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-nav]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    navGo(b.dataset.q, b.dataset.id ? items.find(function (x) { return x.id === b.dataset.id; }) : null);
  }, true);
  $('navDlg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-go-nav]'); if (!b) return;
    $('navDlg').close();
    if (b.dataset.goNav !== 'x' && navWant) navGo(navWant.q, navWant.it, b.dataset.goNav);
  });
  // 복사해 둔 주소로 바로 길안내 (첫 화면 · 옆 바로가기)
  function navClipboard() {
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) {
        if (t && t.trim()) { $('addr').value = t.trim(); check(); navGo(t.trim()); }
        else { showTab('check'); toast('복사된 주소가 없어요. 배달 앱에서 주소를 먼저 복사하세요.'); }
      }, function () { showTab('check'); toast('주소 칸에 붙여 넣고 🧭 길안내를 누르세요.'); });
    } else { showTab('check'); toast('주소 칸에 붙여 넣고 🧭 길안내를 누르세요.'); }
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
    document.body.classList.toggle('at-home', name === 'home');
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { showTab(b.dataset.go); }; });
  document.querySelectorAll('.tab').forEach(function (t) { t.onclick = function () { showTab(t.dataset.tab); }; });

  // ---------- 목록 ----------
  function renderList() {
    $('cnt').textContent = fmt(items.length); $('hcnt').textContent = fmt(items.length);
    var q = norm($('q').value), ul = $('list');
    var show = items.filter(function (it) {
      return !q || norm([it.name, it.alias, it.addr, (it.reasons || []).join(' '), it.memo].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    ul.innerHTML = show.map(function (it) {
      return '<li data-id="' + esc(it.id) + '" title="눌러서 고치거나 지워요">' +
        (it.photo ? '<img class="thumb" src="' + it.photo + '" alt="현장 사진">' : '') +
        '<div class="nm">🔴 ' + esc(it.name) + '</div>' +
        (it.addr || it.lat ? '<div class="ad"><a class="adlink" target="_blank" rel="noopener" href="' +
          mapUrl('naver', (it.addr || '') + ' ' + it.name, it) + '" title="누르면 이 곳이 지도(네이버 지도)로 열려요">📍 ' +
          esc(it.addr || '저장한 위치') + '</a></div>' : '') +
        (+it.minFloor ? '<div class="ad">🪜 ' + fmt(it.minFloor) + '층부터 제외</div>' : '') +
        '<div class="maps">' + mapLinks(it.addr ? it.addr + ' ' + it.name : it.name, it) + '</div>' +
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
  // ---------- 📍 지금 위치 → 주소 (방금 배달한 곳 바로 추가) ----------
  var formPos = null; // {lat, lng, acc}
  function showPos() {
    $('fPos').textContent = formPos ? '📍 위치 저장됨 (오차 약 ' + fmt(Math.round(formPos.acc || 0)) + 'm) — 지도 단추가 이 자리로 열려요' : '';
  }
  // OpenStreetMap(무료) 주소 찾기. 위치는 단추를 눌렀을 때만 보내요.
  function reverseGeo(lat, lng) {
    var u = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ko&lat=' + lat + '&lon=' + lng;
    return fetch(u).then(function (r) { if (!r.ok) throw new Error('주소 찾기 실패'); return r.json(); }).then(function (j) {
      var a = j.address || {};
      var parts = [a.province || a.state || a.city, a.city && (a.province || a.state) ? a.city : '', a.borough || a.county || a.town,
        a.road ? a.road + (a.house_number ? ' ' + a.house_number : '') : (a.quarter || a.suburb || a.village || '') + (a.house_number ? ' ' + a.house_number : '')];
      var addr = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (!a.road && j.display_name) { // 도로 이름이 없으면 전체 주소를 한국식 순서로
        addr = j.display_name.split(',').map(function (s) { return s.trim(); })
          .filter(function (s) { return s && s !== '대한민국' && !/^\d{5}$/.test(s); }).reverse().join(' ');
      }
      // 가게 이름이 아니라 건물·아파트 이름만 씀
      var isBld = j.category === 'building' || j.addresstype === 'building' || /^(apartments|residential|house|dormitory|building|terrace)$/.test(j.type || '');
      var name = String((isBld && j.name) || (a.building && a.building !== 'yes' ? a.building : '') || a.residential || '')
        .replace(/\s*[a-zA-Z]?\d+\s*동$/, '').trim();
      return { addr: addr, name: name };
    });
  }
  // 지금 위치 + 주소 → Promise({lat,lng,acc,addr,name}). 주소를 못 찾아도 위치는 돌려줌
  function getPlace() {
    return new Promise(function (ok, fail) {
      if (!navigator.geolocation) { fail({ code: 9 }); return; }
      navigator.geolocation.getCurrentPosition(function (p) {
        var pl = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: p.coords.accuracy, addr: '', name: '' };
        reverseGeo(pl.lat, pl.lng).then(function (g) { pl.addr = g.addr; pl.name = g.name; ok(pl); }, function () { ok(pl); });
      }, fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
  }
  function placeError(err) {
    return err && err.code === 1 ? '위치 허용이 꺼져 있어요. 폰 설정 → 앱 → 크롬 → 권한 → 위치를 허용해 주세요.'
      : err && err.code === 9 ? '이 폰은 위치 찾기가 안 돼요.' : '위치를 못 찾았어요. 밖에서 다시 눌러 보세요.';
  }
  function fillFromPlace(pl) {
    formPos = { lat: pl.lat, lng: pl.lng, acc: pl.acc }; showPos();
    if (pl.addr) $('fAddr').value = pl.addr;
    if (pl.name && !$('fName').value.trim()) $('fName').value = pl.name;
  }
  function locate() {
    $('fPos').textContent = '📍 위치 찾는 중… (처음엔 위치 허용을 눌러 주세요)';
    getPlace().then(function (pl) {
      fillFromPlace(pl);
      toast(!pl.addr ? '주소는 못 찾았지만 위치는 저장했어요. 이름·주소를 적어 주세요.'
        : pl.name ? '주소와 이름을 채웠어요. 맞는지 확인하세요.' : '주소를 채웠어요. 단지 이름을 적어 주세요.');
      if (!$('fName').value.trim()) $('fName').focus();
    }, function (err) { showPos(); toast(placeError(err)); });
  }
  function addHere() { openForm(null, {}); locate(); }
  $('btnHere').onclick = addHere;
  $('btnHere2').onclick = addHere;
  $('goHere').onclick = addHere;
  $('goNav').onclick = function () { navClipboard(); };
  function paintNav() {
    var k = navPick();
    document.querySelectorAll('#navPick .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.nv === k); });
    $('goNavSub').textContent = (NAVS[k] ? NAVS[k].name : '네이버 · 카카오 · 티맵') + ' · 복사한 주소로';
  }
  $('navPick').addEventListener('click', function (e) {
    var c = e.target.closest('[data-nv]'); if (!c) return;
    localStorage.setItem('exclDanji.nav', c.dataset.nv); paintNav(); check(); renderList(); toast(NAVS[c.dataset.nv] ? '🧭 길안내는 ' + NAVS[c.dataset.nv].name + '으로 바로 열어요' : '🧭 길안내를 누를 때마다 내비를 골라요');
  });
  paintNav();
  $('btnLocate').onclick = locate;

  // ---------- 📷 현장 사진 (타임마크처럼 시간·주소·위치 도장) ----------
  var formPhoto = '';      // 단지에 붙일 작은 사진 (data URL)
  var camFor = 'free';     // 'form' = 추가/고치기 창에서, 'free' = 주소 확인 탭에서
  var lastShot = null;     // {blob, place, thumb}
  function shoot(where) { camFor = where; $('camIn').value = ''; $('camIn').click(); }
  $('btnCam').onclick = function () { shoot('free'); };
  $('btnCamForm').onclick = function () { shoot('form'); };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  $('camIn').onchange = function () {
    var f = this.files && this.files[0]; if (!f) return;
    toast('📷 사진에 시간·주소를 찍는 중…');
    // 사진을 읽는 동안 위치도 같이 찾기 (최대 12초 기다림)
    var placeP = Promise.race([getPlace().catch(function () { return null; }),
      new Promise(function (r) { setTimeout(function () { r(null); }, 12000); })]);
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      placeP.then(function (pl) {
        var now = new Date(f.lastModified && Math.abs(Date.now() - f.lastModified) < 600000 ? f.lastModified : Date.now());
        stampPhoto(img, now, pl).then(function (shot) {
          URL.revokeObjectURL(url);
          cloudAdd(shot);
          if (camFor === 'form') {
            formPhoto = shot.thumb; showPhoto();
            if (pl) fillFromPlace(pl);
          }
          showShot(shot);
        });
      });
    };
    img.onerror = function () { toast('사진을 열지 못했어요.'); };
    img.src = url;
  };
  // 날짜 글자: 2026년 12월 10일 / 목요일
  function dateText(d) { return d.getFullYear() + '년' + (d.getMonth() + 1) + '월' + d.getDate() + '일'; }
  function weekText(d) { return WEEK[d.getDay()] + '요일'; }
  // 작은 지도 (OpenStreetMap 지도 조각 4장 → 256×256, 가운데 빨간 점). 못 받으면 null
  var mapCache = {};
  function miniMap(pl) {
    if (!pl) return Promise.resolve(null);
    var key = pl.lat.toFixed(4) + ',' + pl.lng.toFixed(4);
    if (mapCache[key]) return mapCache[key];
    var z = 17, n = Math.pow(2, z), lr = pl.lat * Math.PI / 180;
    var px = (pl.lng + 180) / 360 * n * 256, py = (1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n * 256;
    var x0 = px - 128, y0 = py - 128, jobs = [];
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    g.fillStyle = '#e8e4da'; g.fillRect(0, 0, 256, 256);
    for (var tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + 255) / 256); tx++) {
      for (var ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + 255) / 256); ty++) {
        jobs.push(new Promise(function (ok, bad) {
          var im = new Image(), X = tx, Y = ty; im.crossOrigin = 'anonymous';
          im.onload = function () { g.drawImage(im, X * 256 - x0, Y * 256 - y0); ok(); };
          im.onerror = bad;
          im.src = 'https://tile.openstreetmap.org/' + z + '/' + X + '/' + Y + '.png';
        }));
      }
    }
    var p = Promise.race([Promise.all(jobs), new Promise(function (r, bad) { setTimeout(bad, 8000); })]).then(function () {
      g.fillStyle = 'rgba(30,110,230,.18)'; g.beginPath(); g.arc(128, 128, 34, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 13, 0, 7); g.fill();
      g.fillStyle = '#1e6ee6'; g.beginPath(); g.arc(128, 128, 9, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(150, 241, 106, 15);
      g.fillStyle = '#333'; g.font = '11px sans-serif'; g.textBaseline = 'top'; g.fillText('© OpenStreetMap', 156, 243);
      return c;
    }).catch(function () { delete mapCache[key]; return null; });
    mapCache[key] = p; return p;
  }
  function stampPhoto(img, now, pl) {
    return miniMap(pl).then(function (map) { return stampWith(img, now, pl, map); });
  }
  function stampWith(img, now, pl, map) {
    var W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(1, 1600 / Math.max(W, H));
    var w = Math.round(W * k), h = Math.round(H * k);
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
    var u = Math.min(w, h) / 1000 * 1.3; // 글자 크기 단위 (짧은 변 기준)
    var big = Math.round(92 * u), mid = Math.round(30 * u), small = Math.round(30 * u), tiny = Math.round(20 * u), padd = Math.round(22 * u);
    var mapS = map ? Math.round(200 * u) : 0;
    var time = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var lines = [];
    var nm = camFor === 'form' ? $('fName').value.trim() : '';
    if (nm) lines.push('🔴 ' + nm);
    lines.push(pl && pl.addr ? pl.addr : pl ? '주소를 못 찾았어요' : '위치를 못 찾았어요');
    g.font = '700 ' + small + 'px sans-serif';
    var maxW = w - padd * 3 - (mapS ? mapS + padd : 0), wrapped = [];
    lines.forEach(function (t) { // 긴 줄은 접기
      var cur = '';
      Array.from(t).forEach(function (ch) { if (g.measureText(cur + ch).width > maxW) { wrapped.push(cur); cur = ch; } else cur += ch; });
      if (cur) wrapped.push(cur);
    });
    var gap = Math.round(12 * u);
    var boxH = padd * 2 + big + gap + wrapped.length * Math.round(small * 1.35) + Math.round(tiny * 1.4);
    boxH = Math.max(boxH, mapS + padd * 2);
    var y0 = h - boxH;
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, y0, w, boxH);
    g.fillStyle = '#fff'; g.textBaseline = 'top';
    var x = padd * 1.5;
    g.font = '800 ' + big + 'px sans-serif'; g.fillText(time, x, y0 + padd);
    var tw = g.measureText(time).width, bx = x + tw + Math.round(16 * u);
    g.fillStyle = '#f2c230'; g.fillRect(bx, y0 + padd + Math.round(10 * u), Math.max(3, Math.round(5 * u)), big - Math.round(16 * u));
    var room = w - padd - (mapS ? mapS + padd * 2 : padd) - (bx + Math.round(18 * u));
    g.font = '600 ' + mid + 'px sans-serif';
    while (mid > 10 && g.measureText(dateText(now)).width > room) { mid--; g.font = '600 ' + mid + 'px sans-serif'; }
    g.fillStyle = '#fff';
    g.fillText(dateText(now), bx + Math.round(18 * u), y0 + padd + Math.round(8 * u));
    g.fillText(weekText(now), bx + Math.round(18 * u), y0 + padd + Math.round(8 * u) + Math.round(mid * 1.4));
    g.font = '700 ' + small + 'px sans-serif';
    var y = y0 + padd + big + gap;
    wrapped.forEach(function (t) { g.fillText(t, x, y); y += Math.round(small * 1.35); });
    g.globalAlpha = 0.75; g.font = '500 ' + tiny + 'px sans-serif';
    g.fillText((pl ? pl.lat.toFixed(5) + ', ' + pl.lng.toFixed(5) + (pl.acc ? ' ±' + fmt(Math.round(pl.acc)) + 'm · ' : ' · ') : '') + '배다른민족', x, y);
    g.globalAlpha = 1;
    if (map) {
      var mx = w - padd - mapS, my = y0 + Math.round((boxH - mapS) / 2), bw = Math.max(2, Math.round(3 * u));
      g.fillStyle = '#fff'; g.fillRect(mx - bw, my - bw, mapS + bw * 2, mapS + bw * 2);
      g.drawImage(map, mx, my, mapS, mapS);
    }
    // 작은 사진 (단지에 붙여 저장)
    var t = document.createElement('canvas'), tk = 360 / Math.max(w, h);
    t.width = Math.round(w * tk); t.height = Math.round(h * tk);
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    var thumb = t.toDataURL('image/jpeg', 0.6);
    return new Promise(function (ok) {
      c.toBlob(function (b) { ok({ blob: b, url: URL.createObjectURL(b), thumb: thumb, place: pl, when: now }); }, 'image/jpeg', 0.88);
    });
  }
  function showShot(shot) {
    lastShot = shot;
    $('shotImg').src = shot.url;
    $('btnShotAdd').style.display = camFor === 'form' ? 'none' : '';
    $('shotDlg').showModal();
  }

  // ---------- 📷 앱 안 위치 카메라 (타임마크처럼: 화면에 시간·주소·지도가 보이고, 손전등) ----------
  var cam = { stream: null, facing: 'environment', torch: false, place: null, placeAt: 0, finding: null, timer: 0, watch: null, geoAt: 0, geoKey: '' };
  // 빠르게: ① 대략 위치(와이파이·기지국, 1~2초) 먼저 → ② GPS가 잡히면 계속 더 정확하게 → 주소는 따로 천천히
  function geoTimeout(p, ms) { return Promise.race([p, new Promise(function (r, bad) { setTimeout(function () { bad(new Error('timeout')); }, ms); })]); }
  function camSetPos(p) {
    var c = p.coords, old = cam.place;
    var pl = { lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), acc: c.accuracy, addr: old ? old.addr : '', name: old ? old.name : '' };
    if (old && old.acc < pl.acc && Date.now() - cam.placeAt < 20000) return; // 더 나쁜 값이면 버림
    cam.place = pl; cam.placeAt = Date.now();
    var key = (pl.lat.toFixed(3)) + ',' + (pl.lng.toFixed(3)); // 약 100m 안이면 같은 주소
    var moved = key !== cam.geoKey;
    if ((moved || !pl.addr) && Date.now() - cam.geoAt > 3000) {
      cam.geoAt = Date.now(); cam.geoKey = key;
      geoTimeout(reverseGeo(pl.lat, pl.lng), 6000).then(function (g) {
        if (cam.place) { cam.place.addr = g.addr; cam.place.name = g.name; camPaint(); }
      }, function () { cam.geoAt = 0; camPaint(); });
      miniMap(pl).then(function (m) { if (cam.place && cam.place.lat === pl.lat) { $('camMap').src = m ? m.toDataURL() : ''; $('camMap').hidden = !m; } });
    }
    camPaint();
  }
  function camWatch() {
    if (!navigator.geolocation) { $('camGps').textContent = '📍 이 폰은 위치 찾기가 안 돼요'; return; }
    camUnwatch();
    if (!cam.place) $('camGps').textContent = '📍 위치 찾는 중…';
    navigator.geolocation.getCurrentPosition(camSetPos, function () { }, { enableHighAccuracy: false, timeout: 4000, maximumAge: 300000 }); // 대략 위치 먼저
    cam.watch = navigator.geolocation.watchPosition(camSetPos, function (err) {
      if (!cam.place) $('camGps').textContent = '📍 ' + placeError(err).split('.')[0];
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
  }
  function camUnwatch() { if (cam.watch != null) navigator.geolocation.clearWatch(cam.watch); cam.watch = null; }
  function camPlace(force) {
    if (force) { cam.geoAt = 0; cam.geoKey = ''; camWatch(); }
    if (cam.place) return Promise.resolve(cam.place);
    return new Promise(function (ok) { var n = 0, iv = setInterval(function () { if (cam.place || ++n > 40) { clearInterval(iv); ok(cam.place); } }, 150); });
  }  function camPaint() {
    var d = new Date();
    $('camTime').textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    $('camDate').textContent = dateText(d); $('camWeek').textContent = weekText(d);
    var pl = cam.place;
    $('camAddr').textContent = pl ? (pl.addr || (cam.geoAt ? '주소 찾는 중… (위치는 찍혀요)' : '주소를 못 찾았어요 (위치는 찍혀요)')) : '위치 찾는 중…';
    if (pl) $('camGps').textContent = '📍 오차 약 ' + fmt(Math.round(pl.acc || 0)) + 'm';
  }
  function camStart() {
    if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); });
    cam.torch = false; $('camTorch').classList.remove('on');
    return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: cam.facing }, width: { ideal: 1920 }, height: { ideal: 1920 } } })
      .then(function (s) {
        cam.stream = s; var v = $('camVid'); v.srcObject = s; v.classList.toggle('mirror', cam.facing === 'user');
        return v.play().catch(function () {});
      });
  }
  function openCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { shoot('free'); return; }
    camFor = 'free';
    $('camView').hidden = false; document.body.classList.add('camopen');
    camPaint(); clearInterval(cam.timer); cam.timer = setInterval(camPaint, 1000);
    camWatch();
    camStart().catch(function () {
      closeCam(); toast('카메라를 열지 못했어요. 폰 카메라로 찍을게요.'); shoot('free');
    });
  }
  function closeCam() {
    if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); });
    cam.stream = null; clearInterval(cam.timer); camUnwatch();
    $('camView').hidden = true; document.body.classList.remove('camopen');
  }
  $('camClose').onclick = closeCam;
  $('camFlip').onclick = function () { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; camStart().catch(function () { toast('카메라를 바꾸지 못했어요.'); }); };
  $('camGpsBtn').onclick = function () { camPlace(true); };
  $('camTorch').onclick = function () {
    var tr = cam.stream && cam.stream.getVideoTracks()[0];
    var caps = tr && tr.getCapabilities ? tr.getCapabilities() : {};
    if (!caps.torch) { toast('이 카메라는 앱 안 손전등이 안 돼요. (뒤 카메라에서 눌러 보세요)'); return; }
    cam.torch = !cam.torch;
    tr.applyConstraints({ advanced: [{ torch: cam.torch }] }).then(function () {
      $('camTorch').classList.toggle('on', cam.torch); toast(cam.torch ? '🔦 손전등 켰어요' : '손전등 껐어요');
    }, function () { cam.torch = false; toast('손전등을 켜지 못했어요.'); });
  };
  $('camShot').onclick = function () {
    var v = $('camVid'); if (!v.videoWidth) { toast('카메라가 아직 준비 중이에요.'); return; }
    cloudWarm(); // 구글 드라이브 열쇠가 끝나 가면 지금(단추 누른 순간) 새로 받기
    var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    var g = c.getContext('2d');
    if (cam.facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(v, 0, 0);
    var fl = $('camFlash'); fl.classList.add('on'); setTimeout(function () { fl.classList.remove('on'); }, 150);
    var now = new Date();
    var wait = cam.place ? Promise.resolve(cam.place) : Promise.race([camPlace(), new Promise(function (r) { setTimeout(function () { r(null); }, 2500); })]);
    wait.then(function (pl) {
      camFor = 'free';
      return stampPhoto(c, now, pl).then(function (shot) {
        $('camLastImg').src = shot.thumb; $('camLast').classList.add('has');
        cloudAdd(shot);
        if (cloudOn() && GOOGLE_CLIENT_ID) { // 드라이브에 저장하면 폰 다운로드(크롬 창)는 건너뜀
          lastShot = shot; toast(tokenOk() ? '☁ 드라이브에 올리는 중…' : '☁ 사진을 모아 뒀어요 · 위 [☁ 연결]을 누르면 올라가요');
        } else if (autoSave) { // 찍으면 바로 폰에 저장 (다운로드 폴더 → 갤러리에도 보임), 카메라는 그대로
          lastShot = shot; saveShot(shot); toast('💾 폰에 저장했어요 · 왼쪽 아래 사진을 누르면 보내기');
        } else showShot(shot);
      });
    });
  };
  $('camLast').onclick = function () { if (lastShot) showShot(lastShot); else toast('아직 찍은 사진이 없어요.'); };
  $('btnCam').onclick = openCam;
  $('goCam').onclick = openCam;

  function shotName(s) {
    var d = s.when;
    return '배다른민족_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '_' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '.jpg';
  }
  function saveShot(s) {
    var a = document.createElement('a'); a.href = s.url; a.download = shotName(s);
    document.body.appendChild(a); a.click(); a.remove();
  }
  $('btnShotSave').onclick = function () {
    if (!lastShot) return;
    saveShot(lastShot); toast('사진을 저장했어요. (다운로드 폴더)');
  };
  // ---------- ☁ 구글 드라이브 저장 (라이더마다 자기 드라이브 '배다른민족 사진' 폴더) ----------
  // 주인장이 구글 클라우드에서 만든 '웹 클라이언트 ID'를 여기에 넣어요. 비어 있으면 이 기능은 '준비 중'.
  var GOOGLE_CLIENT_ID = '257482399670-vvi1nvcocgcvv8uui1co978gdgn1d0ld.apps.googleusercontent.com';
  var DRIVE_KEY = 'exclDanji.drive', FOLDER_NAME = '배다른민족 사진';
  var gTok = null, gTokExp = 0, gLoading = null, cloudBusy = false;
  function cloudOn() { return localStorage.getItem(DRIVE_KEY) === '1'; }
  // 올릴 사진 대기열 (IndexedDB · 인터넷이 끊겨도 나중에 올림)
  function qdb() {
    return new Promise(function (ok, bad) {
      var r = indexedDB.open('baedareun', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('pending', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { bad(r.error); };
    });
  }
  function qdo(mode, fn) {
    return qdb().then(function (db) {
      return new Promise(function (ok, bad) {
        var tx = db.transaction('pending', mode), req = fn(tx.objectStore('pending'));
        tx.oncomplete = function () { ok(req && req.result); }; tx.onerror = function () { bad(tx.error); };
      });
    });
  }
  function qAll() { return qdo('readonly', function (s) { return s.getAll(); }).then(function (l) { return l || []; }); }
  function qPut(x) { return qdo('readwrite', function (s) { s.put(x); }); }
  function qDel(id) { return qdo('readwrite', function (s) { s.delete(id); }); }
  // 구글 로그인: 팝업 대신 '페이지 이동' 방식 (홈 화면에 설치한 앱에서도 되도록)
  var REDIRECT = location.origin + location.pathname.replace(/[^/]*$/, ''); // https://psc500710-hub.github.io/chunryong-out/
  var TOK_KEY = DRIVE_KEY + '.tok'; // 열쇠는 이 창을 닫으면 사라지는 곳(sessionStorage)에 1시간만
  try { var st0 = JSON.parse(sessionStorage.getItem(TOK_KEY) || 'null'); if (st0 && st0.exp > Date.now()) { gTok = st0.t; gTokExp = st0.exp; } } catch (e) { }
  function getToken(prompt) {
    var state = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(DRIVE_KEY + '.state', state);
    localStorage.setItem(DRIVE_KEY + '.back', document.querySelector('.pane.on') ? document.querySelector('.pane.on').id : '');
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + [
      'client_id=' + encodeURIComponent(GOOGLE_CLIENT_ID), 'redirect_uri=' + encodeURIComponent(REDIRECT),
      'response_type=token', 'scope=' + encodeURIComponent('https://www.googleapis.com/auth/drive.file'),
      'include_granted_scopes=true', 'state=' + state, prompt ? 'prompt=' + prompt : ''].filter(Boolean).join('&');
    return new Promise(function () { }); // 구글로 넘어감
  }
  // 구글에서 돌아왔을 때 (#access_token=...)
  (function () {
    if (location.hash.indexOf('access_token=') < 0 && location.hash.indexOf('error=') < 0) return;
    var p = {}; location.hash.slice(1).split('&').forEach(function (kv) { var i = kv.indexOf('='); p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    history.replaceState(null, '', location.pathname + location.search);
    var back = localStorage.getItem(DRIVE_KEY + '.back');
    setTimeout(function () { if (back) showTab(back.replace(/^tab-/, '')); }, 0);
    if (p.state !== localStorage.getItem(DRIVE_KEY + '.state')) { setTimeout(function () { toast('구글 연결을 못 했어요. 다시 눌러 주세요.'); }, 300); return; }
    localStorage.removeItem(DRIVE_KEY + '.state');
    if (p.error || !p.access_token) { setTimeout(function () { toast('구글 연결을 취소했어요.'); }, 300); return; }
    gTok = p.access_token; gTokExp = Date.now() + ((+p.expires_in || 3600) - 60) * 1000;
    sessionStorage.setItem(TOK_KEY, JSON.stringify({ t: gTok, exp: gTokExp }));
    localStorage.setItem(DRIVE_KEY, '1'); localStorage.setItem(DRIVE_KEY + '.ok', '1');
    setTimeout(function () { toast('☁ 구글 드라이브에 연결했어요. 찍으면 \'' + FOLDER_NAME + '\' 폴더에 올라가요'); }, 300);
  })();
  function tokenOk() { return !!gTok && Date.now() < gTokExp; }
  function cloudWarm() { } // 페이지 이동 방식이라 촬영 중에는 로그인하지 않음 (사진은 모아 뒀다가 연결하면 올림)
  function cloudAdd(shot) {
    if (!cloudOn() || !GOOGLE_CLIENT_ID || !shot || shot.queued) return;
    shot.queued = true;
    var pl = shot.place || {};
    qPut({ id: shot.when.getTime() + '_' + Math.random().toString(36).slice(2, 6), name: shotName(shot), blob: shot.blob,
      desc: [pl.addr, pl.lat ? pl.lat + ',' + pl.lng : ''].filter(Boolean).join(' · ') })
      .then(function () { cloudFlush(); }, function () { toast('사진을 올릴 준비를 못 했어요.'); });
  }
  function driveFetch(url, opt) {
    opt = opt || {}; opt.headers = opt.headers || {}; opt.headers.Authorization = 'Bearer ' + gTok;
    return fetch(url, opt).then(function (r) {
      if (r.status === 401) { gTok = null; sessionStorage.removeItem(TOK_KEY); throw new Error('401'); }
      if (!r.ok) throw new Error('drive ' + r.status);
      return r.json();
    });
  }
  function folderId() {
    var saved = localStorage.getItem(DRIVE_KEY + '.folder');
    var make = function () {
      return driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }) })
        .then(function (j) { localStorage.setItem(DRIVE_KEY + '.folder', j.id); return j.id; });
    };
    if (!saved) return make();
    return driveFetch('https://www.googleapis.com/drive/v3/files/' + saved + '?fields=id,trashed')
      .then(function (j) { return j.trashed ? make() : j.id; }, function (e) { if (e.message === '401') throw e; return make(); });
  }
  function upload(item, fid) {
    var fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify({ name: item.name, parents: [fid], description: item.desc || '' })], { type: 'application/json' }));
    fd.append('file', item.blob);
    return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: fd });
  }
  function cloudFlush() { // 대기 중인 사진을 차례로 올림
    if (cloudBusy || !cloudOn() || !GOOGLE_CLIENT_ID) { paintCloud(); return Promise.resolve(); }
    return qAll().then(function (list) {
      paintCloud(list.length);
      if (!list.length || !tokenOk() || !navigator.onLine) return;
      cloudBusy = true;
      var n = 0;
      return folderId().then(function (fid) {
        return list.reduce(function (p, it) { return p.then(function () { return upload(it, fid).then(function () { n++; return qDel(it.id); }); }); }, Promise.resolve());
      }).then(function () { toast('☁ 구글 드라이브에 ' + fmt(n) + '장 올렸어요'); },
        function () { toast('☁ 드라이브에 못 올렸어요. 연결되면 다시 올려요.'); })
        .then(function () { cloudBusy = false; return qAll(); }).then(function (l) { paintCloud(l.length); });
    }).catch(function () { cloudBusy = false; });
  }
  function paintCloud(waiting) {
    var b = $('camCloud');
    b.hidden = !(cloudOn() && GOOGLE_CLIENT_ID);
    $('camAuto').hidden = !b.hidden; // 드라이브 저장 중엔 폰 저장 단추 숨김
    $('setDrive').checked = cloudOn();
    var st = !GOOGLE_CLIENT_ID ? '준비 중이에요 (주인장이 구글 연결 열쇠를 넣으면 쓸 수 있어요)'
      : !cloudOn() ? '꺼져 있어요'
        : tokenOk() ? '✅ 연결됨 — 찍으면 바로 올라가요'
          : localStorage.getItem(DRIVE_KEY + '.ok') ? '연결이 끝났어요 (1시간마다) — [☁ 연결]을 누르면 바로 이어져요. 사진은 모아 둬요' : '아직 연결 안 됨 — [구글 드라이브 연결]을 누르세요';
    if (waiting) st += ' · 올릴 사진 ' + fmt(waiting) + '장 대기';
    $('driveStat').textContent = st;
    b.textContent = waiting ? '☁ ' + fmt(waiting) + '장 대기' : tokenOk() ? '☁ 연결됨' : '☁ 연결';
    b.classList.toggle('on', tokenOk() && !waiting);
  }
  function cloudConnect() {
    if (!GOOGLE_CLIENT_ID) { toast('아직 준비 중이에요. 주인장이 구글 연결 열쇠를 넣으면 쓸 수 있어요.'); paintCloud(); return; }
    localStorage.setItem(DRIVE_KEY, '1');
    toast('구글 로그인 화면으로 가요…'); getToken(localStorage.getItem(DRIVE_KEY + '.ok') ? '' : 'consent');
  }
  $('setDrive').onchange = function () {
    if (this.checked) cloudConnect(); else { localStorage.setItem(DRIVE_KEY, '0'); gTok = null; sessionStorage.removeItem(TOK_KEY); toast('구글 드라이브 저장을 껐어요'); }
    paintCloud();
  };
  $('btnDrive').onclick = cloudConnect;
  $('btnDriveOpen').onclick = function () { window.open('https://drive.google.com/drive/search?q=' + encodeURIComponent(FOLDER_NAME), '_blank'); };
  $('camCloud').onclick = function () { if (tokenOk()) cloudFlush(); else cloudConnect(); };
  window.addEventListener('online', function () { cloudFlush(); });

  // 💾 자동 저장 (카메라 위 단추로 켜고 끔, 처음엔 켬)
  var autoSave = localStorage.getItem('exclDanji.autosave') !== '0';
  function paintAuto() { $('camAuto').textContent = autoSave ? '💾 자동 저장 켬' : '💾 자동 저장 끔'; $('camAuto').classList.toggle('on', autoSave); $('setAuto').checked = autoSave; }
  $('setAuto').onchange = function () { autoSave = this.checked; localStorage.setItem('exclDanji.autosave', autoSave ? '1' : '0'); paintAuto(); };
  function paintSideShow() { var on = localStorage.getItem('exclDanji.sdShow') !== '0'; $('setSide').checked = on; document.body.classList.toggle('noside', !on); }
  $('setSide').onchange = function () { localStorage.setItem('exclDanji.sdShow', this.checked ? '1' : '0'); paintSideShow(); };
  paintSideShow();
  $('camAuto').onclick = function () { autoSave = !autoSave; localStorage.setItem('exclDanji.autosave', autoSave ? '1' : '0'); paintAuto(); toast(autoSave ? '찍으면 바로 폰에 저장돼요' : '찍은 뒤 저장할지 골라요'); };
  paintAuto();
  // 옆 바로가기: 투명도 · 크기
  function paintSide() {
    var op = +(localStorage.getItem('exclDanji.sdOp') || 100), sz = +(localStorage.getItem('exclDanji.sdSz') || 100);
    document.documentElement.style.setProperty('--sd-op', op / 100);
    document.documentElement.style.setProperty('--sd-sz', sz / 100);
    $('sdOp').value = op; $('sdSz').value = sz;
    $('sdOpV').textContent = op + '%'; $('sdSzV').textContent = sz + '%';
  }
  $('sdOp').oninput = function () { localStorage.setItem('exclDanji.sdOp', this.value); paintSide(); };
  $('sdSz').oninput = function () { localStorage.setItem('exclDanji.sdSz', this.value); paintSide(); };
  paintSide();
  $('btnShotShare').onclick = function () {
    if (!lastShot) return;
    var f = new File([lastShot.blob], shotName(lastShot), { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: '현장 사진' }).catch(function () {});
    else toast('이 폰은 사진 공유가 안 돼요. [사진 저장]을 쓰세요.');
  };
  $('btnShotAdd').onclick = function () { // 주소 확인 탭에서 찍었을 때: 이 곳을 제외 단지로
    $('shotDlg').close();
    var pl = lastShot && lastShot.place;
    openForm(null, pl ? { addr: pl.addr, name: pl.name, lat: pl.lat, lng: pl.lng, acc: pl.acc } : {});
    formPhoto = lastShot ? lastShot.thumb : ''; showPhoto();
  };
  $('btnShotClose').onclick = function () { $('shotDlg').close(); };
  function showPhoto() {
    $('fPhoto').innerHTML = formPhoto ? '<img src="' + formPhoto + '" alt="현장 사진"><button type="button" id="btnPhotoDel" class="danger" title="이 단지에 붙인 사진을 떼요">사진 빼기</button>' : '';
  }
  $('fPhoto').addEventListener('click', function (e) {
    if (e.target.id === 'btnPhotoDel') { formPhoto = ''; showPhoto(); }
  });

  function openForm(it, pre) {
    editing = it || null;
    var d = it || pre || {};
    formPos = d.lat ? { lat: d.lat, lng: d.lng, acc: d.acc || 0 } : null;
    showPos();
    formPhoto = d.photo || ''; showPhoto();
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
      lat: formPos ? formPos.lat : 0, lng: formPos ? formPos.lng : 0, acc: formPos ? Math.round(formPos.acc || 0) : 0,
      photo: formPhoto || '',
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
    return { app: '배다른민족', v: 1, at: new Date().toISOString().slice(0, 10),
      items: items.map(function (it) { return { name: it.name, alias: it.alias, addr: it.addr, reasons: it.reasons, memo: it.memo, minFloor: +it.minFloor || 0, lat: +it.lat || 0, lng: +it.lng || 0 }; }),
      codes: $('incCodes').checked ? codes.map(function (c) { return { name: c.name, addr: c.addr, code: c.code, memo: c.memo, lat: +c.lat || 0, lng: +c.lng || 0 }; }) : [] };
  }
  $('incCodes').onchange = function () {
    if (this.checked && !confirm('공동현관 비밀번호도 함께 보낼까요?\n받은 사람은 모두 볼 수 있어요. 믿을 수 있는 동료에게만 보내세요.')) this.checked = false;
  };
  function fileName() { return '배다른민족_제외단지_' + new Date().toISOString().slice(0, 10) + '.json'; }
  function blob() { return new Blob([JSON.stringify(payload(), null, 1)], { type: 'application/json' }); }
  function needItems() { if (!items.length && !($('incCodes').checked && codes.length)) { toast('내보낼 목록이 없어요.'); return false; } return true; }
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
      navigator.share({ files: [f], title: '배다른민족 제외 단지 목록' }).catch(function () {});
    } else toast('이 폰은 파일 공유가 안 돼요. [글자로 복사]를 쓰세요.');
  };
  $('btnCopyText').onclick = function () {
    if (!needItems()) return;
    var head = '[제외 단지 목록 ' + fmt(items.length) + '곳] ' + items.map(function (i) { return i.name; }).join(', ') +
      '\n※ 아래 글자를 통째로 "배다른민족" 앱 [나누기 → 가져오기] 칸에 붙여 넣으세요.\n';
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
    var arr, inCodes = [];
    try { var o = JSON.parse(text.slice(i, j + 1)); arr = Array.isArray(o) ? o : o.items; inCodes = (o && Array.isArray(o.codes)) ? o.codes : []; } catch (e) { arr = null; }
    // 함께 온 비밀번호 합치기 (같은 이름+주소면 비밀번호만 새로)
    var cAdded = 0;
    inCodes.forEach(function (x) {
      if (!x || !x.name || !x.code) return;
      var key = norm(x.name) + '|' + norm(x.addr);
      var old = codes.find(function (c) { return norm(c.name) + '|' + norm(c.addr) === key; });
      if (old) { old.code = String(x.code); return; }
      codes.push({ id: uid(), at: Date.now(), name: String(x.name), addr: String(x.addr || ''), code: String(x.code), memo: String(x.memo || ''),
        lat: Math.abs(+x.lat) <= 90 ? +x.lat || 0 : 0, lng: Math.abs(+x.lng) <= 180 ? +x.lng || 0 : 0 });
      cAdded++;
    });
    if (inCodes.length) saveCodes();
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
        lat: Math.abs(+x.lat) <= 90 ? +x.lat || 0 : 0, lng: Math.abs(+x.lng) <= 180 ? +x.lng || 0 : 0,
        reasons: Array.isArray(x.reasons) ? x.reasons.map(String) : [] });
      added++;
    });
    save(); check();
    toast('새로 ' + fmt(added) + '곳 추가 · 이미 있던 ' + fmt(same) + '곳 · 모두 ' + fmt(items.length) + '곳' + (cAdded ? ' · 비밀번호 ' + fmt(cAdded) + '곳' : ''));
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

  // ---------- 🔑 비번 탭 ----------
  function renderCodes() {
    $('ccnt').textContent = fmt(codes.length); $('hccnt').textContent = fmt(codes.length);
    var q = norm($('cq').value);
    var show = codes.filter(function (c) { return !q || norm([c.name, c.addr, c.memo].join(' ')).indexOf(q) >= 0; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    $('clist').innerHTML = show.map(function (c) {
      return '<li data-cid="' + esc(c.id) + '" title="눌러서 고치거나 지워요"><div class="nm">🔑 ' + esc(c.name) + '</div>' +
        (c.addr || c.lat ? '<div class="ad"><a class="adlink" target="_blank" rel="noopener" href="' + mapUrl('naver', (c.addr || '') + ' ' + c.name, c) +
          '" title="누르면 지도로 열려요">📍 ' + esc(c.addr || '저장한 위치') + '</a></div>' : '') +
        '<div class="codeline">공동현관 <span class="code" data-code="' + esc(c.id) + '">●●●●</span> ' +
        '<button type="button" class="mini" data-show="' + esc(c.id) + '" title="가려진 비밀번호를 잠깐 보여 줘요">보기</button> ' +
        '<button type="button" class="mini" data-copy="' + esc(c.id) + '" title="비밀번호를 복사해요">복사</button></div>' +
        (c.memo ? '<div class="ad">📝 ' + esc(c.memo) + '</div>' : '') + '</li>';
    }).join('');
    $('cempty').style.display = codes.length ? 'none' : '';
  }
  $('cq').addEventListener('input', renderCodes);
  $('clist').addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var cp = e.target.closest('[data-copy]');
    if (cp) {
      var c0 = codes.find(function (x) { return x.id === cp.dataset.copy; });
      if (c0) { if (navigator.clipboard) navigator.clipboard.writeText(c0.code).then(function () { toast('비밀번호를 복사했어요.'); }, function () { fallbackCopy(c0.code); toast('비밀번호를 복사했어요.'); }); else { fallbackCopy(c0.code); toast('비밀번호를 복사했어요.'); } }
      return;
    }
    var li = e.target.closest('li'); if (!li) return;
    openCode(codes.find(function (x) { return x.id === li.dataset.cid; }));
  });
  var cEditing = null, cPos = null;
  function openCode(c, pre) {
    cEditing = c || null;
    var d = c || pre || {};
    cPos = d.lat ? { lat: d.lat, lng: d.lng, acc: d.acc || 0 } : null;
    $('cTitle').textContent = c ? '비밀번호 고치기' : '비밀번호 추가';
    $('cName').value = d.name || ''; $('cAddr').value = d.addr || ''; $('cCode').value = d.code || ''; $('cMemo').value = d.memo || '';
    $('cPos').textContent = cPos ? '📍 위치 저장됨' : '';
    $('btnCDel').style.display = c ? '' : 'none';
    $('codeDlg').showModal();
  }
  function codeHere(fillOnly) {
    if (!fillOnly) openCode(null, {});
    $('cPos').textContent = '📍 위치 찾는 중…';
    getPlace().then(function (pl) {
      cPos = { lat: pl.lat, lng: pl.lng, acc: pl.acc }; $('cPos').textContent = '📍 위치 저장됨 (오차 약 ' + fmt(Math.round(pl.acc || 0)) + 'm)';
      if (pl.addr) $('cAddr').value = pl.addr;
      if (pl.name && !$('cName').value.trim()) $('cName').value = pl.name;
      (!$('cName').value.trim() ? $('cName') : $('cCode')).focus();
    }, function (err) { $('cPos').textContent = ''; toast(placeError(err)); });
  }
  // 📍 지금 여기 비밀번호: 저장한 위치에서 150m 안이거나 주소가 맞는 곳
  function distM(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r;
    return Math.sqrt(x * x + y * y) * R;
  }
  $('btnCNear').onclick = function () {
    var box = $('cnear');
    box.innerHTML = '<div class="note">📍 지금 위치 찾는 중…</div>';
    getPlace().then(function (pl) {
      var found = [];
      codes.forEach(function (c) {
        var dm = c.lat ? distM(pl.lat, pl.lng, c.lat, c.lng) : Infinity;
        if (dm <= 150) found.push({ c: c, d: dm });
      });
      if (pl.addr) match(pl.addr + ' ' + (pl.name || ''), codes).forEach(function (h) {
        if (!found.some(function (f) { return f.c === h.it; })) found.push({ c: h.it, d: Infinity });
      });
      found.sort(function (a, b) { return a.d - b.d; });
      box.innerHTML = '<div class="nearhead">📍 ' + esc(pl.addr || '지금 위치') + '</div>' + (found.length
        ? found.map(function (f) { return codeHtml(f.c).replace('</b> 공동현관', '</b>' + (isFinite(f.d) ? ' <small>(' + fmt(Math.round(f.d)) + 'm)</small>' : '') + ' 공동현관'); }).join('')
        : '<div class="note">이 근처에 저장한 비밀번호가 없어요. 알게 되면 [📍 지금 여기 비번 추가]로 넣어 두세요.</div>');
    }, function (err) { box.innerHTML = ''; toast(placeError(err)); });
  };
  $('btnCAdd').onclick = function () { openCode(null); };
  $('btnCHere').onclick = function () { codeHere(false); };
  $('btnCLocate').onclick = function () { codeHere(true); };
  $('btnCCancel').onclick = function () { $('codeDlg').close(); };
  $('cfrm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('cName').value.trim(), code = $('cCode').value.trim();
    if (!name) { toast('건물·단지 이름을 적어 주세요.'); return; }
    if (!code) { toast('비밀번호를 적어 주세요.'); return; }
    var data = { name: name, addr: $('cAddr').value.trim(), code: code, memo: $('cMemo').value.trim(),
      lat: cPos ? cPos.lat : 0, lng: cPos ? cPos.lng : 0, acc: cPos ? Math.round(cPos.acc || 0) : 0 };
    if (cEditing) Object.assign(cEditing, data, { at: Date.now() });
    else codes.push(Object.assign({ id: uid(), at: Date.now() }, data));
    saveCodes(); $('codeDlg').close(); check();
    toast(cEditing ? '고쳤어요.' : '저장했어요. 비밀번호 ' + fmt(codes.length) + '곳');
  });
  $('btnCDel').onclick = function () {
    if (!cEditing || !confirm('“' + cEditing.name + '” 비밀번호를 지울까요?')) return;
    codes = codes.filter(function (x) { return x !== cEditing; });
    saveCodes(); $('codeDlg').close(); check(); toast('지웠어요.');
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
    if (navigator.share) navigator.share({ title: '배다른민족', text: '배달 제외 단지 확인 앱 배다른민족', url: APP_URL }).catch(function () {});
    else $('btnCopyUrl').click();
  };

  // ---------- ◀ 옆 바로가기 판 (엣지 패널처럼) ----------
  var FEATS = [ // 이 앱 기능
    { k: 'cam', name: '카메라', ic: '📷' }, { k: 'nav', name: '길안내', ic: '🧭' }, { k: 'check', name: '천룡인', img: 'chunryong.svg?v=18' },
    { k: 'paste', name: '붙여넣기', ic: '📋' }, { k: 'code', name: '현관 비번', ic: '🔑' },
    { k: 'here', name: '여기 제외', ic: '📍' }, { k: 'torch', name: '손전등', ic: '🔦' },
    { k: 'money', name: '수입 장부', ic: '💰' }, { k: 'list', name: '내 목록', ic: '📝' }, { k: 'share', name: '나누기·QR', ic: '📱' },
    { k: 'wx', name: '날씨·비', ic: '🌦' }, { k: 'lotto', name: '로또 번호', ic: '🎱' }, { k: 'gas', name: '주변 주유소', ic: '⛽' },
    { k: 'help', name: '도움말', ic: '❓' },
    { k: 'set', name: '설정', ic: '⚙️' }, { k: 'home', name: '첫 화면', ic: '🏠' }
  ];
  // 🔒 홍익인간 (주인장 전용) — 이 폰에서 비밀번호를 한 번 맞힌 뒤에만 아이콘이 생겨요. 내용은 hongik.enc.js 에 잠겨 있어요.
  var HONGIK = localStorage.getItem('exclDanji.hongik') === '1';
  if (HONGIK) FEATS.push({ k: 'hongik', name: '홍익인간', img: 'hongik.svg?v=1' });
  var APP_PRESETS = [ // 다른 앱 (플레이스토어에서 확인한 패키지 이름, 2026-12-10)
    { id: 'com.woowahan.bros', name: '배민커넥트', ic: '🛵' },
    { id: 'com.coupang.mobile.eats.courier', name: '쿠팡이츠', ic: '🚚' },
    { id: 'com.oceangalaxy.camera.new', name: '타임마크', ic: '⏱' },
    { id: 'com.nhn.android.nmap', name: '네이버지도', ic: '🗺' },
    { id: 'net.daum.android.map', name: '카카오맵', ic: '🧭' },
    { id: 'com.skt.tmap.ku', name: '티맵', ic: '🚗' },
    // 2026-12-11 추가 (플레이스토어에서 확인)
    { id: 'kr.go.kma.weatherapp', name: '기상청 날씨', ic: '🌦' }, { id: 'cheehoon.ha.particulateforecaster', name: '미세미세', ic: '😷' },
    { id: 'com.windyty.android', name: 'Windy 바람', ic: '🌬' }, { id: 'com.lge.opinet', name: '오피넷', ic: '⛽' },
    { id: 'com.hyundaioilbank.android', name: '현대오일뱅크', ic: '⛽' }, { id: 'com.gscaltex.energyplus', name: 'GS칼텍스', ic: '⛽' },
    { id: 'kr.go.nts.android', name: '손택스(홈택스)', ic: '🧾' }, { id: 'kr.co.buildup.baedaltok', name: '배달톡', ic: '💬' },
    { id: 'com.realbyteapps.moneymanagerfree', name: '편한가계부', ic: '📒' }, { id: 'com.rainist.banksalad2', name: '뱅크샐러드', ic: '🥗' },
    { id: 'viva.republica.toss', name: '토스', ic: '💙' }, { id: 'com.kakaopay.app', name: '카카오페이', ic: '💛' },
    { id: 'com.naverfin.payapp', name: '네이버페이', ic: '💚' }, { id: 'com.kakao.talk', name: '카카오톡', ic: '🗨' },
    { id: 'com.google.android.apps.maps', name: '구글 지도', ic: '🌍' }, { id: 'com.digibites.accubattery', name: '배터리', ic: '🔋' }
  ];
  var APP_KEY = 'exclDanji.apps.v1', SIDE_KEY = 'exclDanji.side.v1';
  var myApps, sideSel; // myApps = 링크로 넣은 다른 앱, sideSel = 옆에 보낼 것 (순서대로) 'f:cam' / 'a:패키지'
  try { myApps = JSON.parse(localStorage.getItem(APP_KEY)); } catch (e) { myApps = null; }
  try { sideSel = JSON.parse(localStorage.getItem(SIDE_KEY)); } catch (e) { sideSel = null; }
  if (!Array.isArray(myApps)) myApps = [];
  myApps = myApps.filter(function (a) { return a && a.id && !APP_PRESETS.some(function (p) { return p.id === a.id; }); });
  if (!Array.isArray(sideSel)) sideSel = ['f:cam', 'f:nav', 'f:money', 'f:wx', 'f:gas', 'f:check', 'f:paste', 'f:code', 'f:here', 'f:torch', 'f:home',
    'a:com.woowahan.bros', 'a:com.coupang.mobile.eats.courier', 'a:com.nhn.android.nmap', 'a:net.daum.android.map'];
  // 2026-12-11 사용자: '수입 장부를 옆 바로가기에 넣어줘' → 이미 쓰던 폰에도 한 번 넣어 줌 (길안내 다음 자리)
  if (!localStorage.getItem('exclDanji.side.mig1')) {
    if (sideSel.indexOf('f:money') < 0) { var at = sideSel.indexOf('f:nav'); sideSel.splice(at >= 0 ? at + 1 : Math.min(1, sideSel.length), 0, 'f:money'); }
    localStorage.setItem('exclDanji.side.mig1', '1'); localStorage.setItem(SIDE_KEY, JSON.stringify(sideSel));
  }
  // 2026-12-11 사용자: '날씨, 주유소 등등' → 옆 바로가기에 한 번 넣어 줌
  if (!localStorage.getItem('exclDanji.side.mig2')) {
    ['f:gas', 'f:wx'].forEach(function (k) { if (sideSel.indexOf(k) < 0) { var at = sideSel.indexOf('f:money'); sideSel.splice(at >= 0 ? at + 1 : sideSel.length, 0, k); } });
    localStorage.setItem('exclDanji.side.mig2', '1'); localStorage.setItem(SIDE_KEY, JSON.stringify(sideSel));
  }
  function saveSide() { localStorage.setItem(SIDE_KEY, JSON.stringify(sideSel)); localStorage.setItem(APP_KEY, JSON.stringify(myApps)); }
  function escH(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function catalog() {
    return FEATS.map(function (f) { return { key: 'f:' + f.k, name: f.name, ic: f.ic, img: f.img, kind: '이 앱' }; })
      .concat(APP_PRESETS.concat(myApps).map(function (a) { return { key: 'a:' + a.id, id: a.id, name: a.name, ic: a.ic || '📱', kind: '다른 앱', mine: !APP_PRESETS.some(function (p) { return p.id === a.id; }) }; }));
  }
  function find(key) { return catalog().filter(function (c) { return c.key === key; })[0]; }
  function icon(c) { return c.img ? '<img src="' + c.img + '" alt="">' : escH(c.ic); }
  function renderSide() {
    sideSel = sideSel.filter(find);
    $('sdGrid').innerHTML = sideSel.map(function (k) {
      var c = find(k);
      return '<button data-key="' + escH(k) + '" class="' + (k === 'f:torch' && torchStream ? 'on' : '') + '" title="' + escH(c.name) + (c.kind === '다른 앱' ? ' 앱을 열어요' : '') + '"><span>' + icon(c) + '</span>' + escH(c.name) + '</button>';
    }).join('') || '<p class="sd-none">⚙️ 설정에서 넣어요</p>';
    var row = function (c, act) {
      var i = sideSel.indexOf(c.key);
      return '<li><span class="sl-ic">' + icon(c) + '</span><span class="sl-nm">' + escH(c.name) + ' <small>' + c.kind + '</small></span>' +
        '<button type="button" class="mini star' + (pins.indexOf(c.key) >= 0 ? ' on' : '') + '" data-pin="' + escH(c.key) + '" title="⭐ 누르면 화면 왼쪽 밖에 늘 떠 있게 해요 (다시 누르면 들어가요)">' + (pins.indexOf(c.key) >= 0 ? '★' : '☆') + '</button>' +
        (act === 'del' ? (i > 0 ? '<button type="button" class="mini" data-up="' + escH(c.key) + '" title="한 칸 위로 올려요">▲</button>' : '') +
          '<button type="button" class="mini" data-del="' + escH(c.key) + '" title="옆 바로가기에서 빼요">제거</button>'
          : '<button type="button" class="mini primary" data-add="' + escH(c.key) + '" title="옆 바로가기에 넣어요">추가</button>' +
            (c.mine ? '<button type="button" class="mini danger" data-forget="' + escH(c.key) + '" title="목록에서 이 앱을 지워요">지우기</button>' : '')) + '</li>';
    };
    $('sideSelList').innerHTML = sideSel.map(function (k) { return row(find(k), 'del'); }).join('') || '<li class="note">아직 없어요. 아래에서 [추가]를 누르세요.</li>';
    $('sideSelN').textContent = fmt(sideSel.length);
    $('sideAllList').innerHTML = catalog().filter(function (c) { return sideSel.indexOf(c.key) < 0; }).map(function (c) { return row(c, 'add'); }).join('') || '<li class="note">모두 넣었어요.</li>';
    // ⭐ 밖으로 뺀 즐겨찾기 → 화면 왼쪽 가장자리에 늘 떠 있음
    pins = pins.filter(find);
    $('pinDock').innerHTML = pins.map(function (k) {
      var c = find(k);
      return '<button data-key="' + escH(k) + '" class="' + (k === 'f:torch' && torchStream ? 'on' : '') + '" title="' + escH(c.name) + ' (⭐ 즐겨찾기)" aria-label="' + escH(c.name) + '">' + icon(c) + '</button>';
    }).join('');
    $('pinDock').hidden = !pins.length;
    document.querySelectorAll('#sdGrid [data-key]').forEach(function (b) { b.classList.toggle('pinned', pins.indexOf(b.dataset.key) >= 0); });
    $('pinN').textContent = fmt(pins.length);
    renderHome();
  }
  // ---------- 🏠 첫 화면 = 폰 홈 화면처럼 아이콘 ----------
  var HOME_KEY = 'exclDanji.home.v1', homeSel;
  try { homeSel = JSON.parse(localStorage.getItem(HOME_KEY)); } catch (e) { homeSel = null; }
  if (!Array.isArray(homeSel)) homeSel = ['f:lotto', 'f:cam', 'f:check', 'f:nav', 'f:money', 'f:wx', 'f:gas', 'f:code', 'f:list',
    'a:com.woowahan.bros', 'a:com.coupang.mobile.eats.courier', 'a:com.nhn.android.nmap', 'f:here', 'f:share', 'f:help', 'f:set'];
  var HCOL = { 'f:cam': '#2b4a6f', 'f:check': '#7a2a22', 'f:nav': '#2f6b4f', 'f:money': '#9a6a12', 'f:wx': '#0f6e56', 'f:gas': '#a5521b',
    'f:code': '#5b4a7a', 'f:list': '#44546a', 'f:here': '#8a3b55', 'f:share': '#2d6f80', 'f:help': '#6b6b66', 'f:set': '#55524c',
    'f:paste': '#44546a', 'f:lotto': '#b8860b', 'f:torch': '#6b5a1f', 'f:home': '#1d2b45', 'f:hongik': '#cfe4fa' };
  function saveHome() { localStorage.setItem(HOME_KEY, JSON.stringify(homeSel)); }
  // 🎱 로또 번호 (2026-12-15 사용자: "카메라 앞에 배치해주고") — 이미 첫 화면을 쓰던 폰에도 한 번 카메라 앞에 넣어 줌
  if (!localStorage.getItem('exclDanji.home.lotto')) {
    if (homeSel.indexOf('f:lotto') < 0) { var ci = homeSel.indexOf('f:cam'); homeSel.splice(ci >= 0 ? ci : 0, 0, 'f:lotto'); }
    localStorage.setItem('exclDanji.home.lotto', '1'); saveHome();
  }
  function renderHome() {
    homeSel = homeSel.filter(find);
    var badge = { 'f:list': items.length, 'f:code': codes.length };
    $('homeGrid').innerHTML = homeSel.map(function (k) {
      var c = find(k), col = HCOL[k] || (c.kind === '다른 앱' ? '#ffffff' : '#44546a');
      return '<button data-key="' + escH(k) + '" title="' + escH(c.name) + (c.kind === '다른 앱' ? ' 앱을 열어요' : '') + '">' +
        '<span class="hic' + (col === '#ffffff' ? ' light' : '') + '" style="background:' + col + '">' + icon(c) +
        (badge[k] ? '<em>' + fmt(badge[k]) + '</em>' : '') + '</span><span class="hl">' + escH(c.name) + '</span></button>';
    }).join('') + '<button data-hedit="1" title="첫 화면에 기능 · 앱을 넣고 빼요 (설정)"><span class="hic light plus">＋</span><span class="hl">넣기·빼기</span></button>';
    var row = function (c, act) {
      var i = homeSel.indexOf(c.key);
      return '<li><span class="sl-ic">' + icon(c) + '</span><span class="sl-nm">' + escH(c.name) + ' <small>' + c.kind + '</small></span>' +
        (act === 'del' ? (i > 0 ? '<button type="button" class="mini" data-hup="' + escH(c.key) + '" title="한 칸 앞으로 옮겨요">▲</button>' : '') +
          '<button type="button" class="mini" data-hdel="' + escH(c.key) + '" title="첫 화면에서 빼요">빼기</button>'
          : '<button type="button" class="mini primary" data-hadd="' + escH(c.key) + '" title="첫 화면 끝에 넣어요">넣기</button>') + '</li>';
    };
    $('homeSelList').innerHTML = homeSel.map(function (k) { return row(find(k), 'del'); }).join('') || '<li class="note">비어 있어요. 아래에서 넣어 주세요.</li>';
    $('homeSelN').textContent = fmt(homeSel.length);
    $('homeAllList').innerHTML = catalog().filter(function (c) { return homeSel.indexOf(c.key) < 0 && c.key !== 'f:home'; }).map(function (c) { return row(c, 'add'); }).join('') || '<li class="note">모두 넣었어요.</li>';
  }
  // 꾹 눌러 끌기: 오른쪽 ◀ 가장자리에 놓으면 옆 바로가기에 넣기 · 다른 아이콘 위에 놓으면 자리 바꾸기
  var drag = null, dragJust = false;
  $('homeGrid').addEventListener('pointerdown', function (e) {
    var b = e.target.closest('button[data-key]'); if (!b) return;
    var sx = e.clientX, sy = e.clientY;
    drag = { b: b, key: b.dataset.key, on: false, sx: sx, sy: sy, id: e.pointerId };
    drag.t = setTimeout(function () {
      if (!drag) return;
      drag.on = true; if (navigator.vibrate) navigator.vibrate(30);
      var g = b.querySelector('.hic').cloneNode(true); g.className += ' hghost'; document.body.appendChild(g); drag.g = g;
      document.body.classList.add('hdragging'); b.classList.add('hsrc');
      moveGhost(sx, sy);
    }, 380);
  });
  function moveGhost(x, y) {
    if (!drag || !drag.g) return;
    drag.g.style.left = (x - 30) + 'px'; drag.g.style.top = (y - 30) + 'px';
    var hot = x > window.innerWidth - 70;
    document.body.classList.toggle('hdrop-side', hot);
    document.querySelectorAll('#homeGrid .hover').forEach(function (n) { n.classList.remove('hover'); });
    if (!hot) { drag.g.style.visibility = 'hidden'; var el = document.elementFromPoint(x, y); drag.g.style.visibility = '';
      var over = el && el.closest('#homeGrid button[data-key]'); if (over && over !== drag.b) over.classList.add('hover'); }
  }
  window.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (!drag.on) { if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 12) { clearTimeout(drag.t); drag = null; } return; }
    e.preventDefault(); moveGhost(e.clientX, e.clientY);
  }, { passive: false });
  function endDrag(e, cancel) {
    if (!drag) return;
    clearTimeout(drag.t);
    if (drag.on) {
      dragJust = true; setTimeout(function () { dragJust = false; }, 300);
      var k = drag.key, c = find(k);
      if (!cancel && e.clientX > window.innerWidth - 70) {
        if (sideSel.indexOf(k) < 0) { sideSel.push(k); saveSide(); renderSide(); toast('◀ ' + c.name + ' 을(를) 옆 바로가기에 넣었어요'); }
        else toast(c.name + ' 은(는) 이미 옆 바로가기에 있어요');
      } else if (!cancel) {
        drag.g.style.visibility = 'hidden'; var el = document.elementFromPoint(e.clientX, e.clientY);
        var over = el && el.closest('#homeGrid button[data-key]');
        if (over && over.dataset.key !== k) {
          homeSel.splice(homeSel.indexOf(k), 1); homeSel.splice(homeSel.indexOf(over.dataset.key), 0, k);
          saveHome(); renderHome(); toast('자리를 옮겼어요');
        }
      }
      if (drag.g) drag.g.remove();
      document.body.classList.remove('hdragging', 'hdrop-side');
      document.querySelectorAll('#homeGrid .hsrc,#homeGrid .hover').forEach(function (n) { n.classList.remove('hsrc', 'hover'); });
    }
    drag = null;
  }
  window.addEventListener('pointerup', function (e) { endDrag(e); });
  window.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  $('homeGrid').addEventListener('contextmenu', function (e) { e.preventDefault(); });
  $('homeGrid').addEventListener('click', function (e) {
    if (dragJust) { e.preventDefault(); return; }
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.hedit) { showTab('set'); setTimeout(function () { $('homeSelList').scrollIntoView({ block: 'center' }); }, 50); return; }
    if (b.dataset.key) runKey(b.dataset.key);
  });
  $('tab-set').addEventListener('click', function (e) {
    var b = e.target.closest('[data-hadd],[data-hdel],[data-hup]'); if (!b) return;
    if (b.dataset.hadd) { homeSel.push(b.dataset.hadd); toast('첫 화면에 넣었어요'); }
    if (b.dataset.hdel) homeSel.splice(homeSel.indexOf(b.dataset.hdel), 1);
    if (b.dataset.hup) { var i = homeSel.indexOf(b.dataset.hup); homeSel.splice(i - 1, 0, homeSel.splice(i, 1)[0]); }
    saveHome(); renderHome();
  });
  var PIN_KEY = 'exclDanji.pin.v1', pins;
  try { pins = JSON.parse(localStorage.getItem(PIN_KEY)) || []; } catch (e) { pins = []; }
  function togglePin(k) {
    var i = pins.indexOf(k), c = find(k);
    if (i >= 0) { pins.splice(i, 1); toast('⭐ ' + c.name + ' 을(를) 안으로 넣었어요'); }
    else { if (pins.length >= 8) { toast('밖으로는 8개까지 뺄 수 있어요.'); return; } pins.push(k); toast('⭐ ' + c.name + ' 을(를) 왼쪽 밖으로 뺐어요'); }
    localStorage.setItem(PIN_KEY, JSON.stringify(pins)); renderSide();
  }
  $('sdPinMode').onclick = function () {
    var on = !document.body.classList.contains('pinmode');
    document.body.classList.toggle('pinmode', on);
    this.textContent = on ? '✅ 다 골랐어요' : '⭐ 밖으로 빼기';
    if (on) toast('누르는 아이콘이 바로 왼쪽 밖에 나와요. 다시 누르면 들어가요');
  };
  $('pinDock').addEventListener('click', function (e) { var b = e.target.closest('[data-key]'); if (b) runKey(b.dataset.key); });
  function launchApp(id) { // 폰에 깔린 앱을 열기만 함 (앱 안은 건드리지 않음). 없으면 플레이스토어
    var store = 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(id);
    if (!/android/i.test(navigator.userAgent)) { window.open(store, '_blank'); toast('앱 바로 열기는 안드로이드 폰에서 돼요.'); return; }
    location.href = 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=' + id +
      ';S.browser_fallback_url=' + encodeURIComponent(store) + ';end';
  }
  function sideOpen(on) { document.body.classList.toggle('sideopen', on); $('sideBack').hidden = !on; }
  $('sideTab').onclick = function () { sideOpen(!document.body.classList.contains('sideopen')); };
  $('sideBack').onclick = function () { sideOpen(false); };
  $('sdGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-key]'); if (!b) return;
    if (document.body.classList.contains('pinmode')) { togglePin(b.dataset.key); return; }
    runKey(b.dataset.key);
  });
  function runKey(k) {
    if (k === 'f:torch') { quickTorch(); return; }
    sideOpen(false);
    if (k.indexOf('a:') === 0) { launchApp(k.slice(2)); return; }
    k = k.slice(2);
    if (k === 'cam') openCam();
    else if (k === 'nav') navClipboard();
    else if (k === 'paste') { showTab('check'); $('btnPaste').click(); }
    else if (k === 'code') { showTab('code'); $('btnCNear').click(); }
    else if (k === 'here') addHere();
    else if (k === 'wx') weatherNow();
    else if (k === 'gas') gasNear();
    else if (k === 'hongik') location.href = 'hongik.html';
    else showTab(k);
  }
  // 첫 화면 '배다른민족' 이름을 빨리 5번 누르면 → 홍익인간 잠금 화면 (주인장 입구)
  (function () {
    var nm = document.querySelector('.hm-name'), taps = [];
    if (!nm) return;
    nm.addEventListener('click', function () {
      var now = Date.now(); taps = taps.filter(function (t) { return now - t < 2000; }); taps.push(now);
      if (taps.length >= 5) { taps = []; location.href = 'hongik.html'; }
    });
  })();
  if (HONGIK && !localStorage.getItem('exclDanji.hongik.home')) { // 처음 열린 폰: 첫 화면 맨 앞에 한 번 넣어 줌
    localStorage.setItem('exclDanji.hongik.home', '1');
    if (homeSel.indexOf('f:hongik') < 0) { homeSel.unshift('f:hongik'); saveHome(); renderHome(); }
  }
  // ---------- 🌦 날씨·비 (Open-Meteo · 위치는 약 1km 단위로만 보냄) ----------
  function quickPos() {
    return new Promise(function (ok, bad) {
      if (!navigator.geolocation) { bad({ code: 9 }); return; }
      navigator.geolocation.getCurrentPosition(function (p) { ok({ lat: p.coords.latitude, lng: p.coords.longitude }); }, bad, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
    });
  }
  var WX = { 0: ['☀️', '맑음'], 1: ['🌤', '대체로 맑음'], 2: ['⛅', '구름 조금'], 3: ['☁️', '흐림'], 45: ['🌫', '안개'], 48: ['🌫', '안개'],
    51: ['🌦', '이슬비'], 53: ['🌦', '이슬비'], 55: ['🌦', '이슬비'], 61: ['🌧', '비'], 63: ['🌧', '비'], 65: ['🌧', '큰비'], 66: ['🌧', '어는 비'], 67: ['🌧', '어는 비'],
    71: ['🌨', '눈'], 73: ['🌨', '눈'], 75: ['❄️', '큰눈'], 77: ['🌨', '싸락눈'], 80: ['🌦', '소나기'], 81: ['🌧', '소나기'], 82: ['⛈', '센 소나기'],
    85: ['🌨', '눈 소나기'], 86: ['❄️', '눈 소나기'], 95: ['⛈', '뇌우'], 96: ['⛈', '뇌우'], 99: ['⛈', '뇌우'] };
  function weatherNow() {
    $('wxBody').innerHTML = '<p class="note">📍 위치 찾는 중…</p>'; $('wxDlg').showModal();
    quickPos().then(function (p) {
      $('wxBody').innerHTML = '<p class="note">🌦 날씨 받는 중…</p>';
      var u = 'https://api.open-meteo.com/v1/forecast?latitude=' + p.lat.toFixed(2) + '&longitude=' + p.lng.toFixed(2) +
        '&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code' +
        '&forecast_hours=8&timezone=Asia%2FSeoul&wind_speed_unit=ms';
      return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); });
    }).then(function (j) {
      var c = j.current, w = WX[c.weather_code] || ['🌡', ''], h = j.hourly;
      var rainAt = -1;
      for (var i = 0; i < h.time.length; i++) if (h.precipitation_probability[i] >= 60 || h.precipitation[i] >= 0.5) { rainAt = i; break; }
      var warn = rainAt < 0 ? '<p class="wx-ok">👍 앞으로 8시간 비 소식 없어요</p>'
        : '<p class="wx-warn">☔ ' + (rainAt === 0 ? '지금' : +h.time[rainAt].slice(11, 13) + '시쯤') + ' 비 예보 — 우비 챙기세요</p>';
      if (c.wind_speed_10m >= 9) warn += '<p class="wx-warn">🌬 바람이 세요 (초속 ' + Math.round(c.wind_speed_10m) + 'm) — 오토바이 조심</p>';
      $('wxBody').innerHTML = '<div class="wx-now"><span class="wx-ic">' + w[0] + '</span><b>' + Math.round(c.temperature_2m) + '°</b><span>' + w[1] +
        '<br><small>체감 ' + Math.round(c.apparent_temperature) + '° · 바람 ' + Math.round(c.wind_speed_10m) + 'm/s</small></span></div>' + warn +
        '<div class="wx-hrs">' + h.time.map(function (t, i) {
          var x = WX[h.weather_code[i]] || ['', ''];
          return '<div><small>' + +t.slice(11, 13) + '시</small><span>' + x[0] + '</span><b>' + Math.round(h.temperature_2m[i]) + '°</b><small class="' + (h.precipitation_probability[i] >= 60 ? 'rain' : '') + '">☂' + h.precipitation_probability[i] + '%</small></div>';
        }).join('') + '</div><p class="note">자료: Open-Meteo (기상청과 조금 다를 수 있어요)</p>';
    }).catch(function (err) {
      $('wxBody').innerHTML = '<p class="note">' + (err && err.code ? placeError(err) : '날씨를 못 받았어요. 인터넷을 확인하고 다시 눌러 주세요.') + '</p>';
    });
  }
  $('wxDlg').addEventListener('click', function (e) {
    if (e.target.closest('[data-wx=close]') || e.target === this) this.close();
    if (e.target.closest('[data-wx=kma]')) { this.close(); launchApp('kr.go.kma.weatherapp'); }
  });
  // ---------- ⛽ 주변 주유소 ----------
  //   2026-12-17 사용자: "주유소마다 가격비교하는 것도 넣어줘" → 창에서 주변 주유소 기름값을 싼 순서 · 가까운 순서로 비교
  //   값은 오피넷(한국석유공사)에서 horogos.com/api/gas 가 받아 줌 · 위치는 약 100m 단위로만 보냄 · 못 받으면 예전처럼 카카오맵
  var GAS_API = 'https://horogos.com/api/gas', GAS_KEY = 'exclDanji.gas.v1';
  var gasSt = { fuel: 'B027', sort: '1', r: '3000' };
  try { var gs = JSON.parse(localStorage.getItem(GAS_KEY)); if (gs && gs.fuel) gasSt = gs; } catch (e) {}
  function gasMap() {
    var web = 'https://m.map.kakao.com/actions/searchView?q=' + encodeURIComponent('주유소');
    if (!/android/i.test(navigator.userAgent)) { window.open(web, '_blank'); return; }
    toast('⛽ 카카오맵에서 주변 주유소를 열어요');
    quickPos().then(function (p) { return '&p=' + p.lat.toFixed(5) + ',' + p.lng.toFixed(5); }, function () { return ''; }).then(function (pp) {
      location.href = 'intent://search?q=' + encodeURIComponent('주유소') + pp + '#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=' + encodeURIComponent(web) + ';end';
    });
  }
  function gasMark() {
    [].forEach.call($('gasFuel').children, function (b) { b.classList.toggle('on', b.dataset.fuel === gasSt.fuel); });
    [].forEach.call($('gasOpt').querySelectorAll('[data-sort]'), function (b) { b.classList.toggle('on', b.dataset.sort === gasSt.sort); });
    $('gasR').value = gasSt.r;
  }
  var gasList = [];
  function gasNear() {
    gasMark(); if (!$('gasDlg').open) $('gasDlg').showModal();
    try { localStorage.setItem(GAS_KEY, JSON.stringify(gasSt)); } catch (e) {}
    $('gasBody').innerHTML = '<p class="note">📍 위치 찾는 중…</p>';
    quickPos().then(function (p) {
      $('gasBody').innerHTML = '<p class="note">⛽ 기름값 받는 중…</p>';
      return fetch(GAS_API + '?lat=' + p.lat.toFixed(3) + '&lng=' + p.lng.toFixed(3) + '&fuel=' + gasSt.fuel + '&sort=' + gasSt.sort + '&r=' + gasSt.r)
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); });
    }).then(function (j) {
      gasList = j.list || [];
      if (!gasList.length) { $('gasBody').innerHTML = '<p class="note">' + (+gasSt.r / 1000) + 'km 안에 ' + escH(j.fuelName) + ' 파는 주유소가 없어요. 거리를 늘려 보세요.</p>'; return; }
      var prices = gasList.map(function (s) { return s.price; }), lo = Math.min.apply(null, prices),
        avg = Math.round(prices.reduce(function (a, b) { return a + b; }, 0) / prices.length);
      $('gasBody').innerHTML = '<p class="note">' + escH(j.fuelName) + ' · ' + gasList.length + '곳 · 가장 싼 곳 <b>' + fmt(lo) + '원</b> · 평균 ' + fmt(avg) + '원</p>' +
        '<ul class="gas-list">' + gasList.map(function (s, i) {
          var d = s.price - lo;
          return '<li data-i="' + i + '"' + (s.price === lo ? ' class="best"' : '') + '><span class="rk">' + (s.price === lo ? '👑' : i + 1) + '</span>' +
            '<span class="nm"><b>' + escH(s.name) + '</b><small>' + escH(s.brand) + ' · ' + (s.dist >= 1000 ? (s.dist / 1000).toFixed(1) + 'km' : s.dist + 'm') + '</small></span>' +
            '<span class="pr">' + fmt(s.price) + '원<small class="' + (d ? 'up' : '') + '">' + (d ? '+' + fmt(d) + '원' : '최저') + '</small></span></li>';
        }).join('') + '</ul><p class="note">누르면 그 주유소로 길안내 · 자료: ' + escH(j.src || '오피넷') + ' (값은 조금 늦을 수 있어요)</p>';
    }).catch(function (err) {
      var m = err && err.code ? placeError(err) : (err && err.error === 'nokey' ? '기름값 비교는 준비 중이에요 (오피넷 열쇠 넣기 전).' : '기름값을 못 받았어요. 인터넷을 확인하고 다시 눌러 주세요.');
      $('gasBody').innerHTML = '<p class="note">' + m + '</p><p class="note">아래 <b>지도에서 보기</b>로 카카오맵을 열 수 있어요.</p>';
    });
  }
  $('gasDlg').addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest('[data-gas=close]') || t === this) { this.close(); return; }
    if (t.closest('[data-gas=map]')) { this.close(); gasMap(); return; }
    var f = t.closest('[data-fuel]'); if (f) { gasSt.fuel = f.dataset.fuel; gasNear(); return; }
    var o = t.closest('[data-sort]'); if (o) { gasSt.sort = o.dataset.sort; gasNear(); return; }
    var li = t.closest('.gas-list li'); if (li) {
      var s = gasList[+li.dataset.i]; if (!s) return;
      var web = 'https://map.kakao.com/link/to/' + encodeURIComponent(s.name) + ',' + s.lat + ',' + s.lng;
      if (/android/i.test(navigator.userAgent)) location.href = 'intent://route?ep=' + s.lat + ',' + s.lng + '&by=CAR#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=' + encodeURIComponent(web) + ';end';
      else window.open(web, '_blank');
    }
  });
  $('gasR').addEventListener('change', function () { gasSt.r = this.value; gasNear(); });
  $('sdEdit').onclick = function () { sideOpen(false); showTab('set'); setTimeout(function () { $('sideSelList').scrollIntoView({ block: 'start' }); }, 50); };
  $('tab-set').addEventListener('click', function (e) {
    var pb = e.target.closest('[data-pin]'); if (pb) { togglePin(pb.dataset.pin); return; }
    var b = e.target.closest('[data-add],[data-del],[data-up],[data-forget]'); if (!b) return;
    if (b.dataset.add) sideSel.push(b.dataset.add);
    if (b.dataset.del) sideSel.splice(sideSel.indexOf(b.dataset.del), 1);
    if (b.dataset.up) { var i = sideSel.indexOf(b.dataset.up); sideSel.splice(i - 1, 0, sideSel.splice(i, 1)[0]); }
    if (b.dataset.forget) myApps = myApps.filter(function (a) { return 'a:' + a.id !== b.dataset.forget; });
    saveSide(); renderSide();
  });
  $('appAddLink').onclick = function () {
    var v = $('appLink').value.trim();
    var m = v.match(/[?&]id=([A-Za-z0-9_.]+)/) || v.match(/^([A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+)$/);
    if (!m) { toast('플레이스토어 앱 링크를 붙여 넣어 주세요.'); return; }
    var id = m[1], nm = ($('appName').value.trim() || id.split('.').pop()).slice(0, 12);
    if (!find('a:' + id)) myApps.push({ id: id, name: nm, ic: '📱' });
    if (sideSel.indexOf('a:' + id) < 0) sideSel.push('a:' + id);
    saveSide(); renderSide();
    $('appLink').value = ''; $('appName').value = ''; toast('옆 바로가기에 넣었어요: ' + nm);
  };
  // 🔦 손전등만 켜기 (뒤 카메라 불빛 · 이 앱이 켜져 있는 동안)
  var torchStream = null;
  function quickTorch() {
    if (torchStream) { torchStream.getTracks().forEach(function (t) { t.stop(); }); torchStream = null; renderSide(); toast('손전등 껐어요'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('이 폰은 앱 안 손전등이 안 돼요.'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: 'environment' } } }).then(function (s) {
      var tr = s.getVideoTracks()[0], caps = tr.getCapabilities ? tr.getCapabilities() : {};
      if (!caps.torch) { s.getTracks().forEach(function (t) { t.stop(); }); toast('이 폰은 앱 안 손전등이 안 돼요.'); return; }
      return tr.applyConstraints({ advanced: [{ torch: true }] }).then(function () { torchStream = s; renderSide(); toast('🔦 손전등 켰어요 (다시 누르면 꺼져요)'); });
    }).catch(function () { toast('손전등을 켜지 못했어요. 카메라 허용을 확인해 주세요.'); });
  }

  // ---------- 💰 수입 장부 (직접 적기 · 이 폰에만) ----------
  var MONEY_KEY = 'exclDanji.money.v1';
  var PLAT = { baemin: '🛵 배민', coupang: '🚚 쿠팡', yogiyo: '🍽 요기요', etc: '➕ 기타' };
  var money; try { money = JSON.parse(localStorage.getItem(MONEY_KEY)) || []; } catch (e) { money = []; }
  var mPlat = localStorage.getItem('exclDanji.mPlat') || 'baemin', mRange = 'day';
  function saveMoney() { localStorage.setItem(MONEY_KEY, JSON.stringify(money)); }
  function won(n) { return fmt(n) + '원'; }
  function dayStart(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); }
  function rangeStart(r) {
    var now = new Date();
    if (r === 'day') return dayStart(now);
    if (r === 'week') { var w = new Date(dayStart(now)); w.setDate(w.getDate() - ((w.getDay() + 6) % 7)); return w.getTime(); } // 월요일부터
    if (r === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return 0;
  }
  function inRange(r) { var s = rangeStart(r); return money.filter(function (m) { return m.t >= s; }); }
  function total(list) { return list.reduce(function (a, m) { return a + m.a; }, 0); }
  function renderMoney() {
    var td = inRange('day');
    $('mToday').textContent = won(total(td)); $('mTodayN').textContent = fmt(td.length) + '건';
    $('mWeek').textContent = won(total(inRange('week'))); $('mMonth').textContent = won(total(inRange('month')));
    $('hMoney').textContent = '오늘 ' + won(total(td));
    document.querySelectorAll('#mPlat .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.p === mPlat); });
    document.querySelectorAll('#mRange .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.r === mRange); });
    // 자주 넣은 금액 (이 앱 기준 최근 많이 쓴 것) · 처음엔 보기 금액
    var cnt = {}; money.slice(-200).forEach(function (m) { if (m.p === mPlat) cnt[m.a] = (cnt[m.a] || 0) + 1; });
    var qs = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 6).map(Number);
    [3000, 3500, 4000, 4500, 5000, 6000].forEach(function (a) { if (qs.length < 6 && qs.indexOf(a) < 0) qs.push(a); });
    qs.sort(function (a, b) { return a - b; });
    $('mQuick').innerHTML = qs.map(function (a) { return '<button type="button" data-qa="' + a + '" title="' + won(a) + '을 바로 넣어요">' + fmt(a) + '</button>'; }).join('');
    var list = inRange(mRange), byP = {};
    list.forEach(function (m) { byP[m.p] = (byP[m.p] || 0) + m.a; });
    var days = {}; list.forEach(function (m) { days[dayStart(m.t)] = 1; });
    var nd = Object.keys(days).length;
    $('mSum').innerHTML = '<div class="ms-big">합계 <b>' + won(total(list)) + '</b> <small>' + fmt(list.length) + '건' +
      (list.length ? ' · 한 건 평균 ' + won(Math.round(total(list) / list.length)) : '') + (mRange !== 'day' && nd ? ' · 하루 평균 ' + won(Math.round(total(list) / nd)) : '') + '</small></div>' +
      Object.keys(PLAT).filter(function (p) { return byP[p]; }).map(function (p) {
        return '<div class="ms-row"><span>' + PLAT[p] + '</span><b>' + won(byP[p]) + '</b><small>' + fmt(list.filter(function (m) { return m.p === p; }).length) + '건</small></div>';
      }).join('');
    var show = list.slice().reverse().slice(0, 300);
    $('mList').innerHTML = show.map(function (m) {
      var d = new Date(m.t);
      var when = (mRange === 'day' ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ') + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      return '<li><span class="ml-t">' + when + '</span><span class="ml-p">' + PLAT[m.p] + '</span><b>' + won(m.a) + '</b>' +
        (m.m ? '<small class="ml-m">' + esc(m.m) + '</small>' : '') +
        '<button type="button" class="mini" data-mdel="' + m.id + '" title="이 건을 장부에서 지워요">지우기</button></li>';
    }).join('') || '<li class="note">아직 적은 것이 없어요.</li>';
  }
  function addMoney(a) {
    a = Math.round(+a || 0);
    if (a <= 0) { toast('금액을 적어 주세요.'); $('mAmt').focus(); return; }
    if (a > 1000000) { toast('금액이 너무 커요. 다시 확인해 주세요.'); return; }
    money.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: Date.now(), p: mPlat, a: a, m: $('mMemo').value.trim().slice(0, 40) });
    saveMoney(); $('mAmt').value = ''; $('mMemo').value = '';
    renderMoney(); toast('💰 ' + PLAT[mPlat] + ' ' + won(a) + ' 넣었어요 · 오늘 ' + won(total(inRange('day'))));
  }
  $('mAmt').addEventListener('input', function () { var n = this.value.replace(/[^\d]/g, '').slice(0, 7); this.value = n ? fmt(+n) : ''; });
  $('mAmt').addEventListener('keydown', function (e) { if (e.key === 'Enter') addMoney(this.value.replace(/,/g, '')); });
  $('mAdd').onclick = function () { addMoney($('mAmt').value.replace(/,/g, '')); };
  $('mQuick').addEventListener('click', function (e) { var b = e.target.closest('[data-qa]'); if (b) addMoney(b.dataset.qa); });
  $('mPlat').addEventListener('click', function (e) { var c = e.target.closest('[data-p]'); if (!c) return; mPlat = c.dataset.p; localStorage.setItem('exclDanji.mPlat', mPlat); renderMoney(); });
  $('mRange').addEventListener('click', function (e) { var c = e.target.closest('[data-r]'); if (!c) return; mRange = c.dataset.r; renderMoney(); });
  $('mList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mdel]'); if (!b) return;
    var m = money.find(function (x) { return x.id === b.dataset.mdel; }); if (!m) return;
    if (!confirm(PLAT[m.p] + ' ' + won(m.a) + ' 을(를) 지울까요?')) return;
    money = money.filter(function (x) { return x !== m; }); saveMoney(); renderMoney(); toast('지웠어요.');
  });
  $('mCsv').onclick = function () {
    if (!money.length) { toast('아직 적은 것이 없어요.'); return; }
    var rows = [['날짜', '시간', '앱', '금액', '메모']].concat(money.map(function (m) {
      var d = new Date(m.t);
      return [d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()), pad2(d.getHours()) + ':' + pad2(d.getMinutes()), PLAT[m.p].replace(/^\S+\s/, ''), m.a, m.m || ''];
    }));
    var csv = '\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), a = document.createElement('a'), d = new Date();
    a.href = url; a.download = '배다른민족_수입장부_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('📊 장부를 저장했어요 (다운로드 폴더)');
  };

  // ---------- 알림 ----------
  var tt;
  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('show'); }, 2600); }

  // ---------- 공유하기로 받은 주소 ----------
  var p = new URLSearchParams(location.search);
  var shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ').trim();
  if (shared) { $('addr').value = shared; history.replaceState(null, '', location.pathname); showTab('check'); }

  renderList(); renderCodes(); check(); renderSide(); cloudFlush(); renderMoney();

  // ---------- 오프라인 ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  window.__test = { norm: norm, match: match, floorOf: floorOf, navUrl: navUrl, geocode: geocode };
})();
