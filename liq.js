/* RSIngTime · 청산 레이더 (비공개 화면)
   - 코인: 바이빗·OKX·게이트·비트겟은 수집 서버(liq-collector, 아시아)가 24시간 모은 것을 받아 와요.
     바이낸스는 클라우드 서버 접속을 막아서, 이 기기에서 라이징타임이 켜져 있는 동안 휴대폰이 직접 모아요.
     주식·원자재 같은 비코인 선물은 빼요 (바이낸스는 하루 한 번 받는 종목표로 골라요).
     합계에는 수집 시간을 함께 보여줘요 (빠진 시간의 청산은 들어 있지 않아요).
   - 청산 지도: 비트코인 가격대별로 청산될 포지션이 얼마나 몰려 있는지 추정해서 그려요 (수집 서버의 7일치 가격·미결제약정으로 계산).
   - 주식 선물: 하이퍼리퀴드 trade.xyz 의 주식·지수 무기한선물 미결제약정과 펀딩비.
   방문자 수를 탭하면(한 번 연 기기는 라이징타임이 켜질 때) liq-gate.js 가 이 파일을 불러와요. 서버 데이터는 메모리에만 두고 저장하지 않아요. */
(function () {
  'use strict';
  if (window.RSTLiq) return;

  // ═══ 설정 ═══
  var BKT = 5 * 60 * 1000;                  // 5분 단위로 모음
  var KEEP = 24 * 3600 * 1000 + BKT;        // 24시간 + 여유
  var XS = ['BN'];                          // 이 기기에서 직접 모으는 거래소
  var SX = ['BY', 'OK', 'GT', 'BG'];        // 수집 서버가 모으는 거래소
  var ALLX = XS.concat(SX);
  var XNAME = { BN: '바이낸스', BY: '바이빗', OK: 'OKX', GT: '게이트', BG: '비트겟' };
  var XTAG = XNAME;
  var K = { b: 'rst_liq_b', cov: 'rst_liq_cov', feed: 'rst_liq_feed', cfg: 'rst_liq_cfg', mode: 'rst_liq_mode', bntf: 'rst_liq_bntf' };
  var OLD_KEYS = ['rst_liq_okxmeta', 'rst_liq_bybitsyms'];   // 예전 버전이 쓰던 저장값
  var MODE = 'srv1';
  var SRV = 'https://liq-collector.yongki6696.workers.dev';
  var POLL_OPEN = 30000, POLL_BG = 60000;
  // 바이낸스 종목표: 주식·원자재 선물(TradFi)을 골라내는 데 씀. 하루에 한 번 받아요 (압축 약 50KB)
  var BN_INFO = ['https://www.binance.com/fapi/v1/exchangeInfo', 'https://fapi.binance.com/fapi/v1/exchangeInfo'];
  var ALWAYS_COIN = { PAXG: 1, XAUT: 1 };   // 금 토큰은 코인으로 셈 (수집 서버와 같은 규칙)
  var WINS = {
    h1:  { n: 12, agg: 1, label: '1시간',  barLabel: '5분' },
    h4:  { n: 48, agg: 1, label: '4시간',  barLabel: '5분' },
    h24: { n: 48, agg: 6, label: '24시간', barLabel: '30분' }
  };
  var MINS = [0, 10000, 100000, 1000000];
  var THRS = [250000, 500000, 1000000, 2000000, 5000000, 10000000];
  var DEF = { win: 'h1', min: 10000, alert: true, thr: 1000000, sound: false, notif: false, bg: true, tab: 'coin', cat: 'all', hspan: 'd1' };

  // ═══ 유틸 ═══
  function now() { return Date.now(); }
  function $(sel) { return root ? root.querySelector(sel) : null; }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function trimNum(n, d) { var s = n.toFixed(d); return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s; }
  function usd(v) {
    v = +v || 0;
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e9) return s + '$' + trimNum(a / 1e9, a >= 1e10 ? 1 : 2) + 'B';
    if (a >= 1e6) return s + '$' + trimNum(a / 1e6, a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2) + 'M';
    if (a >= 1e3) return s + '$' + trimNum(a / 1e3, a >= 1e5 ? 0 : 1) + 'K';
    return s + '$' + Math.round(a);
  }
  function px(p) {
    p = +p;
    if (!(p > 0)) return '—';
    if (p >= 1000) return p.toLocaleString('en-US', { maximumFractionDigits: 1 });
    if (p >= 1) return p.toLocaleString('en-US', { maximumFractionDigits: 3 });
    return String(+p.toPrecision(4));
  }
  function pct(v, d) { return (v > 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hms(t) { var d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function hm(t) { var d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function dur(ms) {
    var m = Math.round(ms / 60000);
    if (m < 1) return Math.max(0, Math.round(ms / 1000)) + '초';
    if (m < 60) return m + '분';
    var h = Math.floor(m / 60), r = m % 60;
    return h + '시간' + (r ? ' ' + r + '분' : '');
  }
  function ago(t) {
    if (!t) return '';
    var s = Math.max(0, Math.round((now() - t) / 1000));
    if (s < 60) return s + '초 전';
    if (s < 3600) return Math.round(s / 60) + '분 전';
    return Math.round(s / 3600) + '시간 전';
  }
  // 거래소마다 다른 심볼을 코인 이름으로 맞춤: BTCUSDT, BTC-USDT-SWAP, 1000PEPEUSDT, SHIB1000USDT, BTCUSDT_261226, BTCPERP
  function coin(sym) {
    var s = String(sym || '').toUpperCase();
    if (s.indexOf('-') > 0) s = s.split('-')[0];
    s = s.split('_')[0];
    s = s.replace(/(USDT|USDC|FDUSD|BUSD|USD|PERP)$/, '');
    s = s.replace(/^(1000000|100000|10000|1000|1M)(?=[A-Z])/, '');
    s = s.replace(/1000$/, '');
    return s || String(sym || '?');
  }
  function fetchJSON(url, ms, opt) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 10000);
    var o = Object.assign({ cache: 'no-store' }, opt || {});
    if (ctl) o.signal = ctl.signal;
    return fetch(url, o).then(function (r) {
      clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(to); throw e; });
  }

  // ═══ 상태 ═══
  var root = null;
  var cfg = Object.assign({}, DEF, lsGet(K.cfg, {}));
  if (!WINS[cfg.win]) cfg.win = 'h1';
  var st = {
    loaded: false, running: false, open: false,
    buckets: new Map(),            // 바이낸스(이 기기): 버킷 시작시각 → { c: {코인: [롱$, 숏$, 롱건수, 숏건수]}, x: {거래소: [롱$, 숏$]} }
    cov: { BN: [] },               // 이 기기에서 수집한 시간 구간 [[시작, 끝], ...]
    feed: [],                      // 이 기기에서 받은 최근 청산 (새것이 앞)
    dirty: false, lastSave: 0, hi: -1, showTable: false
  };
  // 수집 서버에서 받은 데이터 (메모리에만 둠)
  var srv = {
    b: new Map(), cov: {}, x: null, feed: [], tier: -1,
    since: 0, fsince: 0, asince: 0, first: true, at: 0, now: 0, err: '', fails: 0,
    busy: false, again: false, timer: null, ver: 0
  };
  // 바이낸스 주식·원자재 선물(TradFi) 심볼 목록 (rst_liq_bntf 에 저장, 하루마다 새로)
  var bnTF = { set: null, at: 0, busy: false, retryAt: 0, q: [] };
  function saveCfg() { lsSet(K.cfg, cfg); }

  // 예전 버전은 바이빗·OKX도 이 기기에서 모았어요. 이제는 서버가 모으니, 합계가 겹치지 않게 예전 기록을 한 번 비워요.
  function migrate() {
    try {
      if (localStorage.getItem(K.mode) === MODE) return;
      [K.b, K.cov, K.feed].concat(OLD_KEYS).forEach(function (k) { localStorage.removeItem(k); });
      localStorage.setItem(K.mode, MODE);
    } catch (e) {}
  }
  function loadState() {
    if (st.loaded) return;
    st.loaded = true;
    migrate();
    var lim = now() - KEEP;
    var raw = lsGet(K.b, []);
    if (Array.isArray(raw)) raw.forEach(function (r) {
      if (r && r[0] >= lim) st.buckets.set(r[0], { c: r[1] || {}, x: r[2] || {} });
    });
    var cov = lsGet(K.cov, {}) || {};
    XS.forEach(function (x) {
      st.cov[x] = Array.isArray(cov[x]) ? cov[x].filter(function (iv) { return iv && iv[1] >= lim; }) : [];
    });
    var f = lsGet(K.feed, []);
    st.feed = Array.isArray(f) ? f.map(function (a) {
      return a && a.length >= 6 ? { t: a[0], x: a[1], c: a[2], s: a[3], u: a[4], p: a[5], r: a[0] } : null;
    }).filter(Boolean) : [];
    var tf = lsGet(K.bntf, null);
    if (tf && Array.isArray(tf.l) && tf.t > 0) { bnTF.set = new Set(tf.l); bnTF.at = tf.t; }
  }
  // 저장 공간 아끼기: 브라우저 저장소(사이트당 약 5MB)를 라이징타임 본 기능(관심 종목·RSI 알림 기록)과 같이 써요.
  // 본 기능의 저장이 실패하지 않도록, 끝난 5분 칸은 금액 큰 코인 COIN_CAP개만 따로 두고 나머지는 REST('_')에 합쳐요.
  // 합계·차트는 그대로이고, 코인별 순위만 칸마다 상위 코인 기준이에요.
  var COIN_CAP = 25, REST = '_', STORE_MAX = 300000;   // 청산 칸 데이터는 최대 약 30만 글자
  function capCoins(c, max) {
    var ks = Object.keys(c).filter(function (k) { return k !== REST; });
    if (ks.length <= max) return c;
    ks.sort(function (p, q) { return (c[q][0] + c[q][1]) - (c[p][0] + c[p][1]); });
    var out = {}, r = c[REST] ? c[REST].slice() : [0, 0, 0, 0];
    ks.forEach(function (k, i) {
      var v = c[k];
      if (i < max) out[k] = v;
      else { r[0] += v[0]; r[1] += v[1]; r[2] += v[2]; r[3] += v[3]; }
    });
    out[REST] = r;
    return out;
  }
  function prune() {
    var lim = now() - KEEP, cur = Math.floor(now() / BKT) * BKT;
    st.buckets.forEach(function (b, t) {
      if (t < lim) st.buckets.delete(t);
      else if (t < cur) b.c = capCoins(b.c, COIN_CAP);   // 끝난 칸은 메모리에서도 줄여 둠
    });
    XS.forEach(function (x) {
      st.cov[x] = st.cov[x].filter(function (iv) { return iv[1] >= lim; });
      if (st.cov[x].length && st.cov[x][0][0] < lim) st.cov[x][0][0] = lim;
      if (st.cov[x].length > 400) st.cov[x] = st.cov[x].slice(-400);
    });
  }
  function packBuckets(maxCoins) {
    var arr = [];
    st.buckets.forEach(function (b, t) {
      var src = capCoins(b.c, maxCoins), c = {};
      Object.keys(src).forEach(function (k) { var v = src[k]; c[k] = [Math.round(v[0]), Math.round(v[1]), v[2], v[3]]; });
      var x = {};
      Object.keys(b.x).forEach(function (k) { x[k] = [Math.round(b.x[k][0]), Math.round(b.x[k][1])]; });
      arr.push([t, c, x]);
    });
    return arr;
  }
  function saveState(force) {
    if (!st.loaded || (!st.dirty && !force)) return;
    prune();
    var caps = [COIN_CAP, 10, 4, 1], json = '[]';
    for (var i = 0; i < caps.length; i++) {
      json = JSON.stringify(packBuckets(caps[i]));
      if (json.length <= STORE_MAX) break;
    }
    try { localStorage.setItem(K.b, json); }
    catch (e) { try { localStorage.removeItem(K.b); } catch (e2) {} }   // 그래도 꽉 차 있으면 청산 기록을 비워 본 기능 자리를 남김
    lsSet(K.cov, st.cov);
    lsSet(K.feed, st.feed.slice(0, 150).map(function (e) { return [e.t, e.x, e.c, e.s, Math.round(e.u), e.p]; }));
    st.dirty = false; st.lastSave = now();
  }

  // ═══ 청산 1건 반영 ═══
  function add(e) {
    if (!(e.u > 0) || !isFinite(e.u)) return;
    var r = now();
    e.r = r; e.la = r;
    var bt = Math.floor(r / BKT) * BKT;
    var b = st.buckets.get(bt);
    if (!b) { b = { c: {}, x: {} }; st.buckets.set(bt, b); }
    var i = e.s === 'L' ? 0 : 1;
    var cc = b.c[e.c] || (b.c[e.c] = [0, 0, 0, 0]);
    cc[i] += e.u; cc[i + 2] += 1;
    var xx = b.x[e.x] || (b.x[e.x] = [0, 0]);
    xx[i] += e.u;
    st.feed.unshift(e);
    if (st.feed.length > 300) st.feed.length = 300;
    var c = conns[e.x]; if (c) { c.lastEv = r; c.n++; }
    st.dirty = true;
    alertCheck(e);
    changed(true);
  }

  // ═══ 웹소켓 연결 (끊기면 자동 재연결) ═══
  function Conn(x, h) {
    this.x = x; this.h = h; this.urls = h.urls; this.ui = 0;
    this.state = 'idle'; this.ws = null; this.last = 0; this.lastEv = 0; this.lastPing = 0;
    this.n = 0; this.retry = 0; this.timer = null; this.stopped = true; this.covOn = false; this.opened = false;
  }
  Conn.prototype.start = function () { this.stopped = false; if (!this.ws && this.state !== 'wait') this.connect(); };
  Conn.prototype.stop = function () {
    this.stopped = true; clearTimeout(this.timer);
    var ws = this.ws; this.ws = null;
    if (ws) { try { ws.close(); } catch (e) {} }
    this.state = 'idle'; this.covOn = false;
  };
  Conn.prototype.connect = function () {
    var self = this;
    clearTimeout(this.timer);
    if (this.stopped) return;
    var url = this.urls[this.ui % this.urls.length], ws;
    try { ws = new WebSocket(url); } catch (e) { this.state = 'closed'; this.later(); return; }
    this.ws = ws; this.state = 'connecting'; this.opened = false;
    changed();
    ws.onopen = function () {
      if (self.ws !== ws) return;
      self.state = 'open'; self.opened = true; self.retry = 0; self.last = now(); self.lastPing = now();
      // 수집 시간은 연결된 순간부터 셈 (화면이 켜져 있을 때만)
      if (!document.hidden && st.loaded) {
        var arr = st.cov[self.x], lastIv = arr[arr.length - 1], t = now();
        if (!(lastIv && t - lastIv[1] <= 15000)) arr.push([t, t]);
        self.covOn = true; st.dirty = true;
      }
      try { if (self.h.open) self.h.open(ws, self); } catch (e) {}
      changed();
    };
    ws.onmessage = function (m) {
      if (self.ws !== ws) return;
      self.last = now();
      try { self.h.msg(m.data, ws, self); } catch (e) {}
    };
    ws.onerror = function () {};
    ws.onclose = function () {
      if (self.ws !== ws) return;
      self.ws = null; self.covOn = false;
      if (!self.opened) self.ui++;               // 한 번도 못 열렸으면 다음 주소로
      self.state = self.stopped ? 'idle' : 'wait';
      changed();
      if (!self.stopped) self.later();
    };
  };
  Conn.prototype.later = function () {
    var self = this;
    var d = [1, 2, 4, 8, 15, 30][Math.min(this.retry++, 5)] * 1000;
    this.state = 'wait'; this.nextAt = now() + d;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self.connect(); }, d);
  };
  Conn.prototype.kick = function () {
    var ws = this.ws; this.ws = null; this.covOn = false;
    if (ws) { try { ws.close(); } catch (e) {} }
    this.retry = 0;
    this.connect();
  };
  Conn.prototype.send = function (o) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(typeof o === 'string' ? o : JSON.stringify(o));
  };

  // 바이낸스: !forceOrder@arr (코인마다 1초에 가장 큰 청산 1건)
  var H_BN = {
    urls: ['wss://fstream.binance.com/market/ws/!forceOrder@arr', 'wss://fstream.binance.com/ws/!forceOrder@arr'],
    stale: 10 * 60 * 1000,
    msg: function (data) {
      var m = JSON.parse(data);
      if (m && m.data) m = m.data;
      (Array.isArray(m) ? m : [m]).forEach(function (e) {
        if (!e || e.e !== 'forceOrder' || !e.o) return;
        var o = e.o, q = +o.z || +o.q || 0, p = +o.ap || +o.p || 0;
        if (!(q > 0 && p > 0)) return;
        // S=SELL: 롱 포지션이 강제로 팔림 → 롱 청산
        bnAdd({ t: +o.T || +e.E || now(), x: 'BN', c: coin(o.s), s: o.S === 'SELL' ? 'L' : 'S', u: q * p, p: p }, String(o.s || ''));
      });
    }
  };

  // 바이낸스 주식·원자재 선물(TradFi)은 코인 청산에서 뺌. 종목표를 처음 받기 전에 온 청산은 잠깐 기다렸다가 반영
  function bnAdd(e, sym) {
    if (!bnTF.set) { if (bnTF.q.length < 500) bnTF.q.push([e, sym]); bnTFLoad(); return; }
    if (bnTF.set.has(sym)) return;
    add(e);
  }
  function bnTFLoad() {
    var t = now();
    if (bnTF.busy || t < bnTF.retryAt || (bnTF.set && bnTF.at && t - bnTF.at < 24 * 3600 * 1000)) return;
    bnTF.busy = true;
    function get(i) {
      return fetchJSON(BN_INFO[i], 20000).catch(function (err) { if (i + 1 < BN_INFO.length) return get(i + 1); throw err; });
    }
    get(0).then(function (j) {
      if (!j || !Array.isArray(j.symbols) || !j.symbols.length) throw new Error('format');
      var l = [];
      j.symbols.forEach(function (s) {
        if (!s || !s.symbol) return;
        var sub = Array.isArray(s.underlyingSubType) ? s.underlyingSubType : [];
        if ((s.contractType === 'TRADIFI_PERPETUAL' || sub.indexOf('TradFi') >= 0) && !ALWAYS_COIN[coin(s.symbol)]) l.push(s.symbol);
      });
      bnTF.set = new Set(l); bnTF.at = now();
      lsSet(K.bntf, { t: bnTF.at, l: l });
    }).catch(function () {
      bnTF.retryAt = now() + 5 * 60 * 1000;             // 5분 뒤 다시
      if (!bnTF.set) bnTF.set = new Set();             // 한 번도 못 받았으면 우선 모두 코인으로 셈
    }).then(function () {
      bnTF.busy = false;
      var q = bnTF.q; bnTF.q = [];
      q.forEach(function (a) { bnAdd(a[0], a[1]); });
    });
  }

  // 바이빗·OKX·게이트·비트겟은 수집 서버가 모아요 (liq-collector)
  var conns = { BN: new Conn('BN', H_BN) };

  // ═══ 수집 시작/정지 · 주기 작업 ═══
  var tickT = null;
  function startCollect() {
    loadState();
    if (st.running) return;
    st.running = true;
    bnTFLoad();
    XS.forEach(function (x) { conns[x].start(); });
    if (!tickT) tickT = setInterval(tick, 5000);
  }
  function stopCollect() {
    if (!st.running) return;
    st.running = false;
    XS.forEach(function (x) { conns[x].stop(); });
    clearInterval(tickT); tickT = null;
    saveState(true);
  }
  function tick() {
    var t = now();
    XS.forEach(function (x) {
      var c = conns[x];
      if (c.state === 'open') {
        if (c.h.ping && t - c.lastPing >= c.h.pingEvery) { c.lastPing = t; try { c.h.ping(c); } catch (e) {} }
        if (c.h.stale && t - c.last > c.h.stale) { c.kick(); return; }
      }
      // 수집 시간 기록: 연결돼 있고 화면이 켜져 있을 때만 (백그라운드로 멈춘 시간은 빠짐)
      var arr = st.cov[x], lastIv = arr[arr.length - 1];
      if (c.state === 'open' && !document.hidden) {
        if (c.covOn && lastIv && t - lastIv[1] <= 15000) lastIv[1] = t;
        else { arr.push([t, t]); c.covOn = true; }
        st.dirty = true;
      } else c.covOn = false;
    });
    if (t - st.lastSave > 15000) saveState();
    bnTFLoad();
    if (st.open && !document.hidden && !srv.busy && !srv.timer) srvPoll();
    if (st.open) { renderStatus(); if (t - lastMain > 4500) renderMain(); }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      XS.forEach(function (x) { conns[x].covOn = false; });
      saveState(true);
      hiddenAt = now();
      srvSchedule();
      return;
    }
    if (st.open) srvPoll(); else srvSchedule();
    if (!st.running) return;
    var away = now() - (hiddenAt || now());
    XS.forEach(function (x) {
      var c = conns[x];
      if (c.state === 'wait' || c.state === 'closed') { c.retry = 0; c.connect(); }
      else if (c.state === 'open' && (away > 60000 || (c.h.stale && now() - c.last > 60000))) c.kick();
    });
    if (st.open) renderMain();
  });
  var hiddenAt = 0;
  window.addEventListener('pagehide', function () { saveState(true); });

  // ═══ 수집 서버 (바이빗·OKX·게이트·비트겟, 24시간) ═══
  // 화면이 열려 있으면 30초마다, 닫혀 있어도 휴대폰 알림을 켜 두면 1분마다 바뀐 것만 받아요.
  function srvKey() {
    try { return window.RSTLiqGate && window.RSTLiqGate.key ? window.RSTLiqGate.key() : null; } catch (e) { return null; }
  }
  function srvWanted() {
    if (st.open && !document.hidden) return POLL_OPEN;
    if (st.running && cfg.alert && cfg.notif) return POLL_BG;
    return 0;
  }
  function srvSchedule(ms) {
    clearTimeout(srv.timer); srv.timer = null;
    var iv = ms != null ? ms : srvWanted();
    if (iv) srv.timer = setTimeout(function () { srv.timer = null; srvPoll(); }, iv);
  }
  function srvPoll() {
    clearTimeout(srv.timer); srv.timer = null;
    if (srv.busy) { srv.again = true; return; }
    var k = srvKey();
    if (!k) { srv.err = 'nokey'; changed(); return; }
    var tier = MINS.indexOf(cfg.min); if (tier < 0) tier = 0;
    var full = !srv.now, freset = full || tier !== srv.tier;
    var body = { k: k, h: 24, min: MINS[tier], since: full ? 0 : srv.since, fsince: freset ? 0 : srv.fsince, asince: srv.asince };
    var ver = srv.ver;
    srv.busy = true; srv.again = false;
    fetchJSON(SRV + '/v1/data', 20000, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
      .then(function (j) {
        if (ver !== srv.ver) return;
        srvApply(j, full, freset, tier);
      })
      .catch(function (e) {   // 받기 실패 · 형식 오류 모두 여기로 (다음 확인은 그대로 예약)
        if (ver !== srv.ver) return;
        srv.err = /HTTP 401/.test(String(e && e.message)) ? 'key' : 'net';
        srv.fails++;
      })
      .then(function () {
        if (ver !== srv.ver) return;
        srv.busy = false;
        changed(true);
        if (srv.again) srvPoll(); else srvSchedule();
      });
  }
  function srvEv(a, la) { return { t: a[0], x: a[1], c: a[2], s: a[3], u: a[4], p: a[5], r: a[6], la: la }; }
  function srvApply(j, full, freset, tier) {
    if (!j || j.v !== 1 || !Array.isArray(j.b) || !(j.now > 0)) { srv.err = 'net'; srv.fails++; return; }
    if (full) srv.b = new Map();
    j.b.forEach(function (r) { if (r && r.length >= 4) srv.b.set(r[0], { c: r[2] || {}, x: r[3] || {} }); });
    var lim = j.now - KEEP;
    srv.b.forEach(function (b, t) { if (t < lim) srv.b.delete(t); });
    srv.cov = j.cov || {}; srv.x = j.x || null;
    srv.now = j.now; srv.since = j.now; srv.at = now(); srv.err = ''; srv.fails = 0;
    // 최근 청산 (이 단계 금액 이상만 서버가 보내줌)
    // 목록을 통째로 다시 받을 때(처음·금액 단계 변경)는 새 청산처럼 반짝이지 않게 la=0
    var la = freset ? 0 : now(), evs = (j.f || []).map(function (a) { return srvEv(a, la); });
    if (freset) { srv.feed = []; srv.fsince = 0; }
    var seen = {};
    srv.feed = evs.concat(srv.feed).filter(function (e) {
      var key = e.r + e.x + e.c + e.u;
      if (seen[key]) return false;
      seen[key] = 1; return true;
    });
    srv.feed.sort(function (a, b) { return b.r - a.r; });
    if (srv.feed.length > 300) srv.feed.length = 300;
    evs.forEach(function (e) { if (e.r > srv.fsince) srv.fsince = e.r; });
    srv.tier = tier;
    // 큰 청산 알림: 처음 받은 목록은 이미 지난 것이라 알리지 않음
    (j.a || []).forEach(function (a) {
      var e = srvEv(a, la);
      if (e.r > srv.asince) srv.asince = e.r;
      if (!srv.first) alertCheck(e, 10 * 60 * 1000);
    });
    srv.first = false;
  }

  // ═══ 구간 계산 ═══
  function coverage(from, to) {
    var iv = [];
    XS.forEach(function (x) {
      var arr = st.cov[x], live = conns[x].covOn;
      arr.forEach(function (a, k) {
        var end = live && k === arr.length - 1 ? Math.max(a[1], now()) : a[1];   // 지금 모으는 중인 구간은 지금까지
        var s = Math.max(a[0], from), e = Math.min(end, to);
        if (e > s) iv.push([s, e]);
      });
    });
    iv.sort(function (a, b) { return a[0] - b[0]; });
    var tot = 0, cs = 0, ce = 0, has = false;
    iv.forEach(function (a) {
      if (!has || a[0] > ce) { if (has) tot += ce - cs; cs = a[0]; ce = a[1]; has = true; }
      else if (a[1] > ce) ce = a[1];
    });
    if (has) tot += ce - cs;
    return tot;
  }
  // 서버가 모은 시간: 네 거래소 중 하나라도 모으고 있던 시간 + 거래소별 시간
  function srvCoverage(from, to) {
    var all = [], per = {};
    SX.forEach(function (x) {
      var arr = (srv.cov && srv.cov[x]) || [], iv = [];
      var live = srv.x && srv.x[x] && srv.x[x].s === 'open' && now() - srv.at < 90000;
      arr.forEach(function (a, k) {
        var end = live && k === arr.length - 1 ? Math.max(a[1], Math.min(now(), a[1] + 90000)) : a[1];
        var s0 = Math.max(a[0], from), e0 = Math.min(end, to);
        if (e0 > s0) { iv.push([s0, e0]); all.push([s0, e0]); }
      });
      per[x] = mergeLen(iv);
    });
    return { all: mergeLen(all), x: per };
  }
  function mergeLen(iv) {
    iv.sort(function (a, b) { return a[0] - b[0]; });
    var tot = 0, cs = 0, ce = 0, has = false;
    iv.forEach(function (a) {
      if (!has || a[0] > ce) { if (has) tot += ce - cs; cs = a[0]; ce = a[1]; has = true; }
      else if (a[1] > ce) ce = a[1];
    });
    if (has) tot += ce - cs;
    return tot;
  }
  function computeWin(key) {
    var w = WINS[key], t = now(), cur = Math.floor(t / BKT) * BKT;
    var start = cur - (w.n * w.agg - 1) * BKT;
    var bars = [];
    for (var i = 0; i < w.n; i++) bars.push({ t: start + i * w.agg * BKT, L: 0, S: 0 });
    var L = 0, S = 0, nL = 0, nS = 0, coins = {};
    function each(b, bt) {
      if (bt < start || bt > cur) return;
      var bar = bars[Math.floor((bt - start) / (w.agg * BKT))];
      Object.keys(b.c).forEach(function (c) {
        var v = b.c[c];
        L += v[0]; S += v[1]; nL += v[2]; nS += v[3];
        bar.L += v[0]; bar.S += v[1];
        if (c === REST) return;   // 합쳐 둔 작은 코인들: 합계에는 넣고 순위에서는 뺌
        var cc = coins[c] || (coins[c] = [0, 0, 0]);
        cc[0] += v[0]; cc[1] += v[1]; cc[2] += v[2] + v[3];
      });
    }
    st.buckets.forEach(each);   // 바이낸스 (이 기기)
    srv.b.forEach(each);        // 바이빗·OKX·게이트·비트겟 (서버)
    var rank = Object.keys(coins).map(function (c) {
      var v = coins[c]; return { c: c, L: v[0], S: v[1], n: v[2], T: v[0] + v[1] };
    }).sort(function (a, b) { return b.T - a.T; });
    return { key: key, w: w, start: start, end: t, L: L, S: S, T: L + S, n: nL + nS, bars: bars, rank: rank,
      cov: coverage(start, t), scov: srvCoverage(start, t), span: t - start };
  }

  // ═══ 알림 (화면을 켜 둔 동안) ═══
  var alertQ = [], alertT = 0, lastNotif = 0, audio = null;
  function alertCheck(e, maxAge) {
    if (!cfg.alert || e.u < cfg.thr) return;
    if (now() - (+e.t || now()) > (maxAge || 120000)) return;   // 늦게 도착한 옛날 건은 알리지 않음
    alertQ.push(e);
    if (!alertT) alertT = setTimeout(flushAlerts, 1200);
  }
  function flushAlerts() {
    alertT = 0;
    var q = alertQ; alertQ = [];
    if (!q.length) return;
    q.sort(function (a, b) { return b.u - a.u; });
    var top = q[0], more = q.length - 1;
    var title = (top.s === 'L' ? '롱' : '숏') + ' 청산 ' + usd(top.u) + ' · ' + top.c;
    var body = XNAME[top.x] + ' · 가격 ' + px(top.p) + (more ? ' · 큰 청산 ' + more + '건 더' : '');
    if (st.open && !document.hidden) uiToast(top.s, title, body);
    if (cfg.sound) beep(top.s);
    if (cfg.notif && (!st.open || document.hidden)) notify(title, body);
  }
  function notify(title, body) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (now() - lastNotif < 8000) return;
    lastNotif = now();
    var opt = { body: body, tag: 'rst-liq', renotify: true, icon: 'apple-touch-icon.png' };
    function direct() { try { new Notification(title, opt); } catch (e) {} }
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (r) {
        if (r && r.showNotification) r.showNotification(title, opt).catch(direct); else direct();
      }).catch(direct);
    } else direct();
  }
  function ensureAudio() {
    if (!cfg.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) {}
  }
  function beep(side) {
    if (!audio) return;
    try {
      var t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = side === 'L' ? 440 : 660;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + 0.4);
    } catch (e) {}
  }
  function uiToast(side, title, body) {
    var box = $('#lq-toasts'); if (!box) return;
    var d = document.createElement('div');
    d.className = 'lq-toast';
    d.innerHTML = '<span class="lq-pill ' + (side === 'L' ? 'L' : 'S') + '">' + (side === 'L' ? '롱' : '숏') + '</span>' +
      '<div><div class="lq-toast-t"></div><div class="lq-toast-m"></div></div>';
    d.querySelector('.lq-toast-t').textContent = title;
    d.querySelector('.lq-toast-m').textContent = body;
    box.insertBefore(d, box.firstChild);
    while (box.children.length > 3) box.removeChild(box.lastChild);
    setTimeout(function () {
      d.style.transition = 'opacity .3s'; d.style.opacity = '0';
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 320);
    }, 6000);
  }

  // ═══ 화면 ═══
  var rT = 0, fT = 0, lastMain = 0, lastFeedTop = null;
  function changed(feed) {
    if (!st.open) return;
    if (!rT) rT = setTimeout(function () { rT = 0; renderMain(); }, 800);
    if (feed && !fT) fT = setTimeout(function () { fT = 0; renderFeed(); }, 350);
    if (!feed) renderStatus();
  }

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'lq'; root.id = 'liq-root'; root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '청산 레이더');
    root.innerHTML =
      '<div class="lq-top"><div class="lq-top-in">' +
        '<button class="lq-ibtn" data-act="close" type="button" aria-label="닫기">‹ 닫기</button>' +
        '<div class="lq-title"><span class="lq-live" id="lq-live"></span>청산 레이더</div>' +
      '</div></div>' +
      '<div class="lq-toasts" id="lq-toasts" aria-live="polite"></div>' +
      '<div class="lq-wrap">' +
        '<div class="lq-tabs" role="tablist">' +
          '<button type="button" role="tab" data-tab="coin">코인 청산</button>' +
          '<button type="button" role="tab" data-tab="map">청산 지도</button>' +
          '<button type="button" role="tab" data-tab="stock">주식 선물</button>' +
        '</div>' +

        // ── 코인 청산 ──
        '<section id="lq-p-coin">' +
          '<div class="lq-status" id="lq-status"></div>' +
          '<div class="lq-srvmsg" id="lq-srvmsg" hidden></div>' +
          '<div class="lq-seg" id="lq-win" role="group" aria-label="구간">' +
            Object.keys(WINS).map(function (k) { return '<button type="button" data-win="' + k + '">' + WINS[k].label + '</button>'; }).join('') +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-hero-l" id="lq-hero-l">최근 1시간 청산</div>' +
            '<div class="lq-hero" id="lq-hero">$0</div>' +
            '<div class="lq-hero-s" id="lq-hero-s"></div>' +
            '<div class="lq-kpis">' +
              '<div class="lq-kpi"><div class="lq-kpi-l"><span class="lq-sw L"></span>롱 청산</div><div class="lq-kpi-v" id="lq-kL">$0</div><div class="lq-kpi-s" id="lq-kLs"></div></div>' +
              '<div class="lq-kpi"><div class="lq-kpi-l"><span class="lq-sw S"></span>숏 청산</div><div class="lq-kpi-v" id="lq-kS">$0</div><div class="lq-kpi-s" id="lq-kSs"></div></div>' +
            '</div>' +
            '<div class="lq-split" id="lq-split" role="img"></div>' +
            '<div class="lq-cov" id="lq-cov"></div>' +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">시간대별</span>' +
              '<div class="lq-legend"><span><span class="lq-sw S"></span>숏 청산 (위)</span><span><span class="lq-sw L"></span>롱 청산 (아래)</span></div></div>' +
            '<div class="lq-chart" id="lq-chart"></div>' +
            '<button class="lq-link" type="button" data-act="table" id="lq-tbtn">표로 보기</button>' +
            '<div id="lq-table"></div>' +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">코인별 순위</span>' +
              '<div class="lq-legend"><span><span class="lq-sw L"></span>롱</span><span><span class="lq-sw S"></span>숏</span></div></div>' +
            '<div id="lq-rank"></div>' +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">실시간 청산</span><span class="lq-sub" id="lq-feedn"></span></div>' +
            '<div class="lq-chips" id="lq-min" role="group" aria-label="최소 금액">' +
              MINS.map(function (m) { return '<button type="button" data-min="' + m + '">' + (m ? usd(m) + '+' : '전체') + '</button>'; }).join('') +
            '</div>' +
            '<div class="lq-feed" id="lq-feed"></div>' +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">알림 · 설정</span></div>' +
            '<div class="lq-row"><div class="lq-row-l">큰 청산 알림<small>화면을 켜 둔 동안 알려줘요</small></div>' +
              '<label class="lq-sw2"><input type="checkbox" id="lq-alert" aria-label="큰 청산 알림"><span></span></label></div>' +
            '<div class="lq-row"><div class="lq-row-l">알림 기준</div>' +
              '<select class="lq-sel" id="lq-thr" aria-label="알림 기준 금액">' +
                THRS.map(function (v) { return '<option value="' + v + '">' + usd(v) + ' 이상</option>'; }).join('') +
              '</select></div>' +
            '<div class="lq-row"><div class="lq-row-l">소리</div>' +
              '<label class="lq-sw2"><input type="checkbox" id="lq-sound" aria-label="소리"><span></span></label></div>' +
            '<div class="lq-row"><div class="lq-row-l">휴대폰 알림<small id="lq-notif-s">라이징타임이 켜져 있을 때 다른 화면에 있어도 알림을 띄워요</small></div>' +
              '<label class="lq-sw2"><input type="checkbox" id="lq-notif" aria-label="휴대폰 알림"><span></span></label></div>' +
            '<div class="lq-row"><div class="lq-row-l">바이낸스 계속 수집<small>라이징타임이 켜져 있으면 이 화면을 닫아도 바이낸스를 모아요. 다른 거래소는 서버가 늘 모아요</small></div>' +
              '<label class="lq-sw2"><input type="checkbox" id="lq-bg" aria-label="계속 수집"><span></span></label></div>' +
            '<div class="lq-row"><div class="lq-row-l">이 기기 데이터 지우기<small>이 기기에 모은 바이낸스 기록만 지워요</small></div>' +
              '<button class="lq-btn danger" type="button" data-act="clear">지우기</button></div>' +
          '</div>' +
          '<div class="lq-notes">' +
            '<p>· 바이빗·OKX·게이트·비트겟은 아시아(싱가포르)의 수집 서버가 24시간 모아요. 바이낸스는 클라우드 서버 접속을 막아서, 이 기기에서 라이징타임이 켜져 있던 시간만 들어가요.</p>' +
            '<p>· 주식·ETF·금·원유·외환 선물은 빼고 코인만 모아요. 거래소가 붙인 분류를 따르고, 금 토큰(PAXG·XAUT)은 코인으로 쳐요. 비트겟은 서버가 분류를 받아 올 수 없어서, 같은 종목을 바이빗·게이트·OKX가 어떻게 분류했는지로 가려요(어디에도 없는 작은 종목은 빼요).</p>' +
            '<p>· 바이낸스·비트겟은 코인마다 1초에 가장 큰 청산만 보내주고, OKX도 일부만 보내줘요. 그래서 급락·급등 때는 실제보다 적게 잡혀요. 바이빗(거래대금 상위 400개 코인)·게이트는 모든 청산이 들어와요.</p>' +
            '<p>· 금액은 청산 수량 × 가격(달러)이에요. 바이빗·OKX는 파산 가격, 바이낸스·게이트는 체결 가격, 비트겟은 거래소가 주는 금액이에요. 시간은 청산이 일어난 시각 기준이에요(바이낸스는 받은 시각).</p>' +
            '<p>· 지난 시간은 5분마다 금액 큰 코인만 따로 남기고(서버 40개, 이 기기 25개) 나머지는 합쳐 둬요. 합계에는 모든 코인이 들어가요.</p>' +
          '</div>' +
        '</section>' +

        // ── 청산 지도 ──
        '<section id="lq-p-map" hidden>' +
          '<div class="lq-seg" id="lq-hspan" role="group" aria-label="기간">' +
            Object.keys(HSPANS).map(function (k) { return '<button type="button" data-hspan="' + k + '">' + HSPANS[k].label + '</button>'; }).join('') +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-hero-l">비트코인 현재가</div>' +
            '<div class="lq-hero" id="lq-hm-px">—</div>' +
            '<div class="lq-hero-s" id="lq-hm-src">불러오는 중…</div>' +
            '<div class="lq-kpis">' +
              '<div class="lq-kpi"><div class="lq-kpi-l"><span class="lq-sw S"></span>위쪽 숏 청산 최대</div><div class="lq-kpi-v" id="lq-hm-up">—</div><div class="lq-kpi-s" id="lq-hm-ups"></div></div>' +
              '<div class="lq-kpi"><div class="lq-kpi-l"><span class="lq-sw L"></span>아래쪽 롱 청산 최대</div><div class="lq-kpi-v" id="lq-hm-dn">—</div><div class="lq-kpi-s" id="lq-hm-dns"></div></div>' +
            '</div>' +
            '<div class="lq-split" id="lq-hm-split" role="img"></div>' +
            '<div class="lq-hm-bal" id="lq-hm-bal"></div>' +
          '</div>' +
          '<div class="lq-card lq-hm-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">가격대별 청산 지도 · 추정</span>' +
              '<div class="lq-legend"><span><span class="lq-sw S"></span>숏</span><span><span class="lq-sw L"></span>롱</span></div></div>' +
            '<div class="lq-srvmsg" id="lq-hm-msg" hidden></div>' +
            '<div class="lq-hm" id="lq-hm"><canvas id="lq-hm-c" tabindex="0" role="img" aria-label="비트코인 청산 지도"></canvas>' +
              '<div class="lq-hm-empty" id="lq-hm-empty" hidden></div><div class="lq-tip" id="lq-hm-tip" hidden></div></div>' +
            '<div class="lq-hm-leg"><span>적음</span><i></i><span>많음</span></div>' +
            '<div class="lq-hm-help">밝은 띠일수록 그 가격에 닿으면 청산될 포지션이 많아요. 흰 선은 가격, 점선은 현재가, 오른쪽 막대는 지금 남아 있는 양이에요. 누른 채 위아래로 움직이면 가격대별 금액을 따라 볼 수 있어요.</div>' +
            '<button class="lq-link" type="button" data-act="htable" id="lq-hm-tbtn" hidden>표로 보기</button>' +
            '<div id="lq-hm-table"></div>' +
          '</div>' +
          '<div class="lq-notes">' +
            '<p>· 실제 청산 주문이 아니라 추정이에요. 거래소는 포지션이 어느 가격에서 청산되는지 공개하지 않아서, 공개된 미결제약정과 가격으로 계산해요.</p>' +
            '<p>· 계산: 5분마다 미결제약정(OKX·바이빗·게이트 BTC USDT 무기한)이 늘면, 그 5분 동안의 가격에 롱과 숏이 그만큼 새로 들어왔다고 봐요. 레버리지는 5·10·25·50·100배가 30·25·20·15·10%씩이라고 가정해 청산 가격을 구해요. 미결제약정이 줄면 남은 포지션을 같은 비율로 줄이고, 가격이 이미 닿은 청산 가격은 지워요.</p>' +
            '<p>· 위쪽(파랑)은 가격이 오르면 청산되는 숏, 아래쪽(빨강)은 가격이 내리면 청산되는 롱이에요. 청산이 몰린 가격으로 가격이 끌려가기도 하지만, 꼭 그쪽으로 간다는 뜻은 아니에요.</p>' +
            '<p>· 맨 위 요약(가장 많은 곳 · 5% 합계)과 표는 현재가 ±5% 안을 0.5% 가격대로 묶어 계산해요. 그래서 기간(12시간·1일·3일)을 바꿔도 같아요.</p>' +
            '<p>· 바이낸스·비트겟 등은 서버 접속을 막아서 빠져 있어요. 그래서 금액은 시장 전체보다 작게 나와요. 서버가 7일치를 모아 두고, 이 화면은 1분마다 새로 받아요.</p>' +
          '</div>' +
        '</section>' +

        // ── 주식 선물 ──
        '<section id="lq-p-stock" hidden>' +
          '<div class="lq-chips" id="lq-cat" role="group" aria-label="분류" style="margin-bottom:12px"></div>' +
          '<div class="lq-card">' +
            '<div class="lq-hero-l">미결제약정 합계 · 하이퍼리퀴드 trade.xyz</div>' +
            '<div class="lq-hero" id="lq-st-oi">—</div>' +
            '<div class="lq-hero-s" id="lq-st-s">불러오는 중…</div>' +
          '</div>' +
          '<div class="lq-card">' +
            '<div class="lq-card-h"><span class="lq-card-t">종목별 (미결제약정 순)</span>' +
              '<div class="lq-legend"><span><span class="lq-sw L"></span>롱 쏠림</span><span><span class="lq-sw S"></span>숏 쏠림</span></div></div>' +
            '<div id="lq-st-list"></div>' +
          '</div>' +
          '<div class="lq-notes">' +
            '<p>· 하이퍼리퀴드 공식 무료 API는 시장 전체 청산 내역을 주지 않아요. 그래서 주식 선물은 청산 대신 미결제약정(남아 있는 포지션 규모)과 펀딩비로 롱·숏 쏠림을 보여줘요.</p>' +
            '<p id="lq-st-base">· 펀딩비가 평소 수준보다 높으면 롱이 많아 롱이 돈을 내는 상태(롱 쏠림), 낮거나 마이너스면 숏 쏠림이에요.</p>' +
            '<p>· 30초마다 새로 받아요. 가격·등락은 거래소 표시 가격 기준이에요.</p>' +
          '</div>' +
        '</section>' +
      '</div>';
    document.body.appendChild(root);
    bind();
  }

  function bind() {
    // 스크롤 화면이라 touchend 대신 click만 씀: 스크롤하다 버튼 위에서 손을 떼도 눌리지 않음
    function act(e) {
      var b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      if (now() - openedAt < 350) return;   // 방문자 수를 누른 손가락의 클릭이 열리자마자 버튼을 누르지 않게
      ensureAudio();
      if (b.hasAttribute('data-act')) {
        var a = b.getAttribute('data-act');
        if (a === 'close') close();
        else if (a === 'table') { st.showTable = !st.showTable; renderMain(); }
        else if (a === 'clear') clearData();
        else if (a === 'more') { stock.all = true; renderStock(); }
        else if (a === 'htable') { heat.showTable = !heat.showTable; heatRender(); }
        return;
      }
      if (b.hasAttribute('data-tab')) { setTab(b.getAttribute('data-tab')); return; }
      if (b.hasAttribute('data-win')) { cfg.win = b.getAttribute('data-win'); st.hi = -1; saveCfg(); renderMain(); return; }
      if (b.hasAttribute('data-min')) { cfg.min = +b.getAttribute('data-min'); saveCfg(); lastFeedTop = null; renderFeed(); renderSettings(); srvPoll(); return; }
      if (b.hasAttribute('data-cat')) { cfg.cat = b.getAttribute('data-cat'); stock.all = false; saveCfg(); renderStock(); return; }
      if (b.hasAttribute('data-hspan')) { cfg.hspan = b.getAttribute('data-hspan'); saveCfg(); heatRender(); return; }
    }
    root.addEventListener('click', act);

    $('#lq-alert').addEventListener('change', function () { cfg.alert = this.checked; saveCfg(); });   // 백그라운드 확인 주기는 닫을 때 다시 정해요
    $('#lq-thr').addEventListener('change', function () { cfg.thr = +this.value; saveCfg(); });
    $('#lq-sound').addEventListener('change', function () { cfg.sound = this.checked; saveCfg(); ensureAudio(); if (cfg.sound) beep('S'); });
    $('#lq-bg').addEventListener('change', function () { cfg.bg = this.checked; saveCfg(); });
    $('#lq-notif').addEventListener('change', function () {
      var el = this;
      if (!el.checked) { cfg.notif = false; saveCfg(); renderSettings(); return; }
      if (typeof Notification === 'undefined') { el.checked = false; renderSettings('이 브라우저는 알림을 지원하지 않아요. 아이폰은 홈 화면에 추가한 앱에서만 돼요.'); return; }
      if (Notification.permission === 'granted') { cfg.notif = true; saveCfg(); renderSettings(); return; }
      Notification.requestPermission().then(function (p) {
        cfg.notif = p === 'granted'; saveCfg();
        renderSettings(p === 'granted' ? '' : '알림이 꺼져 있어요. 휴대폰 설정에서 알림을 허용해 주세요.');
      });
    });
    window.addEventListener('resize', function () { if (st.open) { renderMain(); heatRender(); } });
    document.addEventListener('keydown', function (e) { if (st.open && e.key === 'Escape') close(); });
    heatBind();
  }

  function setTab(t) {
    cfg.tab = t === 'stock' || t === 'map' ? t : 'coin'; saveCfg();
    var tabs = root.querySelectorAll('[data-tab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-selected', String(tabs[i].getAttribute('data-tab') === cfg.tab));
    $('#lq-p-coin').hidden = cfg.tab !== 'coin';
    $('#lq-p-map').hidden = cfg.tab !== 'map';
    $('#lq-p-stock').hidden = cfg.tab !== 'stock';
    if (cfg.tab === 'stock' && st.open) stockStart(); else stockStop();
    if (cfg.tab === 'map' && st.open) heatStart(); else heatStop();
    if (cfg.tab === 'coin') renderMain();
    root.scrollTop = 0;
  }

  function srvChip(x, t) {
    var sx = srv.x && srv.x[x];
    if (!srv.at) return srv.err ? ['bad', '서버 오류'] : ['warn', '불러오는 중'];
    if (t - srv.at > 2.5 * POLL_OPEN) return ['bad', '서버 응답 없음'];
    if (!sx) return ['', '—'];
    if (sx.s === 'open') return ['good', '연결'];
    if (sx.s === 'connecting') return ['warn', '연결 중'];
    if (sx.s === 'wait') return ['bad', '재연결 중'];
    return ['', '꺼짐'];
  }
  function renderStatus() {
    var box = $('#lq-status'); if (!box) return;
    var anyOpen = false, t = now();
    box.innerHTML = ALLX.map(function (x) {
      var cls, txt, who = '';
      if (x === 'BN') {
        var c = conns[x];
        who = '이 기기 · ';
        if (c.state === 'open') { anyOpen = true; cls = 'good'; txt = '연결'; }
        else if (c.state === 'connecting') { cls = 'warn'; txt = '연결 중'; }
        else if (c.state === 'wait') { cls = 'bad'; txt = '재연결 ' + Math.max(1, Math.ceil(((c.nextAt || now()) - now()) / 1000)) + '초'; }
        else { cls = ''; txt = '꺼짐'; }
      } else {
        var r = srvChip(x, t); cls = r[0]; txt = r[1];
        if (cls === 'good') anyOpen = true;
      }
      return '<span class="lq-chip"><span class="lq-dot ' + cls + '"></span><b>' + XNAME[x] + '</b>' + esc(who + txt) + '</span>';
    }).join('');
    var live = $('#lq-live'); if (live) live.classList.toggle('on', anyOpen);
    var m = $('#lq-srvmsg'), msg = '';
    if (srv.err === 'key' || srv.err === 'nokey') msg = '수집 서버 키가 맞지 않아요. 라이징타임을 새로고침해 주세요.';
    else if (srv.err && srv.at) msg = '수집 서버에 잠시 연결하지 못했어요. ' + ago(srv.at) + ' 받은 데이터를 보여줘요.';
    else if (srv.err) msg = '수집 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 잠시 뒤 다시 시도해요.';
    if (m) { m.hidden = !msg; m.textContent = msg; }
  }

  function renderMain() {
    if (!root || !st.open) return;
    lastMain = now();
    renderStatus();
    var wins = root.querySelectorAll('[data-win]');
    for (var i = 0; i < wins.length; i++) wins[i].setAttribute('aria-pressed', String(wins[i].getAttribute('data-win') === cfg.win));
    if (cfg.tab !== 'coin') return;
    var s = computeWin(cfg.win);
    // 큰 숫자
    $('#lq-hero-l').textContent = '최근 ' + s.w.label + ' 청산';
    var hero = $('#lq-hero'); hero.textContent = usd(s.T); hero.setAttribute('data-v', Math.round(s.T));
    $('#lq-hero-s').textContent = s.n ? s.n.toLocaleString('ko-KR') + '건' : (srv.at ? '이 구간에 모인 청산이 없어요' : '불러오는 중…');
    var kL = $('#lq-kL'), kS = $('#lq-kS');
    kL.textContent = usd(s.L); kL.setAttribute('data-v', Math.round(s.L));
    kS.textContent = usd(s.S); kS.setAttribute('data-v', Math.round(s.S));
    $('#lq-kLs').textContent = s.T ? Math.round(s.L / s.T * 100) + '%' : '—';
    $('#lq-kSs').textContent = s.T ? Math.round(s.S / s.T * 100) + '%' : '—';
    var sp = $('#lq-split');
    sp.classList.toggle('lq-nodata', !s.T);
    sp.innerHTML = s.T ? ((s.L > 0 ? '<i class="L" style="flex:' + s.L + ' 1 0"></i>' : '') + (s.S > 0 ? '<i class="S" style="flex:' + s.S + ' 1 0"></i>' : '')) : '';
    sp.setAttribute('aria-label', s.T ? '롱 ' + Math.round(s.L / s.T * 100) + '%, 숏 ' + Math.round(s.S / s.T * 100) + '%' : '데이터 없음');
    // 수집 시간: 서버(네 거래소) / 바이낸스(이 기기)
    var sAll = s.span ? Math.min(100, s.scov.all / s.span * 100) : 0;
    var bnPct = s.span ? Math.min(100, s.cov / s.span * 100) : 0;
    var weak = SX.filter(function (x) { return s.span && s.scov.x[x] / s.span < 0.95 && s.scov.x[x] < s.scov.all - 60000; });
    $('#lq-cov').innerHTML =
      '<div>서버(바이빗·OKX·게이트·비트겟) <b>' + dur(s.scov.all) + '</b> / ' + s.w.label +
        (weak.length ? ' · ' + weak.map(function (x) { return XNAME[x] + ' ' + dur(s.scov.x[x]); }).join(', ') : '') + '</div>' +
      '<div class="lq-covbar"><i style="width:' + sAll.toFixed(1) + '%"></i></div>' +
      '<div class="lq-cov2">바이낸스(이 기기) <b>' + dur(s.cov) + '</b> / ' + s.w.label + '</div>' +
      '<div class="lq-covbar"><i style="width:' + bnPct.toFixed(1) + '%"></i></div>' +
      (sAll < 95 || bnPct < 95 || weak.length ? '<div class="lq-cov3">빠진 시간의 청산은 합계에 없어요</div>' : '');
    renderChart(s);
    renderTable(s);
    renderRank(s);
  }

  // 위: 숏 청산, 아래: 롱 청산 (같은 눈금)
  function niceMax(v) {
    if (!(v > 0)) return 0;
    var e = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), m = v / e;
    var n = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
    return n * e;
  }
  function renderChart(s) {
    var box = $('#lq-chart'); if (!box) return;
    var W = Math.max(260, Math.round(box.clientWidth || 320)), H = 196;
    var padL = 46, padR = 6, padT = 8, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB, mid = padT + plotH / 2, half = plotH / 2 - 2;
    var max = 0;
    s.bars.forEach(function (b) { if (b.L > max) max = b.L; if (b.S > max) max = b.S; });
    var top = niceMax(max) || 1;
    var n = s.bars.length, slot = plotW / n, bw = Math.max(1.5, Math.min(24, slot - 2));
    var out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="시간대별 롱·숏 청산 막대 차트">');
    // 눈금선 (가는 실선)
    [1, 0.5].forEach(function (f) {
      [-1, 1].forEach(function (sg) {
        var y = mid - sg * f * half;
        out.push('<line class="grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>');
        out.push('<text class="tick" x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + (max ? usd(top * f) : '') + '</text>');
      });
    });
    out.push('<text class="tick" x="' + (padL - 6) + '" y="' + (mid + 3.5).toFixed(1) + '" text-anchor="end">$0</text>');
    if (st.hi >= 0 && st.hi < n) out.push('<rect class="hl" x="' + (padL + st.hi * slot).toFixed(1) + '" y="' + padT + '" width="' + slot.toFixed(1) + '" height="' + plotH + '"/>');
    s.bars.forEach(function (b, i) {
      var x = padL + i * slot + (slot - bw) / 2, dim = st.hi >= 0 && st.hi !== i ? ' dim' : '';
      if (b.S > 0) out.push(barPath(x, mid, bw, Math.max(1, b.S / top * half), -1, 'bS' + dim, i));
      if (b.L > 0) out.push(barPath(x, mid, bw, Math.max(1, b.L / top * half), 1, 'bL' + dim, i));
    });
    out.push('<line class="base" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + mid + '" y2="' + mid + '"/>');
    // 시간 눈금
    var idx = n <= 12 ? [0, Math.floor(n / 2), n - 1] : [0, Math.round(n / 3), Math.round(2 * n / 3), n - 1];
    idx.forEach(function (i, k) {
      var x = padL + i * slot + slot / 2, anchor = k === 0 ? 'start' : k === idx.length - 1 ? 'end' : 'middle';
      if (k === 0) x = padL; if (k === idx.length - 1) x = W - padR;
      out.push('<text class="tick" x="' + x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '">' + (k === idx.length - 1 ? '지금' : hm(s.bars[i].t)) + '</text>');
    });
    // 누르기 쉬운 영역 (막대보다 넓게)
    s.bars.forEach(function (b, i) {
      out.push('<rect class="hit" data-i="' + i + '" x="' + (padL + i * slot).toFixed(1) + '" y="' + padT + '" width="' + slot.toFixed(1) + '" height="' + plotH + '"/>');
    });
    out.push('</svg>');
    if (!s.T) out.push('<div class="lq-chart-empty">이 구간에 모인 청산이 아직 없어요</div>');
    out.push('<div class="lq-tip" id="lq-tip" hidden></div>');
    box.innerHTML = out.join('');
    var svg = box.querySelector('svg');
    function pick(clientX) {
      var r = svg.getBoundingClientRect(), x = (clientX - r.left) * (W / r.width);
      var i = Math.floor((x - padL) / slot);
      return i >= 0 && i < n ? i : -1;
    }
    function show(i) {
      st.hi = i;
      var tip = box.querySelector('#lq-tip');
      if (i < 0) { tip.hidden = true; return; }
      var b = s.bars[i], step = s.w.agg * BKT;
      var bars = svg.querySelectorAll('.bS, .bL');
      for (var k = 0; k < bars.length; k++) bars[k].classList.toggle('dim', +bars[k].getAttribute('data-i') !== i);
      var hl = svg.querySelector('.hl');
      if (!hl) { hl = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); hl.setAttribute('class', 'hl'); svg.insertBefore(hl, svg.querySelector('.bS, .bL, .base')); }
      hl.setAttribute('x', (padL + i * slot).toFixed(1)); hl.setAttribute('y', padT); hl.setAttribute('width', slot.toFixed(1)); hl.setAttribute('height', plotH);
      tip.innerHTML = '<div class="lq-tip-t">' + hm(b.t) + '–' + hm(Math.min(b.t + step, now())) + '</div>' +
        '<div class="lq-tip-r"><span class="lq-key S"></span><b>' + usd(b.S) + '</b><em>숏 청산</em></div>' +
        '<div class="lq-tip-r"><span class="lq-key L"></span><b>' + usd(b.L) + '</b><em>롱 청산</em></div>';
      tip.hidden = false;
      var cx = (padL + i * slot + slot / 2) / W * box.clientWidth, tw = tip.offsetWidth || 140;
      tip.style.left = Math.max(tw / 2, Math.min(box.clientWidth - tw / 2, cx)) + 'px';
    }
    svg.addEventListener('pointermove', function (e) { show(pick(e.clientX)); });
    svg.addEventListener('pointerdown', function (e) { show(pick(e.clientX)); });
    svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { st.hi = -1; renderChart(s); } });
    svg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        var i = st.hi < 0 ? n - 1 : st.hi + (e.key === 'ArrowRight' ? 1 : -1);
        show(Math.max(0, Math.min(n - 1, i)));
      } else if (e.key === 'Escape') { st.hi = -1; renderChart(s); }
    });
    svg.addEventListener('focus', function () { if (st.hi < 0) show(n - 1); });
    if (st.hi >= 0 && st.hi < n) show(st.hi);
  }
  // 막대: 기준선 쪽은 각지게, 끝은 4px 둥글게. dir=-1 위로(숏), dir=1 아래로(롱)
  function barPath(x, base, w, h, dir, cls, i) {
    var r = Math.min(4, w / 2, h), y = base + dir * h, x2 = x + w, d;
    if (dir < 0) d = 'M' + x + ',' + base + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x2 - r) + 'Q' + x2 + ',' + y + ' ' + x2 + ',' + (y + r) + 'V' + base + 'Z';
    else d = 'M' + x + ',' + base + 'V' + (y - r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x2 - r) + 'Q' + x2 + ',' + y + ' ' + x2 + ',' + (y - r) + 'V' + base + 'Z';
    return '<path class="' + cls + '" data-i="' + i + '" d="' + d.replace(/(\d+\.\d{2})\d+/g, '$1') + '"/>';
  }
  function renderTable(s) {
    var btn = $('#lq-tbtn'), box = $('#lq-table');
    btn.textContent = st.showTable ? '표 닫기' : '표로 보기';
    if (!st.showTable) { box.innerHTML = ''; return; }
    var step = s.w.agg * BKT, rows = [];
    for (var i = s.bars.length - 1; i >= 0; i--) {
      var b = s.bars[i];
      rows.push('<tr><td>' + hm(b.t) + '–' + hm(Math.min(b.t + step, now())) + '</td><td>' + usd(b.L) + '</td><td>' + usd(b.S) + '</td></tr>');
    }
    box.innerHTML = '<table class="lq-table"><thead><tr><th>시간</th><th>롱 청산</th><th>숏 청산</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }
  function renderRank(s) {
    var box = $('#lq-rank');
    var top = s.rank.slice(0, 10), max = top.length ? top[0].T : 0;
    if (!top.length) { box.innerHTML = '<div class="lq-empty">이 구간에 모인 청산이 아직 없어요</div>'; return; }
    box.innerHTML = top.map(function (r, i) {
      var w = max ? Math.max(1.5, r.T / max * 100) : 0;
      return '<div class="lq-rk" data-coin="' + esc(r.c) + '">' +
        '<div class="lq-rk-h"><span class="lq-rk-n">' + (i + 1) + '</span><b>' + esc(r.c) + '</b><span class="lq-rk-v">' + usd(r.T) + '</span></div>' +
        '<div class="lq-bar" style="width:calc((100% - 26px) * ' + (w / 100).toFixed(4) + ')" role="img" aria-label="롱 ' + usd(r.L) + ', 숏 ' + usd(r.S) + '">' +
          (r.L > 0 ? '<i class="L" style="flex:' + r.L + ' 1 0"></i>' : '') + (r.S > 0 ? '<i class="S" style="flex:' + r.S + ' 1 0"></i>' : '') +
        '</div>' +
        '<div class="lq-rk-sub">롱 ' + usd(r.L) + ' · 숏 ' + usd(r.S) + ' · ' + r.n.toLocaleString('ko-KR') + '건</div>' +
      '</div>';
    }).join('');
  }
  function feedList() {
    var min = cfg.min, out = [];
    st.feed.forEach(function (e) { if (e.u >= min) out.push(e); });
    srv.feed.forEach(function (e) { if (e.u >= min) out.push(e); });
    out.sort(function (a, b) { return b.t - a.t; });   // 청산이 일어난 시각 순 (OKX는 늦게 도착하기도 함)
    return out;
  }
  function renderFeed() {
    if (!root || !st.open) return;
    var box = $('#lq-feed'), list = feedList(), rows = [], shown = 0, total = 0, topKey = null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      total++;
      if (shown >= 60) continue;
      var key = e.r + e.x + e.c + Math.round(e.u);
      if (!topKey) topKey = key;
      var isNew = lastFeedTop !== null && shown < 8 && (e.la || 0) > (renderFeed.at || 0);
      shown++;
      rows.push('<div class="lq-ev' + (e.u >= 1e6 ? ' big' : '') + (isNew ? ' new' : '') + '">' +
        '<span class="lq-ev-t">' + hms(e.t) + '</span>' +
        '<span class="lq-pill ' + (e.s === 'L' ? 'L' : 'S') + '">' + (e.s === 'L' ? '롱' : '숏') + '</span>' +
        '<span class="lq-ev-c">' + esc(e.c) + '<small>' + XTAG[e.x] + '</small></span>' +
        '<span class="lq-ev-u">' + usd(e.u) + '<small>' + px(e.p) + '</small></span>' +
      '</div>');
    }
    renderFeed.at = now();
    lastFeedTop = topKey || '';
    box.innerHTML = rows.join('') || '<div class="lq-empty">' + (st.running || srv.at ? '청산이 들어오면 여기에 보여요' : '불러오는 중…') + '</div>';
    $('#lq-feedn').textContent = total ? '최근 ' + Math.min(total, 60) + '건' : '';
    var mins = root.querySelectorAll('[data-min]');
    for (var j = 0; j < mins.length; j++) mins[j].setAttribute('aria-pressed', String(+mins[j].getAttribute('data-min') === cfg.min));
  }
  function renderSettings(note) {
    $('#lq-alert').checked = !!cfg.alert;
    $('#lq-thr').value = String(cfg.thr);
    $('#lq-sound').checked = !!cfg.sound;
    $('#lq-bg').checked = cfg.bg !== false;
    var perm = typeof Notification === 'undefined' ? 'none' : Notification.permission;
    $('#lq-notif').checked = !!cfg.notif && perm === 'granted';
    var s = $('#lq-notif-s');
    if (note) s.textContent = note;
    else if (perm === 'denied') s.textContent = '알림이 꺼져 있어요. 휴대폰 설정에서 허용해 주세요.';
    else s.textContent = '라이징타임이 켜져 있을 때 다른 화면에 있어도 알림을 띄워요';
  }
  function clearData() {
    if (!window.confirm('이 기기에 모은 바이낸스 청산 기록을 지울까요?\n(수집 서버가 모은 다른 거래소 데이터는 그대로예요)')) return;
    st.buckets = new Map(); st.feed = []; st.cov = { BN: [] };
    XS.forEach(function (x) { conns[x].covOn = false; });
    st.dirty = true; saveState(true);
    renderMain(); renderFeed();
  }

  // ═══ 주식 선물 (하이퍼리퀴드 trade.xyz) ═══
  var KRN = {
    SKHX: 'SK하이닉스', SMSN: '삼성전자', SKHY: 'SK하이닉스 ADR', EWY: '한국 ETF', KORU: '한국 3배 ETF',
    SP500: 'S&P 500', SOXL: '반도체 3배 ETF', SOXS: '반도체 -3배 ETF', SMH: '반도체 ETF', TLT: '미국 장기채 ETF',
    EWZ: '브라질 ETF', EWT: '대만 ETF', EWJ: '일본 ETF', QQQ: '나스닥100 ETF', SPY: 'S&P500 ETF',
    NVDA: '엔비디아', GOOGL: '알파벳', MU: '마이크론', AAPL: '애플', META: '메타', INTC: '인텔', SNDK: '샌디스크',
    TSLA: '테슬라', AMZN: '아마존', MSFT: '마이크로소프트', ORCL: '오라클', AMD: 'AMD', MRNA: '모더나', NET: '클라우드플레어',
    TSM: 'TSMC', HOOD: '로빈후드', COIN: '코인베이스', MRVL: '마벨', PLTR: '팔란티어', COST: '코스트코', LLY: '일라이 릴리',
    AVGO: '브로드컴', BABA: '알리바바', NFLX: '넷플릭스', RKLB: '로켓랩', PANW: '팔로알토', CRCL: '서클', MSTR: '스트래티지',
    IREN: '아이렌', NBIS: '네비우스', CRWV: '코어위브', BE: '블룸에너지', LITE: '루멘텀', BB: '블랙베리', BMNR: '비트마인',
    GOLD: '금', SILVER: '은', BRENTOIL: '브렌트유', CL: 'WTI 원유', NATGAS: '천연가스', COPPER: '구리', PLATINUM: '백금',
    PALLADIUM: '팔라듐', JPY: '엔화', EUR: '유로', GBP: '파운드', SOFTBANK: '소프트뱅크', KIOXIA: '키옥시아'
  };
  var CATS = [
    { k: 'all', label: '전체' },
    { k: 'kr', label: '한국', set: ['SKHX', 'SMSN', 'SKHY', 'EWY', 'KORU'] },
    { k: 'us', label: '미국 주식', set: ['NVDA', 'GOOGL', 'MU', 'AAPL', 'META', 'INTC', 'SNDK', 'TSLA', 'AMZN', 'MSFT', 'ORCL', 'AMD', 'MRNA', 'NET',
      'TSM', 'HOOD', 'COIN', 'MRVL', 'PLTR', 'COST', 'LLY', 'AVGO', 'BABA', 'NFLX', 'RKLB', 'PANW', 'CRCL', 'MSTR', 'IREN', 'NBIS', 'CRWV',
      'BE', 'LITE', 'BB', 'BMNR', 'STRC'] },
    { k: 'idx', label: '지수·ETF', set: ['SP500', 'XYZ100', 'SOXL', 'SOXS', 'SMH', 'TLT', 'EWZ', 'EWT', 'EWJ', 'QQQ', 'SPY'] },
    { k: 'cmd', label: '원자재·환율', set: ['GOLD', 'SILVER', 'BRENTOIL', 'CL', 'NATGAS', 'COPPER', 'PLATINUM', 'PALLADIUM', 'JPY', 'EUR', 'GBP'] }
  ];
  var stock = { data: null, at: 0, timer: null, err: '', all: false };
  function stockStart() { stockFetch(); clearInterval(stock.timer); stock.timer = setInterval(function () { if (!document.hidden) stockFetch(); }, 30000); }
  function stockStop() { clearInterval(stock.timer); stock.timer = null; }
  function stockFetch() {
    return fetchJSON('https://api.hyperliquid.xyz/info', 12000, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'metaAndAssetCtxs', dex: 'xyz' })
    }).then(function (j) {
      stock.data = parseStock(j); stock.at = now(); stock.err = '';
      renderStock();
    }).catch(function () { stock.err = '불러오지 못했어요. 잠시 뒤 다시 시도해요.'; renderStock(); });
  }
  function parseStock(j) {
    var meta = j && j[0], ctx = j && j[1], rows = [], fc = {};
    if (!meta || !Array.isArray(meta.universe) || !Array.isArray(ctx)) throw new Error('format');
    meta.universe.forEach(function (a, i) {
      var c = ctx[i];
      if (!c || !a || a.isDelisted) return;
      var mark = +c.markPx || +c.oraclePx || 0, prev = +c.prevDayPx || 0, f = +c.funding || 0;
      if (!(mark > 0)) return;
      var tk = String(a.name || '').replace(/^[a-z0-9]+:/i, '');
      rows.push({ tk: tk, mark: mark, chg: prev > 0 ? (mark / prev - 1) * 100 : null, oi: (+c.openInterest || 0) * mark, f: f, vol: +c.dayNtlVlm || 0 });
      var key = f.toFixed(9); fc[key] = (fc[key] || 0) + 1;
    });
    var base = 0, best = 0;
    Object.keys(fc).forEach(function (k) { if (fc[k] > best) { best = fc[k]; base = +k; } });
    rows.sort(function (a, b) { return b.oi - a.oi; });
    return { rows: rows, base: base };
  }
  function catOf(tk) {
    for (var i = 1; i < CATS.length; i++) if (CATS[i].set.indexOf(tk) >= 0) return CATS[i].k;
    return 'etc';
  }
  function bias(f, base) {
    var band = Math.max(Math.abs(base) * 0.5, 0.000002);
    if (f > base + band) return 'L';
    if (f < base - band) return 'S';
    return 'N';
  }
  function renderStock() {
    if (!root) return;
    var cats = $('#lq-cat');
    cats.innerHTML = CATS.map(function (c) { return '<button type="button" data-cat="' + c.k + '" aria-pressed="' + (cfg.cat === c.k) + '">' + c.label + '</button>'; }).join('');
    var d = stock.data, list = $('#lq-st-list');
    if (!d) {
      $('#lq-st-s').textContent = stock.err || '불러오는 중…';
      list.innerHTML = '<div class="lq-empty">' + esc(stock.err || '불러오는 중…') + '</div>';
      return;
    }
    var rows = d.rows.filter(function (r) { return cfg.cat === 'all' || catOf(r.tk) === cfg.cat; });
    var oi = rows.reduce(function (s, r) { return s + r.oi; }, 0), maxOi = rows.length ? rows[0].oi : 0;
    $('#lq-st-oi').textContent = usd(oi);
    $('#lq-st-s').textContent = rows.length + '개 종목 · ' + hms(stock.at) + ' 기준' + (stock.err ? ' · ' + stock.err : '');
    var apr = function (f) { return f * 24 * 365 * 100; };
    $('#lq-st-base').textContent = '· 펀딩비가 평소 수준(연 ' + apr(d.base).toFixed(1) + '%)보다 높으면 롱이 많아 롱이 돈을 내는 상태(롱 쏠림), 낮거나 마이너스면 숏 쏠림이에요.';
    var showN = stock.all ? rows.length : Math.min(rows.length, 25);
    list.innerHTML = rows.slice(0, showN).map(function (r) {
      var b = bias(r.f, d.base), name = KRN[r.tk];
      var chg = r.chg == null ? '<span class="lq-st-c lq-flat">—</span>' :
        '<span class="lq-st-c ' + (r.chg > 0.005 ? 'lq-up' : r.chg < -0.005 ? 'lq-down' : 'lq-flat') + '">' + (r.chg > 0.005 ? '▲' : r.chg < -0.005 ? '▼' : '') + Math.abs(r.chg).toFixed(1) + '%</span>';
      return '<div class="lq-st">' +
        '<div class="lq-st-h"><span class="lq-st-n">' + esc(name || r.tk) + (name ? '<small>' + esc(r.tk) + '</small>' : '') + '</span>' +
          '<span class="lq-st-p">$' + px(r.mark) + '</span>' + chg + '</div>' +
        '<div class="lq-st-b"><span>미결제 ' + usd(r.oi) + '</span><span>펀딩 연 ' + pct(apr(r.f)) + '</span>' +
          '<span class="lq-tag ' + b + '">' + (b === 'L' ? '롱 쏠림' : b === 'S' ? '숏 쏠림' : '중립') + '</span>' +
          '<span>거래 ' + usd(r.vol) + '</span></div>' +
        '<div class="lq-oi"><i style="width:' + (maxOi ? Math.max(0.5, r.oi / maxOi * 100) : 0).toFixed(1) + '%"></i></div>' +
      '</div>';
    }).join('') + (showN < rows.length ? '<button class="lq-btn lq-more" type="button" data-act="more">' + (rows.length - showN) + '개 더 보기</button>' : '') ||
      '<div class="lq-empty">이 분류에 해당하는 종목이 없어요</div>';
  }

  // ═══ 청산 지도 (비트코인) ═══
  // 수집 서버가 5분마다 모은 BTC 가격(게이트)과 미결제약정(OKX·바이빗·게이트 USDT 무기한)으로 가격대별 청산 물량을 추정해요.
  //  · 미결제약정이 늘면: 그 5분 동안의 가격에 롱과 숏이 같은 크기로 새로 들어왔다고 보고, 레버리지별 청산 가격에 금액을 쌓아요.
  //  · 줄면: 남아 있는 포지션을 같은 비율로 줄여요.   · 가격이 닿은 청산 가격의 포지션은 청산된 것으로 보고 지워요.
  // 실제 청산 주문이 아니라 공개 데이터로 만든 추정치예요. 7일 기록을 모두 계산하고, 고른 기간만 그려요.
  var HSPANS = {
    h12: { n: 144, label: '12시간', tick: 3 },
    d1:  { n: 288, label: '1일',    tick: 6 },
    d3:  { n: 864, label: '3일',    tick: 24 }
  };
  var HLEV = [[5, 0.30], [10, 0.25], [25, 0.20], [50, 0.15], [100, 0.10]];   // [레버리지, 비중]
  var HMMR = 0.005;                                                           // 유지증거금률
  var HPOLL = 60000;
  var HKEEP = 7 * 24 * 3600 * 1000;
  var HBAND = 0.005;                                                          // 요약·표는 0.5% 가격대로 묶어요
  var HGAMMA = 1.5;                                                           // 클수록 큰 물량만 밝게
  var HSTOPS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];       // 어두운 보라 → 청록 → 노랑 (많을수록 밝게)
  var HSRCN = { ok: 'OKX', bb: '바이빗', gt: '게이트' };
  var heat = { rows: new Map(), at: 0, fullAt: 0, srvNow: 0, st: null, err: '', busy: false, timer: null, m: null, img: null, lay: null, hi: null, showTable: false,
    touch: false, finger: null };   // touch·finger: 마지막으로 누른 게 손가락인지, 그 위치(#lq-hm 안 좌표)
  var hLut = null;

  function heatLut() {
    if (hLut) return hLut;
    var s = HSTOPS.map(function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; });
    hLut = new Uint8Array(256 * 3);
    for (var i = 0; i < 256; i++) {
      var x = i / 255 * (s.length - 1), k = Math.min(s.length - 2, Math.floor(x)), f = x - k;
      for (var c = 0; c < 3; c++) hLut[i * 3 + c] = Math.round(s[k][c] + (s[k + 1][c] - s[k][c]) * f);
    }
    return hLut;
  }
  function hSpan() { return HSPANS[cfg.hspan] ? cfg.hspan : 'd1'; }

  // ── 받기: 처음(또는 30분마다)은 7일 전부, 그다음은 1분마다 최근 것만 ──
  function heatStart() {
    clearInterval(heat.timer);
    heat.timer = setInterval(function () { if (!document.hidden) heatFetch(); }, HPOLL);
    if (!heat.at || now() - heat.at > HPOLL - 2000) heatFetch();
    heatRender();
  }
  function heatStop() { clearInterval(heat.timer); heat.timer = null; }
  function heatFetch() {
    if (heat.busy) return;
    var k = srvKey();
    if (!k) { heat.err = 'key'; heatRender(); return; }
    var lastT = 0;
    heat.rows.forEach(function (r, t) { if (t > lastT) lastT = t; });
    var full = !lastT || now() - heat.fullAt > 30 * 60000;
    heat.busy = true;
    fetchJSON(SRV + '/v1/heat', 25000, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ k: k, since: full ? 0 : lastT - 15 * 60000 }) })
      .then(function (j) {
        if (!j || j.v !== 1 || !Array.isArray(j.r)) throw new Error('format');   // 서비스워커가 오프라인일 때 주는 {} 도 여기로
        var m = full ? new Map() : heat.rows;
        j.r.forEach(function (r) { if (Array.isArray(r) && r.length >= 8 && r[0] > 0 && r[0] % BKT === 0) m.set(r[0], r); });
        var srvNow = +j.now || now(), lim = srvNow - HKEEP - BKT;
        m.forEach(function (r, t) { if (t < lim) m.delete(t); });
        heat.rows = m; heat.srvNow = srvNow; heat.st = j.st || null;
        heat.at = now(); heat.err = '';
        if (full) heat.fullAt = heat.at;
      })
      .catch(function (e) { heat.err = /HTTP 401/.test(String(e && e.message)) ? 'key' : 'net'; })
      .then(function () { heat.busy = false; heatRender(); });
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && st.open && cfg.tab === 'map' && now() - heat.at > HPOLL - 2000) heatFetch();
  });

  // ── 계산 ──
  function heatRows() {
    var rows = [];
    heat.rows.forEach(function (r) { if (r[2] > 0 && r[3] > 0 && r[4] > 0) rows.push(r); });
    rows.sort(function (a, b) { return a[0] - b[0]; });
    return rows;
  }
  // 7일 기록을 처음부터 따라가며 가격 줄(R개, pmin~pmax)마다 남은 롱·숏 청산 금액을 셈.
  // C > 0 이면 tStart 부터 시간 칸(C개)마다 그 시각의 상태를 남겨요 (한 칸에 여러 5분이 들어가면 가장 큰 값).
  function heatRun(rows, R, pmin, pmax, tStart, C, nSteps) {
    var dp = (pmax - pmin) / R, i, k;
    function rowOf(p) { return Math.floor((p - pmin) / dp); }
    var L = new Float64Array(R), S = new Float64Array(R), g = 1, maxL = -1, minS = R;
    var cL = new Float32Array(C * R), cS = new Float32Array(C * R);
    var cc = new Float64Array(C), ct = new Float64Array(C), cn = new Uint16Array(C);
    var last = [0, 0, 0], prev = null;
    function sweep(c) {   // 이 봉의 저가 아래로는 롱, 고가 위로는 숏 청산 가격이 닿았어요
      var a = rowOf(c[3]), b = rowOf(c[2]), q;
      if (maxL >= 0 && a <= maxL) { for (q = Math.max(0, a); q <= maxL; q++) L[q] = 0; maxL = Math.max(-1, a - 1); }
      if (minS < R && b >= minS) { for (q = minS; q <= Math.min(R - 1, b); q++) S[q] = 0; minS = Math.min(R, b + 1); }
    }
    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (prev) sweep(prev);
      // 미결제약정 변화 (거래소마다 마지막 값과 비교: 빠진 칸·늦게 시작한 거래소가 급변으로 보이지 않게)
      var up = 0, down = 0, base = 0;
      for (var x = 0; x < 3; x++) {
        var v = r[5 + x];
        if (!(v > 0)) continue;
        if (last[x] > 0) { var d = v - last[x]; base += last[x]; if (d > 0) up += d; else down -= d; }
        last[x] = v;
      }
      if (prev && down > 0 && base > 0) {
        var f = 1 - down / base;
        if (f <= 0) { L = new Float64Array(R); S = new Float64Array(R); g = 1; maxL = -1; minS = R; }
        else { g *= f; if (g < 1e-9) { for (k = 0; k < R; k++) { L[k] *= g; S[k] *= g; } g = 1; } }
      }
      if (prev && up > 0) {
        var p = (prev[2] + prev[3] + prev[4]) / 3, amt0 = up * p / g;   // 새 포지션(달러) — 지난 5분 봉 가격에 들어옴
        var ent = [[(prev[3] + p) / 2, 0.25], [p, 0.5], [(prev[2] + p) / 2, 0.25]];
        for (var e = 0; e < 3; e++) {
          for (var q = 0; q < HLEV.length; q++) {
            var lev = HLEV[q][0], amt = amt0 * ent[e][1] * HLEV[q][1];
            var a = rowOf(ent[e][0] * (1 - 1 / lev + HMMR)), b = rowOf(ent[e][0] * (1 + 1 / lev - HMMR));
            if (a >= 0 && a < R) { L[a] += amt; if (a > maxL) maxL = a; }
            if (b >= 0 && b < R) { S[b] += amt; if (b < minS) minS = b; }
          }
        }
      }
      if (C && r[0] >= tStart) {
        var col = Math.min(C - 1, Math.floor((r[0] - tStart) / BKT * C / nSteps)), o = col * R;
        for (k = 0; k <= maxL; k++) { var vl = L[k] * g; if (vl > cL[o + k]) cL[o + k] = vl; }
        for (k = Math.max(0, minS); k < R; k++) { var vs = S[k] * g; if (vs > cS[o + k]) cS[o + k] = vs; }
        cc[col] = r[4]; ct[col] = r[0]; cn[col]++;
      }
      prev = r;
    }
    sweep(prev);   // 지금 만들어지는 5분 봉이 이미 닿은 곳도 지움
    var pL = new Float64Array(R), pS = new Float64Array(R);
    for (k = 0; k < R; k++) { pL[k] = L[k] * g; pS[k] = S[k] * g; }
    for (var c2 = 1; c2 < C; c2++) {   // 기록이 빠진 칸은 앞 칸을 이어 그림
      if (cn[c2] || !cn[c2 - 1]) continue;
      cL.set(cL.subarray((c2 - 1) * R, c2 * R), c2 * R); cS.set(cS.subarray((c2 - 1) * R, c2 * R), c2 * R);
      cc[c2] = cc[c2 - 1]; ct[c2] = ct[c2 - 1]; cn[c2] = 0;
    }
    return { R: R, C: C, pmin: pmin, pmax: pmax, dp: dp, cL: cL, cS: cS, cc: cc, ct: ct, cn: cn, pL: pL, pS: pS };
  }
  // 지도: 고른 기간의 가격 범위(최저·최고에서 5% 더, 현재가 ±6%는 늘 보이게) × 최대 Cmax개 시간 칸
  function heatModel(spanKey, R, Cmax) {
    var rows = heatRows();
    if (rows.length < 2) return null;
    var sp = HSPANS[spanKey], tEnd = rows[rows.length - 1][0];
    var tStart = Math.max(rows[0][0], tEnd - (sp.n - 1) * BKT);
    var nSteps = Math.round((tEnd - tStart) / BKT) + 1, C = Math.max(1, Math.min(Cmax, nSteps));
    var cur = rows[rows.length - 1][4], lo = Infinity, hi = 0;
    for (var i = 0; i < rows.length; i++) if (rows[i][0] >= tStart) { if (rows[i][3] < lo) lo = rows[i][3]; if (rows[i][2] > hi) hi = rows[i][2]; }
    var m = heatRun(rows, R, Math.min(lo * 0.95, cur * 0.94), Math.max(hi * 1.05, cur * 1.06), tStart, C, nSteps);
    m.sp = sp; m.tStart = tStart; m.tEnd = tEnd; m.nSteps = nSteps; m.cur = cur; m.n = rows.length; m.firstT = rows[0][0];
    // 요약·표는 기간과 상관없이 같은 기준: 현재가 ±5%를 0.05% 줄로 계산해서 0.5% 가격대로 묶어요
    m.b = heatBands(heatRun(rows, 200, cur * 0.95, cur * 1.05, 0, 0, 0), cur);
    return m;
  }
  // 0.5% 가격대: 위(숏) up[j] = 현재가 +j×0.5% ~ +(j+1)×0.5%, 아래(롱) dn[j]
  function heatBands(z, cur) {
    var bw = cur * HBAND, n = Math.round(0.05 / HBAND), up = [], dn = [], j;
    for (j = 0; j < n; j++) { up[j] = 0; dn[j] = 0; }
    for (var r = 0; r < z.R; r++) {
      var p = z.pmin + (r + 0.5) * z.dp;
      if (z.pS[r] > 0 && p > cur) { j = Math.min(n - 1, Math.floor((p - cur) / bw)); up[j] += z.pS[r]; }
      if (z.pL[r] > 0 && p < cur) { j = Math.min(n - 1, Math.floor((cur - p) / bw)); dn[j] += z.pL[r]; }
    }
    function best(a) { var bj = -1; for (var k = 0; k < a.length; k++) if (a[k] > 0 && (bj < 0 || a[k] > a[bj])) bj = k; return bj; }
    function sum(a) { var t = 0; for (var k = 0; k < a.length; k++) t += a[k]; return t; }
    return { bw: bw, up: up, dn: dn, bu: best(up), bd: best(dn), su5: sum(up), sd5: sum(dn) };
  }
  function heatImage(m) {
    // 밝기 기준: 값이 있는 칸 중 상위 0.5% (몇 칸 때문에 전체가 어두워지지 않게)
    var n = m.C * m.R, nz = 0, i, v;
    for (i = 0; i < n; i++) if (m.cL[i] + m.cS[i] > 0) nz++;
    var all = new Float32Array(nz), j = 0;
    for (i = 0; i < n; i++) { v = m.cL[i] + m.cS[i]; if (v > 0) all[j++] = v; }
    all.sort();
    var vmax = nz ? all[Math.min(nz - 1, Math.floor(nz * 0.995))] : 0;
    var lut = heatLut(), cv = document.createElement('canvas');
    cv.width = m.C; cv.height = m.R;
    var cx = cv.getContext('2d'), img = cx.createImageData(m.C, m.R), d = img.data;
    for (var c = 0; c < m.C; c++) {
      for (var r = 0; r < m.R; r++) {
        var t = vmax > 0 ? Math.min(1, (m.cL[c * m.R + r] + m.cS[c * m.R + r]) / vmax) : 0;
        var li = Math.round(Math.pow(t, HGAMMA) * 255) * 3, o = ((m.R - 1 - r) * m.C + c) * 4;
        d[o] = lut[li]; d[o + 1] = lut[li + 1]; d[o + 2] = lut[li + 2]; d[o + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    m.vmax = vmax;
    return cv;
  }
  function niceStep(v) {
    var e = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), x = v / e;
    return (x <= 1 ? 1 : x <= 2 ? 2 : x <= 2.5 ? 2.5 : x <= 5 ? 5 : 10) * e;
  }
  function p0(p) { return Math.round(p).toLocaleString('en-US'); }
  function hmd(t) { var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm(t); }

  // ── 그리기 ──
  function heatRender() {
    if (!root || !st.open || cfg.tab !== 'map') return;
    var sk = hSpan(), btns = root.querySelectorAll('[data-hspan]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-hspan') === sk));
    var box = $('#lq-hm'), W = Math.max(280, Math.round(box.clientWidth || 340)), H = W < 360 ? 330 : 360;
    var lay = { W: W, H: H, x0: 46, y0: 10, pw: 58, pb: 24 };
    lay.plotW = W - lay.x0 - lay.pw; lay.plotH = H - lay.y0 - lay.pb;
    var R = Math.round(lay.plotH / 2), Cmax = Math.round(lay.plotW), key = sk + '|' + R + '|' + Cmax, dkey = key + '|' + heat.at;
    if (!heat.m || heat.m.dkey !== dkey) {
      var keep = heat.m && heat.m.key === key ? heat.hi : null;   // 1분마다 새로 받아도 같은 화면이면 누른 곳 유지
      heat.m = heatModel(sk, R, Cmax);
      heat.hi = heat.m ? keep : null;
      if (heat.m) { heat.m.key = key; heat.m.dkey = dkey; heat.img = heatImage(heat.m); }
    }
    heat.lay = lay;
    var m = heat.m, msg = $('#lq-hm-msg'), empty = $('#lq-hm-empty');
    var errTxt = heat.err === 'key' ? '수집 서버 열쇠가 맞지 않아요.' : heat.err ? '청산 지도를 불러오지 못했어요. 잠시 뒤 다시 시도해요.' : '';
    msg.hidden = !(errTxt && m); msg.textContent = errTxt;
    var few = m && m.n < 24;
    if (!m || few) {
      empty.hidden = false;
      empty.textContent = !m && errTxt ? errTxt : !heat.at ? '불러오는 중…' : '데이터를 모으는 중이에요. 잠시 뒤 다시 열어 주세요.';
    } else empty.hidden = true;
    heatSummary(m && !few ? m : null);
    if (heat.hi && m && !few) heatShow(heat.hi); else { heat.hi = null; $('#lq-hm-tip').hidden = true; heatDraw(); }
    heatTable(m && !few ? m : null);
  }
  function heatSummary(m) {
    var b = m && m.b;
    $('#lq-hm-px').textContent = m ? '$' + p0(m.cur) : '—';
    var st2 = heat.st || {}, miss = [];
    ['ok', 'bb', 'gt'].forEach(function (s) { var x = st2[s]; if (!x || !x.last || heat.srvNow - x.last > 30 * 60000) miss.push(HSRCN[s]); });
    var base = st2.px && st2.px.at ? st2.px.at : m ? m.tEnd : 0;
    $('#lq-hm-src').textContent = m ? 'OKX·바이빗·게이트 BTC 무기한 · ' + hm(base) + ' 기준' + (miss.length && miss.length < 3 ? ' · ' + miss.join('·') + ' 빠짐' : '') :
      (heat.err ? '불러오지 못했어요' : '불러오는 중…');
    function kpi(id, j, sgn, arr) {
      var v = $('#lq-hm-' + id), s = $('#lq-hm-' + id + 's');
      if (!m || j < 0) { v.textContent = '—'; s.textContent = m ? '5% 안에 없어요' : ''; return; }
      var p = m.cur + sgn * (j + 0.5) * b.bw;
      v.textContent = p0(p);
      s.textContent = (sgn > 0 ? '+' : '−') + ((j + 0.5) * HBAND * 100).toFixed(1) + '% · 약 ' + usd(arr[j]);
    }
    kpi('up', b ? b.bu : -1, 1, b ? b.up : []);
    kpi('dn', b ? b.bd : -1, -1, b ? b.dn : []);
    var sp = $('#lq-hm-split'), bal = $('#lq-hm-bal'), T = b ? b.su5 + b.sd5 : 0;
    sp.classList.toggle('lq-nodata', !T);
    sp.innerHTML = T ? (b.sd5 > 0 ? '<i class="L" style="flex:' + b.sd5 + ' 1 0"></i>' : '') + (b.su5 > 0 ? '<i class="S" style="flex:' + b.su5 + ' 1 0"></i>' : '') : '';
    sp.setAttribute('aria-label', T ? '5% 안 롱 ' + Math.round(b.sd5 / T * 100) + '%, 숏 ' + Math.round(b.su5 / T * 100) + '%' : '데이터 없음');
    bal.innerHTML = T ? '<span><span class="lq-sw L"></span>5% 내리면 롱 <b>' + usd(b.sd5) + '</b></span><span><span class="lq-sw S"></span>5% 오르면 숏 <b>' + usd(b.su5) + '</b></span>' : '';
  }
  function heatDraw() {
    var cv = $('#lq-hm-c'), lay = heat.lay, m = heat.m;
    if (!cv || !lay) return;
    var W = lay.W, H = lay.H, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    cv.style.height = H + 'px';
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var x0 = lay.x0, y0 = lay.y0, pw = lay.plotW, ph = lay.plotH, xp = x0 + pw;
    ctx.fillStyle = HSTOPS[0]; ctx.fillRect(x0, y0, pw, ph);
    if (!m || m.n < 24) { cv.setAttribute('aria-label', '비트코인 청산 지도: 데이터 없음'); return; }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(heat.img, 0, 0, m.C, m.R, x0, y0, pw, ph);
    function yOf(p) { return y0 + ph - (p - m.pmin) / (m.pmax - m.pmin) * ph; }
    function xOf(c) { return x0 + (c + 0.5) * pw / m.C; }
    ctx.font = '10px -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif';
    ctx.textBaseline = 'middle';
    // 가격 눈금 (왼쪽)
    var step = niceStep((m.pmax - m.pmin) / 6), yc = yOf(m.cur);
    ctx.textAlign = 'right';
    for (var p = Math.ceil(m.pmin / step) * step; p <= m.pmax; p += step) {
      var y = Math.round(yOf(p)) + 0.5;
      ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(x0, y - 0.5, pw, 1);
      if (Math.abs(y - yc) > 13 && y > y0 + 5 && y < y0 + ph - 5) { ctx.fillStyle = '#a0a0a0'; ctx.fillText(p0(p), x0 - 6, y); }
    }
    // 가격 흐름 (흰 선, 어두운 테두리)
    ctx.beginPath();
    var started = false;
    for (var c = 0; c < m.C; c++) {
      if (!m.ct[c]) continue;
      var xx = xOf(c), yy = yOf(m.cc[c]);
      if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    // 오른쪽: 지금 남아 있는 가격대별 청산 (위 숏 · 아래 롱)
    var pmaxv = 0, r;
    for (r = 0; r < m.R; r++) { if (m.pL[r] > pmaxv) pmaxv = m.pL[r]; if (m.pS[r] > pmaxv) pmaxv = m.pS[r]; }
    var rh = ph / m.R, bwMax = lay.pw - 6;
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(xp, y0, lay.pw, ph);
    if (pmaxv > 0) {
      for (r = 0; r < m.R; r++) {
        var yr = y0 + ph - (r + 1) * rh;
        if (m.pS[r] > 0) { ctx.fillStyle = '#3b82f6'; ctx.fillRect(xp + 1, yr, Math.max(1, m.pS[r] / pmaxv * bwMax), rh); }
        if (m.pL[r] > 0) { ctx.fillStyle = '#ef4444'; ctx.fillRect(xp + 1, yr, Math.max(1, m.pL[r] / pmaxv * bwMax), rh); }
      }
    }
    // 가장 많이 몰린 가격대 표시 (지도 오른쪽 끝)
    var b = m.b;
    [[b.bu, 1, '#3b82f6', b.up], [b.bd, -1, '#ef4444', b.dn]].forEach(function (z) {
      if (z[0] < 0) return;
      var pc = m.cur + z[1] * (z[0] + 0.5) * b.bw, y = yOf(pc);
      if (y < y0 + 8 || y > y0 + ph - 8) return;
      var txt = p0(pc) + ' · ' + usd(z[3][z[0]]);
      var tw = ctx.measureText(txt).width + 16, tx = xp - tw - 4;
      ctx.fillStyle = 'rgba(0,0,0,.72)'; heatRound(ctx, tx, y - 9, tw, 18, 9); ctx.fill();
      ctx.fillStyle = z[2]; ctx.beginPath(); ctx.arc(tx + 8, y, 3, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(txt, tx + 14, y + 0.5);
    });
    // 현재가 (점선 + 왼쪽 표시)
    var yC = Math.round(yc) + 0.5;
    ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, yC); ctx.lineTo(W, yC); ctx.stroke(); ctx.setLineDash([]);
    var lbl = p0(m.cur);
    ctx.font = '600 10px -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif';
    var lw = Math.max(x0 - 2, ctx.measureText(lbl).width + 8);
    ctx.fillStyle = '#fff'; heatRound(ctx, x0 - lw - 1, yC - 8, lw, 16, 4); ctx.fill();
    ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.fillText(lbl, x0 - lw / 2 - 1, yC + 0.5);
    ctx.font = '10px -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif';
    // 시간 눈금 (아래)
    var tk = m.sp.tick * 3600000, ty = y0 + ph + 13, span = m.nSteps * BKT;
    function xT(t) { return x0 + (t - m.tStart + BKT / 2) / span * pw; }
    ctx.fillStyle = '#a0a0a0'; ctx.textAlign = 'center';
    var t0 = new Date(m.tStart); t0.setMinutes(0, 0, 0);
    for (var t = t0.getTime() + 3600000; t <= m.tEnd; t += 3600000) {
      var dd = new Date(t), hh = dd.getHours();
      if (tk >= 86400000 ? hh !== 0 : hh % m.sp.tick !== 0) continue;
      var xt = xT(t);
      if (xt < x0 + 16 || xt > xp - 44) continue;
      ctx.fillRect(Math.round(xt), y0 + ph, 1, 3);
      ctx.fillText(tk >= 86400000 || hh === 0 ? (dd.getMonth() + 1) + '/' + dd.getDate() : pad2(hh) + ':00', xt, ty);
    }
    ctx.textAlign = 'right'; ctx.fillText('지금', xp, ty);
    // 누른 곳 표시
    var hi = heat.hi;
    if (hi && hi.area === 'map' && hi.c >= m.C) hi.c = m.C - 1;
    if (hi) {
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1;
      var yh = Math.round(y0 + ph - (hi.r + 0.5) * rh) + 0.5;
      ctx.beginPath(); ctx.moveTo(hi.area === 'map' ? x0 : xp, yh); ctx.lineTo(W, yh); ctx.stroke();
      if (hi.area === 'map') { var xh = Math.round(xOf(hi.c)) + 0.5; ctx.beginPath(); ctx.moveTo(xh, y0); ctx.lineTo(xh, y0 + ph); ctx.stroke(); }
    }
    cv.setAttribute('aria-label', '비트코인 청산 지도, 최근 ' + m.sp.label + '. 현재가 ' + p0(m.cur) + '달러. ' +
      (b.bu >= 0 ? '위쪽 숏 청산이 가장 많은 곳 ' + p0(m.cur + (b.bu + 0.5) * b.bw) + '달러 약 ' + usd(b.up[b.bu]) + '. ' : '') +
      (b.bd >= 0 ? '아래쪽 롱 청산이 가장 많은 곳 ' + p0(m.cur - (b.bd + 0.5) * b.bw) + '달러 약 ' + usd(b.dn[b.bd]) + '.' : ''));
  }
  function heatRound(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  // 누르면: 지도는 그 시각·가격의 추정 청산, 오른쪽 막대는 그 가격대와 현재가부터 거기까지의 합계
  // area: 끄는 중이면 처음 누른 곳('map'·'prof')에 고정하고 가장자리에 붙임 — 손가락이 옆이나 밖으로 조금 밀려도 계속 읽어요
  function heatPick(clientX, clientY, area) {
    var cv = $('#lq-hm-c'), lay = heat.lay, m = heat.m;
    if (!cv || !lay || !m || m.n < 24) return null;
    var rc = cv.getBoundingClientRect(), x = (clientX - rc.left) * (lay.W / rc.width), y = (clientY - rc.top) * (lay.H / rc.height);
    var xe = lay.x0 + lay.plotW;
    if (area) { y = Math.max(lay.y0, Math.min(lay.y0 + lay.plotH, y)); x = area === 'map' ? Math.max(lay.x0, Math.min(xe, x)) : xe + 1; }
    if (y < lay.y0 || y > lay.y0 + lay.plotH || x < lay.x0) return null;
    var r = Math.min(m.R - 1, Math.max(0, Math.floor((lay.y0 + lay.plotH - y) / lay.plotH * m.R)));
    if (x <= xe) return { area: 'map', c: Math.min(m.C - 1, Math.floor((x - lay.x0) / lay.plotW * m.C)), r: r };
    return { area: 'prof', r: r };
  }
  function heatShow(hi) {
    heat.hi = hi;
    heatDraw();
    var tip = $('#lq-hm-tip'), m = heat.m, lay = heat.lay;
    if (!hi || !m || m.n < 24) { tip.hidden = true; return; }
    var p = m.pmin + (hi.r + 0.5) * m.dp, d = (p / m.cur - 1) * 100, html;
    if (hi.area === 'map') {
      var vL = m.cL[hi.c * m.R + hi.r], vS = m.cS[hi.c * m.R + hi.r], side = vS > vL ? 'S' : 'L', v = Math.max(vL, vS);
      html = '<div class="lq-tip-t">' + (m.ct[hi.c] ? hmd(m.ct[hi.c]) : '') + ' · ' + p0(p) + '</div>' +
        '<div class="lq-tip-r">' + (v > 0 ? '<span class="lq-key ' + side + '"></span><b>' + usd(v) + '</b><em>' + (side === 'S' ? '숏' : '롱') + ' 청산 추정</em>' :
          '<em>남은 청산 추정 없음</em>') + '</div>';
    } else {
      var above = p > m.cur, amt = above ? m.pS[hi.r] : m.pL[hi.r], cum = 0, k;
      if (above) { for (k = 0; k <= hi.r; k++) if (m.pmin + (k + 0.5) * m.dp > m.cur) cum += m.pS[k]; }
      else { for (k = hi.r; k < m.R; k++) if (m.pmin + (k + 0.5) * m.dp < m.cur) cum += m.pL[k]; }
      html = '<div class="lq-tip-t">' + p0(p) + ' (' + (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1) + '%)</div>' +
        '<div class="lq-tip-r"><span class="lq-key ' + (above ? 'S' : 'L') + '"></span><b>' + usd(amt) + '</b><em>이 가격 ' + (above ? '숏' : '롱') + ' 청산</em></div>' +
        '<div class="lq-tip-r"><span class="lq-key ' + (above ? 'S' : 'L') + '"></span><b>' + usd(cum) + '</b><em>여기까지 ' + (above ? '오르면' : '내리면') + ' 합계</em></div>';
    }
    tip.innerHTML = html;
    tip.hidden = false;
    heatPlace();
  }
  // 말풍선 자리. 마우스·키보드: 고른 칸 위(자리가 없으면 아래). 손가락: 손끝에 가리지 않게 손가락 위로 넉넉히 —
  // 지도 밖(카드 머리·위 카드)까지 올라가도 되지만 맨 위 '닫기' 줄 밑으로는 숨지 않게, 그래도 자리가 없으면 손가락 옆(아래는 손에 가려요).
  function heatPlace() {
    var tip = $('#lq-hm-tip'), m = heat.m, lay = heat.lay, hi = heat.hi;
    if (!hi || !m || !lay || tip.hidden) return;
    var box = $('#lq-hm'), bw = box.clientWidth, sx = bw / lay.W, tw = tip.offsetWidth || 150, th = tip.offsetHeight || 50, left, top;
    var f = heat.touch && heat.finger;
    if (!f) {
      left = (hi.area === 'map' ? lay.x0 + (hi.c + 0.5) * lay.plotW / m.C : lay.x0 + lay.plotW + lay.pw / 2) * sx;
      var cy = (lay.y0 + lay.plotH - (hi.r + 0.5) * lay.plotH / m.R) * sx;
      top = cy > th + 24 ? cy - th - 12 : cy + 12;
    } else {
      var bar = root.querySelector('.lq-top'), lim = (bar ? bar.getBoundingClientRect().bottom : 0) + 4 - box.getBoundingClientRect().top;
      left = f.x; top = f.y - 36 - th;
      if (top < lim) {
        var roomL = f.x - 30, roomR = bw - f.x - 30;
        left = roomL >= tw || roomL >= roomR ? f.x - 28 - tw / 2 : f.x + 28 + tw / 2;
        top = Math.max(lim, Math.min(lay.H * sx - th, f.y - th / 2));
      }
    }
    tip.style.left = Math.max(tw / 2 + 2, Math.min(bw - tw / 2 - 2, left)) + 'px';
    tip.style.top = top + 'px';
  }
  function heatTable(m) {
    var btn = $('#lq-hm-tbtn'), box = $('#lq-hm-table');
    btn.hidden = !m;
    btn.textContent = heat.showTable ? '표 닫기' : '표로 보기';
    if (!m || !heat.showTable) { box.innerHTML = ''; return; }
    var b = m.b, n5 = b.up.length, rows = [], j;
    function row(j, sgn, v) {
      var a = m.cur + sgn * j * b.bw, z = m.cur + sgn * (j + 1) * b.bw;
      return '<tr><td><span class="lq-key ' + (sgn > 0 ? 'S' : 'L') + '"></span>' + p0(Math.min(a, z)) + '–' + p0(Math.max(a, z)) + '</td><td>' +
        (sgn > 0 ? '+' : '−') + trimNum(j * HBAND * 100, 1) + '~' + trimNum((j + 1) * HBAND * 100, 1) + '%</td><td>' + (v > 0 ? usd(v) : '—') + '</td></tr>';
    }
    for (j = n5 - 1; j >= 0; j--) rows.push(row(j, 1, b.up[j] || 0));
    rows.push('<tr class="lq-hm-cur"><td colspan="3">현재가 ' + p0(m.cur) + '</td></tr>');
    for (j = 0; j < n5; j++) rows.push(row(j, -1, b.dn[j] || 0));
    box.innerHTML = '<table class="lq-table lq-hm-tbl"><thead><tr><th>가격대</th><th>현재가 대비</th><th>남은 청산 추정</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }
  function heatBind() {
    var cv = $('#lq-hm-c'), drag = null, area = null, raf = 0, next = null;
    function same(a, b) { return a === b || (!!a && !!b && a.area === b.area && a.r === b.r && a.c === b.c); }
    function show(hi) { if (same(hi, heat.hi) && !!hi === !$('#lq-hm-tip').hidden) heatPlace(); else heatShow(hi); }   // 같은 칸이면 말풍선만 옮김
    function queue(hi) { next = hi; if (!raf) raf = requestAnimationFrame(function () { raf = 0; show(next); }); }
    function finger(e) { var r = $('#lq-hm').getBoundingClientRect(); heat.finger = { x: e.clientX - r.left, y: e.clientY - r.top }; }
    // 손가락으로 누른 채 움직이면 그 자리 가격·금액을 따라가며 보여 줘요. 지도 위에서 시작한 터치는
    // 화면 스크롤로 넘기지 않아요(CSS touch-action:none). 화면은 지도 바깥을 끌어서 내려요.
    cv.addEventListener('pointerdown', function (e) {
      heat.touch = e.pointerType !== 'mouse';
      if (heat.touch) finger(e); else heat.finger = null;
      var hi = heatPick(e.clientX, e.clientY);
      if (heat.touch) { drag = e.pointerId; area = hi ? hi.area : null; try { cv.setPointerCapture(e.pointerId); } catch (x) {} }
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      heatShow(hi);
    });
    cv.addEventListener('pointermove', function (e) {
      if (drag !== null && e.pointerId === drag) {
        var hi = heatPick(e.clientX, e.clientY, area);
        if (hi && !area) area = hi.area;      // 눈금 자리에서 누르고 지도로 들어오면 그때부터 따라가요
        finger(e);
        queue(hi);
      } else if (e.pointerType === 'mouse') { heat.touch = false; heat.finger = null; queue(heatPick(e.clientX, e.clientY)); }
    });
    function end(e) { if (e.pointerId === drag) { drag = null; area = null; } }   // 손을 떼도 마지막 값은 남겨 둬요
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') queue(null); });
    // touch-action을 다 따르지 않는 브라우저(예전 iOS 등)에서도 지도 위 끌기가 화면을 움직이지 않게
    cv.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    cv.addEventListener('keydown', function (e) {
      var m = heat.m; if (!m || m.n < 24) return;
      heat.touch = false;
      var hi = heat.hi || { area: 'map', c: m.C - 1, r: Math.floor((m.cur - m.pmin) / m.dp) };
      if (e.key === 'Escape') { heatShow(null); return; }
      var dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dr = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (!dc && !dr) return;
      e.preventDefault();
      if (hi.area === 'map') hi = { area: 'map', c: Math.max(0, Math.min(m.C - 1, hi.c + dc)), r: Math.max(0, Math.min(m.R - 1, hi.r + dr * 2)) };
      else hi = { area: 'prof', r: Math.max(0, Math.min(m.R - 1, hi.r + dr * 2)) };
      heatShow(hi);
    });
  }

  // ═══ 열기 · 닫기 ═══
  var prevOverflow = '', openedAt = 0, prevToast = null;
  // 라이징타임 본 알림(RSI 경보 토스트, z-index 999)이 이 화면(10000) 뒤에 가려지지 않게, 열려 있는 동안만
  // 위로 올리고 이 화면의 상단 바(닫기) 아래에 놓음. 닫으면 원래대로 되돌림.
  function mainToasts(up) {
    var el = document.getElementById('toasts'); if (!el) return;
    if (up) {
      if (prevToast === null) prevToast = { z: el.style.zIndex, top: el.style.top };
      el.style.zIndex = '10030'; el.style.top = 'calc(env(safe-area-inset-top, 0px) + 76px)';
    } else if (prevToast !== null) {
      el.style.zIndex = prevToast.z; el.style.top = prevToast.top; prevToast = null;
    }
  }
  function open() {
    build();
    startCollect();
    if (st.open) return;
    st.open = true; root.hidden = false; openedAt = now();
    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    mainToasts(true);
    renderSettings();
    setTab(cfg.tab);
    lastFeedTop = null;
    renderMain(); renderFeed();
    srvPoll();
  }
  function close() {
    if (!st.open) return;
    st.open = false; st.hi = -1;
    root.hidden = true;
    document.documentElement.style.overflow = prevOverflow;
    mainToasts(false);
    stockStop();
    heatStop(); heat.hi = null; $('#lq-hm-tip').hidden = true;
    if (!cfg.bg) stopCollect(); else saveState(true);
    srvSchedule();
  }

  window.RSTLiq = {
    open: open,
    close: close,
    start: function () { startCollect(); srvSchedule(); },
    stop: function () { stopCollect(); srvSchedule(); },
    _coin: coin
  };
})();
