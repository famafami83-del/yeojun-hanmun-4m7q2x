(function(){
'use strict';

/* ---------- error capture (검증용 — 화면에는 아무것도 안 보임) ---------- */
window.__appErrors = [];
window.addEventListener('error', function(e){ window.__appErrors.push(String((e && e.message) || e)); });
window.addEventListener('unhandledrejection', function(e){ window.__appErrors.push('rejection: ' + String(e && e.reason)); });

var DATA = window.HANMUN_DATA;
var HZ = window.HANZI_DATA || {};
var HZ_META = window.HANZI_META || {};
var DERIVED = (window.HANMUN_DERIVED && window.HANMUN_DERIVED.chars) ? window.HANMUN_DERIVED.chars : {};
var DERIVED_META = (window.HANMUN_DERIVED && window.HANMUN_DERIVED.meta) ? window.HANMUN_DERIVED.meta : {};
var TAG_ICON = {subway:'🚇', law:'⚖️', life:'🏠'};
var TAG_LABEL = {subway:'지하철·버스', law:'법률·변호사', life:'생활·교과'};
var HAS_HZ = (typeof HanziWriter !== 'undefined');
function hzLoader(char, onLoad, onError){
  var d = HZ[char];
  if(d){ try{ onLoad(d); }catch(e){ if(onError) onError(e); } }
  else if(onError){ onError(new Error('no stroke data for ' + char)); }
}

/* ---------- storage keys (v1 호환) ---------- */
var K_STAMP = 'yeojun_hanmun_stamp40_v1';
var K_PROG  = 'yeojun_hanmun_progress_v1';
var K_SRS   = 'yeojun_hanmun_srs_v2';
var K_NOTE  = 'yeojun_hanmun_sentences_v1'; // v4: 여준이 단어 노트(내 예문)
var MS = [10,20,30,40];
var MS_ICON = {10:'🥉',20:'🥈',30:'🥇',40:'🏆'};
var VIEW_IDS = {home:'viewHome', session:'viewSession', dict:'viewDict', stamp:'viewStamp', map:'viewMap', perf:'viewPerf', subq:'viewSubq'};

/* ---------- tiny utils ---------- */
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function pad2(n){ return (n < 10 ? '0' : '') + n; }
function dateStr(d){ return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate()); }
function todayStr(){ return dateStr(new Date()); }
function shortDate(s){ if(!s) return ''; var p = String(s).split('-'); return p.length === 3 ? (parseInt(p[1],10) + '/' + parseInt(p[2],10)) : s; }
function shuffle(a){ for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i]; a[i]=a[j]; a[j]=t; } return a; }
function loadJSON(k, def){ try{ var s = localStorage.getItem(k); return s ? JSON.parse(s) : def; }catch(e){ return def; } }
function saveJSON(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
function dayData(n){ return DATA.days[n-1]; }
function stationOfDay(n){ return DATA.stations[Math.floor((n-1)/10)]; }
function unitTitle(u){ return DATA.units[u] ? DATA.units[u].title : ''; }
function findHanja(l, ch){
  if(l && l.hanja){ for(var i=0;i<l.hanja.length;i++){ if(l.hanja[i].char === ch) return l.hanja[i]; } }
  if(CHAR_INDEX[ch]) return CHAR_INDEX[ch];
  if(WORD_EXTRA[ch]){ var w = WORD_EXTRA[ch]; return {char:ch, hun:w.hun, eum:w.eum, strokes:strokeCount(ch), principle:null, psrc:'', note:w.note, words:[]}; }
  return {char:ch, hun:'', eum:'', strokes:0, principle:null, psrc:'', note:'', words:[]};
}
function findVocab(l, w){
  if(l && l.vocab){ for(var i=0;i<l.vocab.length;i++){ if(l.vocab[i].word === w) return l.vocab[i]; } }
  return {word:w, reading:'', meaning:'', structure:null, ssrc:'', kind:'', inner:null, origin:'', example:''};
}
function strokeCount(c){ return (HZ[c] && HZ[c].strokes) ? HZ[c].strokes.length : 0; }

/* ---------- state ---------- */
var stampState = loadJSON(K_STAMP, {v:1, stamps:{}});
if(!stampState || typeof stampState !== 'object') stampState = {v:1, stamps:{}};
if(!stampState.stamps || typeof stampState.stamps !== 'object') stampState.stamps = {};
var progState = loadJSON(K_PROG, {v:1, perf:{journal:0, formation:0}, lastDayDone:null});
if(!progState || typeof progState !== 'object') progState = {v:1, perf:{journal:0, formation:0}, lastDayDone:null};
if(!progState.perf) progState.perf = {journal:0, formation:0};
if(typeof progState.xp !== 'number') progState.xp = 0;
if(!progState.metSeen || typeof progState.metSeen !== 'object') progState.metSeen = {};
// v3.3: 만남 카드에서 듣기(0.82x/0.62x)를 끝까지 들은 글자 — 재방문 시 유지
if(!progState.metListened || typeof progState.metListened !== 'object') progState.metListened = {};
// v4: 내 예문 +50 XP 보너스는 '단어(글자|단어)'마다 1번만
if(!progState.noteBonus || typeof progState.noteBonus !== 'object') progState.noteBonus = {};
// v3.1: 이미 필순 애니메이션을 끝까지 본 글자(만남 카드) — 다시 만나면 잠금 없이 바로 활성
function meetWatched(step, st){
  if(st && st.meetDone) return true;
  return !!(step && progState.metSeen && progState.metSeen[step.char]);
}
function markMeetWatched(step){
  var st = ensureSt(step);
  st.meetDone = true;
  if(!progState.metSeen) progState.metSeen = {};
  if(step && step.char && !progState.metSeen[step.char]){ progState.metSeen[step.char] = 1; saveProg(); }
}
// v3.3: 만남 카드 두 번째 조건 — 본문 듣기(0.82x) 또는 천천히(0.62x) 끝까지 듣기
function meetListenDone(step, st){
  if(st && st.listened) return true;
  return !!(step && step.char && progState.metListened && progState.metListened[step.char]);
}
// v3.3: 만남 카드는 ① 필순 자동 1회 완료 AND ② 듣기 완료 — 둘 다 끝나야 다음으로
function meetReady(step, st){ return meetWatched(step, st) && meetListenDone(step, st); }
var srsState = loadJSON(K_SRS, {v:2, chars:{}, updated:null});
if(!srsState || typeof srsState !== 'object') srsState = {v:2, chars:{}, updated:null};
if(!srsState.chars || typeof srsState.chars !== 'object') srsState.chars = {};
if(typeof srsState.v !== 'number') srsState.v = 2;

function saveStamp(){ saveJSON(K_STAMP, stampState); }
function saveProg(){ saveJSON(K_PROG, progState); }
function saveSrs(){ srsState.updated = new Date().toISOString(); saveJSON(K_SRS, srsState); }
// v4: 여준이 단어 노트 — 내가 쓴 예문 한 줄들
var noteState = loadJSON(K_NOTE, []);
if(!Array.isArray(noteState)) noteState = [];
noteState = noteState.filter(function(x){ return x && typeof x.sentence === 'string' && x.sentence; });
function saveNote(){ saveJSON(K_NOTE, noteState); }
function noteCount(){ return noteState.length; }
var NOTE_BADGES = [
  {n:1, name:'첫 작가', ico:'✏️'},
  {n:3, name:'말랑 작가', ico:'🍡'},
  {n:5, name:'단어 탐정', ico:'🔍'},
  {n:10, name:'문장 마스터', ico:'🏆'},
  {n:20, name:'변호사 작가', ico:'⚖️'}
];
function noteBadgeInfo(count){
  if(count == null) count = noteState.length;
  var cur = null, next = null;
  NOTE_BADGES.forEach(function(b){ if(count >= b.n) cur = b; else if(!next) next = b; });
  return {cur:cur, next:next};
}
function noteBadgeText(count){
  if(count == null) count = noteState.length;
  var i = noteBadgeInfo(count);
  if(i.cur) return i.cur.ico + ' ' + i.cur.name + ' · ' + count + '문장';
  return '📒 ' + count + '문장 · 첫 작가까지 ' + ((i.next ? i.next.n : 1) - count) + '문장';
}
function noteBonusKey(char, word){ return String(word); }
function noteHasBonus(char, word){ return !!(progState.noteBonus && progState.noteBonus[noteBonusKey(char, word)]); }
function srsCount(){ return Object.keys(srsState.chars).length; }
// v4: 파생단어 헬퍼
function derivedOf(c){ return (DERIVED[c] && DERIVED[c].words) ? DERIVED[c].words : []; }
function tagRank(tag){ return tag === 'subway' ? 0 : (tag === 'law' ? 1 : 2); }
function tagIcon(tag){ return TAG_ICON[tag] || '🏠'; }
function tagLabel(tag){ return TAG_LABEL[tag] || '생활·교과'; }
function tagChipHtml(tag){ return '<span class="dw-tag t-' + esc(tag || 'life') + '">' + tagIcon(tag) + ' ' + esc(tagLabel(tag)) + '</span>'; }
function dwKoHtml(w, pos){
  w = String(w || ''); pos = pos || 0;
  if(pos < 0 || pos >= w.length) return esc(w);
  return esc(w.slice(0, pos)) + '<b class="dw-hit">' + esc(w.charAt(pos)) + '</b>' + esc(w.slice(pos + 1));
}
function dwHtml(dw){
  return '<span class="dw-ko">' + dwKoHtml(dw.w, dw.pos) + '</span>' + (dw.h ? '<span class="dw-hanja hanja">' + esc(dw.h) + '</span>' : '');
}

function stampOf(day){ return stampState.stamps[String(day)] || null; }
function isAuto(day){ var s = stampOf(day); return !!(s && s.auto); }
function isManual(day){ var s = stampOf(day); return !!(s && s.manual); }
function isStamped(day){ var s = stampOf(day); return !!(s && (s.auto || s.manual)); }
function stampedCount(){ var c = 0; for(var d = 1; d <= 40; d++) if(isStamped(d)) c++; return c; }
function nextDay(){ for(var d = 1; d <= 40; d++) if(!isStamped(d)) return d; return null; }
function streak(){
  var dates = {};
  Object.keys(stampState.stamps).forEach(function(k){ var s = stampState.stamps[k]; if(!s) return; if(s.auto) dates[s.auto] = 1; if(s.manual) dates[s.manual] = 1; });
  var d = new Date(); var c = 0;
  if(!dates[dateStr(d)]) d.setDate(d.getDate() - 1);
  while(dates[dateStr(d)]){ c++; d.setDate(d.getDate() - 1); }
  return c;
}
function milestoneText(m){
  if(m === 10) return '🎉 10일 달성! 다음 20일까지 10일 남았어요!';
  if(m === 20) return '🥈 20일 달성! 다음 30일까지 10일 남았어요!';
  if(m === 30) return '🥇 30일 달성! 이제 40일까지 10일!';
  return '🏆 40일 완주! 여준이 한문 1호선 종점에 도착했어요!';
}
function autoStamp(day){
  var before = stampedCount();
  var s = stampState.stamps[String(day)] || {};
  var added = !s.auto;
  if(added){ s.auto = todayStr(); stampState.stamps[String(day)] = s; saveStamp(); }
  var after = stampedCount();
  var ms = null;
  MS.forEach(function(m){ if(!ms && before < m && after >= m) ms = m; });
  progState.lastDayDone = day; saveProg();
  return {added: added, milestone: ms};
}

/* ---------- char index / dict ---------- */
var CHAR_INDEX = {};
var DICT_BY_STATION = {1:[],2:[],3:[],4:[]};
var DICT_LIST = [];
(function buildIndex(){
  DATA.stations.forEach(function(st){
    Object.keys(DATA.lessons).forEach(function(lid){
      var l = DATA.lessons[lid];
      if(l.unit !== st.unit) return;
      (l.hanja || []).forEach(function(h){
        if(CHAR_INDEX[h.char]) return;
        CHAR_INDEX[h.char] = {char:h.char, hun:h.hun, eum:h.eum, strokes:h.strokes, principle:h.principle, psrc:h.psrc, note:h.note, words:h.words||[], lesson:lid, unit:l.unit, station:st.id};
        DICT_BY_STATION[st.id].push(h.char);
        DICT_LIST.push(h.char);
      });
    });
  });
})();

/* ---------- v3: 단어·성어에만 쓰이는 한자 (교과서 219자 밖, 어휘 전용 17자) ---------- */
// 단어를 조립하기 전에 이 글자들도 만남 카드(meet)로 먼저 보여 주고 설명한다.
var WORD_EXTRA = {
  '煙': {hun:'연기', eum:'연', note:'단어 煙氣(연기)에 쓰이는 글자'},
  '氣': {hun:'기운', eum:'기', note:'단어 煙氣(연기)에 쓰이는 글자'},
  '延': {hun:'늘일', eum:'연', note:'단어 延期(연기)에 쓰이는 글자'},
  '期': {hun:'기약할', eum:'기', note:'단어 延期(연기)에 쓰이는 글자'},
  '演': {hun:'펼', eum:'연', note:'단어 演技(연기)에 쓰이는 글자'},
  '技': {hun:'재주', eum:'기', note:'단어 演技(연기)에 쓰이는 글자'},
  '聽': {hun:'들을', eum:'청', note:'단어 聽者(청자)에 쓰이는 글자'},
  '主': {hun:'주인', eum:'주', note:'단어 民主(민주)·主權(주권)에 쓰이는 글자'},
  '權': {hun:'권세', eum:'권', note:'단어 主權(주권)에 쓰이는 글자'},
  '流': {hun:'흐를', eum:'류', note:'단어 電流(전류)에 쓰이는 글자'},
  '色': {hun:'빛', eum:'색', note:'단어 色感(색감)·原色(원색)에 쓰이는 글자'},
  '感': {hun:'느낄', eum:'감', note:'단어 色感(색감)에 쓰이는 글자'},
  '原': {hun:'근원', eum:'원', note:'단어 原色(원색)에 쓰이는 글자'},
  '管': {hun:'대롱', eum:'관', note:'성어 管鮑之交(관포지교)에 쓰이는 글자'},
  '鮑': {hun:'절인 물고기', eum:'포', note:'성어 管鮑之交(관포지교)에 쓰이는 글자'},
  '交': {hun:'사귈', eum:'교', note:'성어 管鮑之交(관포지교)에 쓰이는 글자'},
  '敎': {hun:'가르칠', eum:'교', note:'단어 敎科書(교과서)에 쓰이는 글자 (교과서 표기)'}
};
function isExtraChar(c){ return !CHAR_INDEX[c] && !!WORD_EXTRA[c]; }
function charBase(c){ return CHAR_INDEX[c] || WORD_EXTRA[c] || null; }

/* ---------- v3: 훈·음 / 단어·성어 인덱스 (보기 안전 검사용) ---------- */
var HUN_CHARS = {};
var EUM_CHARS = {};
(function buildHunEum(){
  function add(c, h, e){
    if(!h || !e) return;
    if(!HUN_CHARS[h]) HUN_CHARS[h] = [];
    if(!EUM_CHARS[e]) EUM_CHARS[e] = [];
    HUN_CHARS[h].push(c); EUM_CHARS[e].push(c);
  }
  // 보기(훈·음) 안전 기준은 교과서 219자(CHAR_INDEX)만 — 어휘 전용 글자(17자)의 훈·음은 보기 근거로 쓰지 않는다
  Object.keys(CHAR_INDEX).forEach(function(c){ add(c, CHAR_INDEX[c].hun, CHAR_INDEX[c].eum); });
})();
var VOCAB_LIST = [];
(function buildVocabIndex(){
  var seen = {};
  Object.keys(DATA.lessons).forEach(function(lid){
    var l = DATA.lessons[lid];
    (l.vocab || []).forEach(function(v){
      if(seen[v.word]) return; seen[v.word] = 1;
      VOCAB_LIST.push({l:lid, w:v.word, t:(v.t === 'idiom' ? 'idiom' : 'word'), reading:v.reading || '', meaning:v.meaning || '', inner:v.inner || ''});
    });
  });
})();
function vocabBy(field, value, onlyIdiom){
  var out = [];
  VOCAB_LIST.forEach(function(v){ if(onlyIdiom && v.t !== 'idiom') return; if(v[field] === value) out.push(v); });
  return out;
}

/* ---------- glyph similarity (비슷한 글자 보기) ---------- */
var SIG_CACHE = {};
function glyphSig(c){
  if(SIG_CACHE.hasOwnProperty(c)) return SIG_CACHE[c];
  var d = HZ[c];
  if(!d || !d.medians){ SIG_CACHE[c] = null; return null; }
  var g = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
  d.medians.forEach(function(med){
    if(!med || !med.length) return;
    var stepN = Math.max(1, Math.floor(med.length / 4));
    for(var i=0;i<med.length;i+=stepN){
      var p = med[i];
      var x = Math.max(0, Math.min(3, Math.floor(p[0]/256)));
      var y = Math.max(0, Math.min(3, Math.floor(p[1]/256)));
      g[y*4+x] += 1;
    }
  });
  var norm = 0; for(var k=0;k<16;k++) norm += g[k]*g[k];
  norm = Math.sqrt(norm) || 1;
  var sig = g.map(function(v){ return v/norm; });
  SIG_CACHE[c] = sig; return sig;
}
function glyphSim(a, b){
  var sa = glyphSig(a), sb = glyphSig(b);
  if(!sa || !sb) return 0;
  var dot = 0; for(var i=0;i<16;i++) dot += sa[i]*sb[i];
  return dot;
}
function pickDistractors(ch, k){
  var base = CHAR_INDEX[ch]; if(!base) return [];
  var out = [], used = {};
  used[base.hun + ' ' + base.eum] = 1;
  var cands = DICT_LIST.filter(function(c){ return c !== ch && CHAR_INDEX[c]; }).map(function(c){
    var h = CHAR_INDEX[c];
    var sc = glyphSim(ch, c) * 10;
    if(h.unit === base.unit) sc += 0.35;
    if(Math.abs(h.strokes - base.strokes) <= 1) sc += 0.25;
    sc += Math.random() * 0.08;
    return {c:c, sc:sc};
  });
  cands.sort(function(a,b){ return b.sc - a.sc; });
  for(var i=0;i<cands.length && out.length<k;i++){
    var h = CHAR_INDEX[cands[i].c];
    var label = h.hun + ' ' + h.eum;
    if(used[label]) continue;
    if(h.hun === base.hun && h.eum === base.eum) continue;
    used[label] = 1; out.push(cands[i].c);
  }
  return out;
}

/* ---------- toast ---------- */
var toastTimer = null;
function toast(msg){
  var t = $('toast'); if(!t) return; t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(function(){ t.classList.remove('show'); setTimeout(function(){ if(!t.classList.contains('show')) t.textContent = ''; }, 240); }, 2200);
}

/* ---------- speech (TTS ko-KR, 0.82x / 0.62x + 어절별 노란 추적) ---------- */
var RATE_MAIN = 0.82;   // 듣기(기본) — 1.0 → 0.82 (혜경님: 읽는 속도가 너무 빨라)
var RATE_SLOW = 0.62;   // 천천히 — 0.7 → 0.62
var SPEECH_MS_PER_CHAR = 195; // rate 1.0 기준 글자당 추정 시간(ms). 느린 rate일수록 비례해 길어짐
var readingEls = [];
var speechSeq = 0;
var activeSpeech = null;
function clearReading(){
  readingEls.forEach(function(el){ if(el) el.classList.remove('reading'); });
  readingEls = [];
  if(activeSpeech && activeSpeech.track){ activeSpeech.track.stop(); }
  activeSpeech = null;
  var nows = document.querySelectorAll('.word-tok.now');
  for(var i=0;i<nows.length;i++) nows[i].classList.remove('now');
}
function stopSpeaking(){
  speechSeq++;
  try{ if(window.speechSynthesis) window.speechSynthesis.cancel(); }catch(e){}
  clearReading();
}
function getKoVoice(){
  try{
    var vs = window.speechSynthesis.getVoices() || [];
    for(var i=0;i<vs.length;i++){ if(/^ko[-_]KR/i.test(vs[i].lang)) return vs[i]; }
    for(var j=0;j<vs.length;j++){ if(/^ko/i.test(vs[j].lang)) return vs[j]; }
  }catch(e){}
  return null;
}
// 문장을 어절(.word-tok) 단위로 감싼다. part: 'main' | 'sub' | 'sub main'(공백 구분)
function tokHtml(text, part){
  var s = String(text == null ? '' : text);
  var pieces = s.split(/(\s+)/);
  var out = '';
  for(var i=0;i<pieces.length;i++){
    var p = pieces[i]; if(!p) continue;
    if(/^\s+$/.test(p)){ out += p; continue; }
    if(/[0-9A-Za-z\uac00-\ud7a3\u4e00-\u9fff]/.test(p)){
      out += '<span class="word-tok" data-say="' + (part || 'main') + '">' + esc(p) + '</span>';
    } else {
      out += esc(p); // '=', '/' 처럼 기호만 있는 어절은 강조하지 않고 그대로 둔다
    }
  }
  return out;
}
function joinSpeech(parts){
  var out = '';
  for(var i=0;i<parts.length;i++){
    var p = parts[i]; if(p == null) continue;
    p = String(p).trim(); if(!p) continue;
    if(!out){ out = p; continue; }
    out += (/[.!?]$/.test(out) ? ' ' : '. ') + p;
  }
  return out;
}
// 현재 화면(세션 카드)에서 part 에 해당하는 어절 span을 화면 순서대로 모은다
function collectSayTokens(part){
  if(curView !== 'session') return [];
  var root = $('viewSession'); if(!root) return [];
  var all = root.querySelectorAll('.word-tok');
  var out = [];
  for(var i=0;i<all.length;i++){
    var v = all[i].getAttribute('data-say') || '';
    if((' ' + v + ' ').indexOf(' ' + part + ' ') >= 0) out.push(all[i]);
  }
  return out;
}
function mapTokenOffsets(text, toks){
  var cursor = 0, out = [];
  for(var i=0;i<toks.length;i++){
    var t = toks[i].textContent || '';
    if(!t) continue;
    var idx = text.indexOf(t, cursor);
    if(idx < 0) idx = text.indexOf(t);
    if(idx < 0) continue;
    out.push({el:toks[i], s:idx, e:idx + t.length});
    cursor = idx + t.length;
  }
  return out;
}
// 어절 추적기: onboundary가 오면 그걸 우선 사용(타이머 정지), 안 오면(iOS Safari 등)
// 문장 길이 ÷ rate 로 계산한 폴백 타이머가 어절을 하나씩 넘긴다. 끝나면 onTimerDone('timer').
function createSpeechTrack(text, tokens, rate, onTimerDone){
  var mapped = mapTokenOffsets(text, tokens || []);
  var totalChars = Math.max(1, String(text).length);
  var msPerChar = SPEECH_MS_PER_CHAR / Math.max(0.3, rate || RATE_MAIN);
  var totalMs = Math.round(totalChars * msPerChar) + 280;
  var idx = -1, boundarySeen = false, stopped = false;
  var timerId = null, safetyId = null, startedAt = 0;
  function paint(i){
    if(stopped || i === idx) return;
    if(idx >= 0 && mapped[idx]) mapped[idx].el.classList.remove('now');
    idx = i;
    if(idx >= 0 && mapped[idx]) mapped[idx].el.classList.add('now');
  }
  function clearHighlight(){
    if(idx >= 0 && mapped[idx]) mapped[idx].el.classList.remove('now');
    idx = -1;
  }
  function clearTimers(){
    if(timerId){ clearInterval(timerId); timerId = null; }
    if(safetyId){ clearTimeout(safetyId); safetyId = null; }
  }
  function stop(){ if(stopped) return; stopped = true; clearTimers(); clearHighlight(); }
  function timerDone(){
    if(stopped) return;
    stopped = true; clearTimers(); clearHighlight();
    if(onTimerDone) onTimerDone('timer');
  }
  function tick(){
    if(stopped || boundarySeen) return;
    var elapsed = Date.now() - startedAt;
    var pos = Math.min(totalChars - 1, Math.floor(elapsed / msPerChar));
    var k = -1;
    for(var j=0;j<mapped.length;j++){ if(mapped[j].s <= pos) k = j; else break; }
    if(k >= 0) paint(k);
    if(elapsed >= totalMs) timerDone();
  }
  return {
    totalMs: totalMs,
    mappedCount: mapped.length,
    boundarySeen: function(){ return boundarySeen; },
    currentText: function(){ return idx >= 0 && mapped[idx] ? mapped[idx].el.textContent : null; },
    start: function(){
      if(stopped) return;
      if(!mapped.length){ safetyId = setTimeout(timerDone, totalMs); return; }
      startedAt = Date.now();
      paint(0);
      timerId = setInterval(tick, 70);
      safetyId = setTimeout(function(){
        // 경계 이벤트가 한 번이라도 왔어도 end가 안 오면 갇히지 않게 마무리
        if(!stopped) timerDone();
      }, Math.round(totalMs * 1.8) + 4000);
    },
    onBoundary: function(ev){
      if(stopped) return;
      var ci = ev && typeof ev.charIndex === 'number' ? ev.charIndex : -1;
      if(ci < 0) return;
      boundarySeen = true;
      if(timerId){ clearInterval(timerId); timerId = null; } // 이벤트가 오면 타이머는 끈다
      var k = -1;
      for(var j=0;j<mapped.length;j++){ if(ci < mapped[j].e){ k = j; break; } }
      if(k < 0 && mapped.length) k = mapped.length - 1;
      if(k >= 0) paint(k);
    },
    stop: stop
  };
}
function speak(text, rate, el, opts){
  opts = opts || {};
  if(!text) return null;
  if(!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance){ toast('이 기기에서는 소리가 지원되지 않아요'); return null; }
  try{
    window.speechSynthesis.cancel();
    clearReading();
    var mySeq = ++speechSeq;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    var v = getKoVoice(); if(v) u.voice = v;
    u.rate = rate || RATE_MAIN; u.pitch = 1;
    var done = false;
    var track = (opts.tokens && opts.tokens.length) ? createSpeechTrack(text, opts.tokens, u.rate, function(kind){ finish(kind); }) : null;
    function finish(kind){
      if(done) return; done = true;
      if(mySeq !== speechSeq){ if(track) track.stop(); return; } // 다른 재생으로 바뀐 뒤 늦게 온 이벤트
      if(track) track.stop();
      clearReading();
      if(opts.onDone) opts.onDone(kind);
    }
    if(track){ u.onboundary = function(ev){ if(!done && mySeq === speechSeq) track.onBoundary(ev); }; }
    else if(el){ el.classList.add('reading'); readingEls.push(el); }
    u.onend = function(){ finish('end'); };
    u.onerror = function(ev){
      var err = ev && ev.error;
      if(err === 'interrupted' || err === 'canceled'){ finish('cancel'); return; }
      // 음성 없음/차단 등: 어절 추적이 있으면 폴백 타이머가 끝까지 간 뒤 완료 처리
      if(!track) finish('error');
    };
    activeSpeech = {track: track, utterance: u, seq: mySeq, text: text, rate: u.rate};
    if(track) track.start();
    window.speechSynthesis.speak(u);
    return track;
  }catch(e){ clearReading(); if(opts.onDone) opts.onDone('exception'); return null; }
}
// 듣기 버튼(part: main | sub) 하나의 공통 처리 — 화면 클릭과 테스트 훅이 같은 길을 쓴다
function sayPart(part, rate){
  part = part || 'main';
  rate = rate || RATE_MAIN;
  if(!SAY || !SAY[part]) return null;
  var toks = collectSayTokens(part);
  var el = $(part === 'sub' ? 'speakSub' : 'speakMain');
  var gateStep = (part === 'main' && sess && sess.cur && isReadGateStep(sess.cur.step)) ? sess.cur.step : null;
  return speak(SAY[part], rate, toks.length ? null : el, {
    tokens: toks,
    onDone: function(kind){
      if(gateStep && (kind === 'end' || kind === 'timer')) markListened(gateStep);
    }
  });
}

/* ---------- SFX (성공 소리만! 오답 효과음 없음) ---------- */
var audioCtx = null;
function getAC(){
  try{
    if(!audioCtx){ var AC = window.AudioContext || window.webkitAudioContext; if(!AC) return null; audioCtx = new AC(); }
    if(audioCtx.state === 'suspended'){ try{ audioCtx.resume(); }catch(e){} }
    return audioCtx;
  }catch(e){ return null; }
}
function tone(freq, startAt, dur, type, vol){
  var ac = getAC(); if(!ac) return;
  try{
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    var t0 = ac.currentTime + (startAt || 0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }catch(e){}
}
function sfxTick(){ tone(660, 0, 0.09, 'sine', 0.05); }
function sfxRight(){ tone(660, 0, 0.12, 'sine', 0.07); tone(880, 0.09, 0.16, 'sine', 0.07); }
function sfxDone(){ tone(523, 0, 0.13, 'sine', 0.07); tone(659, 0.1, 0.13, 'sine', 0.07); tone(784, 0.2, 0.14, 'sine', 0.08); tone(1046, 0.32, 0.24, 'sine', 0.08); }
// v4: 내 예문 완성 팡파레 (소리 ON일 때만)
function sfxFanfare(){
  var seq = [[523,0,0.11],[659,0.1,0.11],[784,0.2,0.11],[1046,0.3,0.14],[1318,0.44,0.14],[1568,0.57,0.16],[1318,0.74,0.12],[1568,0.86,0.32]];
  seq.forEach(function(s){ tone(s[0], s[1], s[2], 'triangle', 0.075); });
  tone(2093, 1.0, 0.35, 'sine', 0.045);
}
function prefersReducedMotion(){
  try{ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){ return false; }
}
// v4: 듀오링고급 컨페티 폭죽 — 화면 전체 캔버스(pointer-events:none), 중앙+양쪽 아래에서 팡팡
var _confettiCanvas = null, _confettiRAF = 0;
function launchConfetti(opts){
  opts = opts || {};
  if(prefersReducedMotion()) return false;
  try{
    if(!_confettiCanvas){
      _confettiCanvas = document.createElement('canvas');
      _confettiCanvas.id = 'confettiLayer';
      _confettiCanvas.setAttribute('aria-hidden', 'true');
      _confettiCanvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;';
      document.body.appendChild(_confettiCanvas);
    }
    var cv = _confettiCanvas;
    var W = window.innerWidth || 390, H = window.innerHeight || 844;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var ctx = cv.getContext('2d'); if(!ctx) return false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var colors = ['#FF5C8A','#FFB020','#19A974','#3D6FE0','#B05CE6','#FFE066','#FF7A45','#26C6DA'];
    var particles = [];
    function addBurst(cx, cy, n, power, a0, a1){
      for(var i=0;i<n;i++){
        var ang = a0 + Math.random() * (a1 - a0);
        var sp = power * (0.42 + Math.random() * 0.8);
        particles.push({x:cx, y:cy, vx:Math.cos(ang) * sp, vy:Math.sin(ang) * sp,
          g:0.2 + Math.random() * 0.17, drag:0.992, size:4.5 + Math.random() * 7.5,
          rot:Math.random() * Math.PI * 2, vr:(Math.random() - 0.5) * 0.38,
          color:colors[(Math.random() * colors.length) | 0],
          shape:['rect','circle','star','ribbon'][(Math.random() * 4) | 0],
          life:0, maxLife:72 + Math.random() * 52, wob:Math.random() * Math.PI * 2});
      }
    }
    // 중앙 대폭발 + 양쪽 아래 축포 + 위에서 떨어지는 색종이
    addBurst(W / 2, H * 0.44, 95, 13.5, -Math.PI * 0.97, -Math.PI * 0.03);
    addBurst(0, H * 0.84, 55, 17, -Math.PI * 0.46, -Math.PI * 0.06);
    addBurst(W, H * 0.84, 55, 17, -Math.PI * 0.94, -Math.PI * 0.54);
    for(var k=0;k<26;k++){
      particles.push({x:Math.random() * W, y:-10 - Math.random() * 60, vx:(Math.random() - 0.5) * 1.6, vy:1.2 + Math.random() * 1.8,
        g:0.045, drag:0.998, size:4 + Math.random() * 6, rot:Math.random() * Math.PI * 2, vr:(Math.random() - 0.5) * 0.3,
        color:colors[(Math.random() * colors.length) | 0], shape:['rect','circle','star','ribbon'][(Math.random() * 4) | 0],
        life:0, maxLife:95 + Math.random() * 55, wob:Math.random() * Math.PI * 2});
    }
    function drawStar(x, y, r, rot){
      ctx.beginPath();
      for(var i=0;i<10;i++){
        var rr = (i % 2 === 0) ? r : r * 0.45;
        var a = rot + i * Math.PI / 5;
        var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if(i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    var t0 = performance.now(), last = t0;
    if(_confettiRAF) cancelAnimationFrame(_confettiRAF);
    function loop(now){
      var dt = Math.min(2.4, Math.max(0.4, (now - last) / 16.67)); last = now;
      ctx.clearRect(0, 0, W, H);
      for(var i=particles.length - 1; i >= 0; i--){
        var p = particles[i];
        p.life += dt;
        p.vy += p.g * dt; p.vx *= p.drag; p.vy *= Math.max(0.985, p.drag);
        p.x += (p.vx + Math.sin(p.wob + p.life * 0.16) * 0.55) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if(p.life > p.maxLife || p.y > H + 50){ particles.splice(i, 1); continue; }
        var fade = p.life > p.maxLife * 0.68 ? Math.max(0, 1 - (p.life - p.maxLife * 0.68) / (p.maxLife * 0.32)) : 1;
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.color;
        var s = p.size;
        if(p.shape === 'circle'){
          ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.52, 0, Math.PI * 2); ctx.fill();
        } else if(p.shape === 'star'){
          drawStar(p.x, p.y, s * 0.85, p.rot);
        } else if(p.shape === 'ribbon'){
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillRect(-s * 0.95, -s * 0.22, s * 1.9, s * 0.44); ctx.restore();
        } else {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillRect(-s * 0.5, -s * 0.72, s, s * 1.44); ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      if(particles.length && now - t0 < (opts.duration || 2300)){
        _confettiRAF = requestAnimationFrame(loop);
      } else {
        ctx.clearRect(0, 0, W, H); _confettiRAF = 0;
      }
    }
    _confettiRAF = requestAnimationFrame(loop);
    return true;
  }catch(e){ return false; }
}
var _celebrateTimer = null;
function showCelebrateBanner(mainText, subText){
  var el = $('celebrateBanner');
  if(el && el.parentNode) el.parentNode.removeChild(el);
  el = document.createElement('div');
  el.id = 'celebrateBanner';
  el.className = 'celebrate-banner' + (prefersReducedMotion() ? ' calm' : '');
  el.setAttribute('role', 'status');
  el.innerHTML = '<div class="cb-main">' + esc(mainText) + '</div>' + (subText ? '<div class="cb-sub">' + esc(subText) + '</div>' : '');
  document.body.appendChild(el);
  if(_celebrateTimer) clearTimeout(_celebrateTimer);
  _celebrateTimer = setTimeout(function(){ try{ if(el && el.parentNode) el.parentNode.removeChild(el); }catch(e){} }, 2600);
  return el;
}

/* ---------- view manager ---------- */
var curView = 'home';
var navStack = [];
var SAY = null;
var sess = null, perfS = null, subS = null, restQ = null;

function setView(view, opts){
  opts = opts || {};
  if(!opts.noPush && curView !== view) navStack.push(curView);
  curView = view;
  Object.keys(VIEW_IDS).forEach(function(k){ var el = $(VIEW_IDS[k]); if(el) el.classList.toggle('active', k === view); });
  var live = (view === 'session' && sess && !sess.finished);
  document.body.classList.toggle('in-session', !!live);
  if(!live && $('gbar')) $('gbar').innerHTML = '';
  window.scrollTo(0, 0);
  if(view === 'home') renderHome();
  if(view === 'dict') renderDict();
  if(view === 'stamp') renderStamp();
  if(view === 'map') renderMap();
  if(view === 'perf'){ if(perfS) renderPerfSession(); else renderPerfMenu(); }
  if(view === 'subq') renderSubq();
}
function go(view, opts){ setView(view, opts); }
function goBack(){ var prev = navStack.pop() || 'home'; setView(prev, {noPush:true}); }
function goHome(){
  stopSession();
  navStack = []; perfS = null; subS = null;
  document.body.classList.remove('in-session');
  setView('home', {noPush:true});
}
function stopSession(){
  if(sess){
    clearCurTimers();
    destroyCurWriter();
    if(sess.cur && sess.cur.mini){ try{ sess.cur.mini.cancelQuiz(); }catch(e){} }
  }
  sess = null;
  document.body.classList.remove('in-session');
  if($('gbar')) $('gbar').innerHTML = '';
}

/* ---------- HOME ---------- */
function noteHomeHtml(){
  if(!noteState.length) return '';
  var bi = noteBadgeInfo();
  var recent = noteState.slice(-3).reverse();
  var rows = recent.map(function(it){
    return '<div class="note-row"><span class="note-row-word">' + esc(it.word) + (it.hanja ? ' <span class="hanja">' + esc(it.hanja) + '</span>' : '') + '</span><span class="note-row-sent">' + esc(it.sentence) + '</span><span class="note-row-date">' + esc(shortDate(it.date || '')) + '</span></div>';
  }).join('');
  return '<div class="note-card" id="homeNoteCard">' +
    '<div class="note-head"><b>📒 여준이 단어 노트</b><span class="note-badge">' + esc(noteBadgeText()) + '</span></div>' +
    (bi.next ? '<div class="note-next">다음 뱃지: ' + bi.next.ico + ' ' + bi.next.n + '문장 ' + esc(bi.next.name) + '까지 ' + (bi.next.n - noteState.length) + '문장!</div>' : '<div class="note-next">🏆 최고 뱃지 <b>변호사 작가</b> 달성!</div>') +
    '<div class="note-rows">' + rows + '</div>' +
    (noteState.length > 3 ? '<button class="link-btn" data-act="note:open">전체 ' + noteState.length + '문장 보기</button>' : '') +
    '</div>';
}
function noteModal(){
  var bi = noteBadgeInfo();
  var badgeLine = NOTE_BADGES.map(function(b){
    var on = noteState.length >= b.n;
    return '<span class="nb-chip' + (on ? ' on' : '') + '">' + b.ico + ' ' + b.n + '문장 ' + esc(b.name) + '</span>';
  }).join('');
  var list = noteState.length ? noteState.slice().reverse().map(function(it){
    return '<div class="note-row big"><span class="note-row-word">' + esc(it.word) + (it.hanja ? ' <span class="hanja">' + esc(it.hanja) + '</span>' : '') + '</span><span class="note-row-sent">' + esc(it.sentence) + '</span><span class="note-row-date">' + esc(shortDate(it.date || '')) + '</span></div>';
  }).join('') : '<div class="note-empty">아직 쓴 예문이 없어요. 🔍 단어 탐정 카드에서 ‘✏️ 내 예문 한 줄 쓰기’를 눌러 +50 XP도 받아 보세요!</div>';
  openModal(
    '<h2>📒 여준이 단어 노트</h2>' +
    '<div class="note-badge-line">' + esc(noteBadgeText()) + (bi.next ? ' · 다음은 ' + bi.next.n + '문장 ' + esc(bi.next.name) + '!' : ' · 최고 뱃지 달성!') + '</div>' +
    '<div class="nb-chips">' + badgeLine + '</div>' +
    '<div class="note-rows modal-list">' + list + '</div>' +
    '<p class="modal-note">내 예문을 처음 저장한 단어마다 <b>+50 XP</b> 보너스! 수정·다시 저장은 언제든 돼요.</p>' +
    '<button class="btn primary big close" data-act="modal:close">닫기</button>'
  );
}
function renderHome(){
  var d = nextDay();
  var cnt = stampedCount(); var st = streak(); var rv = srsCount(); var xp = progState.xp || 0;
  var eyesInfo = eyesSeenInfo(); var eyesN = eyesInfo.pool.length;
  var nv = noteCount();
  var kicker, title, sub, btnAct, btnData, btnText;
  if(d){
    var dd = dayData(d); var s = stationOfDay(d);
    kicker = s.no + ' ' + s.name + ' · Day ' + d;
    title = dd.title;
    sub = (d >= 2 ? '어제 배운 한자 가볍게 복습 → ' : '') + '만남 카드(필순·듣기) → 눈 반복 + 🔍 단어 탐정 · 10~15분 컷';
    btnAct = 'home:start'; btnData = ' data-day="' + d + '"';
    btnText = 'Day ' + d + ' 시작하기 ▶';
  } else {
    kicker = '🏆 40일 완주!';
    title = '여준이 한문 1호선 종점 도착!';
    sub = '다시 보고 싶은 Day는 전체 노선도에서 고를 수 있어요.';
    btnAct = 'nav:map'; btnData = '';
    btnText = '🚇 전체 노선도 보기';
  }
  $('viewHome').innerHTML =
    '<header class="top">' +
      '<div class="top-row">' +
        '<div class="brand"><span class="train">🚇</span><div><h1>여준이 한문 1호선</h1><div class="small">중1 한문 · 미래엔 Ⅰ~Ⅳ · 40일</div></div></div>' +
        '<div class="top-btns"><button class="icon-btn" data-act="nav:guide">🧭 학습 안내</button><button class="icon-btn" data-act="nav:settings" aria-label="설정">⚙️</button></div>' +
      '</div>' +
      '<div class="home-status">🔥 연속 ' + st + '일 · 🎫 ' + cnt + '/40 · ⭐ ' + xp + ' XP</div>' +
    '</header>' +
    '<div class="mission-card">' +
      '<div class="mission-kicker">' + esc(kicker) + '</div>' +
      '<h2 class="mission-title">' + esc(title) + '</h2>' +
      '<button class="btn-go" data-act="' + btnAct + '"' + btnData + '>' + esc(btnText) + '</button>' +
      '<p class="mission-sub">' + esc(sub) + '</p>' +
    '</div>' +
    '<div class="feat-grid">' +
      '<button class="feat-btn feat-review' + (rv ? '' : ' empty') + '" data-act="home:review">' +
        '<span class="f-ico">🔁</span>' +
        '<span class="f-txt"><b>헷갈린 한자 복습</b><small>' + (rv ? rv + '자 · 오늘 다시 볼 한자' : '0자 · 틀린 한자는 여기에') + '</small></span>' +
      '</button>' +
      '<button class="feat-btn feat-dict" data-act="nav:dict">' +
        '<span class="f-ico">✍️</span>' +
        '<span class="f-txt"><b>필순 도감</b><small>' + DICT_LIST.length + '자 · 필순 보기 + 한 번 써 보기(선택)</small></span>' +
      '</button>' +
      '<button class="feat-btn feat-eyes' + (eyesN ? '' : ' empty') + '" data-act="home:eyesReview">' +
        '<span class="f-ico">🗓️</span>' +
        '<span class="f-txt"><b>눈으로 전체 복습</b><small>' + (eyesN ? '배운 한자 ' + eyesN + '자 · 쓰기 없이 카드 누르기' : '0자 · Day 1을 먼저 시작해요') + '</small></span>' +
      '</button>' +
      '<button class="feat-btn feat-note' + (nv ? '' : ' empty') + '" data-act="note:open" id="homeNoteBtn">' +
        '<span class="f-ico">📒</span>' +
        '<span class="f-txt"><b>여준이 단어 노트</b><small>' + (nv ? esc(noteBadgeText(nv)) + ' · +50 XP 보너스!' : '0문장 · 내 예문 쓰면 +50 XP!') + '</small></span>' +
      '</button>' +
    '</div>' +
    '<div class="quick-grid">' +
      '<button class="quick-btn" data-act="nav:stamp"><span class="q-ico">🎫</span><span class="q-t">40일 도장판</span><span class="q-s" id="quickStampSub">' + cnt + '/40</span></button>' +
      '<button class="quick-btn" data-act="nav:map"><span class="q-ico">🚇</span><span class="q-t">전체 노선도</span><span class="q-s">4개 역 · 40일</span></button>' +
      '<button class="quick-btn" data-act="nav:perf"><span class="q-ico">📝</span><span class="q-t">수행평가 연습</span><span class="q-s">성찰 일지 · 형성평가</span></button>' +
    '</div>' +
    noteHomeHtml() +
    '<div class="home-tip">하루에 한 Day, 10~15분이면 충분해요.<br>매일: 어제 배운 한자 가볍게 복습 → 만남 카드(필순·듣기) → 눈 반복 게임 + 🔍 단어 탐정 유추!<br>한자 쓰기는 필수 아님 — 만남 카드·필순 도감의 ✍️ 한 번 써 보기(선택)로 하고 싶을 때만!<br>🔍 단어 탐정에서 ✏️ 내 예문을 쓰면 단어마다 <b>+50 XP 보너스</b>가 팡팡!<br>틀려도 괜찮아요 — 조금 뒤에 다시 만나서 맞혀 보면 돼요.</div>';
}

/* ---------- DICT (필순 도감) ---------- */
function renderDict(){
  var html =
    '<header class="top"><div class="top-row">' +
      '<button class="back" data-act="nav:back" aria-label="뒤로">←</button>' +
      '<h1 class="top-title">✍️ 필순 도감</h1><span class="top-spacer"></span>' +
    '</div></header>' +
    '<div class="dict-intro">' + DICT_LIST.length + '자를 단원별로 모았어요.<br>글자를 누르면 <b>필순 애니메이션</b>이 바로 열리고, 오른쪽 아래 <b>✍️</b>를 누르면 <b>한 번 써 보기(선택)</b>로 가볍게 1번 써 볼 수 있어요.</div>';
  DATA.stations.forEach(function(st){
    var chars = DICT_BY_STATION[st.id] || [];
    html += '<div class="dict-section" style="border-top-color:' + st.color + '">' +
      '<h3><span style="color:' + st.color + ';font-size:16px">' + esc(st.no) + ' ' + esc(st.name) + '</span><span>' + chars.length + '자</span></h3>' +
      '<div class="dict-grid">';
    chars.forEach(function(c){
      var h = CHAR_INDEX[c];
      var cls = 'dict-cell' + (srsState.chars[c] ? ' in-review' : '');
      html += '<div class="dict-cell-wrap">' +
        '<button class="' + cls + '" data-act="dict:open" data-char="' + c + '" aria-label="' + esc(c + ' ' + h.hun + ' ' + h.eum + ' 필순 보기') + '">' +
          '<span class="dc-char">' + c + '</span><span class="dc-eum">' + esc(h.eum) + '</span></button>' +
        '<button class="dict-write" data-act="dict:write" data-char="' + c + '" aria-label="' + esc(c + ' 한 번 써 보기 선택') + '">✍️</button>' +
        '</div>';
    });
    html += '</div></div>';
  });
  $('viewDict').innerHTML = html;
}

/* ---------- STROKE SHEET ---------- */
var sheetS = null;
function openStrokeSheet(char, mode, opts){
  opts = opts || {};
  var list = opts.list || DICT_LIST;
  var idx = list.indexOf(char);
  if(idx < 0){ list = DICT_LIST; idx = list.indexOf(char); }
  if(idx < 0){ toast('필순 정보를 찾지 못했어요'); return; }
  if(sheetS){ (sheetS.timers || []).forEach(clearTimeout); sheetS.token++; if(sheetS.writer){ try{ sheetS.writer.cancelQuiz(); }catch(e){} } }
  sheetS = {list:list, idx:idx, char:list[idx], mode:mode === 'trace' ? 'trace' : 'anim', speed:'normal', timers:[], token:0, done:false, skipped:false, strokes:0, n:strokeCount(list[idx]), msg:'', msgCls:''};
  $('sheetBg').classList.remove('hidden'); document.body.classList.add('sheet-open');
  renderSheet();
}
function closeSheet(){
  if(sheetS){ (sheetS.timers || []).forEach(clearTimeout); sheetS.token++; if(sheetS.writer){ try{ sheetS.writer.cancelQuiz(); }catch(e){} } }
  sheetS = null;
  $('sheetBg').classList.add('hidden'); document.body.classList.remove('sheet-open');
  if($('sheet')) $('sheet').innerHTML = '';
}
function sheetAddTimer(fn, ms){ if(!sheetS) return; var id = setTimeout(fn, ms); sheetS.timers.push(id); }
function setSheetMsg(text, cls){
  if(!sheetS) return; sheetS.msg = text; sheetS.msgCls = cls || '';
  var el = $('sheetMsg'); if(el){ el.textContent = text; el.className = 'trace-msg' + (cls ? ' ' + cls : ''); }
}
function updateSheetCount(text){ var el = $('sheetCount'); if(el) el.textContent = text; }
function sheetDiffNote(){
  if(!sheetS) return '';
  var c = sheetS.char, h = CHAR_INDEX[c];
  var notes = [];
  if(HZ_META.aliases && HZ_META.aliases[c]) notes.push(c + '는 필순 데이터에 없어 통용 이체자 ' + HZ_META.aliases[c] + '의 필순으로 보여 줘요(획 모양이 조금 달라요).');
  if(h && HZ[c] && h.strokes !== sheetS.n) notes.push('한국어문회·교과서 표기는 ' + h.strokes + '획, 필순 데이터(MakeMeAHanzi·중국 표준)는 ' + sheetS.n + '획이에요. 획을 세는 방식이 조금 달라요.');
  return notes.join(' ');
}
function renderSheet(){
  if(!sheetS) return;
  var s = sheetS; var c = s.char; var h = CHAR_INDEX[c] || {char:c, hun:'', eum:'', strokes:s.n, note:'', words:[], principle:null, psrc:''};
  var n = s.n; var dataOk = !!HZ[c];
  var diff = sheetDiffNote();
  var sheetHtml =
    '<div class="sheet-top">' +
      '<button class="back" data-act="sheet:close" aria-label="닫기">←</button>' +
      '<div class="sheet-title">✍️ 필순 도감 · ' + (s.idx + 1) + '/' + s.list.length + '</div>' +
      '<span class="sheet-kr">' + esc(h.hun) + ' ' + esc(h.eum) + ' · ' + esc(h.strokes) + '획</span>' +
    '</div>' +
    '<div class="sheet-name"><span class="sh-char hanja">' + esc(c) + '</span><span class="hn-hun">' + esc(h.hun) + '</span><span class="hn-eum">' + esc(h.eum) + '</span></div>' +
    '<div class="sheet-tabs">' +
      '<button class="stab' + (s.mode === 'anim' ? ' on' : '') + '" data-act="sheet:mode" data-mode="anim">▶ 필순 보기</button>' +
      '<button class="stab' + (s.mode === 'trace' ? ' on' : '') + '" data-act="sheet:mode" data-mode="trace">✍️ 한 번 써 보기 (선택)</button>' +
    '</div>' +
    '<div class="sheet-speed">' +
      (s.mode === 'anim'
        ? '<span>속도</span><button class="spd' + (s.speed === 'normal' ? ' on' : '') + '" data-act="sheet:speed" data-speed="normal">보통</button><button class="spd' + (s.speed === 'slow' ? ' on' : '') + '" data-act="sheet:speed" data-speed="slow">천천히</button><button class="spd-replay" data-act="sheet:replay">↻ 다시 보기</button>'
        : '<button class="spd-replay" data-act="sheet:replay" style="margin:0">↻ 처음부터 다시 쓰기</button>') +
    '</div>' +
    '<div class="stroke-stage' + (s.done ? ' done' : '') + '" id="sheetStage"><div class="tian"></div><div class="writer-box" id="sheetWriter"></div>' +
      '<svg class="stroke-nums" id="sheetNums" aria-hidden="true"></svg>' +
      '<div class="stroke-count" id="sheetCount">' + (s.mode === 'anim' ? '0 / ' + n + '획' : (s.strokes || 0) + ' / ' + n + '획') + '</div>' +
      '<div class="sparkles" id="sheetSparkles"></div></div>' +
    '<div class="trace-msg' + (s.msgCls ? ' ' + s.msgCls : '') + '" id="sheetMsg">' + esc(s.msg || (s.mode === 'anim' ? '획이 하나씩 그려져요. 순서를 눈으로 따라가 보세요!' : '연한 글씨를 따라 손가락으로 한 획씩 써 보세요.')) + '</div>' +
    (s.mode === 'trace' ? '<div class="trace-btns"><button class="tbtn hint" data-act="sheet:hint">💡 다음 획 힌트</button><button class="tbtn skip" data-act="sheet:skip">⏭ 다음으로</button></div>' : '') +
    (dataOk ? '' : '<div class="note-box">이 글자는 아직 필순 데이터가 없어요.</div>') +
    (diff ? '<div class="stroke-diff-note">' + esc(diff) + '</div>' : '') +
    (h.note ? '<div class="note-box"><b>뜻·이야기</b>' + esc(h.note) + '</div>' : '') +
    (h.words && h.words.length ? '<div class="words-line"><b>쓰이는 곳</b>' + h.words.map(esc).join(' · ') + '</div>' : '') +
    '<div class="sound-row compact"><button class="sound-btn" data-act="sheet:say" data-rate="' + RATE_MAIN + '">🔊 듣기</button><button class="sound-btn slow" data-act="sheet:say" data-rate="' + RATE_SLOW + '">🐢 천천히</button></div>' +
    '<div class="sheet-nav">' +
      '<button class="nav-btn" data-act="sheet:prev"' + (s.idx <= 0 ? ' disabled' : '') + '>◀ 이전 글자</button>' +
      '<button class="nav-btn" data-act="sheet:next"' + (s.idx >= s.list.length - 1 ? ' disabled' : '') + '>다음 글자 ▶</button>' +
    '</div>';
  $('sheet').innerHTML = sheetHtml;
  if(!dataOk) return;
  if(s.mode === 'anim') startSheetAnim(); else startSheetTrace();
}
function startSheetAnim(){
  var s = sheetS; if(!s) return;
  var el = $('sheetWriter'); if(!el) return; el.innerHTML = '';
  var size = el.clientWidth || 300;
  var n = s.n; s.done = false; s.token++;
  var token = s.token;
  var speedVal = s.speed === 'slow' ? 0.45 : 0.95;
  var gap = s.speed === 'slow' ? 620 : 300;
  var stage = $('sheetStage'); if(stage) stage.classList.remove('done');
  var sp = $('sheetSparkles'); if(sp) sp.innerHTML = '';
  updateSheetCount('0 / ' + n + '획');
  setSheetMsg(s.speed === 'slow' ? '천천히 그려요. 획 순서를 눈으로 따라가 보세요!' : '획이 하나씩 그려져요. 순서를 눈으로 따라가 보세요!', '');
  if(!HAS_HZ){ setSheetMsg('이 브라우저에서는 필순 애니메이션을 쓸 수 없어요.', ''); return; }
  var w = HanziWriter.create(el, s.char, {charDataLoader:hzLoader, width:size, height:size, padding:10, showOutline:true, showCharacter:false, outlineColor:'#CFDAF0', strokeColor:'#1F3A68', strokeFadeDuration:180, strokeAnimationSpeed:speedVal});
  s.writer = w;
  // v3.3: 필순 도감 시트 애니메이션에도 획순 번호 배지 (그리는 획 주황 → 다 그린 획 연하게 → 끝나면 전체 초록)
  snumInit('sheet', s.char, size, w, 1, 10, 'anim');
  var i = 0;
  try{ w.hideCharacter({duration:0}); }catch(e){}
  function nextStroke(){
    if(!sheetS || sheetS.token !== token) return;
    if(i >= n){
      s.done = true;
      snumUpdate('sheet', n);
      updateSheetCount('✓ ' + n + ' / ' + n + '획');
      setSheetMsg('필순 완성! 이제 ‘✍️ 한 번 써 보기 (선택)’로 가볍게 써 볼까요?', 'ok');
      var st2 = $('sheetStage'); if(st2) st2.classList.add('done');
      showSparkles('sheetSparkles');
      sfxDone();
      return;
    }
    updateSheetCount((i + 1) + ' / ' + n + '획');
    snumUpdate('sheet', i);
    try{
      w.animateStroke(i, {onComplete: function(){ i++; if(!sheetS || sheetS.token !== token) return; snumUpdate('sheet', i); sheetAddTimer(nextStroke, gap); }});
    }catch(e){ }
  }
  sheetAddTimer(nextStroke, 40);
}
function startSheetTrace(){
  var s = sheetS; if(!s) return;
  var el = $('sheetWriter'); if(!el) return; el.innerHTML = '';
  var size = el.clientWidth || 300;
  var n = s.n; s.strokes = 0; s.done = false; s.skipped = false; s.token++;
  var token = s.token;
  var stage = $('sheetStage'); if(stage) stage.classList.remove('done');
  var sp = $('sheetSparkles'); if(sp) sp.innerHTML = '';
  updateSheetCount('0 / ' + n + '획');
  setSheetMsg('연한 글씨를 따라 손가락으로 한 번 써 보세요. (선택이에요!)', '');
  if(!HAS_HZ){ setSheetMsg('이 브라우저에서는 따라쓰기를 쓸 수 없어요.', ''); return; }
  var w = HanziWriter.create(el, s.char, {charDataLoader:hzLoader, width:size, height:size, padding:10, showOutline:true, showCharacter:false, outlineColor:'#C5D2EA', strokeColor:'#2E5FD0', drawingColor:'#3D6FE0', highlightColor:'#FFB020', highlightCompleteColor:'#19A974', drawingWidth:9, strokeWidth:2, outlineWidth:2, leniency:1.6, averageDistanceThreshold:430, showHintAfterMisses:1, markStrokeCorrectAfterMisses:6, strokeFadeDuration:150});
  s.writer = w;
  snumInit('sheet', s.char, size, w, 1, 10);
  w.quiz({
    onCorrectStroke: function(d){
      if(!sheetS || sheetS.token !== token) return;
      var cnt = d.strokeNum + 1; sheetS.strokes = cnt;
      updateSheetCount(cnt + ' / ' + n + '획');
      snumUpdate('sheet', cnt);
      setSheetMsg(cnt >= n ? '다 썼어요!' : (d.mistakesOnStroke === 0 ? '좋아요! 그 획이에요. 이어서 써 봐요.' : '맞았어요! 이어서 다음 획!'), 'ok');
      if(d.mistakesOnStroke === 0) sfxTick();
    },
    onMistake: function(d){
      if(!sheetS || sheetS.token !== token) return;
      setSheetMsg(traceHintText(sheetS.char, d), 'retry');
    },
    onComplete: function(){
      if(!sheetS || sheetS.token !== token) return;
      sheetTraceDone(false);
    }
  });
}
function sheetTraceDone(skipped){
  var s = sheetS; if(!s) return;
  s.done = true; s.skipped = !!skipped;
  snumUpdate('sheet', s.n);
  var stage = $('sheetStage'); if(stage) stage.classList.add('done');
  if(skipped){
    try{ if(s.writer){ s.writer.cancelQuiz(); s.writer.showCharacter({duration:150}); } }catch(e){}
    updateSheetCount('전체 글자 보기');
    setSheetMsg('괜찮아요! 글자를 보며 필순을 눈에 익혔어요. 다음에 다시 써 봐요.', '');
    return;
  }
  updateSheetCount('✓ ' + s.n + ' / ' + s.n + '획');
  setSheetMsg('반짝! 한 번 써 봤어요! ‘' + s.char + '’ 완성! 👏', 'ok');
  showSparkles('sheetSparkles'); sfxDone();
  var h = CHAR_INDEX[s.char];
  if(h) sheetAddTimer(function(){ speak(h.hun + ' ' + h.eum, RATE_MAIN, null); }, 250);
}
function switchSheetMode(mode){
  if(!sheetS) return;
  if(sheetS.writer){ try{ sheetS.writer.cancelQuiz(); }catch(e){} }
  (sheetS.timers || []).forEach(clearTimeout); sheetS.timers = [];
  sheetS.mode = mode === 'trace' ? 'trace' : 'anim';
  sheetS.done = false; sheetS.msg = ''; sheetS.msgCls = ''; sheetS.strokes = 0;
  renderSheet();
}
function sheetNav(dir){
  if(!sheetS) return;
  var ni = sheetS.idx + dir;
  if(ni < 0 || ni >= sheetS.list.length) return;
  if(sheetS.writer){ try{ sheetS.writer.cancelQuiz(); }catch(e){} }
  (sheetS.timers || []).forEach(clearTimeout); sheetS.timers = [];
  var mode = sheetS.mode, speed = sheetS.speed;
  sheetS.idx = ni; sheetS.char = sheetS.list[ni]; sheetS.n = strokeCount(sheetS.char);
  sheetS.mode = mode; sheetS.speed = speed;
  sheetS.done = false; sheetS.msg = ''; sheetS.msgCls = ''; sheetS.strokes = 0;
  renderSheet();
}
function sheetHint(){
  if(!sheetS || !sheetS.writer) return;
  var w = sheetS.writer; var idx = currentStrokeIndex(w);
  try{ w.highlightStroke(idx); }catch(e){}
  snumFlash('sheet', idx);
  setSheetMsg('반짝! 노란색 획을 따라 그려 봐요.', '');
}
function sheetSkip(){
  if(!sheetS || sheetS.mode !== 'trace' || sheetS.done) return;
  sheetTraceDone(true);
}
function currentStrokeIndex(w){
  try{ if(w && w._quiz && typeof w._quiz._currentStrokeIndex === 'number') return w._quiz._currentStrokeIndex; }catch(e){}
  return 0;
}
function traceHintText(char, d){
  var data = HZ[char];
  if(!data) return '괜찮아요, 다시 한번! 반짝이는 획을 따라가 볼까요?';
  var idx = (d && typeof d.strokeNum === 'number') ? d.strokeNum : 0;
  var med = data.medians[idx];
  if(!med || med.length < 2) return '괜찮아요, 다시 한번! 획의 처음에서 천천히 그려 봐요.';
  var a = med[0], b = med[med.length - 1];
  var dx = b[0] - a[0], dy = -(b[1] - a[1]);
  var dir;
  if(Math.abs(dx) >= Math.abs(dy) * 1.5) dir = dx >= 0 ? '왼쪽에서 오른쪽으로!' : '오른쪽에서 왼쪽으로!';
  else if(Math.abs(dy) >= Math.abs(dx) * 1.5) dir = dy >= 0 ? '위에서 아래로!' : '아래에서 위로!';
  else if(dx >= 0 && dy >= 0) dir = '왼쪽 위에서 오른쪽 아래로!';
  else if(dx < 0 && dy >= 0) dir = '오른쪽 위에서 왼쪽 아래로!';
  else if(dx >= 0 && dy < 0) dir = '왼쪽 아래에서 오른쪽 위로!';
  else dir = '오른쪽 아래에서 왼쪽 위로!';
  var start = '';
  try{
    if(d && d.drawnPath && d.drawnPath.points && d.drawnPath.points.length){
      var p0 = d.drawnPath.points[0];
      var dist = Math.sqrt(Math.pow(p0.x - a[0], 2) + Math.pow(p0.y - a[1], 2));
      if(dist > 260){ start = p0.x < a[0] ? ' 시작점을 조금 더 오른쪽에서 볼까요?' : ' 시작점을 조금 더 왼쪽에서 볼까요?'; }
      else if(Math.abs(p0.y - a[1]) > 200){ start = p0.y < a[1] ? ' 조금 더 위에서 시작해 볼까요?' : ' 조금 더 아래에서 시작해 볼까요?'; }
    }
  }catch(e){}
  return '괜찮아요, 다시 한번! 이 획은 ' + dir + start;
}
function showSparkles(elId){
  var el = $(elId); if(!el) return;
  var emo = ['✨','⭐','🌟','✨','💫'];
  var html = '';
  for(var i=0;i<10;i++){
    var left = 8 + Math.floor(Math.random()*82), top = 8 + Math.floor(Math.random()*80);
    var delay = (Math.random()*0.35).toFixed(2);
    html += '<span style="left:' + left + '%;top:' + top + '%;animation-delay:' + delay + 's">' + emo[i%emo.length] + '</span>';
  }
  el.innerHTML = html;
  setTimeout(function(){ if(el) el.innerHTML = ''; }, 1400);
}

/* ---------- MAP ---------- */
var mapOpen = {};
function renderMap(){
  var cnt = stampedCount(); var nd = nextDay();
  var html =
    '<header class="top"><div class="top-row">' +
      '<button class="back" data-act="nav:back" aria-label="뒤로">←</button>' +
      '<h1 class="top-title">🚇 전체 노선도</h1><span class="top-spacer"></span>' +
    '</div></header>' +
    '<div class="map-summary">1호선 · 4개 역 · 40일 코스 · 도장 <b>' + cnt + '/40</b><br>역을 누르면 그 역의 Day 10개가 펼쳐져요.</div>' +
    '<div class="line">';
  DATA.stations.forEach(function(s){
    var from = (s.id-1)*10 + 1, to = s.id*10;
    var done = 0; for(var d=from; d<=to; d++) if(isStamped(d)) done++;
    var open = !!mapOpen[s.id];
    html +=
      '<div class="station">' +
        '<div class="rail"><div class="badge" style="background:' + s.color + '">' + s.no.replace('역','') + '<br>역</div><div class="road"></div></div>' +
        '<div class="station-card">' +
          '<h3><span style="color:' + s.color + '">' + esc(s.no) + '</span> ' + esc(s.name) + '</h3>' +
          '<div class="sub">' + esc(s.sub) + ' · 완주 ' + done + '/10</div>' +
          '<div class="desc">' + esc(s.desc) + '</div>' +
          '<div class="progress"><i style="width:' + (done*10) + '%; background:' + s.color + '"></i></div>' +
          '<div style="margin-top:10px"><button class="btn ghost" style="width:100%" data-act="map:toggle" data-st="' + s.id + '">Day ' + from + '~' + to + ' ' + (open ? '접기 ▲' : '펼치기 ▼') + '</button></div>' +
          '<div class="day-grid' + (open ? '' : ' hidden') + '">';
    for(var d=from; d<=to; d++){
      var cls = 'day-btn' + (isStamped(d) ? ' stamped' : '') + (d === nd ? ' next' : '');
      var stxt = isAuto(d) ? '✓ 자동' : (isManual(d) ? '✋ 수동' : (d === nd ? '오늘 차례' : ''));
      html += '<button class="' + cls + '" data-act="map:day" data-day="' + d + '"><span class="d-n">Day ' + d + '</span><span class="d-s">' + stxt + '</span></button>';
    }
    html += '</div></div></div>';
  });
  html += '</div>' +
    '<div style="margin-top:16px">' +
      '<button class="btn warm big" data-act="map:eyesReview" style="margin-bottom:10px">🗓️ 눈으로 전체 복습' + (eyesSeenInfo().pool.length ? ' · 배운 한자 ' + eyesSeenInfo().pool.length + '자' : '') + '</button>' +
      '<button class="btn primary big" data-act="map:subq">🚇 수도권 지하철 퀴즈 풀기</button>' +
      '<div class="home-tip">막카 노선도(2026-12-23)·공식 노선색으로 검증한 수도권 전철 데이터만 사용해요. (2026-12-24 기준)</div>' +
    '</div>';
  $('viewMap').innerHTML = html;
}

/* =====================================================================
   SESSION ENGINE (듀오링고식 게임 세션)
   ===================================================================== */
var uidSeq = 0;
function mkStep(type, extra){
  var s = {uid: ++uidSeq, type: type};
  if(extra){ for(var k in extra){ if(extra.hasOwnProperty(k)) s[k] = extra[k]; } }
  return s;
}
function cloneStep(step){
  var c = {uid: ++uidSeq};
  for(var k in step){ if(!step.hasOwnProperty(k)) continue; if(k === 'st' || k === 'uid') continue; c[k] = step[k]; }
  return c;
}
/* ---------- v4.2: 예문 한 문장 필수 게이트 (하루 1~2장 스마트 적용) ---------- */
var SENTENCE_GATE_MAX_PER_DAY = 2;
var SENTENCE_MIN_CHARS = 4;
function memoCharCount(s){ return String(s || '').replace(/\s/g, '').length; }
function hasFinalConsonant(s){
  s = String(s || '');
  if(!s) return false;
  var code = s.charCodeAt(s.length - 1);
  if(code < 0xAC00 || code > 0xD7A3) return false;
  return (((code - 0xAC00) % 28) > 0);
}
function subjParticleFor(s){ return hasFinalConsonant(s) ? '이' : '가'; }
function roParticleFor(s){
  s = String(s || '');
  if(!s) return '로';
  var code = s.charCodeAt(s.length - 1);
  if(code < 0xAC00 || code > 0xD7A3) return '로';
  var jong = (code - 0xAC00) % 28;
  return (jong === 0 || jong === 8) ? '로' : '으로';
}
function isRequiredSentenceStep(step){ return !!(step && step.type === 'infer' && step.sentenceRequired === true); }
function sentenceGateReady(st){
  if(!st || st.memoSaved !== true) return false;
  var savedTxt = (st.memoSavedText != null) ? st.memoSavedText : st.memoText;
  return memoCharCount(savedTxt) >= SENTENCE_MIN_CHARS;
}
function sentenceGateTarget(step){
  if(!step) return null;
  return step.target || (step.words && step.words[0]) || null;
}
function sentenceGateLabel(step){
  var t = sentenceGateTarget(step); var w = t ? t.w : '오늘의 단어';
  return '✏️ ‘' + w + '’' + roParticleFor(w) + ' 짧은 한 문장을 쓰면 +50 XP와 함께 열려요!';
}
function markSentenceGates(steps){
  var cSteps = [], firstB = null, firstA = null;
  (steps || []).forEach(function(s){
    if(!s || s.type !== 'infer') return;
    if(s.kind === 'C') cSteps.push(s);
    else if(s.kind === 'B' && !firstB) firstB = s;
    else if(s.kind === 'A' && !firstA) firstA = s;
  });
  var marks = cSteps.slice(0, SENTENCE_GATE_MAX_PER_DAY);
  // 안전장치: C형이 없는 날은 그날 유추 카드 1장(B 우선, 없으면 A)을 필수 예문 게이트로 자동 지정
  if(!marks.length){
    var fb = firstB || firstA || null;
    if(fb) marks = [fb];
  }
  marks.forEach(function(s){ s.sentenceRequired = true; });
  return marks;
}
function ensureSt(step){
  if(!step.st) step.st = {};
  if(typeof step.st.wrongCount !== 'number') step.st.wrongCount = 0;
  if(step.type === 'infer' && step.sentenceRequired === true && typeof step.st.memoOpen !== 'boolean') step.st.memoOpen = true;
  return step.st;
}

/* ---------- queue builders (v3: Strict Teach → Recognize → Write) ---------- */
function unitPool(unit){
  var pool = []; var seen = {};
  Object.keys(DATA.lessons).forEach(function(lid){
    var l = DATA.lessons[lid]; if(l.unit !== unit) return;
    (l.vocab || []).forEach(function(v){
      if(seen[v.word]) return; seen[v.word] = 1;
      pool.push({l:lid, w:v.word, t:v.t || 'word', len:String(v.word).length});
    });
  });
  return pool;
}
function cloneMap(m){ var o = {}; for(var k in m){ if(m.hasOwnProperty(k)) o[k] = m[k]; } return o; }

/* ---------- v3: 3단계 배지 정보 & 개념 미리보기(교과서 개념 문장 요약) ---------- */
var PHASE_INFO = {
  1: {num:'1단계', title:'눈도장 찍기', sub:'👀 먼저 배워요', cls:'p1'},
  2: {num:'2단계', title:'눈으로 반복 익히기', sub:'🎮 반복 + 🔍 단어 탐정', cls:'p2'},
  3: {num:'3단계', title:'손으로 따라 쓰기', sub:'✍️ 하고 싶을 때만 (선택)', cls:'p3'},
  // v3.3: 쓰기 없는 가벼운 눈 복습 단계
  warmup: {num:'🌅', title:'어제 배운 한자 가볍게 보기', sub:'쓰기 없이 카드 누르기', cls:'pw'},
  weekly: {num:'🗓️', title:'주간 복습 · 지금까지 배운 한자', sub:'쓰기 없이 카드 누르기', cls:'pwk'},
  eyes: {num:'🗓️', title:'눈으로 전체 복습', sub:'쓰기 없이 카드 누르기', cls:'pe'}
};
var PRINCIPLE_TERMS = ['상형', '지사', '회의', '형성'];
var STRUCT_TERMS = ['병렬', '수식', '주술', '술목', '술보'];
var PRIMER_DATA = {
  principles: {
    title: '한자가 만들어진 원리 4가지',
    rows: [
      ['상형', '구체적인 사물의 모양을 본떠서 만든 글자. (예: 日 · 月 · 山 · 川 · 耳 · 目 · 手 · 足)'],
      ['지사', '눈으로 볼 수 없는 추상적인 생각(개념)을 점이나 선으로 나타낸 글자. (예: 一 · 二 · 三 · 上 · 下 · 本 · 末)'],
      ['회의', '이미 만들어진 글자의 뜻과 뜻을 합쳐서 새로운 뜻을 나타낸 글자. (예: 休 · 林 · 好 · 明)'],
      ['형성', '이미 만들어진 글자의 뜻과 음을 합쳐서 새로운 뜻을 나타낸 글자. (예: 江 · 河 · 海 · 洋)']
    ]
  },
  structs: {
    title: '단어의 짜임 5가지',
    rows: [
      ['병렬', '성분이 같은 말들이 나란히 놓여 이루어진 단어. (예: 子女 · 生活)'],
      ['수식', '꾸며 주는 말과 꾸밈을 받는 말로 이루어진 단어. (예: 進路)'],
      ['주술', '주어와 서술어가 결합한 단어. (예: 日出)'],
      ['술목', '서술어와 목적어가 결합한 단어. (예: 修身)'],
      ['술보', '서술어와 보어가 결합한 단어. (예: 登校)']
    ]
  }
};
function coversTermsInText(text, cov){
  if(!text) return;
  if(/상형자/.test(text)) cov['상형'] = 1;
  if(/지사자/.test(text)) cov['지사'] = 1;
  if(/회의자/.test(text)) cov['회의'] = 1;
  if(/형성자|형성 원리/.test(text)) cov['형성'] = 1;
  STRUCT_TERMS.forEach(function(t){ if(text.indexOf(t + ' 관계') >= 0) cov[t] = 1; });
}

/* ---------- v3: 교육과정 기준 — 어떤 Day를 시작할 때 이미 가르친 한자·단어·개념 ---------- */
// Day 1 시작 시 seenHanja = ∅. Day N 시작 시 = Day 1~N-1 에서 가르친 것만.
function dayTeachPlan(d){
  var plan = {meets:[], coreHanja:[], words:[], idioms:[], texts:[]};
  var wordSeen = {}, idiomSeen = {};
  d.items.forEach(function(it){
    if(it.k === 'hanja'){ plan.meets.push(it.c); plan.coreHanja.push(it.c); }
    else if(it.k === 'word'){
      if(wordSeen[it.w]) return; wordSeen[it.w] = 1;
      it.w.split('').forEach(function(c){ if(plan.meets.indexOf(c) < 0) plan.meets.push(c); });
      plan.words.push(it.w);
    }
    else if(it.k === 'idiom'){
      if(idiomSeen[it.w]) return; idiomSeen[it.w] = 1;
      it.w.split('').forEach(function(c){ if(plan.meets.indexOf(c) < 0) plan.meets.push(c); });
      plan.idioms.push(it.w); plan.words.push(it.w);
    }
    else if(it.k === 'concept'){
      var c = DATA.lessons[it.l].concepts[it.i];
      plan.texts.push(c.title + ' ' + c.explain + ' ' + (c.example || ''));
    }
    else if(it.k === 'review'){
      var u = DATA.units[it.u];
      plan.texts.push(u.review.summary[it.i] || '');
    }
  });
  return plan;
}
var SEEN_THROUGH = null;
var CORE_THROUGH = null;
function ensureSeen(){
  if(SEEN_THROUGH) return;
  SEEN_THROUGH = [{hanja:{}, words:{}, idioms:{}, texts:''}];
  CORE_THROUGH = [{}];
  var core = {};
  for(var d = 1; d <= DATA.days.length; d++){
    var prev = SEEN_THROUGH[d-1];
    var cur = {hanja: cloneMap(prev.hanja), words: cloneMap(prev.words), idioms: cloneMap(prev.idioms), texts: prev.texts};
    var plan = dayTeachPlan(DATA.days[d-1]);
    plan.meets.forEach(function(c){ cur.hanja[c] = 1; });
    plan.words.forEach(function(w){ cur.words[w] = 1; });
    plan.idioms.forEach(function(w){ cur.idioms[w] = 1; });
    cur.texts = prev.texts + ' ' + plan.texts.join(' ');
    SEEN_THROUGH.push(cur);
    core = cloneMap(core);
    plan.coreHanja.forEach(function(c){ core[c] = 1; });
    CORE_THROUGH.push(core);
  }
}
function seenBefore(day){
  ensureSeen();
  var s = SEEN_THROUGH[Math.max(0, day-1)];
  return {hanja: cloneMap(s.hanja), words: cloneMap(s.words), idioms: cloneMap(s.idioms), texts: s.texts};
}
function coreSeenBefore(day){ ensureSeen(); return CORE_THROUGH[Math.max(0, day-1)]; }

/* ---------- v3: 보기 안전 검사 & 교과서 퀴즈 보기 정리 ---------- */
// '아직 안 배운 한자·단어·개념'이 보기에 섞이면, 이미 배운 것 중에서 보기를 다시 골라 바꾼다.
function vocabAnySeen(list, seen){
  for(var i=0;i<list.length;i++){ if(seen.words[list[i].w]) return true; }
  return false;
}
function optionSafe(qt, opt, seen){
  if(opt == null) return true;
  if(qt === 'hanja_hun'){
    var cs = HUN_CHARS[opt]; if(!cs) return true;
    for(var i=0;i<cs.length;i++) if(seen.hanja[cs[i]]) return true;
    return false;
  }
  if(qt === 'hanja_eum'){
    var es = EUM_CHARS[opt]; if(!es) return true;
    for(var j=0;j<es.length;j++) if(seen.hanja[es[j]]) return true;
    return false;
  }
  if(qt === 'hanja_pr' || qt === 'vocab_struct') return !!seen.covered[opt];
  if(qt === 'vocab_read') return vocabAnySeen(vocabBy('reading', opt, false), seen);
  if(qt === 'vocab_mean') return vocabAnySeen(vocabBy('meaning', opt, false), seen);
  if(qt === 'idiom_read') return vocabAnySeen(vocabBy('reading', opt, true), seen);
  if(qt === 'idiom_mean') return vocabAnySeen(vocabBy('meaning', opt, true), seen);
  if(qt === 'idiom_inner') return vocabAnySeen(vocabBy('inner', opt, true), seen);
  if(qt === 'idiom_origin') return !!seen.words[opt];
  return true;
}
function replacementCandidates(qt, target, seen){
  var out = [];
  if(qt === 'hanja_hun'){
    Object.keys(seen.hanja).forEach(function(c){ if(c === target || !CHAR_INDEX[c]) return; var b = charBase(c); if(b && b.hun) out.push(b.hun); });
  } else if(qt === 'hanja_eum'){
    Object.keys(seen.hanja).forEach(function(c){ if(c === target || !CHAR_INDEX[c]) return; var b = charBase(c); if(b && b.eum) out.push(b.eum); });
  } else if(qt === 'vocab_read'){
    VOCAB_LIST.forEach(function(v){ if(seen.words[v.w] && v.reading) out.push(v.reading); });
  } else if(qt === 'vocab_mean'){
    VOCAB_LIST.forEach(function(v){ if(seen.words[v.w] && v.meaning) out.push(v.meaning); });
  } else if(qt === 'idiom_read'){
    VOCAB_LIST.forEach(function(v){ if(v.t === 'idiom' && seen.words[v.w] && v.reading) out.push(v.reading); });
  } else if(qt === 'idiom_mean'){
    VOCAB_LIST.forEach(function(v){ if(v.t === 'idiom' && seen.words[v.w] && v.meaning) out.push(v.meaning); });
  } else if(qt === 'idiom_inner'){
    VOCAB_LIST.forEach(function(v){ if(v.t === 'idiom' && seen.words[v.w] && v.inner) out.push(v.inner); });
  } else if(qt === 'idiom_origin'){
    VOCAB_LIST.forEach(function(v){ if(v.t === 'idiom' && seen.words[v.w]) out.push(v.w); });
  }
  var u = {}, res = [];
  out.forEach(function(x){ if(!u[x]){ u[x] = 1; res.push(x); } });
  shuffle(res);
  return res;
}
function sanitizeTextbookQuiz(q, seen){
  var orig = q.options || [];
  var ans = q.answer;
  var safeFlags = orig.map(function(o, i){ return i === ans ? true : optionSafe(q.t, o, seen); });
  var used = {};
  orig.forEach(function(o, i){ if(safeFlags[i]) used[o] = 1; });
  var newOpts = orig.slice();
  var replaced = 0, dropped = 0;
  var target = q.char || q.word || q.idiom || '';
  var cands = null;
  for(var i=0;i<newOpts.length;i++){
    if(i === ans || safeFlags[i]) continue;
    if(!cands) cands = replacementCandidates(q.t, target, seen);
    var pick = null;
    while(cands.length){ var x = cands.shift(); if(!used[x]){ pick = x; break; } }
    if(pick != null){ newOpts[i] = pick; used[pick] = 1; replaced++; }
    else { newOpts[i] = null; dropped++; }
  }
  var outOpts = [], outAns = 0;
  for(var j=0;j<newOpts.length;j++){
    if(newOpts[j] == null) continue;
    if(j === ans) outAns = outOpts.length;
    outOpts.push(newOpts[j]);
  }
  var nq = {t:q.t, char:q.char, word:q.word, idiom:q.idiom, prompt:q.prompt, passage:q.passage, explain:q.explain, options:outOpts, answer:outAns};
  nq._v3 = {replaced:replaced, dropped:dropped, origCount:orig.length};
  return nq;
}

/* ---------- v3: 배운 글자 안에서만 보기 고르기 ---------- */
function pickSeenDistractors(ch, k, seenChars){
  var base = charBase(ch); if(!base) return [];
  var out = [], used = {};
  used[base.hun + ' ' + base.eum] = 1;
  var hb = CHAR_INDEX[ch];
  var cands = [];
  Object.keys(seenChars || {}).forEach(function(c){
    if(c === ch) return;
    var h = charBase(c); if(!h) return;
    if(h.hun === base.hun && h.eum === base.eum) return;
    var sc = 0;
    if(hb && CHAR_INDEX[c]){
      var hh = CHAR_INDEX[c];
      sc = glyphSim(ch, c) * 10;
      if(hh.unit === hb.unit) sc += 0.35;
      if(Math.abs(hh.strokes - hb.strokes) <= 1) sc += 0.25;
    }
    sc += Math.random() * 0.08;
    cands.push({c:c, sc:sc});
  });
  cands.sort(function(a,b){ return b.sc - a.sc; });
  for(var i=0;i<cands.length && out.length<k;i++){
    var h2 = charBase(cands[i].c); var label = h2.hun + ' ' + h2.eum;
    if(used[label]) continue;
    used[label] = 1; out.push(cands[i].c);
  }
  return out;
}
function mkHanjaQuizStep(l, c, dir, phase, seen, extra){
  var e = {l:l, char:c, dir:dir, phase:phase, dis: pickSeenDistractors(c, 2, seen.hanja)};
  if(extra){ for(var k in extra){ if(extra.hasOwnProperty(k)) e[k] = extra[k]; } }
  return mkStep('hanjaQuiz', e);
}

/* ---------- v3: 오늘의 한자를 2~3글자씩 묶기 ---------- */
function splitChunks(list, firstChunkSize){
  var arr = list.slice(); if(!arr.length) return [];
  var out = [];
  if(firstChunkSize && arr.length > firstChunkSize) out.push(arr.splice(0, firstChunkSize));
  var n = arr.length;
  if(n){
    var k = Math.ceil(n / 3);
    var base = Math.floor(n / k), rem = n % k;
    for(var i=0;i<k;i++){
      var sz = base + (i < rem ? 1 : 0);
      out.push(arr.splice(0, sz));
    }
  }
  return out;
}
// v3.1: 한 글자 패키지(만남 → 5회 따라 쓰기)는 필순 데이터가 있는 모든 새 글자가 대상 (획수 제한 없음)
function traceEligible(c){ return !!HZ[c] && strokeCount(c) >= 1; }

/* ---------- v3.3: 쓰기 없는 가벼운 눈 복습 (전날 워밍업 · 5일마다 주간 전체 복습 · 눈으로 전체 복습) ---------- */
function seededShuffle(arr, seed){
  var a = arr.slice();
  var s = (seed || 1) % 2147483647; if(s <= 0) s += 2147483646;
  function rnd(){ s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }
  for(var i=a.length-1;i>0;i--){ var j = Math.floor(rnd()*(i+1)); var t=a[i]; a[i]=a[j]; a[j]=t; }
  return a;
}
function pickSpread(arr, k){
  if(k <= 0 || !arr.length) return [];
  if(arr.length <= k) return arr.slice();
  if(k === 1) return [arr[0]];
  var out = [], used = {};
  for(var i=0;i<k;i++){
    var idx = Math.round(i * (arr.length - 1) / (k - 1));
    var g = 0;
    while(used[idx] && g < arr.length){ idx = (idx + 1) % arr.length; g++; }
    used[idx] = 1; out.push(arr[idx]);
  }
  return out;
}
// Day 의 세션에서 실제로 만남 카드(meet)로 가르치는 한자(교과서 219자 안) — buildDayQueue 와 같은 순서
function dayMeetChars(day){
  var d = DATA.days[day-1]; if(!d) return [];
  ensureSeen();
  var prevSeen = cloneMap(SEEN_THROUGH[Math.max(0, day-1)].hanja);
  var out = [], inOut = {};
  function add(c){ if(prevSeen[c] || inOut[c]) return; if(!CHAR_INDEX[c]){ prevSeen[c] = 1; return; } inOut[c] = 1; out.push(c); }
  var hasHanja = false;
  d.items.forEach(function(it){ if(it.k === 'hanja'){ hasHanja = true; add(it.c); } });
  d.items.forEach(function(it){ if(it.k === 'word' || it.k === 'idiom') String(it.w).split('').forEach(add); });
  if(!hasHanja){
    // 새 한자가 없는 날(Day 10·27·40): buildDayQueue 와 똑같이 이 역의 핵심 글자 2자로 만남 패키지
    var coreBefore = coreSeenBefore(day);
    var picks = [];
    (DICT_BY_STATION[d.station] || []).forEach(function(c){
      if(picks.length >= 2) return;
      if(!coreBefore[c] || !traceEligible(c)) return;
      if(picks.indexOf(c) >= 0) return;
      picks.push(c);
    });
    picks.forEach(function(c){ if(CHAR_INDEX[c] && !inOut[c]){ inOut[c] = 1; out.push(c); } });
  }
  return out;
}
var EYES_WEEKLY_EVERY = 5;
function isWeeklyReviewDay(day){ return day >= EYES_WEEKLY_EVERY && day % EYES_WEEKLY_EVERY === 0; }
function eyesPoolFromHanja(hanjaMap){
  var out = [];
  Object.keys(hanjaMap || {}).forEach(function(c){ if(CHAR_INDEX[c]) out.push(c); });
  out.sort(function(a, b){
    var la = String(CHAR_INDEX[a].lesson || ''), lb = String(CHAR_INDEX[b].lesson || '');
    return la < lb ? -1 : (la > lb ? 1 : 0);
  });
  return out;
}
// 가벼운 탭 퀴즈(한자 ↔ 훈·음) + 짝맞추기 1회 — 쓰기 없음, 보기·문제 전부 seen 안의 글자만
function buildEyesQuizSteps(pool, seen, phase, reviewKind, seed, opts){
  opts = opts || {};
  var steps = [];
  if(!pool.length) return steps;
  var maxQ = opts.maxQuiz || 12;
  var qN = Math.min(maxQ, pool.length);
  var picked = opts.spread ? pickSpread(pool, qN) : seededShuffle(pool, seed).slice(0, qN);
  picked.forEach(function(c, i){
    var info = CHAR_INDEX[c];
    steps.push(mkHanjaQuizStep(info.lesson, c, i % 2 === 0 ? 'a' : 'b', phase, seen, {reviewKind:reviewKind, reviewIdx:i + 1, reviewTotal:qN}));
  });
  // 짝맞추기 1회 (한자 ↔ 훈) — 같은 훈이 겹치지 않게 최대 4쌍
  if(!opts.noMatch && picked.length >= 2){
    var want = Math.min(4, picked.length);
    var pairChars = [], usedHun = {};
    seededShuffle(picked, seed + 101).forEach(function(c){
      if(pairChars.length >= want) return;
      var h = CHAR_INDEX[c]; if(!h || !h.hun) return;
      if(usedHun[h.hun]) return;
      usedHun[h.hun] = 1; pairChars.push(c);
    });
    if(pairChars.length >= 2){
      var pairs = pairChars.map(function(c){ return [c, CHAR_INDEX[c].hun]; });
      steps.push(mkStep('match', {kind:'hanja_hun', title:'한자 ↔ 뜻 짝 맞추기', pairs:pairs, phase:phase, reviewKind:reviewKind, matchPairs:pairs.length}));
    }
  }
  return steps;
}
// Day N 세션 맨 앞: ① 전날 워밍업(최대 4자, 주간 복습 날은 3자) ② 5일마다 주간 전체 복습(10~12문항 + 짝맞추기 1회)
function buildDayReviewPrefix(day, seen, beforeHanja){
  var steps = [];
  if(day >= 2){
    var yAll = dayMeetChars(day - 1).filter(function(c){ return !!CHAR_INDEX[c] && !!beforeHanja[c]; });
    var yPick = pickSpread(yAll, isWeeklyReviewDay(day) ? 3 : 4);
    yPick.forEach(function(c, i){
      var info = CHAR_INDEX[c];
      steps.push(mkHanjaQuizStep(info.lesson, c, i % 2 === 0 ? 'a' : 'b', 'warmup', seen, {reviewKind:'warmup', reviewIdx:i + 1, reviewTotal:yPick.length, reviewDay:day - 1}));
    });
  }
  if(isWeeklyReviewDay(day)){
    var pool = eyesPoolFromHanja(beforeHanja);
    var weekSteps = buildEyesQuizSteps(pool, seen, 'weekly', 'weekly', day * 7919 + 13, {maxQuiz: pool.length >= 60 ? 12 : 10, spread: true});
    weekSteps.forEach(function(s){ steps.push(s); });
  }
  return steps;
}
function buildEyesReviewQueue(pool, hanjaMap, seed){
  var seen = {hanja: cloneMap(hanjaMap), words:{}, idioms:{}, covered:{}};
  return buildEyesQuizSteps(pool, seen, 'eyes', 'eyes', seed, {maxQuiz: 12});
}
function eyesSeenInfo(){
  ensureSeen();
  var nd = nextDay();
  var upto = nd ? (nd - 1) : DATA.days.length;
  var s = SEEN_THROUGH[Math.max(0, Math.min(upto, DATA.days.length))];
  var pool = eyesPoolFromHanja(s.hanja);
  return {pool: pool, hanja: s.hanja, upto: upto};
}

/* ---------- v3: Day 세션 = ① 눈도장 찍기 → ② 눈으로 반복 → ③ 손으로 쓰기 ---------- */
function buildDayQueue(day){
  var d = DATA.days[day-1];
  var before = seenBefore(day);
  var seen = {hanja: cloneMap(before.hanja), words: cloneMap(before.words), idioms: cloneMap(before.idioms), covered:{}};
  var covText = before.texts || '';
  d.items.forEach(function(it){
    if(it.k === 'concept'){ var c = DATA.lessons[it.l].concepts[it.i]; covText += ' ' + c.title + ' ' + c.explain + ' ' + (c.example || ''); }
    else if(it.k === 'review'){ var u = DATA.units[it.u]; covText += ' ' + (u.review.summary[it.i] || ''); }
  });
  coversTermsInText(covText, seen.covered);

  var steps = [];
  var allHanja = d.items.filter(function(it){ return it.k === 'hanja'; });

  /* ===== v3.3: 가벼운 눈 복습 (쓰기 없음!) — Day 맨 앞: ① 전날 워밍업 ② 5일마다 주간 전체 복습 ===== */
  buildDayReviewPrefix(day, seen, before.hanja).forEach(function(s){ steps.push(s); });

  /* ===== 1단계 prelude: 개념·단원 정리·놀자 (읽기 카드) ===== */
  d.items.forEach(function(it){
    if(it.k === 'concept') steps.push(mkStep('concept', {l:it.l, i:it.i, phase:1}));
    else if(it.k === 'review') steps.push(mkStep('review', {u:it.u, i:it.i, phase:1}));
    else if(it.k === 'play') steps.push(mkStep('play', {u:it.u, phase:1}));
  });
  // 교과서에서 '원리'·'짜임'을 묻는데 그 개념을 아직 안 배웠으면 개념 미리보기 카드를 먼저 가르친다
  var qtypes = {};
  (d.quiz || []).forEach(function(q){ qtypes[q.t] = 1; });
  if(qtypes.hanja_pr && !PRINCIPLE_TERMS.every(function(t){ return seen.covered[t]; })){
    steps.push(mkStep('primer', {phase:1, kind:'principles', terms:PRINCIPLE_TERMS.slice()}));
    PRINCIPLE_TERMS.forEach(function(t){ seen.covered[t] = 1; });
  }
  if(qtypes.vocab_struct && !STRUCT_TERMS.every(function(t){ return seen.covered[t]; })){
    steps.push(mkStep('primer', {phase:1, kind:'structs', terms:STRUCT_TERMS.slice()}));
    STRUCT_TERMS.forEach(function(t){ seen.covered[t] = 1; });
  }

  /* ===== 한 글자 패키지(v3.1): ① 만남 카드(필순 자동재생·뜻). v4: 필수 따라쓰기(5회) 없음 — ✍️ 한 번 써 보기(선택)는 만남 카드 안 버튼으로 ===== */
  function emitMeetPackage(l, c, extra){
    var ex = {l:l, char:c, phase:1};
    if(extra){ for(var k in extra){ if(extra.hasOwnProperty(k)) ex[k] = extra[k]; } }
    steps.push(mkStep('meet', ex));
    seen.hanja[c] = 1;
  }

  /* ===== v4: 🔍 단어 탐정 유추 카드 (파생단어 + 예문) ===== */
  var inferSeq = 0;
  function infKindFor(char){
    // 하루 안에서 A → B → C 순서로 돌아가며 고루 나오게
    var k = ['A', 'B', 'C'][(inferSeq + (char.charCodeAt(0) % 3)) % 3];
    inferSeq++;
    return k;
  }
  function featuredWordOf(c){
    var ws = derivedOf(c); if(!ws.length) return null;
    var tagged = ws.filter(function(x){ return x.tag === 'subway' || x.tag === 'law'; });
    var pool = tagged.length ? tagged : ws;
    return pool[0];
  }
  function makeInferStep(l, c, phase){
    if(!CHAR_INDEX[c]) return null;
    var ws = derivedOf(c); if(!ws.length) return null;
    var base = CHAR_INDEX[c];
    var kind = infKindFor(c);
    if(kind === 'A'){
      var ordered = ws.slice().sort(function(a, b){ return tagRank(a.tag) - tagRank(b.tag); }).slice(0, 3);
      var labels = [base.hun];
      var dis = pickSeenDistractors(c, 3, seen.hanja);
      dis.forEach(function(dc){ var hh = charBase(dc); if(hh && hh.hun && labels.indexOf(hh.hun) < 0 && labels.length < 3) labels.push(hh.hun); });
      // 보기 섞기 (정답 위치 추적)
      var arr = labels.map(function(lb, i){ return {label:lb, correct:i === 0}; });
      for(var i2 = arr.length - 1; i2 > 0; i2--){ var j2 = Math.floor(Math.random() * (i2 + 1)); var t2 = arr[i2]; arr[i2] = arr[j2]; arr[j2] = t2; }
      var ans = 0; arr.forEach(function(o, i){ if(o.correct) ans = i; });
      return mkStep('infer', {l:l, char:c, kind:'A', phase:phase, words:ordered, options:arr.map(function(o){ return o.label; }), answer:ans});
    }
    var target = featuredWordOf(c);
    if(kind === 'B'){
      var optWords = ws.map(function(x){ return x.w; });
      // 정답 단어가 앞쪽에 오도록 한 뒤 섞기
      var orderedB = [target.w].concat(optWords.filter(function(x){ return x !== target.w; }));
      for(var i3 = orderedB.length - 1; i3 > 0; i3--){ var j3 = Math.floor(Math.random() * (i3 + 1)); var t3 = orderedB[i3]; orderedB[i3] = orderedB[j3]; orderedB[j3] = t3; }
      return mkStep('infer', {l:l, char:c, kind:'B', phase:phase, target:target, options:orderedB, answer:orderedB.indexOf(target.w), words:ws});
    }
    return mkStep('infer', {l:l, char:c, kind:'C', phase:phase, target:target, words:ws});
  }

  /* ===== 청크 미니 루프: [① 한 글자 만남 × 2~3] → [② 눈으로 반복 맞추기] → [🔍 단어 탐정 유추] ===== */
  function emitChunk(chunk){
    if(!chunk.length) return;
    // ① 1글자씩 크게 만남 (v4: 필수 따라쓰기 없음)
    chunk.forEach(function(it){ emitMeetPackage(it.l, it.c, null); });
    // ② 2~3글자 패키지가 모이면: 한자 보고 → 훈·음 고르기
    chunk.forEach(function(it){ steps.push(mkHanjaQuizStep(it.l, it.c, 'a', 2, seen)); });
    // ② 훈·음 듣고 → 한자 고르기
    chunk.forEach(function(it){ steps.push(mkHanjaQuizStep(it.l, it.c, 'b', 2, seen)); });
    // ② 방금 배운 2~3쌍만 짝맞추기
    if(chunk.length >= 2){
      var pairs = chunk.map(function(it){ var h = findHanja(DATA.lessons[it.l], it.c); return [it.c, h.hun]; });
      steps.push(mkStep('match', {kind:'hanja_hun', title:'한자 ↔ 뜻 짝 맞추기', pairs:pairs, phase:2, chunkMatch:true}));
    }
    // ② 🔍 단어 탐정 — 배운 글자로 만든 실생활 파생단어·예문 유추 (A 공통 뜻 / B 문장 빈칸 / C 예문 따라 읽기)
    chunk.forEach(function(it){ var inf = makeInferStep(it.l, it.c, 2); if(inf) steps.push(inf); });
  }
  function meetWordChars(l, w){
    w.split('').forEach(function(c){
      if(seen.hanja[c]) return;
      // 단어·성어에 쓰인 글자 중 아직 안 배운 글자(예: 線, 煙)도 만남 카드 + 5회 따라 쓰기 패키지로 먼저 가르친 뒤에 조립한다
      emitMeetPackage(l, c, {preMeet:true});
    });
  }
  function emitWord(l, w){
    meetWordChars(l, w);
    steps.push(mkStep('wordIntro', {l:l, w:w, kind:'word', phase:1}));
    seen.words[w] = 1;
    steps.push(mkStep('block', {l:l, w:w, kind:'word', phase:2}));
  }
  function emitIdiom(l, w, hasStory, hasMean){
    meetWordChars(l, w);
    if(hasStory) steps.push(mkStep('idiomStory', {l:l, w:w, phase:1}));
    if(hasMean) steps.push(mkStep('idiomMean', {l:l, w:w, phase:1}));
    seen.words[w] = 1; seen.idioms[w] = 1;
    steps.push(mkStep('block', {l:l, w:w, kind:'idiom', phase:2}));
  }

  // 오늘 새 한자 = 2~3글자씩 묶어 미니 루프 (Day 1 시작은 seenHanja=∅ 이므로 첫 묶음은 2글자: 漢·字)
  var firstChunk = Object.keys(before.hanja).length === 0 ? 2 : 0;
  var chunks = splitChunks(allHanja, firstChunk);
  chunks.forEach(emitChunk);

  // 오늘 새 한자가 없는 날(Day 10·27·40): 이전에 배운 이 역 글자 2자로 한 글자 패키지(만남) + 🔍 단어 탐정
  if(allHanja.length === 0){
    var reviewTraceChars = [];
    var coreBefore = coreSeenBefore(day);
    (DICT_BY_STATION[d.station] || []).forEach(function(c){
      if(reviewTraceChars.length >= 2) return;
      if(!coreBefore[c] || !traceEligible(c)) return;
      if(reviewTraceChars.indexOf(c) >= 0) return;
      reviewTraceChars.push(c);
    });
    reviewTraceChars.forEach(function(c){
      var info = CHAR_INDEX[c];
      emitMeetPackage((info && info.lesson) || '', c, {review:true});
    });
    reviewTraceChars.forEach(function(c){
      var info = CHAR_INDEX[c];
      var inf = makeInferStep((info && info.lesson) || '', c, 2);
      if(inf) steps.push(inf);
    });
  }

  // 단어·성어: 글자 만남 → 미리보기(뜻·글자 풀이) → 조립
  var idiomParts = {};
  d.items.forEach(function(it){ if(it.k === 'idiom'){ idiomParts[it.w] = idiomParts[it.w] || {}; idiomParts[it.w][it.part] = 1; } });
  var handledW = {}, handledI = {};
  d.items.forEach(function(it){
    if(it.k === 'word'){
      if(handledW[it.w]) return; handledW[it.w] = 1;
      emitWord(it.l, it.w);
    } else if(it.k === 'idiom'){
      if(handledI[it.w]) return; handledI[it.w] = 1;
      var p = idiomParts[it.w] || {};
      emitIdiom(it.l, it.w, !!p.story, !!p.mean);
    }
  });

  // 단원 복습 Day(10·27·40): 단어 카드가 적은 날만 이미 배운 단어·성어 2개 더
  var isReviewDay = allHanja.length === 0;
  var existingBlocks = d.items.filter(function(it){ return it.k === 'word' || (it.k === 'idiom' && it.part === 'mean'); }).length;
  if(isReviewDay && existingBlocks < 3){
    var pool = unitPool(d.unit).filter(function(x){ return x.len >= 2 && x.len <= 4 && seen.words[x.w]; });
    if(d.unit === 'IV'){ var idioms = pool.filter(function(x){ return x.t === 'idiom'; }); if(idioms.length >= 2) pool = idioms; }
    shuffle(pool);
    pool.slice(0, 2).forEach(function(x){
      var kd = x.t === 'idiom' ? 'idiom' : 'word';
      steps.push(mkStep('wordIntro', {l:x.l, w:x.w, kind:kd, phase:1, reviewExtra:true}));
      steps.push(mkStep('block', {l:x.l, w:x.w, kind:kd, phase:2, reviewExtra:true}));
    });
  }

  // 교과서 지정 짝맞추기 (모든 글자·단어를 배운 뒤)
  if(d.match){
    steps.push(mkStep('match', {kind:d.match.kind, title:d.match.title, pairs:d.match.pairs, phase:2}));
  }

  // 교과서 확인 퀴즈 137문항 — 오늘 배운 글자·단어·개념 뒤에. 보기의 안 배운 것은 배운 것으로 바꿈
  (d.quiz || []).forEach(function(q, i){
    var nq = sanitizeTextbookQuiz(q, seen);
    steps.push(mkStep('textbookQuiz', {q:nq, qi:i, qtotal:d.quiz.length, phase:2}));
  });

  // 확인 문제 (정답 보기)
  d.items.forEach(function(it){
    if(it.k === 'check') steps.push(mkStep('check', {u:it.u, i:it.i, phase:2}));
    else if(it.k === 'lcheck') steps.push(mkStep('lcheck', {l:it.l, i:it.i, phase:2}));
  });

  /* ===== ③ 따라 쓰기(5회)는 v3.1부터 각 글자의 만남 카드 바로 뒤에 붙는다 (emitMeetPackage) ===== */

  // v4.2: 하루 1~2장 예문 필수 게이트 지정 (C형 우선 2장, C형이 없으면 유추 카드 1장)
  markSentenceGates(steps);
  return steps;
}
function buildReviewQueue(chars){
  ensureSeen();
  var nd = nextDay(); var upto = nd ? (nd - 1) : DATA.days.length;
  var s = SEEN_THROUGH[Math.max(0, Math.min(upto, DATA.days.length))];
  var seen = {hanja: cloneMap(s.hanja), words: cloneMap(s.words), idioms: cloneMap(s.idioms), covered:{}};
  // 복습 글자와 같은 과(lesson)의 글자들은 이미 배운 것으로 본다(보기 후보가 모자라지 않게)
  chars.forEach(function(c){
    seen.hanja[c] = 1;
    var info = CHAR_INDEX[c]; if(!info) return;
    var l = DATA.lessons[info.lesson];
    if(l) (l.hanja || []).forEach(function(h){ seen.hanja[h.char] = 1; });
  });
  var steps = [];
  chars.forEach(function(c){
    var info = CHAR_INDEX[c]; if(!info) return;
    steps.push(mkStep('meet', {l:info.lesson, char:c, review:true, phase:1}));
  });
  // v4: 복습에서도 필수 따라쓰기 없음 — 쓰고 싶으면 만남 카드의 ✍️ 한 번 써 보기(선택)
  chars.forEach(function(c, ci){
    var info = CHAR_INDEX[c]; if(!info) return;
    steps.push(mkHanjaQuizStep(info.lesson, c, 'a', 2, seen, {review:true}));
    steps.push(mkHanjaQuizStep(info.lesson, c, 'b', 2, seen, {review:true}));
  });
  chars.forEach(function(c){
    var info = CHAR_INDEX[c]; if(!info) return;
    var ws = derivedOf(c); if(!ws.length) return;
    var target = ws.filter(function(x){ return x.tag === 'subway' || x.tag === 'law'; })[0] || ws[0];
    var kind = ['A', 'B', 'C'][(ci2mod(chars, c)) % 3];
    if(kind === 'A'){
      var labels = [info.hun];
      pickSeenDistractors(c, 3, seen.hanja).forEach(function(dc){ var hh = charBase(dc); if(hh && hh.hun && labels.indexOf(hh.hun) < 0 && labels.length < 3) labels.push(hh.hun); });
      var arr = labels.map(function(lb, i){ return {label:lb, correct:i === 0}; });
      for(var i2 = arr.length - 1; i2 > 0; i2--){ var j2 = Math.floor(Math.random() * (i2 + 1)); var t2 = arr[i2]; arr[i2] = arr[j2]; arr[j2] = t2; }
      var ans = 0; arr.forEach(function(o, i){ if(o.correct) ans = i; });
      steps.push(mkStep('infer', {l:info.lesson, char:c, kind:'A', phase:2, words:ws.slice().sort(function(a, b){ return tagRank(a.tag) - tagRank(b.tag); }).slice(0, 3), options:arr.map(function(o){ return o.label; }), answer:ans, review:true}));
    } else if(kind === 'B'){
      var orderedB = [target.w].concat(ws.map(function(x){ return x.w; }).filter(function(x){ return x !== target.w; }));
      for(var i3 = orderedB.length - 1; i3 > 0; i3--){ var j3 = Math.floor(Math.random() * (i3 + 1)); var t3 = orderedB[i3]; orderedB[i3] = orderedB[j3]; orderedB[j3] = t3; }
      steps.push(mkStep('infer', {l:info.lesson, char:c, kind:'B', phase:2, target:target, options:orderedB, answer:orderedB.indexOf(target.w), words:ws, review:true}));
    } else {
      steps.push(mkStep('infer', {l:info.lesson, char:c, kind:'C', phase:2, target:target, words:ws, review:true}));
    }
  });
  return steps;
}
function ci2mod(chars, c){ var i = chars.indexOf(c); return i < 0 ? 0 : i; }
function pickReviewChars(){
  var arr = Object.keys(srsState.chars).map(function(k){ return srsState.chars[k]; }).filter(function(x){ return x && CHAR_INDEX[x.char]; });
  arr.sort(function(a,b){
    var da = a.lastReview || '', db = b.lastReview || '';
    if(da !== db) return da < db ? -1 : 1;
    return (b.misses || 0) - (a.misses || 0);
  });
  return arr.slice(0, 6).map(function(x){ return x.char; });
}

/* ---------- session start ---------- */
function makeSess(mode, day, queue, title, chip, chipColor){
  return {mode:mode, day:day, queue:queue, idx:0, doneCount:0, xp:0, combo:0, bestCombo:0, firstTry:0, finished:false, cur:null, title:title, chip:chip, chipColor:chipColor, res:null};
}
function startDay(day){
  var d = DATA.days[day-1]; if(!d) return;
  var st = stationOfDay(day);
  stopSession();
  sess = makeSess('day', day, buildDayQueue(day), 'Day ' + day + ' · ' + d.title, st.no, st.color);
  perfS = null; subS = null;
  setView('session');
  renderStep(false);
}
function startReviewSession(){
  var chars = pickReviewChars();
  if(!chars.length){ toast('복습함이 비어 있어요. Day를 하다가 헷갈린 한자가 생기면 여기에 모여요.'); return; }
  stopSession();
  sess = makeSess('review', null, buildReviewQueue(chars), '헷갈린 한자 복습', '🔁', '#B05CE6');
  sess.chars = chars;
  sess.reviewPerfect = {};
  chars.forEach(function(c){ sess.reviewPerfect[c] = true; });
  perfS = null; subS = null;
  setView('session');
  renderStep(false);
}
/* v3.3: 홈·노선도의 원탭 ‘🗓️ 눈으로 전체 복습’ — 쓰기 없이 배운 전체 한자를 탭 퀴즈로 훑는다 */
function startEyesReviewSession(){
  var info = eyesSeenInfo();
  if(!info.pool.length){ toast('아직 배운 한자가 없어요. Day 1을 먼저 시작해 볼까요?'); return; }
  var seed = (Date.now() % 2147483647) || 7;
  stopSession();
  sess = makeSess('eyes', null, buildEyesReviewQueue(info.pool, info.hanja, seed), '눈으로 전체 복습 · ' + info.pool.length + '자', '🗓️', '#19A974');
  sess.eyesCount = info.pool.length;
  perfS = null; subS = null;
  setView('session');
  renderStep(false);
}

/* ---------- XP / combo ---------- */
function addXP(n, animate){
  if(!sess) return;
  sess.xp += n;
  progState.xp = (progState.xp || 0) + n;
  saveProg();
  updateGameTop(animate);
}
function bumpCombo(){
  if(!sess) return;
  sess.combo++;
  if(sess.combo > sess.bestCombo) sess.bestCombo = sess.combo;
  updateGameTop(true);
  if(sess.combo === 3) toast('🔥 3콤보! 이어서 가 볼까요?');
  else if(sess.combo === 5) toast('🔥 5콤보! 정말 잘하고 있어요!');
  else if(sess.combo > 5 && sess.combo % 5 === 0) toast('🔥 ' + sess.combo + '콤보! 대단해요!');
}
function resetCombo(){
  if(!sess) return;
  sess.combo = 0;
  updateGameTop(false);
}
function progressPct(){
  if(!sess) return 0;
  var remaining = sess.queue.length - sess.idx;
  var total = sess.doneCount + remaining;
  return Math.round(sess.doneCount / Math.max(1, total) * 100);
}
function phaseBadge(step){
  if(!step || !step.phase) return '';
  var p = PHASE_INFO[step.phase]; if(!p) return '';
  var sub = p.sub;
  if(step.reviewKind && step.reviewTotal) sub = (step.reviewIdx || 1) + '/' + step.reviewTotal + (step.reviewKind === 'weekly' || step.reviewKind === 'eyes' ? '' : ' · ' + p.sub);
  return '<div class="phase-badge ' + p.cls + '" id="phaseBadge" data-phase="' + step.phase + '">' +
    '<span class="ph-num">' + p.num + '</span><span class="ph-title">' + esc(p.title) + '</span><span class="ph-sub">' + esc(sub) + '</span></div>';
}
function gameHeader(){
  var pct = progressPct();
  var comboCls = sess.combo >= 5 ? ' hot' : (sess.combo >= 2 ? ' on' : '');
  var curStep = (sess.cur && sess.cur.step) ? sess.cur.step : sess.queue[sess.idx];
  return '<header class="g-top">' +
    '<div class="g-row">' +
      '<button class="back" data-act="s:exit" aria-label="그만 보기">←</button>' +
      '<div class="g-progress"><i id="gProgFill" style="width:' + pct + '%"></i></div>' +
      '<div class="g-combo' + comboCls + '" id="gCombo">🔥 <b id="gComboNum">' + sess.combo + '</b></div>' +
      '<div class="g-xp" id="gXp">⭐ <b id="gXpNum">' + sess.xp + '</b></div>' +
    '</div>' +
    '<div class="g-dayline"><span class="chip-station" style="background:' + sess.chipColor + '">' + esc(sess.chip) + '</span><span class="g-dt">' + esc(sess.title) + '</span></div>' +
    phaseBadge(curStep) +
  '</header>';
}
function updateGameTop(animate){
  if(!sess) return;
  var fill = $('gProgFill'); if(fill) fill.style.width = progressPct() + '%';
  var combo = $('gCombo'); var num = $('gComboNum'); var xp = $('gXp'); var xpn = $('gXpNum');
  if(num) num.textContent = sess.combo;
  if(xpn) xpn.textContent = sess.xp;
  if(combo){
    var base = 'g-combo' + (sess.combo >= 5 ? ' hot' : (sess.combo >= 2 ? ' on' : ''));
    combo.className = base;
    if(animate && sess.combo > 0){ combo.classList.add('pop'); setTimeout(function(){ if(combo) combo.classList.remove('pop'); }, 420); }
  }
  if(xp && animate){ xp.classList.add('pop'); setTimeout(function(){ if(xp) xp.classList.remove('pop'); }, 420); }
}

/* ---------- step state helpers ---------- */
function clearCurTimers(){
  if(sess && sess.cur && sess.cur.timers){ sess.cur.timers.forEach(clearTimeout); sess.cur.timers = []; }
}
function curTimer(fn, ms){
  if(!sess || !sess.cur) return;
  var id = setTimeout(fn, ms); sess.cur.timers.push(id);
}
function destroyCurWriter(){
  if(!sess || !sess.cur) return;
  if(sess.cur.writer){ try{ sess.cur.writer.cancelQuiz(); }catch(e){} }
  if(sess.cur.meetWriter){ try{ sess.cur.meetWriter.cancelQuiz(); }catch(e){} }
  if(sess.cur.mini){ try{ sess.cur.mini.cancelQuiz(); }catch(e){} }
}
function stepSrsChars(step){
  var out = [];
  if(step.type === 'hanjaQuiz'){ out.push(step.char); }
  else if(step.type === 'textbookQuiz'){
    var q = step.q || {};
    if(q.char) out.push(q.char);
    else {
      var w = q.word || q.idiom || '';
      for(var i=0;i<w.length;i++){ if(CHAR_INDEX[w[i]]) out.push(w[i]); }
    }
  }
  else if(step.type === 'infer' && step.kind !== 'C'){ out.push(step.char); }
  else if(step.type === 'block'){
    var v = blockVocab(step);
    for(var j=0;j<v.word.length;j++){ if(CHAR_INDEX[v.word[j]]) out.push(v.word[j]); }
  }
  var seen = {}, res = [];
  out.forEach(function(c){ if(c && !seen[c]){ seen[c] = 1; res.push(c); } });
  return res;
}
function addSrsChar(c){
  var info = CHAR_INDEX[c]; if(!info) return;
  var item = srsState.chars[c] || {char:c, misses:0, added:todayStr()};
  item.hun = info.hun; item.eum = info.eum;
  item.misses = (item.misses || 0) + 1;
  item.lastMiss = todayStr();
  srsState.chars[c] = item;
  saveSrs();
}
function addSrsForStep(step){
  stepSrsChars(step).forEach(addSrsChar);
}
function markReviewWrong(step){
  if(!sess || sess.mode !== 'review' || !sess.reviewPerfect) return;
  stepSrsChars(step).forEach(function(c){ if(sess.reviewPerfect.hasOwnProperty(c)) sess.reviewPerfect[c] = false; });
}
function scheduleRetry(step){
  var st = ensureSt(step);
  if(st._retryScheduled) return;
  if(step.retryCount && step.retryCount >= 2) return;
  st._retryScheduled = true;
  var clone = cloneStep(step);
  clone.retry = true;
  clone.retryCount = (step.retryCount || 0) + 1;
  clone.retryOf = step.uid;
  var pos = sess.idx + 2 + Math.floor(Math.random() * 2);
  // v4: 다시 만난 문제는 다음 '만남 카드' 앞에만 넣는다 — 한 글자 묶음·유추 흐름을 갈라놓지 않는다
  var limit = sess.queue.length;
  for(var i = sess.idx + 1; i < sess.queue.length; i++){
    var qs = sess.queue[i];
    if(qs.type === 'meet'){ limit = i; break; }
  }
  if(pos > limit) pos = limit;
  if(pos < sess.idx + 1) pos = sess.idx + 1;
  sess.queue.splice(pos, 0, clone);
}
function onStepMiss(step){
  var st = ensureSt(step);
  st.wrongCount = (st.wrongCount || 0) + 1;
  if(st.wrongCount === 1){
    resetCombo();
    scheduleRetry(step);
    addSrsForStep(step);
    markReviewWrong(step);
  }
}
function awardCorrect(step, baseXp){
  var st = ensureSt(step);
  if(st.rewarded) return;
  st.rewarded = true;
  var xp = (st.wrongCount === 0) ? (step.retry ? 8 : baseXp) : 5;
  st.xpAwarded = xp;
  addXP(xp, true);
  if(st.wrongCount === 0){
    if(!step.retry) sess.firstTry++;
    bumpCombo();
  }
  if(curView === 'session' && !sess.finished) updateBar();
}

/* ---------- step html ---------- */
function cardLabel(step, st){
  var sname = '';
  if(sess.mode === 'day'){ sname = stationOfDay(sess.day).no + ' · '; }
  switch(step.type){
    case 'concept': return sname + '개념';
    case 'meet': return '👀 만남 카드' + (step.preMeet ? ' · 새 글자' : '') + (step.review ? ' · 복습' : ' · ' + sname.replace(' · ', ''));
    case 'hanjaQuiz':
      if(step.reviewKind === 'warmup') return '🌅 어제 배운 한자 가볍게 보기 · ' + (step.reviewIdx || 1) + '/' + (step.reviewTotal || 1);
      if(step.reviewKind === 'weekly') return '🗓️ 주간 복습 · 지금까지 배운 한자 · ' + (step.reviewIdx || 1) + '/' + (step.reviewTotal || 1);
      if(step.reviewKind === 'eyes') return '🗓️ 눈으로 전체 복습 · ' + (step.reviewIdx || 1) + '/' + (step.reviewTotal || 1);
      return '🎯 한자 퀴즈' + (step.retry ? ' · 다시 만난 문제' : '');
    case 'textbookQuiz': return '확인 퀴즈 ' + (step.qi + 1) + ' / ' + step.qtotal;
    case 'block': return '🧱 한자 블록 조립 · ' + (step.kind === 'idiom' ? '성어' : '단어');
    case 'trace': return '✍️ 필순 연습 · 한 번 써 보기(선택)';
    case 'infer':
      if(step.kind === 'A') return '🔍 단어 탐정 · 공통 글자 뜻 유추' + (step.retry ? ' · 다시 만난 문제' : '');
      if(step.kind === 'B') return '🔍 단어 탐정 · 문장 빈칸 탐정' + (step.retry ? ' · 다시 만난 문제' : '');
      return '🔍 단어 탐정 · 예문 따라 읽기 & ✏️ 내 예문';
    case 'match':
      if(step.reviewKind === 'weekly') return '🗓️ 주간 복습 · ' + step.title;
      if(step.reviewKind === 'eyes') return '🗓️ 눈으로 전체 복습 · ' + step.title;
      return '🧩 ' + step.title;
    case 'wordIntro': return step.kind === 'idiom' ? '📖 성어 미리 보기' : '🧱 새 단어 미리 보기';
    case 'idiomMean': return '📖 성어 · 겉뜻과 속뜻';
    case 'idiomStory': return '📜 성어 이야기 · 유래';
    case 'primer': return '📌 개념 미리 보기';
    case 'review': return '단원 정리 · ' + unitTitle(step.u) + ' ' + DATA.units[step.u].review.title;
    case 'check': return '확인 문제 · ' + DATA.units[step.u].review.checks[step.i].label;
    case 'lcheck': return '확인 문제 · ' + DATA.lessons[step.l].checks[step.i].label;
    case 'play': return '한문아, 놀자 · ' + unitTitle(step.u);
  }
  return '';
}
function soundRow(hasSub, subLabel, part){
  part = part || 'main';
  return '<div class="sound-row">' +
    '<button class="sound-btn" data-act="say" data-rate="' + RATE_MAIN + '" data-part="' + part + '">🔊 듣기</button>' +
    '<button class="sound-btn slow" data-act="say" data-rate="' + RATE_SLOW + '" data-part="' + part + '">🐢 천천히</button>' +
    (hasSub ? '<button class="sound-btn small" data-act="say" data-rate="' + RATE_MAIN + '" data-part="sub">🔊 ' + esc(subLabel || '예문 듣기') + '</button>' : '') +
    '</div>';
}
function soundRowMini(part){
  part = part || 'main';
  return '<div class="sound-row compact">' +
    '<button class="sound-btn" data-act="say" data-rate="' + RATE_MAIN + '" data-part="' + part + '">🔊 듣기</button>' +
    '<button class="sound-btn slow" data-act="say" data-rate="' + RATE_SLOW + '" data-part="' + part + '">🐢 천천히</button>' +
    '</div>';
}
function prSourceText(psrc){
  if(/^교과서/.test(psrc || '')) return '교과서에 나온 원리';
  if(/표준 분류/.test(psrc || '')) return '교과서 원리 표기 없음 (표준 분류 참고)';
  return '';
}
function structNote(ssrc, structure){
  ssrc = ssrc || '';
  if(!ssrc) return '';
  if(!structure){
    if(/교과서 속 한자 어휘/.test(ssrc)) return '다른 과목 교과서에서 만나는 한자 어휘예요.';
    if(/더 나아가/.test(ssrc)) return '교과서 “더 나아가”에 나오는 어휘예요.';
    return '';
  }
  if(/성어/.test(structure)) return '성어(문장)로 나온 표현이에요.';
  if(/확정 아님/.test(ssrc)) return '교과서에 짜임 유형 표기가 없어 풀이 기준으로 분석한 값이에요. 참고로만 기억해요.';
  if(ssrc === '교과서') return '교과서에 나온 짜임이에요.';
  if(/교과서 예시/.test(ssrc)) return '교과서 예시로 나온 짜임이에요.';
  if(/교과서 단원 유형/.test(ssrc)) return '교과서 단원에서 배운 유형(병렬)이고, 풀이를 보면 짜임이 보여요.';
  if(/풀이 기준 분석/.test(ssrc)) return '교과서에 유형 표기가 없어 풀이를 보고 정리한 짜임이에요.';
  return '';
}
function blockVocab(step){
  var l = DATA.lessons[step.l];
  var v = findVocab(l, step.w);
  return {word:v.word, reading:v.reading, meaning:v.meaning, inner:v.inner || null, structure:v.structure || null, ssrc:v.ssrc || '', t:v.t || ''};
}

function htmlStep(step){
  switch(step.type){
    case 'concept': return htmlConcept(step);
    case 'meet': return htmlMeet(step);
    case 'hanjaQuiz': return htmlQuiz(step);
    case 'textbookQuiz': return htmlQuiz(step);
    case 'block': return htmlBlock(step);
    case 'trace': return htmlTrace(step);
    case 'infer': return htmlInfer(step);
    case 'match': return htmlMatch(step);
    case 'wordIntro': return htmlWordIntro(step);
    case 'primer': return htmlPrimer(step);
    case 'idiomMean': return htmlIdiomMean(step);
    case 'idiomStory': return htmlIdiomStory(step);
    case 'review': return htmlReview(step);
    case 'check': case 'lcheck': return htmlCheck(step);
    case 'play': return htmlPlay(step);
  }
  return '<div class="panel"><p>알 수 없는 단계예요.</p></div>';
}

function htmlConcept(step){
  var c = DATA.lessons[step.l].concepts[step.i];
  var st = ensureSt(step);
  SAY = {main: joinSpeech([c.title, c.explain, c.example ? '예시. ' + c.example : '']), sub: c.example || ''};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<h2 class="card-title">' + tokHtml(c.title, 'main') + '</h2>' +
    '<p class="concept-explain" id="speakMain">' + tokHtml(c.explain, 'main') + '</p>' +
    (c.example ? '<div class="example-box"><div class="ex-tag">보기</div><div class="ex-ko" id="speakSub">' + tokHtml(c.example, 'sub main') + '</div></div>' : '') +
    soundRow(!!c.example, '예시 듣기') +
    readCheer(step, st) +
    '</div>';
}

function htmlMeet(step){
  var l = DATA.lessons[step.l];
  var h = findHanja(l, step.char);
  var n = strokeCount(step.char);
  var hasStroke = !!(HZ[step.char] && HAS_HZ && n > 0);
  var st = ensureSt(step);
  var dws = derivedOf(step.char);
  SAY = {main: joinSpeech([h.hun + ' ' + h.eum, h.note || '']), sub: ''};
  // v4.1: 훈이 긴 글자(예: '다르다, 사신 보내다')도 한 줄에 들어오게 글자 수에 맞춰 크기 조절
  var hunLen = String(h.hun || '').replace(/[\s,]/g, '').length;
  var hunFs = hunLen <= 4 ? 36 : (hunLen <= 5 ? 32 : (hunLen <= 7 ? 28 : 23));
  return '<div class="panel game-panel meet-panel">' +
    '<div class="meet-top">' +
      '<div class="q-label meet-q">' + esc(cardLabel(step)) + '</div>' +
      '<div class="meet-tags"><span class="chip-tag">' + h.strokes + '획</span>' +
        (h.principle ? '<span class="chip-tag pr">' + (/^교과서/.test(h.psrc || '') ? '' : '참고 · ') + esc(h.principle) + '</span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="sound-row compact meet-sound">' +
      '<button class="sound-btn" data-act="say" data-rate="' + RATE_MAIN + '" data-part="main">🔊 듣기</button>' +
      '<button class="sound-btn slow" data-act="say" data-rate="' + RATE_SLOW + '" data-part="main">🐢 천천히</button>' +
    '</div>' +
    '<div class="stroke-stage meet-stage" id="meetStage"><div class="tian"></div><div class="writer-box" id="meetWriter"></div>' +
      '<svg class="stroke-nums" id="meetNums" aria-hidden="true"></svg>' +
      '<div class="stroke-count" id="meetCount">' + (hasStroke ? '0 / ' + n + '획' : '글자') + '</div><div class="sparkles" id="meetSparkles"></div></div>' +
    '<div class="meet-mean"' + (h.note ? '' : ' id="speakMain"') + '>' +
      '<span class="mm-hun" style="font-size:' + hunFs + 'px">' + tokHtml(h.hun, 'main') + '</span>' +
      '<span class="mm-eum">' + tokHtml(h.eum, 'main') + '</span>' +
    '</div>' +
    '<div class="meet-bar">' +
      '<span class="meet-hint" id="meetHint">필순이 저절로 그려져요</span>' +
      '<button class="meet-replay" id="meetReplay" data-act="meet:replay" disabled>↻ 다시 보기</button>' +
    '</div>' +
    '<div class="meet-opt-row">' +
      '<button class="meet-write-opt" id="meetWriteOpt" data-act="s:stroke" data-mode="trace">✍️ 한 번 써 보기 <small>(선택 · 안 써도 OK!)</small></button>' +
    '</div>' +
    (dws.length ? '<div class="meet-derive"><b>🔍 오늘의 단어 탐정 예고</b><div class="dw-chips">' + dws.slice().sort(function(a,b){ return tagRank(a.tag) - tagRank(b.tag); }).slice(0,3).map(function(dw){ return '<span class="dw-chip">' + tagIcon(dw.tag) + ' ' + dwHtml(dw) + '</span>'; }).join('') + '</div></div>' : '') +
    (h.note ? '<div class="note-box" id="speakMain">' + tokHtml(h.note, 'main') + '</div>' : '') +
    (h.words && h.words.length ? '<div class="words-line"><b>쓰이는 곳</b>' + h.words.map(esc).join(' · ') + '</div>' : '') +
    readCheer(step, st) +
    '</div>';
}

function hanjaQuizInfo(step){
  var l = DATA.lessons[step.l];
  var h = findHanja(l, step.char);
  var wordsReading = (h.words || []).map(function(w){ var m = String(w).match(/\(([^)]+)\)/); return m ? m[1] : w; }).join(', ');
  var wordsText = (h.words || []).join(' · ');
  var explainSpeech = h.char + '. ' + h.hun + ' ' + h.eum + '. ' + (h.note || '') + (wordsReading ? '. ' + wordsReading : '');
  return {
    prompt: step.dir === 'a' ? '이 한자의 훈과 음은 무엇일까요?' : '‘' + h.hun + ' ' + h.eum + '’에 해당하는 한자는 무엇일까요?',
    bigChar: step.dir === 'a' ? step.char : null,
    glyphRow: step.dir === 'b',
    contextSpeech: step.dir === 'a'
      ? (wordsReading ? '이 글자는 ' + wordsReading + '에 쓰여요.' : (h.note || '이 글자를 기억해 볼까요?'))
      : (h.hun + ' ' + h.eum),
    explain: h.char + ' — ' + h.hun + ' ' + h.eum + ' (' + h.strokes + '획)' + (h.note ? ' · ' + h.note : ''),
    explainSpeech: explainSpeech,
    hint: wordsText ? ('쓰이는 곳: ' + wordsText) : (h.note || ''),
    srs: [step.char],
    h: h
  };
}
function ensureHanjaOptions(step){
  var st = ensureSt(step);
  if(st.options) return;
  var l = DATA.lessons[step.l]; var h = findHanja(l, step.char);
  // v3: 보기(방해꾼)는 buildDayQueue 때 이미 '배운 글자 안에서만' 골라 두었다 (step.dis)
  var dis = (step.dis || []).slice(0, step.retry ? 1 : 2);
  var arr = [];
  if(step.dir === 'a'){
    arr.push({label: h.hun + ' ' + h.eum, char: step.char, glyph:false, correct:true});
    dis.forEach(function(c){ var hh = CHAR_INDEX[c]; arr.push({label: hh.hun + ' ' + hh.eum, char:c, glyph:false, correct:false}); });
  } else {
    arr.push({label: step.char, char: step.char, glyph:true, correct:true});
    dis.forEach(function(c){ arr.push({label:c, char:c, glyph:true, correct:false}); });
  }
  arr = arr.slice(0, step.retry ? 2 : 3);
  shuffle(arr);
  st.options = arr;
  st.answer = 0;
  arr.forEach(function(o, i){ if(o.correct) st.answer = i; });
}
function getQuizInfo(step){
  var st = ensureSt(step);
  if(step.type === 'hanjaQuiz'){
    ensureHanjaOptions(step);
    var info = hanjaQuizInfo(step);
    info.options = st.options.map(function(o){ return o.label; });
    info.glyphOptions = st.options.map(function(o){ return !!o.glyph; });
    info.answer = st.answer;
    info.preSound = true;
    info.explainSpeech = info.explainSpeech;
    info.contextSpeech = info.contextSpeech;
    info.passage = null;
    info.long = false;
    info.label = cardLabel(step);
    return info;
  }
  var q = step.q; var stx = ensureSt(step);
  stx.answer = q.answer;
  var options = q.options || [];
  var longOpt = options.some(function(o){ return String(o).length > 14; });
  return {
    prompt: q.prompt, passage: q.passage || null, options: options, glyphOptions: null, answer: q.answer,
    explain: q.explain, explainSpeech: q.explain, preSound: false, long: longOpt,
    bigChar: null, label: cardLabel(step), hint: ''
  };
}
function htmlQuiz(step){
  var st = ensureSt(step); var info = getQuizInfo(step);
  var solved = !!st.solved, revealed = !!st.revealed, picks = st.picks || [];
  var answer = info.answer;
  if(step.type === 'hanjaQuiz'){
    SAY = {main: solved ? info.explainSpeech : info.contextSpeech, sub: info.explainSpeech};
  } else {
    SAY = {main: info.prompt + (info.passage ? ' ' + info.passage : ''), sub: info.explainSpeech};
  }
  var optHtml = '';
  for(var i=0;i<info.options.length;i++){
    var cls = 'choice' + (info.glyphOptions && info.glyphOptions[i] ? ' glyph' : '');
    if(solved && i === answer) cls += ' ok';
    if(picks.indexOf(i) >= 0) cls += ' warmwrong';
    var dis = (solved || picks.indexOf(i) >= 0) ? ' disabled' : '';
    optHtml += '<button class="' + cls + '" data-act="choice" data-i="' + i + '"' + dis + '>' + esc(info.options[i]) + '</button>';
  }
  var fb = '';
  if(solved){
    if(revealed){
      fb = '<div class="feedback retry"><div class="fb-main">괜찮아요, 이제 알았지요?</div>' +
        '<div class="fb-explain"' + (step.type === 'textbookQuiz' ? ' id="speakSub"' : '') + '>' + (step.type === 'textbookQuiz' ? tokHtml(info.explain, 'sub') : esc(info.explain)) + (step.type === 'hanjaQuiz' && (step.retryCount || 0) < 2 ? ' · 이 문제는 조금 뒤에 다시 만나요 🔁' : '') + '</div>' +
        (step.type === 'textbookQuiz' ? '<div class="sound-row compact"><button class="sound-btn" data-act="say" data-rate="0.82" data-part="sub">🔊 해설 듣기</button><button class="sound-btn slow" data-act="say" data-rate="0.62" data-part="sub">🐢 천천히</button></div>' : '') +
        '</div>';
    } else {
      fb = '<div class="feedback ok"><div class="fb-main">정답이에요! 👏' + (st.xpAwarded ? '<span class="fb-xp">+' + st.xpAwarded + ' XP</span>' : '') + '</div>' +
        '<div class="fb-explain"' + (step.type === 'textbookQuiz' ? ' id="speakSub"' : '') + '>' + (step.type === 'textbookQuiz' ? tokHtml(info.explain, 'sub') : esc(info.explain)) + '</div>' +
        (step.type === 'textbookQuiz' ? '<div class="sound-row compact"><button class="sound-btn" data-act="say" data-rate="0.82" data-part="sub">🔊 해설 듣기</button><button class="sound-btn slow" data-act="say" data-rate="0.62" data-part="sub">🐢 천천히</button></div>' : '') +
        '</div>';
    }
  } else if(picks.length){
    fb = '<div class="feedback retry"><div class="fb-main">괜찮아요, 다시 한번!</div>' +
      (step.type === 'hanjaQuiz' && info.hint ? '<div class="fb-explain">힌트 · ' + esc(info.hint) + '</div>' : '') +
      '</div>';
  }
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(info.label) + '</div>' +
    (step.retry ? '<div class="retry-ribbon">🔁 다시 만난 문제! 이번엔 맞혀 볼까요?</div>' : '') +
    (info.bigChar ? '<div class="quiz-char hanja">' + esc(info.bigChar) + '</div>' : '') +
    '<div class="q-prompt">' + esc(info.prompt) + '</div>' +
    (info.passage ? '<div class="story-box passage">' + esc(info.passage) + '</div>' : '') +
    (info.preSound ? soundRowMini('main') : '') +
    '<div class="choices' + (info.glyphOptions && info.glyphOptions[0] ? ' glyph-row' : '') + (info.long ? ' long' : '') + '">' + optHtml + '</div>' +
    fb +
    '</div>';
}

/* ---------- v4: 🔍 단어 탐정 유추 카드 (공통 뜻 · 문장 빈칸 · 예문 따라 읽기 + 내 예문) ---------- */
function inferFbBlock(step, st){
  var h = CHAR_INDEX[step.char] || {};
  var solved = !!st.solved, revealed = !!st.revealed;
  if(!solved && !(st.picks && st.picks.length)) return '';
  if(solved){
    var ex = (h.char || step.char) + ' — ' + (h.hun || '') + ' ' + (h.eum || '') + (h.note ? ' · ' + h.note : '');
    if(step.kind === 'B' && step.target) ex = '정답은 ‘' + step.target.w + '’(' + step.target.h + ') · ' + ex;
    return '<div class="feedback ' + (revealed ? 'retry' : 'ok') + '">' +
      '<div class="fb-main">' + (revealed ? '괜찮아요, 이제 알았지요?' : '정답이에요! 👏' + (st.xpAwarded ? '<span class="fb-xp">+' + st.xpAwarded + ' XP</span>' : '')) + '</div>' +
      '<div class="fb-explain">' + esc(ex) + '</div>' +
      (revealed ? '<div class="fb-explain">이 문제는 조금 뒤에 다시 만나요 🔁</div>' : '') +
      '</div>';
  }
  return '<div class="feedback retry"><div class="fb-main">괜찮아요, 다시 한번!</div></div>';
}
function memoBlock(step, st, dw){
  if(!dw) return '';
  var required = isRequiredSentenceStep(step);
  var open = required ? (st.memoOpen !== false) : !!st.memoOpen;
  var saved = !!st.memoSaved;
  var hasBonus = noteHasBonus(step.char, dw.w);
  var toggleLabel = open
    ? '✏️ 내 예문 한 줄 쓰기 접기 ▲'
    : (required ? '✏️ 내 예문 한 줄 쓰기 <small>(필수 · 한 문장만!)</small>' : '✏️ 내 예문 한 줄 써 보기 <small>(선택 · 안 써도 OK!)</small>');
  var html = '<div class="memo-box' + (required ? ' required' : '') + '">' +
    '<button class="memo-toggle" data-act="infer:memo">' + toggleLabel + '</button>';
  if(open){
    var bonusLine = hasBonus
      ? (required
          ? (saved ? '✅ 오늘 문장 저장 완료! 단어 노트에 남았어요.' : '✅ 이 단어 보너스는 이미 받았어요 · 오늘 문장을 저장하면 다음으로 가요!')
          : '✅ 이 단어 보너스는 이미 받았어요 (수정 저장은 언제든 OK)')
      : '🎁 지금 쓰면 <b>+50 XP 대박 보너스!</b> <span>(단어마다 1번)</span>';
    var promptLine = required
      ? '‘<b>' + esc(dw.w) + '</b>’' + roParticleFor(dw.w) + ' 짧은 한 문장만 써 보세요. <span class="memo-req">필수</span>'
      : '‘<b>' + esc(dw.w) + '</b>’' + roParticleFor(dw.w) + ' 나만의 짧은 문장을 한 줄 써 보세요.';
    var guideLine = required
      ? '<div class="memo-guide" id="memoGuide">예: ‘지하철 출구로 나갔어요.’처럼 짧게 써도 OK! <b>(4자 이상)</b> ‘' + esc(dw.w) + '’' + subjParticleFor(dw.w) + ' 들어가면 더 칭찬해요 ✨</div>'
      : '';
    var placeholder = required
      ? '‘' + esc(dw.w) + '’' + objParticleFor(dw.w) + ' 넣어 짧게 써도 OK! (4자 이상)'
      : '‘' + esc(dw.w) + '’' + subjParticleFor(dw.w) + ' 들어간 문장을 자유롭게!';
    var saveLabel = saved
      ? (required ? '✅ 저장 완료! 이제 다음 ▶으로 가요!' : '✅ 단어 노트에 저장했어요! (다시 저장해도 OK)')
      : (hasBonus ? '📒 단어 노트에 저장하기' : '📒 단어 노트에 저장하고 +50 XP 받기!');
    html += '<div class="memo-body">' +
      '<div class="memo-bonus">' + bonusLine + '</div>' +
      '<div class="memo-prompt">' + promptLine + '</div>' +
      guideLine +
      '<textarea id="memoInput" class="memo-input" rows="2" maxlength="120" placeholder="' + placeholder + '">' + esc(st.memoText || '') + '</textarea>' +
      '<button class="memo-save' + (saved ? ' saved' : '') + '" id="memoSaveBtn" data-act="infer:save">' + saveLabel + '</button>' +
      (st.memoMsg ? '<div class="memo-msg ' + (st.memoMsgCls || '') + '">' + esc(st.memoMsg) + '</div>' : '') +
      '</div>';
  }
  html += '</div>';
  return html;
}
function topicParticleFor(s){
  s = String(s || '');
  if(!s) return '는';
  var code = s.charCodeAt(s.length - 1);
  if(code < 0xAC00 || code > 0xD7A3) return '는';
  return (((code - 0xAC00) % 28) > 0 ? '은' : '는');
}
function blankSentenceHtml(ex, w){
  ex = String(ex || ''); w = String(w || '');
  var i = ex.indexOf(w);
  if(i < 0) return esc(ex);
  return esc(ex.slice(0, i)) + '<span class="infer-blank">( 　　)</span>' + esc(ex.slice(i + w.length));
}
function htmlInfer(step){
  var st = ensureSt(step);
  var l = DATA.lessons[step.l] || {};
  var h = findHanja(l, step.char);
  var picks = st.picks || [];
  var solved = !!st.solved, revealed = !!st.revealed;
  var boxBase = '<div class="panel game-panel infer-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    (step.retry ? '<div class="retry-ribbon">🔁 다시 만난 문제! 이번엔 맞혀 볼까요?</div>' : '');
  if(step.kind === 'A'){
    var words = step.words || [];
    var promptSp = words.map(function(w){ return w.w; }).join(', ') + '. 이 단어들에 공통으로 들어간 한자는 어떤 뜻일까요?';
    SAY = {main: promptSp, sub: h.char + '. ' + h.hun + ' ' + h.eum};
    var chips = words.map(function(dw){ return '<span class="dw-chip big">' + tagIcon(dw.tag) + ' ' + dwHtml(dw) + '</span>'; }).join('');
    var optsHtml = '';
    (step.options || []).forEach(function(label, i){
      var cls = 'choice infer-choice';
      if(solved && i === step.answer) cls += ' ok';
      if(picks.indexOf(i) >= 0) cls += ' warmwrong';
      var dis = (solved || picks.indexOf(i) >= 0) ? ' disabled' : '';
      optsHtml += '<button class="' + cls + '" data-act="infer:choice" data-i="' + i + '"' + dis + '>' + esc(label) + '</button>';
    });
    return boxBase +
      '<div class="infer-common-char"><span class="infer-big-char hanja">' + esc(step.char) + '</span><span class="infer-common-q">이 글자가 ' + words.length + '개 단어에<br>공통으로 들어 있어요!</span></div>' +
      '<div class="dw-chips infer-chips">' + chips + '</div>' +
      '<div class="q-prompt">이 단어들에 공통으로 들어간 <span class="hanja">' + esc(step.char) + '</span>' + topicParticleFor((h.eum || '').split(/[,\s]/)[0] || step.char) + ' 어떤 뜻일까요?</div>' +
      soundRowMini('main') +
      '<div class="choices infer-choices">' + optsHtml + '</div>' +
      inferFbBlock(step, st) +
      (solved && isRequiredSentenceStep(step) ? (st.memoOpen ? '' : '<div class="memo-bonus-preview" id="memoBonusPreview">✏️ 내 예문 한 줄 쓰면 <b>+50 XP</b> 대박 보너스! <span class="mb-spark">✨</span></div>') + memoBlock(step, st, step.words[0]) : '') +
      '</div>';
  }
  var t = step.target;
  if(!t) return boxBase + '<div class="q-prompt">단어 정보를 찾지 못했어요.</div></div>';
  if(step.kind === 'B'){
    var sentenceHtml = solved ? tokHtml(t.ex, 'sub') : blankSentenceHtml(t.ex, t.w);
    SAY = solved ? {main: t.ex, sub: t.ex} : {main: '빈칸에 들어갈 단어를 골라 보세요.', sub: ''};
    var optsB = '';
    (step.options || []).forEach(function(o, i){
      var cls = 'choice infer-choice';
      if(solved && i === step.answer) cls += ' ok';
      if(picks.indexOf(i) >= 0) cls += ' warmwrong';
      var dis = (solved || picks.indexOf(i) >= 0) ? ' disabled' : '';
      optsB += '<button class="' + cls + '" data-act="infer:choice" data-i="' + i + '"' + dis + '>' + esc(o) + '</button>';
    });
    return boxBase +
      '<div class="infer-topline">' + tagChipHtml(t.tag) + '<span class="infer-char-hint">오늘의 글자 <b class="hanja">' + esc(step.char) + '</b> ' + esc(h.hun) + ' ' + esc(h.eum) + '</span></div>' +
      (solved ? '' : '<div class="q-prompt">문장 빈칸에 들어갈 단어를 골라 봐요.</div>') +
      '<div class="example-box infer-sentence ' + (solved ? 'solved' : '') + '" id="speakSub"><div class="ex-tag">' + (solved ? '완성된 문장 · 🔊 듣기로 따라 읽어요' : '문장 빈칸') + '</div><div class="ex-ko">' + sentenceHtml + '</div></div>' +
      (solved ? '' : '<div class="choices infer-choices">' + optsB + '</div>') +
      inferFbBlock(step, st) +
      (solved ? '<div class="infer-answer-word"><span class="dw-ko">' + dwKoHtml(t.w, t.pos) + '</span> <span class="hanja">' + esc(t.h) + '</span></div>' + soundRow(false, '', 'sub') : '') +
      (solved ? (st.memoOpen ? '' : '<div class="memo-bonus-preview" id="memoBonusPreview">✏️ 내 예문 한 줄 쓰면 <b>+50 XP</b> 대박 보너스! <span class="mb-spark">✨</span></div>') + memoBlock(step, st, t) : '') +
      '</div>';
  }
  var wsAll = step.words || [];
  SAY = {main: t.ex, sub: t.ex};
  var otherChips = wsAll.map(function(dw){
    return '<span class="dw-chip' + (dw.w === t.w ? ' on' : '') + '">' + tagIcon(dw.tag) + ' ' + dwHtml(dw) + '</span>';
  }).join('');
  return boxBase +
    '<div class="infer-topline">' + tagChipHtml(t.tag) + '<span class="infer-char-hint">오늘의 글자 <b class="hanja">' + esc(step.char) + '</b> ' + esc(h.hun) + ' ' + esc(h.eum) + '</span></div>' +
    '<div class="infer-feature-word"><span class="dw-ko big">' + dwKoHtml(t.w, t.pos) + '</span><span class="dw-hanja hanja big">' + esc(t.h) + '</span></div>' +
    '<div class="example-box infer-sentence solved" id="speakSub"><div class="ex-tag">예문 · 따라 읽어 보세요</div><div class="ex-ko">' + tokHtml(t.ex, 'sub') + '</div></div>' +
    soundRow(false, '', 'sub') +
    '<div class="dw-chips infer-chips">' + otherChips + '</div>' +
    (st.memoOpen ? '' : '<div class="memo-bonus-preview" id="memoBonusPreview">✏️ 내 예문 한 줄 쓰면 <b>+50 XP</b> 대박 보너스! <span class="mb-spark">✨</span></div>') +
    memoBlock(step, st, t) +
    (st.memoSaved ? '<div class="memo-saved-banner">🎉 단어 노트에 저장했어요! 다음 카드도 가 볼까요?</div>' : '') +
    '</div>';
}
function onInferChoice(i){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(step.type !== 'infer' || st.solved) return;
  var opts = step.options || []; if(i < 0 || i >= opts.length) return;
  if(i === step.answer){
    st.solved = true; st.revealed = false;
    awardCorrect(step, 10);
    sfxRight();
    renderStep(true);
  } else {
    st.picks = st.picks || [];
    if(st.picks.indexOf(i) >= 0) return;
    st.picks.push(i);
    if(st.picks.length >= 2){ st.solved = true; st.revealed = true; }
    onStepMiss(step);
    renderStep(true);
  }
}
function onInferMemo(){
  if(!sess || !sess.cur || sess.cur.step.type !== 'infer') return;
  var st = ensureSt(sess.cur.step);
  st.memoOpen = !st.memoOpen;
  renderStep(true);
  if(st.memoOpen){ curTimer(function(){ var el = $('memoInput'); if(el){ try{ el.focus(); }catch(e){} } }, 60); }
}
function onInferSave(){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(step.type !== 'infer') return;
  var t = step.target || (step.words && step.words[0]); if(!t) return;
  var required = isRequiredSentenceStep(step);
  var txt = String(st.memoText || '').trim();
  if(!txt){
    st.memoMsg = required ? ('✏️ ‘' + t.w + '’' + roParticleFor(t.w) + ' 짧은 한 문장을 써 보세요! (4자 이상)') : '문장을 한 줄 써 보면 저장할 수 있어요! (안 써도 괜찮아요)';
    st.memoMsgCls = 'retry'; renderStep(true); return;
  }
  if(txt.length > 120) txt = txt.slice(0, 120);
  if(required && memoCharCount(txt) < SENTENCE_MIN_CHARS){
    st.memoMsg = '✏️ 4자 이상 써야 저장돼요! 예: ‘지하철 출구로 나갔어요.’처럼 짧게 써도 OK!';
    st.memoMsgCls = 'retry'; renderStep(true); return;
  }
  var prevCount = noteState.length;
  var found = -1;
  for(var i=0;i<noteState.length;i++){ if(noteState[i] && noteState[i].char === step.char && noteState[i].word === t.w){ found = i; break; } }
  var entry = {char: step.char, word: t.w, hanja: t.h, sentence: txt, date: todayStr(), at: new Date().toISOString()};
  if(found >= 0) noteState[found] = entry; else noteState.push(entry);
  saveNote();
  var key = noteBonusKey(step.char, t.w);
  var gotBonus = false;
  if(!progState.noteBonus) progState.noteBonus = {};
  if(!progState.noteBonus[key]){ progState.noteBonus[key] = 1; saveProg(); gotBonus = true; addXP(50, true); }
  var hasWord = txt.indexOf(t.w) >= 0;
  st.memoSaved = true;
  st.memoSavedText = txt;
  st.memoWordPraise = hasWord;
  st.memoMsg = (gotBonus ? '📒 단어 노트에 저장! +50 XP 대박 보너스!' : '📒 단어 노트에 수정 저장했어요! (보너스는 단어마다 1번)') +
    (hasWord ? ' ✨ ‘' + t.w + '’도 넣었네요!' : '');
  st.memoMsgCls = 'ok';
  var count = noteState.length;
  var newBadge = null;
  NOTE_BADGES.forEach(function(b){ if(prevCount < b.n && count >= b.n) newBadge = b; });
  st.memoBadge = newBadge || st.memoBadge || null;
  renderStep(true);
  celebrateSentence(step, t, {gotBonus: gotBonus, unlocked: newBadge, count: count, hasWord: hasWord});
  if(newBadge) toast(newBadge.ico + ' ' + newBadge.n + '문장 뱃지 획득! ' + newBadge.name);
  else if(gotBonus) toast('📒 단어 노트 저장! +50 XP 대박 보너스! ✨' + (hasWord ? ' ‘' + t.w + '’ 포함!' : ''));
}
function celebrateSentence(step, t, info){
  sfxFanfare();
  launchConfetti();
  var mainText = '🎉 나만의 문장 완성! ' + (info.gotBonus ? '+50 XP' : '수정 저장');
  var sub = info.unlocked ? (info.unlocked.ico + ' ' + info.unlocked.n + '문장 뱃지 획득! ' + info.unlocked.name) : ('📒 여준이 단어 노트 ' + info.count + '문장' + (info.hasWord ? ' · ‘' + t.w + '’ 포함! ✨' : ''));
  showCelebrateBanner(mainText, sub);
}

function htmlBlock(step){
  var st = ensureSt(step); var v = blockVocab(step);
  var chars = v.word.split(''); var n = chars.length;
  if(!st.pool){
    st.pool = [];
    for(var i=0;i<n;i++) st.pool.push({ch: chars[i], used:false});
    shuffle(st.pool);
    st.placed = [];
    st.solved = false; st.wrongCount = 0; st.msg = ''; st.msgCls = ''; st.hintIdx = -1; st.rewarded = false;
  }
  SAY = {main: v.reading + '. ' + v.meaning + (v.inner ? '. 속뜻. ' + v.inner : ''), sub: ''};
  var sizeCls = n >= 5 ? ' len5' : '';
  var slots = '';
  for(var s=0;s<n;s++){
    var cls = 'slot-box';
    var txt = '';
    if(st.placed[s] !== undefined){
      txt = st.pool[st.placed[s]].ch;
      cls += st.solved ? ' ok' : ' filled';
      if(!st.solved && st.msgCls === 'retry') cls += ' bad';
    }
    if(!st.solved && st.hintIdx === s) cls += ' hint';
    slots += '<div class="' + cls + '">' + esc(txt) + '</div>';
  }
  var tiles = '';
  for(var t=0;t<st.pool.length;t++){
    var tile = st.pool[t];
    var tc = 'tile-btn';
    if(tile.used) tc += st.solved ? ' done' : ' used';
    if(st.hintIdx >= 0 && st.hintIdx < n && !st.solved && st.hintTile === t) tc += ' hint';
    tiles += '<button class="' + tc + '" data-act="block:tile" data-i="' + t + '"' + (st.solved ? ' disabled' : '') + '>' + esc(tile.ch) + '</button>';
  }
  var result = '';
  if(st.solved){
    if(step.kind === 'idiom'){
      result = '<div class="block-result"><b>성어 완성! 🎉</b>' + esc(v.word) + '(' + esc(v.reading) + ') · 겉뜻: ' + esc(v.meaning) + ' · 속뜻: ' + esc(v.inner || '') + '</div>';
    } else {
      var sref = /확정 아님/.test(v.ssrc || '') ? ' (참고)' : '';
      var sct = v.structure ? ' · 짜임: ' + esc(v.structure) + sref : '';
      var sn = structNote(v.ssrc, v.structure);
      result = '<div class="block-result"><b>단어 완성! 🎉</b>' + esc(v.word) + '(' + esc(v.reading) + ') · ' + esc(v.meaning) + sct + (sn ? '<br>' + esc(sn) : '') + '</div>';
    }
  }
  var msg = st.msg || '';
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    (step.retry ? '<div class="retry-ribbon">🔁 다시 만난 문제! 이번엔 맞혀 볼까요?</div>' : '') +
    '<div class="block-clue" id="speakMain">' +
      '<div class="block-reading">' + esc(v.reading) + '</div>' +
      '<div class="block-meaning">' + (step.kind === 'idiom' ? '겉뜻: ' : '뜻: ') + esc(v.meaning) + '</div>' +
      '<span class="block-kind">' + (step.kind === 'idiom' ? '성어' : '단어') + ' · ' + n + '글자</span>' +
    '</div>' +
    soundRowMini('main') +
    '<div class="block-slots' + sizeCls + '">' + slots + '</div>' +
    '<div class="block-help">' + (st.solved ? '완성했어요!' : '한자 타일을 순서대로 눌러 ‘' + esc(v.reading) + '’를 만들어 보세요.') + '</div>' +
    (msg ? '<div class="block-msg ' + (st.msgCls || '') + '">' + esc(msg) + '</div>' : '<div class="block-msg"></div>') +
    (st.solved ? result : '<div class="tile-pool' + sizeCls + '">' + tiles + '</div>' +
      '<div class="trace-btns"><button class="tbtn hint" data-act="block:hint">💡 힌트 · 다음 글자 보기</button></div>') +
    '</div>';
}

/* ---------- v3.1: 따라 쓰기 5회 필수 (회차별 가이드 페이딩) ---------- */
var TRACE_REPS = 5;
function traceRepMsg(rep){
  if(rep >= TRACE_REPS) return '5/5 완벽해요! 👏';
  return rep + '/5 완료! ' + (TRACE_REPS - rep) + '번 더 써 볼까요? ✨';
}
function traceGuideFor(rep){
  if(rep <= 2) return {outline:true, outlineColor:'#8FA9D9', outlineWidth:3, faint:false, firstHint:true, label:'🖌️ 진한 가이드선을 따라 써요', msg:'진한 글씨를 따라 손가락으로 한 획씩 써 보세요.'};
  if(rep <= 4) return {outline:true, outlineColor:'rgba(143,169,217,0.42)', outlineWidth:2, faint:true, firstHint:false, label:'🖌️ 연한 가이드선을 따라 써요', msg:'가이드선이 연해졌어요! 같은 획 순서로 다시 써 봐요.'};
  return {outline:false, outlineColor:'#CFDAF0', outlineWidth:2, faint:false, firstHint:false, label:'🧠 가이드선 없이! 스스로 떠올려 써요', msg:'이제 가이드선이 없어요. 기억으로 써 보고, 막히면 💡 다음 획 힌트를 눌러요.'};
}
function traceDotsHtml(rep, done){
  var out = '';
  for(var i=0;i<TRACE_REPS;i++){
    var cls = 'rep-dot', ch = '○';
    if(i < rep){ cls += ' done'; ch = '●'; }
    else if(i === rep && !done){ cls += ' cur'; }
    out += '<span class="' + cls + '">' + ch + '</span>';
  }
  return out;
}
/* ---------- v3.2: 따라쓰기 칸 획순 번호 배지 (medians 시작점 → SVG 오버레이) ----------
   HanziWriter 좌표계(x 0~1024, y -124~900, y가 위로 증가)를 writer의 positioner와 똑같은
   변환(translate(xOffset, height-yOffset) scale(scale,-scale))으로 화면 px에 옮겨,
   각 획의 시작점(medians[i][0]) 바로 '뒤'(쓰는 방향의 반대쪽)에 번호 원을 놓는다.
   빽빽한 글자(漢 14획·讀 22획 …)는 워크북 v2.1과 같은 가벼운 충돌 반발(collision repulsion)로
   번호 원끼리 겹치지 않게 퍼뜨린다. 레이어는 pointer-events:none 이라 손가락 입력을 절대 막지 않는다. */
var SNUM_CACHE = {};
var SNUM_NS = 'http://www.w3.org/2000/svg';
function snumScale(size){ return Math.max(0.7, size / 296); }
function snumRadius(n, size){
  var s = snumScale(size), r;
  if(n <= 5) r = 12.4;
  else if(n <= 8) r = 11.4;
  else if(n <= 11) r = 10.2;
  else if(n <= 14) r = 9.4;
  else if(n <= 18) r = 8.5;
  else r = 7.7;
  return r * s;
}
function snumFontSize(n, size){
  var s = snumScale(size);
  if(n <= 5) return 13.2 * s;
  if(n <= 8) return 12.4 * s;
  if(n <= 14) return 11.2 * s;
  if(n <= 18) return 10.2 * s;
  return 9.4 * s;
}
function snumTransform(w, size, padding){
  try{
    if(w && w._positioner && w._positioner.scale){ var p = w._positioner; return {scale:p.scale, xOffset:p.xOffset, yOffset:p.yOffset, width:p.width, height:p.height}; }
  }catch(e){}
  // hanzi-writer Positioner 기본값: bounds x[0,1024] y[-124,900] (1024×1024)
  var sc = (size - 2*padding) / 1024, extra = ((size - 2*padding) - sc*1024) / 2;
  return {scale:sc, xOffset:padding + extra, yOffset:124*sc + padding + extra, width:size, height:size};
}
function snumRelax(anchors, radii, size, s){
  var n = anchors.length, gap = 1.4 * s, margin = 5 * s;
  var bx0 = margin, by0 = margin, bx1 = size - margin, by1 = size - margin;
  var chipX0 = size - 90 * s, chipY1 = 38 * s; // 오른쪽 위 '0 / N획' 칩 자리
  var px = [], py = [], i, j;
  function clamp(k){
    var r = radii[k];
    px[k] = Math.min(Math.max(px[k], bx0 + r), bx1 - r);
    py[k] = Math.min(Math.max(py[k], by0 + r), by1 - r);
    if(px[k] + r > chipX0 && py[k] - r < chipY1){
      var dLeft = (px[k] + r) - chipX0, dDown = chipY1 - (py[k] - r);
      if(dDown <= dLeft) py[k] = chipY1 + r; else px[k] = chipX0 - r;
      px[k] = Math.min(Math.max(px[k], bx0 + r), bx1 - r);
      py[k] = Math.min(Math.max(py[k], by0 + r), by1 - r);
    }
  }
  for(i=0;i<n;i++){ px[i] = anchors[i].x; py[i] = anchors[i].y; clamp(i); }
  for(var it=0; it<700; it++){
    var moved = 0;
    for(i=0;i<n;i++) for(j=i+1;j<n;j++){
      var dx = px[j] - px[i], dy = py[j] - py[i], d2 = dx*dx + dy*dy, md = radii[i] + radii[j] + gap;
      if(d2 < md*md){
        var d = Math.sqrt(d2);
        if(d < 1e-6){ var ang = ((i*47 + j*83) % 360) * Math.PI / 180; dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
        var push = (md - d) * 0.55, ux = dx/d, uy = dy/d;
        px[i] -= ux*push; py[i] -= uy*push; px[j] += ux*push; py[j] += uy*push; moved++;
      }
    }
    for(i=0;i<n;i++){ px[i] += (anchors[i].x - px[i]) * 0.03; py[i] += (anchors[i].y - py[i]) * 0.03; clamp(i); }
    if(moved === 0 && it > 25) break;
  }
  for(var k2=0; k2<120; k2++){
    var mv = 0;
    for(i=0;i<n;i++) for(j=i+1;j<n;j++){
      var ex = px[j] - px[i], ey = py[j] - py[i], e2 = ex*ex + ey*ey, em = radii[i] + radii[j] + gap*0.5;
      if(e2 < em*em){
        var ed = Math.sqrt(e2) || 1e-6, eu = ex/ed, ev = ey/ed, ep = (em - ed) * 0.5;
        px[i] -= eu*ep; py[i] -= ev*ep; px[j] += eu*ep; py[j] += ev*ep; mv++;
      }
    }
    for(i=0;i<n;i++) clamp(i);
    if(mv === 0) break;
  }
  var pts = [];
  for(i=0;i<n;i++) pts.push({x:px[i], y:py[i]});
  return pts;
}
function snumGetLayout(char, size, w, padding){
  padding = (padding == null) ? 10 : padding;
  var data = HZ[char];
  if(!data || !data.medians || !data.medians.length) return null;
  var ms = data.medians, n = ms.length;
  var pos = snumTransform(w, size, padding);
  // v3.3: 글자 칸 크기뿐 아니라 실제 변환(여백·scale)까지 캐시 키에 넣어 만남 카드(padding 12)와 따라쓰기(padding 10)가 섞이지 않게
  var key = char + '@' + Math.round(size) + '@' + Math.round(pos.xOffset * 10) + '@' + Math.round(pos.scale * 1000) + '@' + Math.round(pos.height * 10);
  if(SNUM_CACHE[key]) return SNUM_CACHE[key];
  var s = snumScale(size);
  var base = snumRadius(n, size), layoutR = base + 1.1*s;
  var radii = [], anchors = [], starts = [];
  var cx0 = size/2, cy0 = size/2;
  for(var i=0;i<n;i++){
    var m = ms[i];
    var p0x = pos.xOffset + pos.scale*m[0][0], p0y = pos.height - pos.yOffset - pos.scale*m[0][1];
    var p1 = m.length > 1 ? m[1] : m[0];
    var p1x = pos.xOffset + pos.scale*p1[0], p1y = pos.height - pos.yOffset - pos.scale*p1[1];
    var vx = p0x - p1x, vy = p0y - p1y, L = Math.sqrt(vx*vx + vy*vy);
    if(L < 0.4){ vx = p0x - cx0; vy = p0y - cy0; L = Math.sqrt(vx*vx + vy*vy) || 1; }
    vx /= L; vy /= L;
    var off = layoutR + 1.8*s;
    radii.push(layoutR);
    anchors.push({x: p0x + vx*off, y: p0y + vy*off});
    starts.push({x: p0x, y: p0y});
  }
  var pts = snumRelax(anchors, radii, size, s);
  var L2 = {char:char, n:n, size:size, base:base, layoutR:layoutR, fs:snumFontSize(n, size), s:s, pts:pts, anchors:anchors, starts:starts};
  SNUM_CACHE[key] = L2;
  return L2;
}
function snumIds(which){
  if(which === 'sheet') return {svg:'sheetNums', stage:'sheetStage'};
  if(which === 'meet') return {svg:'meetNums', stage:'meetStage'};
  return {svg:'traceNums', stage:'traceStage'};
}
function snumClearFlash(stage){
  if(stage && stage._snum && stage._snum.flashTimer){ clearTimeout(stage._snum.flashTimer); stage._snum.flashTimer = null; }
}
function snumBuildSvg(svg, L){
  if(!svg) return;
  while(svg.firstChild) svg.removeChild(svg.firstChild);
  if(!L){ svg.removeAttribute('viewBox'); return; }
  svg.setAttribute('viewBox', '0 0 ' + L.size + ' ' + L.size);
  var s = L.s;
  for(var i=0;i<L.n;i++){
    var g = document.createElementNS(SNUM_NS, 'g');
    g.setAttribute('class', 'snum hide');
    g.setAttribute('data-i', i);
    g.setAttribute('transform', 'translate(' + L.pts[i].x.toFixed(2) + ',' + L.pts[i].y.toFixed(2) + ')');
    var halo = document.createElementNS(SNUM_NS, 'circle');
    halo.setAttribute('class', 'sn-halo');
    halo.setAttribute('r', (L.layoutR + 2.4*s).toFixed(2));
    halo.setAttribute('fill', 'none');
    halo.setAttribute('stroke', '#FFB020');
    halo.setAttribute('stroke-width', (2*s).toFixed(2));
    g.appendChild(halo);
    var c = document.createElementNS(SNUM_NS, 'circle');
    c.setAttribute('class', 'sn-c');
    c.setAttribute('r', L.base.toFixed(2));
    g.appendChild(c);
    var t = document.createElementNS(SNUM_NS, 'text');
    t.setAttribute('class', 'sn-t');
    t.setAttribute('font-size', L.fs.toFixed(2));
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dy', '0.36em');
    t.textContent = String(i + 1);
    g.appendChild(t);
    svg.appendChild(g);
  }
}
function snumSet(svg, L, k, mode, flashIdx){
  if(!svg || !L) return;
  var gs = svg.querySelectorAll('g.snum');
  for(var i=0;i<gs.length;i++){
    var g = gs[i], idx = parseInt(g.getAttribute('data-i'), 10);
    var vis = false, cur = false, past = false, done = false;
    if(mode === 'anim'){
      // v3.3: 필순 애니메이션 모드 — 번호는 처음부터 모두 보이고, 그려지는 획=주황, 이미 그린 획=연하게, 끝나면 전체 초록
      vis = true;
      if(k >= L.n){ done = true; }
      else if(flashIdx != null && idx === flashIdx){ cur = true; }
      else if(flashIdx == null){ cur = (idx === k); past = (idx < k); }
    }
    if(flashIdx != null && idx === flashIdx && mode !== 'anim'){ vis = true; cur = true; }
    else if(mode === 'all'){ if(idx >= k){ vis = true; cur = (idx === k); } }
    else if(mode === 'single'){ if(idx === k){ vis = true; cur = true; } }
    g.setAttribute('class', 'snum' + (vis ? ' show' : ' hide') + (cur ? ' cur' : '') + (past ? ' past' : '') + (done ? ' done' : ''));
  }
}
function snumInit(which, char, size, w, rep, padding, modeOverride){
  var ids = snumIds(which), stage = $(ids.stage), svg = $(ids.svg);
  if(!stage || !svg) return;
  snumClearFlash(stage);
  var L = snumGetLayout(char, size, w, padding);
  var mode = modeOverride || (rep <= 2 ? 'all' : (rep <= 4 ? 'single' : 'none'));
  stage._snum = {layout:L, k:0, mode:mode, flashTimer:null};
  snumBuildSvg(svg, L);
  snumSet(svg, L, 0, mode, null);
}
function snumUpdate(which, k){
  var ids = snumIds(which), stage = $(ids.stage), svg = $(ids.svg);
  if(!stage || !svg || !stage._snum) return;
  snumClearFlash(stage);
  stage._snum.k = k;
  snumSet(svg, stage._snum.layout, k, stage._snum.mode, null);
}
function snumFlash(which, idx){
  var ids = snumIds(which), stage = $(ids.stage), svg = $(ids.svg);
  if(!stage || !svg || !stage._snum || !stage._snum.layout) return;
  var sn = stage._snum;
  snumClearFlash(stage);
  snumSet(svg, sn.layout, sn.k, sn.mode, idx);
  sn.flashTimer = setTimeout(function(){
    if(stage._snum !== sn) return;
    sn.flashTimer = null;
    snumSet(svg, sn.layout, sn.k, sn.mode, null);
  }, 2400);
}
function updateRepHead(step){
  var st = ensureSt(step);
  var curRep = st.done ? TRACE_REPS : Math.min(TRACE_REPS, (st.rep || 0) + 1);
  var t = $('repTitle'), d = $('repDots'), g = $('guideLine');
  if(t){
    if(st.done) t.innerHTML = '✍️ <b>' + TRACE_REPS + '</b> / ' + TRACE_REPS + '회 완료!';
    else t.innerHTML = '✍️ <b>' + curRep + '</b> / ' + TRACE_REPS + '회째';
  }
  if(d){ d.innerHTML = traceDotsHtml(st.rep || 0, !!st.done); d.setAttribute('aria-label', TRACE_REPS + '회 중 ' + (st.rep || 0) + '회 완료'); }
  if(g) g.textContent = st.done ? '🎉 5회 모두 썼어요! 필순 완성!' : traceGuideFor(curRep).label;
}

function htmlTrace(step){
  var st = ensureSt(step);
  var h = findHanja(DATA.lessons[step.l], step.char);
  var n = strokeCount(step.char);
  if(st.n === undefined) st.n = n;
  if(typeof st.rep !== 'number') st.rep = st.skipped ? TRACE_REPS : 0;
  if(st.done === undefined) st.done = false;
  if(st.msg === undefined) st.msg = '';
  SAY = {main: joinSpeech([h.hun + ' ' + h.eum, h.note || '']), sub: ''};
  var curRep = st.done ? TRACE_REPS : Math.min(TRACE_REPS, st.rep + 1);
  var countTxt = st.done ? '✓ ' + n + ' / ' + n + '획' : '0 / ' + n + '획';
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    (step.retry ? '<div class="retry-ribbon">🔁 다시 만난 문제! 이번엔 맞혀 볼까요?</div>' : '') +
    '<div class="rep-head" id="repHead">' +
      '<div class="rep-title" id="repTitle">' + (st.done ? '✍️ <b>' + TRACE_REPS + '</b> / ' + TRACE_REPS + '회 완료!' : '✍️ <b>' + curRep + '</b> / ' + TRACE_REPS + '회째') + '</div>' +
      '<div class="rep-dots" id="repDots" aria-label="' + TRACE_REPS + '회 중 ' + (st.rep || 0) + '회 완료">' + traceDotsHtml(st.rep || 0, !!st.done) + '</div>' +
    '</div>' +
    '<div class="guide-line" id="guideLine">' + esc(st.done ? '🎉 5회 모두 썼어요! 필순 완성!' : traceGuideFor(curRep).label) + '</div>' +
    '<div class="sheet-name" style="margin-bottom:2px"' + (h.note ? '' : ' id="speakMain"') + '><span class="hn-hun">' + tokHtml(h.hun, 'main') + '</span><span class="hn-eum">' + tokHtml(h.eum, 'main') + '</span></div>' +
    (h.note ? '<div class="trace-note" style="margin-top:0" id="speakMain">' + tokHtml(h.note, 'main') + '</div>' : '') +
    '<div style="margin-top:6px">' + soundRowMini('main') + '</div>' +
    '<div class="trace-stage' + (st.done ? ' done' : '') + '" id="traceStage"><div class="tian"></div><div class="writer-box" id="traceWriter"></div>' +
      '<svg class="stroke-nums" id="traceNums" aria-hidden="true"></svg>' +
      '<div class="stroke-count" id="traceCount">' + countTxt + '</div><div class="sparkles" id="traceSparkles"></div></div>' +
    '<div class="trace-msg' + (st.msgCls ? ' ' + st.msgCls : '') + '" id="traceMsg">' + esc(st.msg || traceGuideFor(curRep).msg) + '</div>' +
    '<div class="trace-btns">' +
      '<button class="tbtn hint" data-act="trace:hint">💡 다음 획 힌트</button>' +
    '</div>' +
    '<div class="trace-note">틀려도 괜찮아요! 5번 다 써야 다음으로 넘어가요.</div>' +
    '</div>';
}

function htmlMatch(step){
  var st = ensureSt(step);
  if(!st.left){
    var pairs = step.pairs || [];
    st.total = pairs.length;
    st.left = pairs.map(function(p, i){ return {label:p[0], pair:i}; });
    st.right = pairs.map(function(p, i){ return {label:p[1], pair:i}; });
    shuffle(st.left); shuffle(st.right);
    st.matched = {}; st.selL = null; st.selR = null; st.msg = ''; st.msgCls = ''; st.solved = false; st.wrongCount = 0; st.rewarded = false;
  }
  var leftCls = (step.kind === 'hanja_hun' || step.kind === 'hanja_eum') ? ' hanja' : '';
  function tile(side, item, i){
    var cls = 'match-btn' + (side === 'L' ? leftCls : '');
    var matched = !!st.matched[item.pair];
    if(matched) cls += ' done';
    var sel = side === 'L' ? st.selL === i : st.selR === i;
    if(sel) cls += ' sel';
    return '<button class="' + cls + '" data-act="match:tap" data-side="' + side + '" data-i="' + i + '"' + (matched ? ' disabled' : '') + '>' + esc(item.label) + (matched ? ' ✓' : '') + '</button>';
  }
  var msg;
  if(st.solved) msg = '<div class="match-msg">짝을 모두 맞췄어요! 👏</div>';
  else if(st.msgCls === 'retry') msg = '<div class="match-msg retry">' + esc(st.msg || '괜찮아요, 다시 한번!') + '</div>';
  else if(st.msg) msg = '<div class="match-msg">' + esc(st.msg) + '</div>';
  else msg = '<div class="match-msg" style="color:var(--ink-soft)">왼쪽 하나, 오른쪽 하나 — 짝이 맞는 것끼리 눌러요.</div>';
  var pairsSpeech = (step.pairs || []).map(function(p){ return p[0] + ' ' + p[1]; }).join('. ');
  if(st.solved) SAY = {main: pairsSpeech, sub: ''};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    (step.retry ? '<div class="retry-ribbon">🔁 다시 한번 해 볼까요?</div>' : '') +
    '<div class="q-prompt" style="font-size:18px">짝이 맞는 것끼리 눌러서 이어 보세요.</div>' +
    '<div class="match-grid">' +
      '<div class="match-col">' + st.left.map(function(it, i){ return tile('L', it, i); }).join('') + '</div>' +
      '<div class="match-col">' + st.right.map(function(it, i){ return tile('R', it, i); }).join('') + '</div>' +
    '</div>' + msg +
    (st.solved ? soundRowMini('main') : '') +
    '</div>';
}

function htmlIdiomMean(step){
  var l = DATA.lessons[step.l]; var v = findVocab(l, step.w);
  SAY = {main: joinSpeech([v.reading, '겉뜻. ' + v.meaning, v.inner ? '속뜻. ' + v.inner : '']), sub: ''};
  var hs = v.word.split('').filter(function(c){ return !!HZ[c]; });
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<div class="word-big hanja" id="speakMain" style="font-size:46px;font-weight:700;line-height:1.2;text-align:center">' + esc(v.word) + '</div>' +
    '<div class="pron" style="font-size:22px;color:var(--primary);font-weight:800;margin:4px 0 8px;text-align:center">' + tokHtml(v.reading, 'main') + '</div>' +
    '<div class="idiom-box">' +
      '<div class="idiom-row"><span class="ibadge">겉뜻</span><div>' + tokHtml(v.meaning, 'main') + '</div></div>' +
      '<div class="idiom-row inner"><span class="ibadge">속뜻</span><div class="inner-b">' + tokHtml(v.inner || '', 'main') + '</div></div>' +
    '</div>' +
    (v.printed ? '<div class="note-box"><b>교과서 표기 안내</b>교과서에는 ‘' + esc(v.printed) + '’이라는 글자로 인쇄되어 있지만, 한자 카드의 음·뜻은 ‘낮 주’이고 정답 풀이는 ‘' + esc(v.reading) + '’이에요. 표준형은 ' + esc(v.word) + '이에요.</div>' : '') +
    '<div class="wi-chars-label">글자 하나씩 풀어 보면</div>' +
    '<div class="wi-chars">' + v.word.split('').map(function(c){ var b = charBase(c); return '<button class="wi-char" data-act="s:strokechar" data-char="' + esc(c) + '" data-mode="anim" aria-label="' + esc(c + ' 필순 보기') + '"><b class="hanja">' + esc(c) + '</b>' + (b ? '<span class="wi-hun">' + esc(b.hun) + '</span><span class="wi-eum">' + esc(b.eum) + '</span>' : '') + '</button>'; }).join('') + '</div>' +
    '<div class="mini-label">글자를 누르면 필순이 열려요</div>' +
    soundRow(false) +
    '</div>';
}
function htmlWordIntro(step){
  var l = DATA.lessons[step.l]; var v = findVocab(l, step.w);
  var isIdiom = step.kind === 'idiom';
  var chars = v.word.split('');
  var charSpeech = chars.map(function(c){ var b = charBase(c); return b ? (b.hun + ' ' + b.eum) : ''; }).filter(function(x){ return !!x; });
  var speechParts = [v.reading, (isIdiom ? '겉뜻. ' : '뜻. ') + v.meaning];
  if(isIdiom && v.inner) speechParts.push('속뜻. ' + v.inner);
  SAY = {main: joinSpeech(speechParts.concat(charSpeech)), sub: ''};
  var tiles = chars.map(function(c){
    var b = charBase(c);
    return '<div class="wi-char"><b class="hanja">' + esc(c) + '</b>' + (b ? '<span class="wi-hun">' + tokHtml(b.hun, 'main') + '</span><span class="wi-eum">' + tokHtml(b.eum, 'main') + '</span>' : '') + '</div>';
  }).join('');
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<div class="word-big hanja wi-word">' + esc(v.word) + '</div>' +
    '<div class="pron wi-reading">' + tokHtml(v.reading, 'main') + '</div>' +
    '<div class="wi-meaning"><b>' + (isIdiom ? '겉뜻' : '뜻') + '</b> ' + tokHtml(v.meaning, 'main') + '</div>' +
    (isIdiom && v.inner ? '<div class="wi-meaning inner"><b>속뜻</b> ' + tokHtml(v.inner, 'main') + '</div>' : '') +
    (v.structure ? '<div class="wi-struct">짜임: ' + esc(v.structure) + '</div>' : '') +
    '<div class="wi-chars-label">글자 하나씩 풀어 보면</div>' +
    '<div class="wi-chars">' + tiles + '</div>' +
    '<div class="wi-hint">이제 이 글자들로 ‘' + esc(v.reading) + '’를 조립해 볼까요?</div>' +
    soundRow(false) +
    '</div>';
}
function htmlPrimer(step){
  var pd = PRIMER_DATA[step.kind] || PRIMER_DATA.principles;
  SAY = {main: joinSpeech([pd.title].concat(pd.rows.map(function(r){ return r[0] + '. ' + r[1]; }))), sub: ''};
  var rows = pd.rows.map(function(r){
    return '<div class="primer-row"><b class="primer-term word-tok" data-say="main">' + esc(r[0]) + '</b><div class="primer-def">' + tokHtml(r[1], 'main') + '</div></div>';
  }).join('');
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<h2 class="card-title">' + tokHtml(pd.title, 'main') + '</h2>' +
    '<div class="primer-list">' + rows + '</div>' +
    '<div class="note-box">퀴즈 보기로 나오는 말이에요. 지금은 눈으로 쓱 보고 넘어가도 좋아요.</div>' +
    soundRow(false) +
    '</div>';
}
function htmlIdiomStory(step){
  var l = DATA.lessons[step.l]; var v = findVocab(l, step.w);
  var st = ensureSt(step);
  SAY = {main: v.origin, sub: v.example};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<h2 class="card-title">' + esc(v.word) + ' 이야기</h2>' +
    '<div class="story-box" id="speakMain">' + tokHtml(v.origin, 'main') + '</div>' +
    '<div class="example-box"><div class="ex-tag">예문</div><div class="ex-ko" id="speakSub">' + tokHtml(v.example, 'sub') + '</div><div class="src">앱에서 새로 쓴 예시 문장이에요 (교과서 예문 아님)</div></div>' +
    soundRow(true, '예문 듣기') +
    readCheer(step, st) +
    '</div>';
}
function htmlReview(step){
  var u = DATA.units[step.u]; var r = u.review.summary[step.i];
  var st = ensureSt(step);
  SAY = {main: r, sub: ''};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<h2 class="card-title">' + esc(u.review.title) + '</h2>' +
    '<div class="story-box" id="speakMain">' + tokHtml(r, 'main') + '</div>' +
    soundRow(false) +
    readCheer(step, st) +
    '</div>';
}
function htmlCheck(step){
  var st = ensureSt(step);
  var ck = step.type === 'check' ? DATA.units[step.u].review.checks[step.i] : DATA.lessons[step.l].checks[step.i];
  SAY = {main: ck.answer, sub: ''};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<div class="q-prompt left">정답을 머릿속으로 말해 본 다음, 눌러서 확인해요.</div>' +
    (!st.revealed
      ? '<button class="btn ghost big" id="btnReveal" data-act="reveal" style="margin-top:12px">정답 보기 👀</button>'
      : '<div class="answer-box" id="answerBox" style="margin-top:12px;background:#F3F6FF;border-radius:18px;padding:14px;text-align:left;font-size:18px;line-height:1.55"><div class="q-label" style="margin-bottom:4px">정답</div><div id="speakMain">' + tokHtml(ck.answer, 'main') + '</div>' + soundRowMini('main') + '</div>') +
    '</div>';
}
function htmlPlay(step){
  var u = DATA.units[step.u]; var p = u.play;
  var st = ensureSt(step);
  SAY = {main: joinSpeech([p.title, p.summary]), sub: ''};
  return '<div class="panel game-panel">' +
    '<div class="q-label">' + esc(cardLabel(step)) + '</div>' +
    '<h2 class="card-title">' + tokHtml(p.title, 'main') + '</h2>' +
    '<p class="concept-explain" id="speakMain">' + tokHtml(p.summary, 'main') + '</p>' +
    '<div class="play-list"><b>해 볼 것</b><ol style="margin:4px 0 0;padding-left:18px">' + p.how_to.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ol></div>' +
    (p.evaluation && p.evaluation.length ? '<div class="note-box"><b>이렇게 하면 좋아요</b><ul style="margin:4px 0 0;padding-left:18px">' + p.evaluation.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '') +
    soundRow(false) +
    readCheer(step, st) +
    '</div>';
}

/* ---------- render step ---------- */
function renderStep(keepScroll){
  if(!sess) return;
  if(sess.idx >= sess.queue.length){ finishSession(); return; }
  stopSpeaking();
  clearCurTimers();
  destroyCurWriter();
  if(sess.cur && sess.cur.mini){ try{ sess.cur.mini.cancelQuiz(); }catch(e){} }
  var step = sess.queue[sess.idx];
  ensureSt(step);
  sess.cur = {step:step, timers:[], writer:null, mini:null};
  SAY = null;
  var y = window.scrollY;
  var body = htmlStep(step);
  $('viewSession').innerHTML = gameHeader() + '<div class="sess-pad">' + body + '</div>';
  afterRenderStep(step);
  updateBar();
  window.scrollTo(0, keepScroll ? y : 0);
}
function afterRenderStep(step){
  if(step.type === 'meet') initMeetAnim(step);
  else if(step.type === 'trace') initSessionTrace(step);
}
/* ---------- v3.1: 만남 카드 — 큰 칸에서 필순 자동 1회 재생 + 완료해야 다음 활성 ---------- */
function objParticleFor(s){
  s = String(s || '');
  if(!s) return '를';
  var code = s.charCodeAt(s.length - 1);
  if(code < 0xAC00 || code > 0xD7A3) return '를';
  return (((code - 0xAC00) % 28) > 0 ? '을' : '를');
}
function initMeetAnim(step){
  var st = ensureSt(step);
  var el = $('meetWriter'); if(!el) return;
  var char = step.char; var n = strokeCount(char);
  var countEl = $('meetCount'), hintEl = $('meetHint'), replayEl = $('meetReplay'), stage = $('meetStage'), sp = $('meetSparkles');
  var h = findHanja(DATA.lessons[step.l], char);
  var wasWatched = meetWatched(step, st);
  var curRef = sess.cur;
  var token = {};
  curRef.meetToken = token;

  function fallbackText(){
    var hh = el.clientHeight || 252;
    el.innerHTML = '<div class="hanja" style="font-size:' + Math.round(hh * 0.5) + 'px;line-height:' + hh + 'px;text-align:center;width:100%;color:#1B2A4A">' + esc(char) + '</div>';
  }
  function unlock(){
    markMeetWatched(step);
    if(replayEl) replayEl.disabled = false;
    refreshReadGateUI(step);
    updateBar();
  }
  if(!HZ[char] || !HAS_HZ || !n){
    fallbackText();
    if(countEl) countEl.textContent = '필순 자료 없음';
    markMeetWatched(step);
    refreshReadGateUI(step);
    if(hintEl && !hintEl.textContent) hintEl.textContent = '이 글자는 필순 애니메이션 없이 뜻으로 배워요';
    updateBar();
    return;
  }
  var size = el.clientWidth || 300;
  var speed = n >= 14 ? 2.3 : (n >= 10 ? 1.75 : 1.35);
  var gap = n >= 14 ? 120 : 190;
  var w;
  try{
    w = HanziWriter.create(el, char, {charDataLoader:hzLoader, width:size, height:size, padding:12, showOutline:true, showCharacter:false, outlineColor:'#CFDAF0', strokeColor:'#1F3A68', strokeFadeDuration:180, strokeAnimationSpeed:speed});
  }catch(e){
    fallbackText();
    markMeetWatched(step);
    if(hintEl) hintEl.textContent = '필순 애니메이션을 틀 수 없어요';
    updateBar();
    return;
  }
  curRef.meetWriter = w;
  // v3.3: 만남 카드 큰 필순 애니메이션에도 획순 번호 배지 (그리는 획 주황 → 이미 그린 획 연하게 → 끝나면 전체 초록)
  snumInit('meet', char, size, w, 1, 12, 'anim');
  var i = 0;
  if(replayEl) replayEl.disabled = true;
  if(stage) stage.classList.remove('done');
  if(sp) sp.innerHTML = '';
  if(countEl) countEl.textContent = '0 / ' + n + '획';
  if(hintEl) hintEl.textContent = wasWatched ? '필순을 다시 보고 있어요' : '필순을 끝까지 보면 넘어갈 수 있어요';

  function alive(){ return !!(sess && sess.cur === curRef && curRef.meetToken === token); }
  function completeAnim(){
    if(!alive()) return;
    if(stage) stage.classList.add('done');
    if(countEl) countEl.textContent = '✓ ' + n + ' / ' + n + '획';
    snumUpdate('meet', n);
    showSparkles('meetSparkles');
    sfxDone();
    unlock();
  }
  function nextStroke(){
    if(!alive()) return;
    if(i >= n){ completeAnim(); return; }
    if(countEl) countEl.textContent = (i + 1) + ' / ' + n + '획';
    snumUpdate('meet', i);
    try{
      w.animateStroke(i, {onComplete: function(){ if(!alive()) return; i++; snumUpdate('meet', i); curTimer(nextStroke, gap); }});
    }catch(e){ i++; curTimer(nextStroke, 30); }
  }
  curTimer(nextStroke, 60);
  // 안전장치: 애니메이션이 어떤 이유로 멈춰도 갇히지 않게 충분한 시간 뒤 잠금 해제
  curTimer(function(){
    if(!alive() || st.meetDone) return;
    if(stage) stage.classList.add('done');
    if(countEl) countEl.textContent = '✓ ' + n + ' / ' + n + '획';
    snumUpdate('meet', n);
    unlock();
  }, n * 2200 + 5000);
}
function onMeetReplay(){
  if(!sess || !sess.cur || sess.cur.step.type !== 'meet') return;
  renderStep(true);
}
/* ---------- v3.1: 따라 쓰기 — 5회 필수 (회차별 가이드 페이딩) ---------- */
function initSessionTrace(step){
  var st = ensureSt(step);
  if(st.done) return;
  var el = $('traceWriter'); if(!el) return;
  if(!HZ[step.char] || !HAS_HZ){
    st.done = true; st.skipped = true; st.rep = TRACE_REPS; st.n = strokeCount(step.char);
    setTraceMsg('이 글자는 필순 데이터가 없어 따라 쓰기를 건너뛸게요.', '');
    updateRepHead(step);
    updateBar();
    return;
  }
  startTraceRep(step);
}
function startTraceRep(step){
  var st = ensureSt(step);
  var el = $('traceWriter'); if(!el) return;
  var char = step.char; var n = strokeCount(char); st.n = n;
  var rep = Math.min(TRACE_REPS, (st.rep || 0) + 1);
  var guide = traceGuideFor(rep);
  var size = el.clientWidth || 300;
  var stage = $('traceStage'), sp = $('traceSparkles'), cEl = $('traceCount');
  el.innerHTML = '';
  st.strokes = 0; st.writerRep = rep;
  if(stage){ stage.classList.remove('done'); stage.classList.remove('step-done'); stage.classList.toggle('faint', guide.faint); stage.classList.toggle('noguide', !guide.outline); }
  if(sp) sp.innerHTML = '';
  if(cEl) cEl.textContent = '0 / ' + n + '획';
  updateRepHead(step);
  setTraceMsg(guide.msg, '');
  updateBar();
  var w;
  try{
    w = HanziWriter.create(el, char, {charDataLoader:hzLoader, width:size, height:size, padding:10, showOutline:guide.outline, showCharacter:false, outlineColor:guide.outlineColor, strokeColor:'#2E5FD0', drawingColor:'#3D6FE0', highlightColor:'#FFB020', highlightCompleteColor:'#19A974', drawingWidth:9, strokeWidth:2, outlineWidth:guide.outlineWidth, leniency:1.6, averageDistanceThreshold:430, showHintAfterMisses:1, markStrokeCorrectAfterMisses:6, strokeFadeDuration:150});
  }catch(e){
    st.done = true; st.skipped = true; st.rep = TRACE_REPS;
    setTraceMsg('필순 연습을 시작하지 못했어요.', '');
    updateRepHead(step); updateBar(); return;
  }
  sess.cur.writer = w;
  snumInit('trace', char, size, w, rep, 10);
  w.quiz({
    onCorrectStroke: function(d){
      if(!sess || !sess.cur || sess.cur.writer !== w) return;
      var cnt = d.strokeNum + 1; st.strokes = cnt;
      var ce = $('traceCount'); if(ce) ce.textContent = cnt + ' / ' + n + '획';
      snumUpdate('trace', cnt);
      setTraceMsg(cnt >= n ? '다 썼어요!' : (d.mistakesOnStroke === 0 ? '좋아요! 그 획이에요. 이어서 써 봐요.' : '맞았어요! 이어서 다음 획!'), 'ok');
      if(d.mistakesOnStroke === 0) sfxTick();
    },
    onMistake: function(d){
      if(!sess || !sess.cur || sess.cur.writer !== w) return;
      setTraceMsg(traceHintText(step.char, d), 'retry');
    },
    onComplete: function(){
      if(!sess || !sess.cur || sess.cur.writer !== w) return;
      completeTraceRep(step);
    }
  });
  // 1~2회차: 첫 획 힌트 강조
  if(guide.firstHint){
    curTimer(function(){
      if(!sess || !sess.cur || sess.cur.writer !== w) return;
      if(st.strokes > 0 || st.done) return;
      var idx = currentStrokeIndex(w);
      try{ w.highlightStroke(idx); }catch(e){}
      setTraceMsg('첫 획은 여기! 반짝이는 노란 획을 따라 그려 봐요.', '');
    }, 450);
  }
}
function completeTraceRep(step){
  var st = ensureSt(step);
  if(st.done) return;
  st.rep = Math.min(TRACE_REPS, (st.rep || 0) + 1);
  var rep = st.rep;
  st.strokes = st.n;
  var ce = $('traceCount'); if(ce) ce.textContent = '✓ ' + st.n + ' / ' + st.n + '획';
  updateRepHead(step);
  if(rep > (st.xpReps || 0)){ st.xpReps = rep; addXP(3, true); }
  if(rep >= TRACE_REPS){ finishTraceStep(step); return; }
  showSparkles('traceSparkles');
  sfxRight();
  setTraceMsg(traceRepMsg(rep), 'ok');
  var stage = $('traceStage'); if(stage) stage.classList.add('step-done');
  updateBar();
  curTimer(function(){
    if(!sess || !sess.cur || sess.cur.step !== step || st.done) return;
    var s2 = $('traceStage'); if(s2) s2.classList.remove('step-done');
    startTraceRep(step);
  }, 950);
}
function setTraceMsg(text, cls){
  if(sess && sess.cur && sess.cur.step && sess.cur.step.st){ sess.cur.step.st.msg = text; sess.cur.step.st.msgCls = cls || ''; }
  var el = $('traceMsg'); if(el){ el.textContent = text; el.className = 'trace-msg' + (cls ? ' ' + cls : ''); }
}
function finishTraceStep(step){
  var st = ensureSt(step); if(st.done) return;
  st.done = true; st.skipped = false; st.rep = TRACE_REPS; st.strokes = st.n;
  var stage = $('traceStage'); if(stage){ stage.classList.add('done'); stage.classList.remove('faint'); stage.classList.remove('noguide'); stage.classList.remove('step-done'); }
  var ce = $('traceCount'); if(ce) ce.textContent = '✓ ' + st.n + ' / ' + st.n + '획';
  setTraceMsg(traceRepMsg(TRACE_REPS), 'ok');
  updateRepHead(step);
  showSparkles('traceSparkles');
  sfxDone();
  var h = findHanja(DATA.lessons[step.l], step.char);
  curTimer(function(){ speak(h.hun + ' ' + h.eum, RATE_MAIN, null); }, 260);
  updateBar();
}

/* ---------- 읽기(듣기) 게이트 — 문장을 읽어서 익히는 카드 ---------- */
// 개념·성어 이야기·단원 정리·놀자: 듣기(0.82x / 천천히 0.62x)를 끝까지 들어야 '알겠어요 ▶' 활성화
// v3.3: 만남 카드(meet)도 듣기(0.82x/0.62x) 완료 + 필순 자동 1회 완료 둘 다 필요
function isReadGateStep(step){
  if(!step) return false;
  return step.type === 'concept' || step.type === 'idiomStory' || step.type === 'review' || step.type === 'play' || step.type === 'meet';
}
function readCheerShown(step, st){
  if(step && step.type === 'meet') return meetReady(step, st);
  return !!(st && st.listened);
}
function readCheerText(step){
  return (step && step.type === 'meet') ? '필순도 보고 듣기도 끝! 잘했어요 👏' : '잘 듣고 따라 읽었어요! 👏';
}
function readCheer(step, st){
  return '<div class="read-cheer' + (readCheerShown(step, st) ? '' : ' hidden') + '" id="readCheer">' + readCheerText(step) + '</div>';
}
function refreshReadGateUI(step){
  if(!step) return;
  var st = ensureSt(step);
  var rc = $('readCheer');
  if(rc){ rc.classList.toggle('hidden', !readCheerShown(step, st)); rc.textContent = readCheerText(step); }
  if(step.type === 'meet'){
    var hint = $('meetHint'), h = findHanja(DATA.lessons[step.l], step.char);
    if(hint){
      var a = meetWatched(step, st), l = meetListenDone(step, st);
      if(a && l) hint.textContent = '필순 완성! 이제 ‘' + h.hun + ' ' + h.eum + '’' + objParticleFor(h.hun + ' ' + h.eum) + ' 기억해요';
      else if(a && !l) hint.textContent = '필순 완성! 이제 🔊 듣기를 끝까지 들어 봐요';
      else if(!a && l) hint.textContent = '듣기 완성! 이제 👀 필순을 끝까지 봐요';
    }
  }
}
function markListened(step){
  if(!step) return;
  var st = ensureSt(step);
  st.listened = true;
  // v3.3: 만남 카드 듣기 완료도 기기에 저장 — 한 번 완료한 글자는 재방문해도 유지
  if(step.type === 'meet' && step.char){
    if(!progState.metListened) progState.metListened = {};
    if(!progState.metListened[step.char]){ progState.metListened[step.char] = 1; saveProg(); }
  }
  if(curView === 'session' && sess && sess.cur && sess.cur.step === step){
    refreshReadGateUI(step);
    updateBar();
  }
}

/* ---------- bottom bar ---------- */
function canAdvance(step){
  var st = ensureSt(step);
  switch(step.type){
    case 'concept': case 'idiomStory': case 'review': case 'play': return !!st.listened;
    case 'meet': return meetReady(step, st);
    case 'idiomMean': case 'wordIntro': case 'primer': return true;
    case 'check': case 'lcheck': return !!st.revealed;
    case 'hanjaQuiz': case 'textbookQuiz': return !!st.solved;
    case 'block': return !!st.solved;
    case 'trace': return !!st.done;
    case 'infer':
      if((step.kind === 'A' || step.kind === 'B') && !st.solved) return false;
      if(isRequiredSentenceStep(step)) return sentenceGateReady(st);
      return true;
    case 'match': return !!st.solved;
  }
  return true;
}
function updateBar(){
  var bar = $('gbar'); if(!bar) return;
  if(curView !== 'session' || !sess || sess.finished || !sess.cur){ bar.innerHTML = ''; bar.classList.remove('has-cheer'); document.body.classList.remove('in-session'); return; }
  document.body.classList.add('in-session');
  var step = sess.cur.step; var st = ensureSt(step);
  var can = canAdvance(step);
  var last = (sess.idx === sess.queue.length - 1);
  var label = '다음 ▶';
  var gate = isReadGateStep(step);
  switch(step.type){
    case 'concept': case 'idiomStory': case 'review': case 'play': label = can ? '알겠어요 ▶' : '🔊 먼저 듣기를 눌러 끝까지 읽어 보세요'; break;
    case 'meet': {
      // v3.3: ① 필순 자동 1회 완료 AND ② 듣기(0.82x/0.62x) 완료 — 남은 조건에 맞춰 안내
      var ma = meetWatched(step, st), ml = meetListenDone(step, st);
      if(ma && ml) label = '알겠어요 ▶';
      else if(!ma && !ml) label = '👀 필순 보고 🔊 듣기도 들어요';
      else if(!ma) label = '👀 필순을 끝까지 보면 열려요';
      else label = '🔊 듣기 버튼을 끝까지 들어 보세요';
      break;
    }
    case 'idiomMean': case 'wordIntro': case 'primer': label = '알겠어요 ▶'; break;
    case 'check': case 'lcheck': label = can ? '다음 ▶' : '정답을 본 다음에 다음으로'; break;
    case 'hanjaQuiz': case 'textbookQuiz': label = can ? (last ? '학습 마치기 🎉' : '다음 ▶') : '보기를 골라 봐요'; break;
    case 'block': label = can ? (last ? '학습 마치기 🎉' : '다음 ▶') : '타일을 순서대로 눌러 봐요'; break;
    case 'trace': label = can ? (last ? '학습 마치기 🎉' : '다음 ▶') : ('✍️ ' + (st.rep || 0) + '/5 완료 · ' + (TRACE_REPS - (st.rep || 0)) + '번 더 써요'); break;
    case 'infer':
      if((step.kind === 'A' || step.kind === 'B') && !st.solved) label = '보기를 골라 봐요';
      else if(isRequiredSentenceStep(step) && !sentenceGateReady(st)) label = sentenceGateLabel(step);
      else label = can ? (last ? '학습 마치기 🎉' : '다음 ▶') : '보기를 골라 봐요';
      break;
    case 'match': label = can ? (last ? '학습 마치기 🎉' : '다음 ▶') : '짝을 모두 찾아 봐요'; break;
  }
  // v3.1: 듣기 게이트 + 만남 카드 필순 게이트 + 따라 쓰기 5회 게이트는 열리면 초록 버튼
  var openable = gate || step.type === 'meet' || step.type === 'trace' || (step.type === 'infer' && (step.kind !== 'C' || isRequiredSentenceStep(step)));
  var cls = 'gbtn primary' + (openable && can ? ' open' : '');
  if(step.type === 'meet' && can){
    bar.classList.add('has-cheer');
    bar.innerHTML = '<div class="gbar-meet-cheer" id="gbarMeetCheer">👀 필순 ✓ · 🔊 듣기 ✓ — 이제 기억했어요! 👏</div>' +
      '<button class="' + cls + '" data-act="s:next">' + label + '</button>';
  } else {
    bar.classList.remove('has-cheer');
    bar.innerHTML = '<button class="' + cls + '" data-act="s:next"' + (can ? '' : ' disabled') + '>' + label + '</button>';
  }
}

/* ---------- handlers ---------- */
function onChoice(i){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(st.solved) return;
  var info = getQuizInfo(step);
  if(i === info.answer){
    st.solved = true; st.revealed = false;
    awardCorrect(step, 10);
    sfxRight();
    renderStep(true);
  } else {
    st.picks = st.picks || [];
    if(st.picks.indexOf(i) >= 0) return;
    st.picks.push(i);
    if(st.picks.length >= 2){ st.solved = true; st.revealed = true; }
    onStepMiss(step);
    renderStep(true);
  }
}
function onBlockTile(i){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(step.type !== 'block' || st.solved) return;
  var v = blockVocab(step); var chars = v.word.split(''); var n = chars.length;
  if(!st.pool || !st.pool[i] || st.pool[i].used) return;
  if(st.placed.length >= n) return;
  st.pool[i].used = true;
  st.placed.push(i);
  st.hintIdx = -1; st.hintTile = -1;
  if(st.placed.length === n){
    var built = st.placed.map(function(k){ return st.pool[k].ch; }).join('');
    if(built === v.word){
      st.solved = true; st.msg = '완성했어요! 👏'; st.msgCls = 'ok';
      awardCorrect(step, 10);
      sfxRight();
      renderStep(true);
      return;
    } else {
      st.msg = '괜찮아요, 다시 한번! 순서를 다시 볼까요?'; st.msgCls = 'retry';
      onStepMiss(step);
      renderStep(true);
      curTimer(function(){
        if(!sess || !sess.cur || sess.cur.step !== step) return;
        if(st.solved) return;
        st.placed.forEach(function(k){ st.pool[k].used = false; });
        st.placed = [];
        st.msg = ''; st.msgCls = '';
        renderStep(true);
      }, 750);
      return;
    }
  }
  renderStep(true);
}
function onBlockHint(){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(step.type !== 'block' || st.solved) return;
  var v = blockVocab(step); var chars = v.word.split(''); var n = chars.length;
  var pos = st.placed.length; if(pos >= n) return;
  var need = chars[pos]; var tileIdx = -1;
  for(var t=0;t<st.pool.length;t++){ if(!st.pool[t].used && st.pool[t].ch === need){ tileIdx = t; break; } }
  if(tileIdx < 0) return;
  st.hintIdx = pos; st.hintTile = tileIdx;
  st.msg = '이번 칸에는 ‘' + need + '’ 글자예요!'; st.msgCls = '';
  renderStep(true);
}
function onMatchTap(side, i){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  if(step.type !== 'match' || st.solved) return;
  var item = side === 'L' ? st.left[i] : st.right[i];
  if(!item || st.matched[item.pair]) return;
  if(side === 'L') st.selL = (st.selL === i ? null : i); else st.selR = (st.selR === i ? null : i);
  if(st.selL !== null && st.selR !== null){
    var a = st.left[st.selL], b = st.right[st.selR];
    if(a.pair === b.pair){
      st.matched[a.pair] = true; st.msg = '짝을 찾았어요! 👏'; st.msgCls = 'ok';
      sfxTick();
    } else {
      st.msg = '괜찮아요, 다시 한번!'; st.msgCls = 'retry';
      st.wrongCount = (st.wrongCount || 0) + 1;
      if(st.wrongCount === 1) resetCombo();
      var pair = step.pairs[a.pair] || step.pairs[b.pair];
      var hc = pair[0].split('').filter(function(c){ return !!CHAR_INDEX[c]; });
      if(step.kind === 'hanja_hun' || step.kind === 'hanja_eum') addSrsChar(pair[0]);
      if(sess.mode === 'review' && sess.reviewPerfect){ hc.forEach(function(c){ if(sess.reviewPerfect.hasOwnProperty(c)) sess.reviewPerfect[c] = false; }); }
    }
    st.selL = null; st.selR = null;
    if(Object.keys(st.matched).length === st.total){
      st.solved = true; st.msg = '짝을 모두 맞췄어요! 👏'; st.msgCls = 'ok';
      awardCorrect(step, 15);
      sfxRight();
    }
  } else { st.msg = ''; st.msgCls = ''; }
  renderStep(true);
}
function onReveal(){
  if(!sess || !sess.cur) return;
  var step = sess.cur.step; var st = ensureSt(step);
  st.revealed = true;
  renderStep(true);
}
function onTraceHint(){
  if(!sess || !sess.cur || !sess.cur.writer) return;
  var w = sess.cur.writer; var idx = currentStrokeIndex(w);
  try{ w.highlightStroke(idx); }catch(e){}
  snumFlash('trace', idx);
  setTraceMsg('반짝! 노란색 획을 따라 그려 봐요.', '');
}
function onTraceSkip(){
  // v3.1: 세션 따라 쓰기는 건너뛰기 없음 — 5회를 다 써야 다음으로 넘어간다
  if(!sess || !sess.cur || sess.cur.step.type !== 'trace') return;
  toast('건너뛸 수 없어요! 5번 다 써 볼까요? ✏️');
}
function onSessionNext(){
  if(!sess || sess.finished || !sess.cur) return;
  var step = sess.cur.step;
  if(!canAdvance(step)) return;
  sess.doneCount++;
  sess.idx++;
  if(sess.idx >= sess.queue.length){ finishSession(); return; }
  renderStep(false);
}
function sessionExit(){
  if(!sess){ goHome(); return; }
  if(!sess.finished && sess.idx > 0){
    var msg = sess.mode === 'review'
      ? '복습을 그만 볼까요? 지금까지 맞힌 것은 이번엔 저장되지 않아요.'
      : (sess.mode === 'eyes' ? '눈 복습을 그만 볼까요? 도장은 그대로 남아 있어요.' : 'Day ' + sess.day + ' 학습을 그만 볼까요? 도장은 아직 찍히지 않아요.');
    var ok = true;
    try{ ok = window.confirm(msg); }catch(e){ ok = true; }
    if(!ok) return;
  }
  var back = navStack.length ? navStack[navStack.length - 1] : 'home';
  stopSession();
  if(back === 'map'){ goBack(); } else if(back === 'dict'){ goBack(); } else { goHome(); }
}

/* ---------- FINISH ---------- */
function finishSession(){
  if(!sess) return;
  var s = sess;
  clearCurTimers(); destroyCurWriter();
  s.finished = true;
  document.body.classList.remove('in-session');
  if($('gbar')) $('gbar').innerHTML = '';
  if(s.mode === 'day'){
    s.res = autoStamp(s.day);
    var tq = DATA.subway.transfer[(s.day * 7) % DATA.subway.transfer.length];
    restQ = {q:tq, picks:[], solved:false};
  } else if(s.mode === 'review'){
    var grad = 0, left = 0;
    Object.keys(s.reviewPerfect || {}).forEach(function(c){
      if(s.reviewPerfect[c]){
        if(srsState.chars[c]){ delete srsState.chars[c]; grad++; }
      } else if(srsState.chars[c]){
        var it = srsState.chars[c]; it.lastReview = todayStr(); it.reviews = (it.reviews || 0) + 1; left++;
      }
    });
    saveSrs();
    s.reviewResult = {grad:grad, left:left};
  }
  // v3.3: 눈으로 전체 복습(eyes)은 쓰기 없이 가벼운 훑기 — 도장·복습함 졸업 없음
  setView('session', {noPush:true});
  renderFinish();
}
function subqFeedback(state){
  if(state.solved){
    return '<div class="feedback ok"><div class="fb-main">정답이에요! 🚇</div><div class="fb-explain">' + esc(state.q.explain) + '</div></div>';
  }
  if(state.picks.length){
    return '<div class="feedback retry"><div class="fb-main">아쉬워요! 다시 한 번 골라 볼까요?</div></div>';
  }
  return '';
}
function subqChoicesHTML(state, act){
  var longOpt = state.q.options.some(function(o){ return String(o).length > 14; });
  return '<div class="choices' + (longOpt ? ' long' : '') + '">' +
    state.q.options.map(function(o, i){
      var cls = 'choice';
      if(state.solved && i === state.q.answer) cls += ' ok';
      if(state.picks.indexOf(i) >= 0) cls += ' warmwrong';
      var dis = (state.solved || state.picks.indexOf(i) >= 0) ? ' disabled' : '';
      return '<button class="' + cls + '" data-act="' + act + '" data-i="' + i + '"' + dis + '>' + esc(o) + '</button>';
    }).join('') + '</div>';
}
function onRestChoice(i){
  if(!restQ || restQ.solved) return;
  if(i === restQ.q.answer){ restQ.solved = true; }
  else if(restQ.picks.indexOf(i) < 0){ restQ.picks.push(i); }
  renderFinish(true);
}
function renderFinish(keepScroll){
  if(!sess) return;
  var s = sess;
  var y = window.scrollY;
  var html = '';
  if(s.mode === 'day'){
    var d = dayData(s.day); var st = stationOfDay(s.day);
    var cnt = stampedCount(); var res = s.res || {added:false, milestone:null};
    var msText = res.milestone ? milestoneText(res.milestone) : '';
    var rv = srsCount();
    html =
      '<div class="panel finish-card">' +
        '<div class="stamp-big">🎫</div>' +
        '<h2 class="finish-title">Day ' + s.day + ' 도착!</h2>' +
        '<p class="finish-sub">' + (res.added ? '오늘 게임 세션을 마쳤어요. 도장이 쾅! 찍혔어요.' : '다시 한 번 완주했어요! 도장은 이미 찍혀 있어요.') + '</p>' +
        '<div class="finish-stats"><div class="xp">⭐ XP +' + s.xp + '</div><div>🔥 최고 ' + s.bestCombo + '콤보</div><div>🎯 한 번에 ' + s.firstTry + '개</div><div>🎫 ' + cnt + '/40</div></div>' +
        (msText ? '<div class="ms-banner">' + esc(msText) + '</div>' : '') +
        (s.day === 40 ? '<div class="ms-banner gold">🏆 40일 완주! 여준이 한문 1호선 종점에 도착했어요!</div>' : '') +
        '<div class="restcard" id="restCard">' +
          '<div class="q-label">🚇 쉬어가기 · 수도권 지하철 퀴즈</div>' +
          '<div class="q-prompt">' + esc(restQ.q.prompt) + '</div>' +
          subqChoicesHTML(restQ, 'restq:choice') +
          subqFeedback(restQ) +
        '</div>' +
        '<div class="finish-btns">' +
          (rv ? '<button class="btn warm big" data-act="finish:review">🔁 헷갈린 한자 복습 ' + rv + '자</button>' : '') +
          '<button class="btn primary big" data-act="finish:home">🏠 홈으로</button>' +
          '<button class="btn ghost big" data-act="finish:stamp">🎫 40일 도장판 보기</button>' +
          '<button class="btn ghost big" data-act="finish:map">🚇 전체 노선도</button>' +
        '</div>' +
      '</div>';
  } else if(s.mode === 'eyes'){
    html =
      '<div class="panel finish-card">' +
        '<div class="stamp-big">🗓️</div>' +
        '<h2 class="finish-title">눈으로 전체 복습 완료!</h2>' +
        '<p class="finish-sub">쓰기 없이 배운 한자 ' + (s.eyesCount || '') + '자 중에서 뽑아 탭 퀴즈와 짝맞추기로 가볍게 훑었어요.</p>' +
        '<div class="finish-stats"><div class="xp">⭐ XP +' + s.xp + '</div><div>🔥 최고 ' + s.bestCombo + '콤보</div><div>🎯 한 번에 ' + s.firstTry + '개</div></div>' +
        '<div class="note-box">오늘도 눈으로 한 번 더 익혔어요! 틀린 글자는 홈의 ‘🔁 헷갈린 한자 복습’에 모여요.</div>' +
        '<div class="finish-btns">' +
          '<button class="btn primary big" data-act="finish:eyesAgain">🔁 다른 글자로 한 번 더</button>' +
          '<button class="btn ghost big" data-act="finish:home">🏠 홈으로</button>' +
        '</div>' +
      '</div>';
  } else {
    var rr = s.reviewResult || {grad:0, left:0};
    html =
      '<div class="panel finish-card">' +
        '<div class="stamp-big">🔁</div>' +
        '<h2 class="finish-title">헷갈린 한자 복습 완료!</h2>' +
        '<p class="finish-sub">' + (rr.left > 0 ? '복습함에 ' + rr.left + '자가 남았어요. 두 문제를 모두 맞히면 복습함에서 졸업해요!' : '복습함을 모두 비웠어요! 정말 대단해요!') + '</p>' +
        '<div class="finish-stats"><div class="xp">🎓 ' + rr.grad + '자 졸업</div><div class="xp">⭐ XP +' + s.xp + '</div><div>🔥 최고 ' + s.bestCombo + '콤보</div><div>🎯 한 번에 ' + s.firstTry + '개</div></div>' +
        '<div class="note-box">졸업한 글자는 복습함에서 빠졌어요. 아직 남은 글자는 홈의 ‘헷갈린 한자 복습’에서 다시 볼 수 있어요.</div>' +
        '<div class="finish-btns">' +
          '<button class="btn primary big" data-act="finish:home">🏠 홈으로</button>' +
          '<button class="btn ghost big" data-act="finish:dict">✍️ 필순 도감 보기</button>' +
        '</div>' +
      '</div>';
  }
  $('viewSession').innerHTML = html;
  window.scrollTo(0, keepScroll ? y : 0);
}

/* ---------- STAMP BOARD ---------- */
function renderStamp(){
  var cnt = stampedCount(); var st = streak(); var nd = nextDay();
  var html =
    '<header class="top"><div class="top-row">' +
      '<button class="back" data-act="nav:back" aria-label="뒤로">←</button>' +
      '<h1 class="top-title">🎫 40일 도장판</h1><span class="top-spacer"></span>' +
    '</div></header>' +
    '<div class="stamp-summary">' +
      '<div class="stamp-top"><div class="stamp-num"><b>' + cnt + '</b> / 40일 완주</div><div class="streak-chip">🔥 연속 ' + st + '일</div></div>' +
      '<div class="progress"><i style="width:' + Math.round(cnt/40*100) + '%"></i></div>' +
      '<div class="ms-row">' + MS.map(function(m){
          return '<div class="ms' + (cnt >= m ? ' on' : '') + '"><span class="m-ico">' + MS_ICON[m] + '</span>' + m + '일</div>';
        }).join('') + '</div>' +
      (function(){
        var next = MS.filter(function(m){ return cnt < m; })[0];
        if(next) return '<div class="ms-banner">다음 목표까지 ' + (next - cnt) + '일! ' + MS_ICON[next] + ' ' + next + '일 배지</div>';
        return '<div class="ms-banner gold">🏆 40일 완주! 정말 대단해요!</div>';
      })() +
    '</div>' +
    '<div class="stamp-legend">칸을 누르면 <b>수동 도장</b>(종이 워크북·엄마 확인)이 찍히거나 지워져요.<br>Day 학습을 끝내면 <b>자동 도장</b>이 찍혀요. ✋ 표시는 수동 도장이에요.</div>';

  DATA.stations.forEach(function(s){
    var from = (s.id-1)*10 + 1, to = s.id*10; var done = 0;
    for(var d=from; d<=to; d++) if(isStamped(d)) done++;
    html += '<div class="stamp-section" style="border-top-color:' + s.color + '">' +
      '<h3><span class="ss-name"><span style="color:' + s.color + '">' + esc(s.no) + '</span> ' + esc(s.name) + '</span><span>' + done + '/10</span></h3>' +
      '<div class="stamp-grid">';
    for(var d=from; d<=to; d++){
      var auto = isAuto(d), man = isManual(d), stamped = auto || man;
      var cls = 'stamp-cell' + (stamped ? ' stamped' : '') + ((man && !auto) ? ' manual-only' : '') + (d === nd ? ' next' : '');
      var mark = stamped ? (auto ? '✓' : '✋') : '+';
      var sub = auto ? (shortDate(stampOf(d).auto)) : (man ? '엄마 확인' : (d === nd ? '오늘 차례' : ''));
      html += '<button class="' + cls + '" data-act="stamp:toggle" data-day="' + d + '" aria-label="Day ' + d + ' 도장">' +
        '<span class="sc-day">Day ' + d + '</span>' +
        '<span class="sc-mark">' + mark + '</span>' +
        '<span class="sc-sub">' + esc(sub) + '</span>' +
        (auto && man ? '<span class="sc-hand">✋</span>' : '') +
        '</button>';
    }
    html += '</div></div>';
  });
  html += '<button class="link-btn" data-act="stamp:reset">40일 도장 모두 지우기</button>';
  $('viewStamp').innerHTML = html;
}
function onStampToggle(day){
  var s = stampState.stamps[String(day)] || {};
  var before = stampedCount();
  if(s.manual){
    delete s.manual;
    if(s.auto) stampState.stamps[String(day)] = s; else delete stampState.stamps[String(day)];
    saveStamp();
    toast('Day ' + day + ' 수동 도장을 지웠어요');
  } else {
    s.manual = todayStr(); stampState.stamps[String(day)] = s; saveStamp();
    var after = stampedCount();
    var ms = null; MS.forEach(function(m){ if(!ms && before < m && after >= m) ms = m; });
    toast(ms ? milestoneText(ms) : '✋ Day ' + day + ' 수동 도장! (종이 워크북·엄마 확인)');
  }
  var y = window.scrollY;
  renderStamp();
  window.scrollTo(0, y);
}

/* ---------- PERF (수행평가 연습) ---------- */
function renderPerfMenu(){
  perfS = null; subS = null;
  var html =
    '<header class="top"><div class="top-row">' +
      '<button class="back" data-act="nav:back" aria-label="뒤로">←</button>' +
      '<h1 class="top-title">📝 수행평가 연습</h1><span class="top-spacer"></span>' +
    '</div></header>' +
    '<div class="panel">' +
      '<h2 class="card-title">상원중 1학년 한문 수행평가</h2>' +
      '<p class="concept-explain">2026학년도 1학년 한문은 지필고사 없이 <b>수행평가 100%</b>예요. <b>성찰 일지 쓰기 50점</b> + <b>형성평가 50점</b>이에요. (2027학년도에는 시수·평가계획이 달라질 수 있어요.)</p>' +
      '<div class="perf-weights"><div><b>50</b>성찰 일지 쓰기</div><div><b>50</b>형성평가</div></div>' +
      '<button class="perf-btn" data-act="perf:journal"><span class="p-ico">📓</span><span class="p-txt"><b>① 성찰 일지 쓰기 연습</b><small>한자의 모양·음·뜻 + 만들어진 원리 · 5글자</small></span><span class="go">▶</span></button>' +
      '<button class="perf-btn" data-act="perf:formation"><span class="p-ico">✅</span><span class="p-txt"><b>② 형성평가 연습</b><small>단어의 짜임 + 성어의 겉뜻·속뜻·유래 · 8문제</small></span><span class="go">▶</span></button>' +
      '<div class="note-box">연습 기록 · 성찰 일지 ' + (progState.perf.journal || 0) + '번 · 형성평가 ' + (progState.perf.formation || 0) + '번</div>' +
      '<div class="note-box"><b>성찰 일지 쓰기</b>한자의 모양·음·뜻을 구별하고, 한자가 만들어진 원리(상형·지사·회의·형성)를 구별할 수 있어야 해요. (교과서가 직접 밝힌 원리가 있는 한자들로 연습해요.)</div>' +
      '<div class="note-box"><b>형성평가</b>단어의 짜임(병렬·수식·주술·술목·술보)을 구별하고, 성어의 겉뜻·속뜻·유래를 읽고 풀이할 수 있어야 해요.</div>' +
    '</div>';
  $('viewPerf').innerHTML = html;
}
function perfHeader(title){
  return '<header class="top"><div class="top-row">' +
    '<button class="back" data-act="perf:back" aria-label="뒤로">←</button>' +
    '<h1 class="top-title">' + esc(title) + '</h1><span class="top-spacer"></span>' +
  '</div></header>';
}
function journalQ(c, sub){
  if(sub === 0) return {prompt: "한자 '" + c.char + "'의 음은 무엇일까요?", options: c.eumOptions, answer: c.eumAns,
                        explain: c.char + ' — ' + c.hun + ' ' + c.eum + ' (' + c.strokes + '획)'};
  if(sub === 1) return {prompt: "한자 '" + c.char + "'의 뜻은 무엇일까요?", options: c.hunOptions, answer: c.hunAns,
                        explain: c.char + ' — ' + c.hun + ' ' + c.eum + ' (' + c.strokes + '획)'};
  var opts = ['상형','지사','회의','형성'];
  return {prompt: "한자 '" + c.char + "' — 만들어진 원리는 무엇일까요?", options: opts, answer: opts.indexOf(c.principle),
          explain: c.char + '(' + c.hun + ' ' + c.eum + ') — ' + c.note + ' (' + c.psrc + ')'};
}
function startJournal(){
  var pool = shuffle(DATA.perf.journal.slice()).slice(0, 5);
  perfS = {mode:'journal', chars: pool, ci: 0, sub: 0, solved: false, picks: [], ans: {}, stage: 'q', revealed: false};
  setView('perf', {noPush:true});
  renderPerfSession();
}
function startFormation(){
  var f = DATA.perf.formation;
  var struct = shuffle(f.struct.slice()).slice(0, 4);
  var origin = shuffle(f.idioms.filter(function(q){ return q.t === 'idiom_origin'; })).slice(0, 2);
  var other = shuffle(f.idioms.filter(function(q){ return q.t !== 'idiom_origin'; })).slice(0, 2);
  perfS = {mode:'formation', qs: shuffle(struct.concat(origin, other)), qi: 0, solved: false, picks: [], revealed: false};
  setView('perf', {noPush:true});
  renderPerfSession();
}
function perfChoicesHTML(q, state, act){
  var longOpt = q.options.some(function(o){ return String(o).length > 14; });
  return '<div class="choices' + (longOpt ? ' long' : '') + '">' +
    q.options.map(function(o, i){
      var cls = 'choice';
      if(state.solved && i === q.answer) cls += ' ok';
      if(state.picks.indexOf(i) >= 0) cls += ' warmwrong';
      var dis = (state.solved || state.picks.indexOf(i) >= 0) ? ' disabled' : '';
      return '<button class="' + cls + '" data-act="' + act + '" data-i="' + i + '"' + dis + '>' + esc(o) + '</button>';
    }).join('') + '</div>';
}
function perfFeedback(q, state){
  if(state.solved){
    return '<div class="feedback ' + (state.revealed ? 'retry' : 'ok') + '"><div class="fb-main">' + (state.revealed ? '괜찮아요! 이제 알았지요?' : '정답이에요! 👏') + '</div><div class="fb-explain">' + esc(q.explain) + '</div></div>';
  }
  if(state.picks.length) return '<div class="feedback retry"><div class="fb-main">괜찮아요, 다시 한번!</div></div>';
  return '';
}
function renderPerfSession(){
  if(!perfS){ renderPerfMenu(); return; }
  var html;
  if(perfS.mode === 'journal'){
    if(perfS.stage === 'done'){ html = perfDoneHTML('📓', '성찰 일지 연습 완료!', '한자 5글자의 모양·음·뜻과 원리를 모두 봤어요.'); }
    else if(perfS.stage === 'summary'){
      var c = perfS.chars[perfS.ci];
      html = perfHeader('📓 성찰 일지 쓰기 연습') +
        '<div class="panel center">' +
          '<div class="q-label">성찰 일지 · ' + (perfS.ci + 1) + '/' + perfS.chars.length + '</div>' +
          '<div class="hanja-big small" id="speakMain">' + esc(c.char) + '</div>' +
          '<div class="js-table">' +
            '<div><span>모양</span><b class="hanja">' + esc(c.char) + '</b></div>' +
            '<div><span>음</span><b>' + esc(c.eum) + '</b></div>' +
            '<div><span>뜻</span><b>' + esc(c.hun) + '</b></div>' +
            '<div><span>원리</span><b>' + esc(c.principle) + '</b></div>' +
          '</div>' +
          '<div class="note-box"><b>한 줄 설명</b>' + esc(c.note) + '</div>' +
          '<div class="sound-row"><button class="sound-btn" data-act="perf:sayhl" data-rate="' + RATE_MAIN + '">🔊 한 줄 설명 듣기</button><button class="sound-btn slow" data-act="perf:sayhl" data-rate="' + RATE_SLOW + '">🐢 천천히</button></div>' +
          '<button class="btn primary big" style="margin-top:14px" data-act="perf:next">' + (perfS.ci < perfS.chars.length - 1 ? '다음 글자 ▶' : '연습 마치기 🎉') + '</button>' +
        '</div>';
    } else {
      var cq = perfS.chars[perfS.ci];
      var q = journalQ(cq, perfS.sub);
      var st = {solved: perfS.solved, picks: perfS.picks, revealed: perfS.revealed};
      var labels = ['음', '뜻', '원리'];
      html = perfHeader('📓 성찰 일지 쓰기 연습') +
        '<div class="panel center">' +
          '<div class="q-label">성찰 일지 · ' + (perfS.ci + 1) + '/' + perfS.chars.length + ' · ' + labels[perfS.sub] + ' 고르기</div>' +
          '<div class="jslots">' +
            '<div class="jslot on"><span>모양</span><b class="hanja">' + esc(cq.char) + '</b></div>' +
            '<div class="jslot' + (perfS.ans.eum ? ' on' : '') + '"><span>음</span><b>' + (perfS.ans.eum ? esc(cq.eum) : '?') + '</b></div>' +
            '<div class="jslot' + (perfS.ans.hun ? ' on' : '') + '"><span>뜻</span><b>' + (perfS.ans.hun ? esc(cq.hun) : '?') + '</b></div>' +
          '</div>' +
          '<div class="q-prompt" style="margin-top:12px">' + esc(q.prompt) + '</div>' +
          perfChoicesHTML(q, st, 'perf:choice') +
          perfFeedback(q, st) +
          '<button class="btn primary big" style="margin-top:14px" data-act="perf:next" ' + (perfS.solved ? '' : 'disabled') + '>' + (perfS.solved ? (perfS.sub < 2 ? '다음 ▶' : '성찰 일지 쓰기 ▶') : '보기를 고르면 다음으로') + '</button>' +
        '</div>';
    }
  } else {
    if(perfS.stage === 'done'){ html = perfDoneHTML('✅', '형성평가 연습 완료!', '단어의 짜임과 성어의 겉뜻·속뜻·유래를 모두 풀었어요.'); }
    else {
      var fq = perfS.qs[perfS.qi];
      var fst = {solved: perfS.solved, picks: perfS.picks, revealed: perfS.revealed};
      var kind = fq.t === 'vocab_struct' ? '단어의 짜임' : (fq.t === 'idiom_origin' ? '성어의 유래' : '성어의 뜻');
      html = perfHeader('✅ 형성평가 연습') +
        '<div class="panel">' +
          '<div class="q-label">형성평가 · ' + (perfS.qi + 1) + '/' + perfS.qs.length + ' · ' + kind + '</div>' +
          '<div class="q-prompt">' + esc(fq.prompt) + '</div>' +
          (fq.passage ? '<div class="story-box passage">' + esc(fq.passage) + '</div>' : '') +
          perfChoicesHTML(fq, fst, 'perf:choice') +
          perfFeedback(fq, fst) +
          '<button class="btn primary big" style="margin-top:14px" data-act="perf:next" ' + (perfS.solved ? '' : 'disabled') + '>' + (perfS.solved ? (perfS.qi < perfS.qs.length - 1 ? '다음 ▶' : '연습 마치기 🎉') : '보기를 고르면 다음으로') + '</button>' +
        '</div>';
    }
  }
  $('viewPerf').innerHTML = html;
  window.scrollTo(0, 0);
}
function perfDoneHTML(ico, title, sub){
  return '<div class="panel perf-result">' +
    '<div class="big">' + ico + '</div>' +
    '<h2>' + esc(title) + '</h2>' +
    '<p>' + esc(sub) + '</p>' +
    '<div class="note-box">잘했어요! 틀린 문제는 다음에 한 번 더 보면 돼요.</div>' +
    '<div class="finish-btns">' +
      '<button class="btn primary big" data-act="perf:again">🔁 한 번 더 연습</button>' +
      '<button class="btn ghost big" data-act="perf:menu">📝 수행평가 메뉴</button>' +
      '<button class="btn ghost big" data-act="nav:home">🏠 홈으로</button>' +
    '</div></div>';
}
function onPerfChoice(i){
  if(!perfS) return;
  if(perfS.mode === 'journal'){
    if(perfS.stage !== 'q' || perfS.solved) return;
    var cq = perfS.chars[perfS.ci]; var q = journalQ(cq, perfS.sub);
    if(i === q.answer){
      perfS.solved = true;
      if(perfS.sub === 0) perfS.ans.eum = true;
      if(perfS.sub === 1) perfS.ans.hun = true;
    } else {
      perfS.picks.push(i);
      if(perfS.picks.length >= 2){ perfS.solved = true; perfS.revealed = true;
        if(perfS.sub === 0) perfS.ans.eum = true; if(perfS.sub === 1) perfS.ans.hun = true; }
    }
  } else {
    if(perfS.stage === 'done' || perfS.solved) return;
    var fq = perfS.qs[perfS.qi];
    if(i === fq.answer){ perfS.solved = true; }
    else { perfS.picks.push(i); if(perfS.picks.length >= 2){ perfS.solved = true; perfS.revealed = true; } }
  }
  renderPerfSession();
}
function onPerfNext(){
  if(!perfS) return;
  if(perfS.mode === 'journal'){
    if(perfS.stage === 'summary'){
      if(perfS.ci < perfS.chars.length - 1){ perfS.ci++; perfS.sub = 0; perfS.solved = false; perfS.picks = []; perfS.ans = {}; perfS.revealed = false; perfS.stage = 'q'; }
      else { perfS.stage = 'done'; progState.perf.journal = (progState.perf.journal || 0) + 1; saveProg(); }
    } else if(perfS.stage === 'q'){
      if(!perfS.solved) return;
      if(perfS.sub < 2){ perfS.sub++; perfS.solved = false; perfS.picks = []; perfS.revealed = false; }
      else { perfS.stage = 'summary'; }
    }
  } else if(perfS.mode === 'formation'){
    if(perfS.stage === 'done' || !perfS.solved) return;
    if(perfS.qi < perfS.qs.length - 1){ perfS.qi++; perfS.solved = false; perfS.picks = []; perfS.revealed = false; }
    else { perfS.stage = 'done'; progState.perf.formation = (progState.perf.formation || 0) + 1; saveProg(); }
  }
  renderPerfSession();
}
function perfBack(){
  if(!perfS){ goBack(); return; }
  perfS = null; renderPerfMenu();
}

/* ---------- SUBWAY QUIZ (standalone) ---------- */
function startSubq(){
  var tr = shuffle(DATA.subway.transfer.slice()).slice(0, 4);
  var b = shuffle(DATA.subway.boss.slice())[0];
  subS = {qs: shuffle(tr.concat([b])), i: 0, picks: [], solved: false, done: false};
  setView('subq');
  renderSubq();
}
function renderSubq(){
  if(!subS) return;
  var html = '<header class="top"><div class="top-row">' +
    '<button class="back" data-act="nav:back" aria-label="뒤로">←</button>' +
    '<h1 class="top-title">🚇 수도권 지하철 퀴즈</h1><span class="top-spacer"></span>' +
  '</div></header>';
  if(subS.done){
    html += '<div class="panel perf-result">' +
      '<div class="big">🚇</div>' +
      '<h2>지하철 퀴즈 완주!</h2>' +
      '<p>' + subS.qs.length + '문제를 모두 풀었어요. 다음에 또 쉬어가요!</p>' +
      '<div class="finish-btns">' +
        '<button class="btn primary big" data-act="subq:again">🔁 다른 문제로 한 번 더</button>' +
        '<button class="btn ghost big" data-act="nav:back">🗺️ 노선도로 돌아가기</button>' +
      '</div></div>';
    $('viewSubq').innerHTML = html; window.scrollTo(0,0); return;
  }
  var q = subS.qs[subS.i];
  var st = {q: q, picks: subS.picks, solved: subS.solved};
  html += '<div class="panel">' +
    '<div class="q-label">' + (subS.i + 1) + ' / ' + subS.qs.length + ' · 검증된 노선 정보 (2026-12-24 기준)</div>' +
    '<div class="q-prompt">' + esc(q.prompt) + '</div>' +
    subqChoicesHTML(st, 'subq:choice') +
    subqFeedback(st) +
    '<button class="btn primary big" style="margin-top:14px" data-act="subq:next" ' + (subS.solved ? '' : 'disabled') + '>' + (subS.solved ? (subS.i < subS.qs.length - 1 ? '다음 문제 ▶' : '결과 보기') : '보기를 고르면 다음으로') + '</button>' +
    '</div>';
  $('viewSubq').innerHTML = html; window.scrollTo(0, 0);
}
function onSubqChoice(i){
  if(!subS || subS.done || subS.solved) return;
  var q = subS.qs[subS.i];
  if(i === q.answer) subS.solved = true;
  else if(subS.picks.indexOf(i) < 0) subS.picks.push(i);
  renderSubq();
}
function onSubqNext(){
  if(!subS || !subS.solved) return;
  if(subS.i < subS.qs.length - 1){ subS.i++; subS.picks = []; subS.solved = false; }
  else subS.done = true;
  renderSubq();
}

/* ---------- MODALS ---------- */
function openModal(html){
  $('modal').innerHTML = html;
  $('modalBg').classList.remove('hidden');
  document.body.classList.add('modal-open');
}
function closeModal(){
  $('modalBg').classList.add('hidden');
  document.body.classList.remove('modal-open');
}
function guideModal(){
  openModal(
    '<h2>🧭 학습 안내</h2>' +
    '<p><b>여준이 한문 1호선 v4</b>는 하루에 딱 한 세션, 10~15분만 보면 되도록 만들었어요. <b>안 배운 한자는 절대 퀴즈에 나오지 않아요!</b></p>' +
    '<h3>매일 시작: 🌅 어제 배운 한자 가볍게 보기</h3>' +
    '<p>Day 2부터는 세션 맨 앞에서 <b>어제 배운 한자 3~4자</b>를 <b>쓰기 없이</b> 카드 누르기(한자 ↔ 훈·음)로 가볍게 훑고 오늘 진도로 넘어가요. 5일마다(Day 5·10·…·40)는 <b>🗓️ 주간 복습 · 지금까지 배운 한자</b>로 배운 전체에서 뽑은 10~12문항 탭 퀴즈와 짝맞추기 1회를 먼저 해요. 홈·노선도의 <b>🗓️ 눈으로 전체 복습</b> 버튼으로 언제든 쓰기 없이 배운 글자를 훑을 수 있어요.</p>' +
    '<h3>한 글자 묶음으로 배워요 (상단 배지로 현재 단계를 보여 줘요)</h3>' +
    '<ol>' +
      '<li><b>① 만남 카드 · 눈도장 찍기 (👀 먼저 배워요)</b>: 한자를 1글자씩 크게 만나요. <b>큰 칸에서 필순이 저절로 1번 그려지고, 획순 번호(1, 2, 3…)가 함께 보여요</b> — 지금 그리는 획은 주황, 다 그린 획은 연하게, 다 그리면 전체 번호가 초록으로 남아요. 아래 <b>필순 완료 + 듣기(0.82x·0.62x) 완료</b>를 <b>둘 다</b> 해야 ‘알겠어요’가 열려요(↻ 다시 보기도 있어요). 소리·뜻과 이야기·쓰이는 곳, 오늘의 단어 탐정 예고도 함께 보고, 이미 다 본 글자는 다시 만나면 바로 열려요.</li>' +
      '<li><b>② 눈으로 반복 익히기 (🎮 반복 + 🔍 단어 탐정)</b>: 2~3글자 묶음이 모이면 방금 배운 글자만으로 <b>한자→훈·음</b>, <b>훈·음→한자</b>, <b>짝 맞추기</b>를 반복한 다음 <b>🔍 단어 탐정 유추</b> 카드가 나와요. 배운 글자로 만든 <b>단어·성어</b>는 글자 풀이를 먼저 본 뒤 블록으로 조립해요. 교과서 확인 퀴즈도 이 단계에 나와요(보기까지 전부 배운 것만!).</li>' +
      '<li><b>✍️ 한자 쓰기는 선택</b>: 필수 5회 따라 쓰기는 없어요. 쓰고 싶을 때만 만남 카드의 <b>✍️ 한 번 써 보기 (선택)</b> 버튼을 누르면 획순 번호가 보이는 따라쓰기 시트가 열려요.</li>' +
      '<li>틀려도 빨간 X·감점·타이머·하트가 없어요. 2~3문제 뒤에 <b>같은 문제를 다시 만나</b> 맞혀 보면 돼요.</li>' +
      '<li>한 번에 못 맞힌 한자는 <b>🔁 헷갈린 한자 복습</b>에 자동으로 모여요. 홈에서 한 번에 다시 시작할 수 있어요.</li>' +
      '<li>Day를 마치면 도장이 <b>자동으로</b> 찍혀요. 종이 워크북을 했거나 엄마가 확인해 준 날은 <b>🎫 40일 도장판</b>에서 칸을 눌러 <b>수동 도장</b>(✋)을 찍어요.</li>' +
    '</ol>' +
    '<h3>40일 코스 (1호선 4개 역)</h3>' +
    '<ul>' +
      '<li><b>1역 한문의 첫걸음</b> (Day 1~10) — Ⅰ단원: 한자의 3요소(모양·음·뜻), 생활 속 한자</li>' +
      '<li><b>2역 한자의 탄생</b> (Day 11~20) — Ⅱ단원: 상형·지사·회의·형성</li>' +
      '<li><b>3역 생활 속 한자 어휘</b> (Day 21~30) — Ⅲ단원: 단어의 짜임(병렬·수식·주술·술목·술보)</li>' +
      '<li><b>4역 이야기와 성어</b> (Day 31~40) — Ⅳ단원: 성어 15개(겉뜻·속뜻·유래·예문) + 종합 복습</li>' +
    '</ul>' +
    '<h3>✍️ 필순 도감</h3>' +
    '<p>219자를 1역~4역 단원별로 모았어요. 글자를 누르면 <b>필순 애니메이션</b>(보통·천천히)이 열리고, 오른쪽 아래 <b>✍️</b>를 누르면 <b>한 번 써 보기(선택)</b>로 소리·쓰이는 단어와 함께 가볍게 써 볼 수 있어요.</p>' +
    '<h3>✏️ 한자 쓰기는 ‘하고 싶을 때만’ (v4)</h3>' +
    '<p>필수 따라 쓰기를 없앴어요. <b>만남 카드</b> 아래의 <b>✍️ 한 번 써 보기 (선택 · 안 써도 OK!)</b> 버튼이나 <b>필순 도감</b> 글자칸의 <b>✍️</b>를 누르면, 획순 번호(1, 2, 3…)가 보이는 따라쓰기 시트가 열려 가법게 한 번 써 볼 수 있어요.</p>' +
    '<h3>🔍 단어 탐정 유추 (v4)</h3>' +
    '<p>2~3글자 묶음의 눈 반복 게임 뒤에는 <b>🔍 단어 탐정</b> 카드가 나와요 — ① <b>공통 글자 뜻 유추</b>(🚇 출구·출발·일출 → 出은 어떤 뜻?), ② <b>문장 빈칸 탐정</b>(⚖️ 법률·변호사 예문 빈칸에 들어갈 단어 고르기 + 듣기 따라 읽기), ③ <b>예문 따라 읽기 &amp; ✏️ 내 예문</b>! 파생단어에는 <b>🚇 지하철·버스</b> / <b>⚖️ 법률·변호사</b> / <b>🏠 생활·교과</b> 태그가 붙어요. 보기에는 배운 글자·단어만 나와요.</p>' +
    '<p><b>✏️ 내 예문 한 줄 써 보기(선택)</b>: 쓰고 싶을 때만 적으면 <b>📒 여준이 단어 노트</b>에 저장되고 홈에서 모아 볼 수 있어요. 처음 저장하는 단어마다 <b>+50 XP 대박 보너스</b> + 팡팡 색종이 축하! 1문장 첫 작가 → 3문장 말랑 작가 → 5문장 단어 탐정 → 10문장 문장 마스터 → 20문장 변호사 작가 뱃지가 열려요.</p>' +
    '<h3>꼭 알아 두세요</h3>' +
    '<ul>' +
      '<li>공부 기록·단어 노트는 <b>이 기기 브라우저에만</b> 저장돼요. ⚙️에서 JSON 백업·복원을 할 수 있어요.</li>' +
      '<li>내용은 <b>미래엔 중학교 한문(2022 개정) Ⅰ~Ⅳ단원</b> 교과서를 판독해 정리한 텍스트 데이터만 썼어요. 교과서 스캔 이미지·본문 PDF는 넣지 않았어요.</li>' +
      '<li>교과서에 畫耕夜讀처럼 인쇄된 부분은 표준형 <b>晝耕夜讀</b>으로 보여 주고 작은 안내를 붙였어요. 확실하지 않은 짜임은 “참고”로 표시했어요.</li>' +
      '<li>필순 벡터는 MakeMeAHanzi(중국 표준 자형) 데이터라 한국어문회·교과서 획수와 1획 정도 다를 수 있어요. 다른 글자는 작은 안내로 표시해요.</li>' +
      '<li>지하철 퀴즈는 2026-12-24 기준으로 검증한 수도권 전철 정보만 써요.</li>' +
    '</ul>' +
    '<button class="btn primary big close" data-act="modal:close">알겠어요</button>'
  );
}
function backupJSON(){
  return JSON.stringify({app:'yeojun-hanmun', v:4, exportedAt:new Date().toISOString(), stamp40: stampState, progress: progState, srs: srsState, sentences: noteState});
}
function settingsModal(){
  openModal(
    '<h2>⚙️ 설정 · 백업</h2>' +
    '<h3>JSON 백업 (복사해서 보관)</h3>' +
    '<textarea id="backupOut" readonly rows="4">' + esc(backupJSON()) + '</textarea>' +
    '<div class="btn-row"><button class="btn primary" data-act="backup:copy">📋 복사하기</button><button class="btn ghost" data-act="backup:download">⬇️ 파일로 저장</button></div>' +
    '<h3>JSON 복원 (붙여넣기)</h3>' +
    '<textarea id="restoreIn" rows="4" placeholder="백업한 JSON을 여기에 붙여넣고 복원하기를 누르세요"></textarea>' +
    '<button class="btn warm" style="width:100%;margin-top:8px" data-act="restore:apply">복원하기</button>' +
    '<h3>처음부터</h3>' +
    '<button class="btn ghost danger" style="width:100%" data-act="reset:all">전체 초기화 (도장·연습 기록·복습함 모두 지움)</button>' +
    '<p class="modal-note">이 기기(브라우저) 저장 키: yeojun_hanmun_stamp40_v1 · yeojun_hanmun_progress_v1 · yeojun_hanmun_srs_v2 · yeojun_hanmun_sentences_v1<br>여준이 한문 1호선 v4 (쓰기 선택 + 🔍 단어 탐정 유추 + 📒 여준이 단어 노트 · 2026-12-25)</p>' +
    '<button class="btn primary big close" data-act="modal:close">닫기</button>'
  );
}
function copyBackup(){
  var el = $('backupOut'); if(!el) return;
  var txt = el.value;
  var done = function(){ toast('백업 JSON을 복사했어요 📋'); };
  try{
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(done, function(){ fallbackCopy(el); done(); });
    } else { fallbackCopy(el); done(); }
  }catch(e){ fallbackCopy(el); done(); }
}
function fallbackCopy(el){ try{ el.focus(); el.select(); document.execCommand('copy'); }catch(e){} }
function downloadBackup(){
  try{
    var blob = new Blob([backupJSON()], {type:'application/json'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'yeojun-hanmun-backup-' + todayStr() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ try{ URL.revokeObjectURL(a.href); a.remove(); }catch(e){} }, 500);
    toast('백업 파일을 저장했어요 ⬇️');
  }catch(e){ toast('파일 저장이 안 돼요. 복사하기를 눌러 주세요'); }
}
function applyRestore(){
  var el = $('restoreIn'); if(!el) return;
  var raw = (el.value || '').trim();
  if(!raw){ toast('먼저 백업 JSON을 붙여넣어 주세요'); return; }
  var obj;
  try{ obj = JSON.parse(raw); }catch(e){ toast('JSON이 올바르지 않아요. 다시 확인해 주세요'); return; }
  var st = obj.stamp40 || obj.stamp || (obj.stamps ? obj : null);
  var pg = obj.progress || null;
  if(!st || typeof st.stamps !== 'object'){ toast('백업 파일에서 도장 정보를 찾지 못했어요'); return; }
  var ok = true;
  try{ ok = window.confirm('이 기기의 도장·연습 기록·복습함을 백업 내용으로 바꿀까요?'); }catch(e){ ok = true; }
  if(!ok) return;
  stampState = {v:1, stamps: st.stamps || {}};
  saveStamp();
  if(pg && typeof pg === 'object'){ progState = {v:1, perf: pg.perf || {journal:0, formation:0}, lastDayDone: pg.lastDayDone || null, xp: (typeof pg.xp === 'number' ? pg.xp : 0), metSeen: (pg.metSeen && typeof pg.metSeen === 'object') ? pg.metSeen : {}, metListened: (pg.metListened && typeof pg.metListened === 'object') ? pg.metListened : {}, noteBonus: (pg.noteBonus && typeof pg.noteBonus === 'object') ? pg.noteBonus : {}}; saveProg(); }
  if(Array.isArray(obj.sentences)){ noteState = obj.sentences.filter(function(x){ return x && typeof x.sentence === 'string' && x.sentence; }); saveNote(); }
  if(obj.srs && obj.srs.chars && typeof obj.srs.chars === 'object'){ srsState = {v:2, chars: obj.srs.chars, updated: new Date().toISOString()}; saveSrs(); }
  closeModal();
  if(curView === 'home') renderHome();
  if(curView === 'stamp') renderStamp();
  if(curView === 'map') renderMap();
  if(curView === 'dict') renderDict();
  toast('백업을 복원했어요 ✅');
}
function resetAll(){
  var ok = true;
  try{ ok = window.confirm('도장과 연습 기록, 복습함을 모두 지울까요? 되돌릴 수 없어요.'); }catch(e){ ok = true; }
  if(!ok) return;
  stampState = {v:1, stamps:{}};
  progState = {v:1, perf:{journal:0, formation:0}, lastDayDone:null, xp:0, metSeen:{}, metListened:{}, noteBonus:{}};
  srsState = {v:2, chars:{}, updated:null};
  noteState = []; saveNote();
  saveStamp(); saveProg(); saveSrs();
  closeModal();
  if(curView === 'home') renderHome(); else if(curView === 'stamp') renderStamp(); else if(curView === 'map') renderMap(); else if(curView === 'dict') renderDict();
  toast('모두 초기화했어요');
}
function resetStamps(){
  var ok = true;
  try{ ok = window.confirm('40일 도장을 모두 지울까요? 연습 기록과 복습함은 그대로 남아요.'); }catch(e){ ok = true; }
  if(!ok) return;
  stampState = {v:1, stamps:{}}; saveStamp();
  progState.lastDayDone = null; saveProg();
  renderStamp();
  toast('40일 도장을 모두 지웠어요');
}

/* ---------- actions ---------- */
document.addEventListener('click', function(e){
  var bg = e.target;
  if(bg && bg.id === 'modalBg'){ closeModal(); return; }
  var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if(!t) return;
  var act = t.getAttribute('data-act');
  if(act !== 'say' && act !== 'sheet:say' && act !== 'perf:sayhl'){ stopSpeaking(); }
  switch(act){
    case 'nav:home': goHome(); break;
    case 'nav:stamp': go('stamp'); break;
    case 'nav:map': go('map'); break;
    case 'nav:perf': go('perf'); break;
    case 'nav:dict': go('dict'); break;
    case 'nav:back': goBack(); break;
    case 'nav:guide': guideModal(); break;
    case 'nav:settings': settingsModal(); break;
    case 'home:start': startDay(parseInt(t.getAttribute('data-day'), 10)); break;
    case 'home:review': startReviewSession(); break;
    case 'home:eyesReview': startEyesReviewSession(); break;
    case 'map:eyesReview': startEyesReviewSession(); break;
    case 'dict:open': openStrokeSheet(t.getAttribute('data-char'), 'anim', {list:DICT_LIST}); break;
    case 'dict:write': openStrokeSheet(t.getAttribute('data-char'), 'trace', {list:DICT_LIST}); break;
    case 'note:open': noteModal(); break;
    case 'infer:choice': onInferChoice(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'infer:memo': onInferMemo(); break;
    case 'infer:save': onInferSave(); break;
    case 'map:toggle': { var sid = parseInt(t.getAttribute('data-st'), 10); mapOpen[sid] = !mapOpen[sid]; renderMap(); break; }
    case 'map:day': startDay(parseInt(t.getAttribute('data-day'), 10)); break;
    case 'map:subq': startSubq(); break;
    case 's:exit': sessionExit(); break;
    case 's:next': onSessionNext(); break;
    case 'meet:replay': onMeetReplay(); break;
    case 's:stroke': { if(sess && sess.cur){ var ch = sess.cur.step.char || ''; if(ch) openStrokeSheet(ch, t.getAttribute('data-mode') || 'anim', {list:DICT_LIST}); else toast('이 카드에서는 한자를 고를 수 없어요'); } break; }
    case 's:strokechar': { var cch = t.getAttribute('data-char'); if(cch) openStrokeSheet(cch, t.getAttribute('data-mode') || 'anim', {list:DICT_LIST}); break; }
    case 'say': {
      var part = t.getAttribute('data-part') || 'main';
      var rate = parseFloat(t.getAttribute('data-rate') || '') || RATE_MAIN;
      sayPart(part, rate);
      break;
    }
    case 'reveal': onReveal(); break;
    case 'choice': onChoice(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'block:tile': onBlockTile(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'block:hint': onBlockHint(); break;
    case 'match:tap': onMatchTap(t.getAttribute('data-side'), parseInt(t.getAttribute('data-i'), 10)); break;
    case 'trace:hint': onTraceHint(); break;
    case 'trace:skip': onTraceSkip(); break;
    case 'sheet:close': closeSheet(); break;
    case 'sheet:mode': switchSheetMode(t.getAttribute('data-mode')); break;
    case 'sheet:speed': { if(sheetS){ var sp = t.getAttribute('data-speed'); if(sheetS.speed !== sp){ sheetS.speed = sp; sheetS.msg = ''; sheetS.msgCls = ''; renderSheet(); } } break; }
    case 'sheet:replay': { if(sheetS){ if(sheetS.mode === 'anim') startSheetAnim(); else startSheetTrace(); } break; }
    case 'sheet:hint': sheetHint(); break;
    case 'sheet:skip': sheetSkip(); break;
    case 'sheet:prev': sheetNav(-1); break;
    case 'sheet:next': sheetNav(1); break;
    case 'sheet:say': { if(sheetS){ var hh = CHAR_INDEX[sheetS.char]; if(hh) speak(hh.hun + ' ' + hh.eum + '. ' + (hh.note || '') + (hh.words && hh.words.length ? '. ' + hh.words.join(', ') : ''), parseFloat(t.getAttribute('data-rate') || '') || RATE_MAIN, $('sheetMsg')); } break; }
    case 'restq:choice': onRestChoice(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'finish:home': goHome(); break;
    case 'finish:review': { stopSession(); navStack = ['home']; startReviewSession(); break; }
    case 'finish:eyesAgain': { stopSession(); startEyesReviewSession(); break; }
    case 'finish:stamp': { stopSession(); navStack = ['home']; setView('stamp', {noPush:true}); break; }
    case 'finish:map': { stopSession(); navStack = ['home']; setView('map', {noPush:true}); break; }
    case 'finish:dict': { stopSession(); navStack = ['home']; setView('dict', {noPush:true}); break; }
    case 'stamp:toggle': onStampToggle(parseInt(t.getAttribute('data-day'), 10)); break;
    case 'stamp:reset': resetStamps(); break;
    case 'perf:journal': startJournal(); break;
    case 'perf:formation': startFormation(); break;
    case 'perf:choice': onPerfChoice(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'perf:next': onPerfNext(); break;
    case 'perf:back': perfBack(); break;
    case 'perf:menu': perfS = null; renderPerfMenu(); break;
    case 'perf:again': { var mode = perfS && perfS.mode; if(mode === 'formation') startFormation(); else startJournal(); break; }
    case 'perf:sayhl': {
      if(perfS && perfS.stage === 'summary'){ var cc = perfS.chars[perfS.ci]; speak(cc.char + '. ' + cc.hun + ' ' + cc.eum + '. ' + cc.principle + '. ' + cc.note, parseFloat(t.getAttribute('data-rate') || '') || RATE_MAIN, $('speakMain')); }
      break;
    }
    case 'subq:choice': onSubqChoice(parseInt(t.getAttribute('data-i'), 10)); break;
    case 'subq:next': onSubqNext(); break;
    case 'subq:again': startSubq(); break;
    case 'modal:close': closeModal(); break;
    case 'backup:copy': copyBackup(); break;
    case 'backup:download': downloadBackup(); break;
    case 'restore:apply': applyRestore(); break;
    case 'reset:all': resetAll(); break;
  }
});
document.addEventListener('input', function(e){
  var el = e.target;
  if(el && el.id === 'memoInput' && sess && sess.cur && sess.cur.step && sess.cur.step.type === 'infer'){
    ensureSt(sess.cur.step).memoText = el.value;
  }
});
document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ if($('modalBg') && !$('modalBg').classList.contains('hidden')) closeModal(); if(sheetS) closeSheet(); } });

/* ---------- init ---------- */
renderHome();
if('speechSynthesis' in window){ try{ window.speechSynthesis.getVoices(); }catch(e){} }
if('serviceWorker' in navigator && /^https?:/.test(location.protocol) && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost' && !/githack/.test(location.hostname)){
  window.addEventListener('load', function(){
    try{ navigator.serviceWorker.register('./sw.js').catch(function(){}); }catch(e){}
  });
}

/* ---------- v3 전수 감사 (화면에는 안 보임) ---------- */
// Day 1~40 큐를 모두 만들어, '안 배운 한자 보기 0건' · '쓰기 전 눈 인식 0건' · '내용 누락 0건'을 검사한다.
function auditV4All(){
  ensureSeen();
  var res = {
    version: 'v4',
    unseen_distractor_count: 0,
    required_trace_count: 0,
    required_trace_detail: [],
    write_before_meet_count: 0,
    write_before_meet_detail: [],
    meet_without_trace_count: 0,
    high_stroke_meet_detail: [],
    review: {warmup_days: [], weekly_days: [], warmup_quiz_total: 0, weekly_quiz_total: 0, weekly_match_total: 0, missing: [], position_violation: [], write_steps: 0, unseen: []},
    review_violation_count: 0,
    legacy_write_before_recognize_count: 0,
    write_before_recognize_count: 0,
    unseen_detail: [], write_detail: [], concept_detail: [], phase_detail: [], target_detail: [],
    sanitized_replaced: 0, sanitized_dropped: 0, sanitized_quizzes: 0,
    short_option_quiz: [], exposure_fail: [], days: [],
    // v4: 🔍 단어 탐정 유추 감사
    infer: {total: 0, by_kind: {A:0, B:0, C:0}, by_day: {}, missing_days: [], issues: [], unseen_options: [], alpha_no_derived: []},
    infer_violation_count: 0,
    // v4.2: 예문 한 문장 필수 게이트 (하루 1~2장)
    sentence_gate: {total_required: 0, by_day: {}, zero_c_days: [], fallback_days: [], max_per_day: 0, min_per_day: 99, issues: []},
    sentence_gate_violation_count: 0,
    derived: null
  };
  var taught = {}, recognized = {}, wordsSeen = {}, idiomsSeen = {}, covered = {};
  var allMeets = {}, blockWords = {}, blockIdioms = {}, wordBlocks = 0, idiomBlocks = 0, quizCount = 0;
  function unseen(dayNum, where, ch){ res.unseen_detail.push({day: dayNum, where: where, char: ch}); }
  function conceptViol(dayNum, term, where){ res.concept_detail.push({day: dayNum, where: where, term: term}); }
  function inferIssue(dayNum, char, kind, msg){ res.infer.issues.push({day: dayNum, char: char, kind: kind, msg: msg}); }

  for(var day = 1; day <= DATA.days.length; day++){
    var d = DATA.days[day-1];
    var q = buildDayQueue(day);
    // v4.2: 하루 필수 예문 게이트가 1~2장인지 전수 확인
    var sgRequired = 0, sgC = 0;
    q.forEach(function(sgStep){ if(sgStep.type === 'infer'){ if(sgStep.kind === 'C') sgC++; if(sgStep.sentenceRequired) sgRequired++; } });
    res.sentence_gate.by_day[day] = sgRequired;
    res.sentence_gate.total_required += sgRequired;
    if(sgRequired > res.sentence_gate.max_per_day) res.sentence_gate.max_per_day = sgRequired;
    if(sgRequired < res.sentence_gate.min_per_day) res.sentence_gate.min_per_day = sgRequired;
    if(sgC === 0){ res.sentence_gate.zero_c_days.push(day); if(sgRequired > 0) res.sentence_gate.fallback_days.push(day); }
    if(sgRequired < 1 || sgRequired > 2) res.sentence_gate.issues.push({day: day, required: sgRequired, c: sgC});
    var priorSeen = seenBefore(day).hanja;
    // v3.3: 세션 맨 앞 눈 복습 검사 (전날 워밍업 + 5일마다 주간 전체 복습) — 모두 이전 Day에서 배운 글자만, 쓰기 없음
    var firstNormalIdx = q.length;
    for(var ri = 0; ri < q.length; ri++){ if(!q[ri].reviewKind){ firstNormalIdx = ri; break; } }
    var warmSteps = [], weekSteps = [];
    q.forEach(function(rs, si){
      if(!rs.reviewKind) return;
      if(si >= firstNormalIdx) res.review.position_violation.push({day:day, idx:si, type:rs.type, kind:rs.reviewKind, msg:'복습이 세션 맨 앞이 아님'});
      if(rs.type === 'trace') res.review.write_steps++;
      if(rs.reviewKind === 'warmup'){
        warmSteps.push(rs);
        if(rs.type === 'hanjaQuiz'){
          res.review.warmup_quiz_total++;
          [rs.char].concat(rs.dis || []).forEach(function(ch){ if(!priorSeen[ch]) res.review.unseen.push({day:day, kind:'warmup', where:'warmup:' + rs.char, char:ch}); });
        }
      } else if(rs.reviewKind === 'weekly'){
        weekSteps.push(rs);
        if(rs.type === 'hanjaQuiz'){
          res.review.weekly_quiz_total++;
          [rs.char].concat(rs.dis || []).forEach(function(ch){ if(!priorSeen[ch]) res.review.unseen.push({day:day, kind:'weekly', where:'weekly:' + rs.char, char:ch}); });
        } else if(rs.type === 'match'){
          res.review.weekly_match_total++;
          (rs.pairs || []).forEach(function(p){ if(!priorSeen[p[0]]) res.review.unseen.push({day:day, kind:'weekly', where:'weeklyMatch:' + p[0], char:p[0]}); });
        }
      }
    });
    if(day >= 2){
      if(!warmSteps.length) res.review.missing.push({day:day, kind:'warmup', msg:'전날 복습 워밍업 없음'});
      else res.review.warmup_days.push(day);
    }
    if(isWeeklyReviewDay(day)){
      var wq = weekSteps.filter(function(s){ return s.type === 'hanjaQuiz'; }).length;
      var wm = weekSteps.filter(function(s){ return s.type === 'match'; }).length;
      if(wq < 10 || wq > 12 || wm !== 1) res.review.missing.push({day:day, kind:'weekly', wq:wq, wm:wm, msg:'주간 복습 구성(10~12문항+짝맞추기 1회) 아님'});
      else res.review.weekly_days.push(day);
    }
    var todayHanja = d.items.filter(function(it){ return it.k === 'hanja'; }).map(function(it){ return it.c; });
    var expo = {};
    todayHanja.forEach(function(c){ expo[c] = {a:0, b:0, match:0}; });
    var dayStat = {day:day, steps:q.length, phase1:0, phase2:0, phase3:0, traces:[], primers:[], quiz:(d.quiz||[]).length, replaced:0, dropped:0, meets:0, blocks:0, infer:0};
    q.forEach(function(step, qi){
      if(step.phase === 1) dayStat.phase1++; else if(step.phase === 2) dayStat.phase2++; else if(step.phase === 3) dayStat.phase3++;
      if(!step.phase) res.phase_detail.push({day:day, step:step.type, msg:'phase 없음'});
      switch(step.type){
        case 'concept': {
          var c = DATA.lessons[step.l].concepts[step.i];
          coversTermsInText(c.title + ' ' + c.explain + ' ' + (c.example || ''), covered);
          break;
        }
        case 'review': {
          coversTermsInText(DATA.units[step.u].review.summary[step.i] || '', covered);
          break;
        }
        case 'primer': {
          (step.terms || []).forEach(function(t){ covered[t] = 1; });
          dayStat.primers.push(step.kind);
          break;
        }
        case 'meet': {
          taught[step.char] = 1; allMeets[step.char] = (allMeets[step.char] || 0) + 1; dayStat.meets++;
          break;
        }
        case 'wordIntro': {
          step.w.split('').forEach(function(ch){ if(!taught[ch]) unseen(day, 'wordIntro:' + step.w, ch); });
          wordsSeen[step.w] = 1;
          break;
        }
        case 'idiomStory': case 'idiomMean': {
          step.w.split('').forEach(function(ch){ if(!taught[ch]) unseen(day, step.type + ':' + step.w, ch); });
          wordsSeen[step.w] = 1; idiomsSeen[step.w] = 1;
          break;
        }
        case 'block': {
          step.w.split('').forEach(function(ch){ if(!taught[ch]) unseen(day, 'block:' + step.w, ch); });
          if(!wordsSeen[step.w]) res.target_detail.push({day:day, step:'block', w:step.w, msg:'단어 미리보기 없이 조립'});
          if(step.kind === 'idiom'){ blockIdioms[step.w] = 1; idiomBlocks++; } else { blockWords[step.w] = 1; wordBlocks++; }
          dayStat.blocks++;
          break;
        }
        case 'hanjaQuiz': {
          if(!taught[step.char]) res.target_detail.push({day:day, step:'hanjaQuiz', c:step.char, msg:'안 배운 글자 출제'});
          [step.char].concat(step.dis || []).forEach(function(ch){ if(!taught[ch]) unseen(day, 'hanjaQuiz:' + step.char + '/' + step.dir, ch); });
          if(1 + (step.dis || []).length < 2) res.short_option_quiz.push({day:day, type:'hanjaQuiz', target:step.char, options:[step.char].concat(step.dis || [])});
          recognized[step.char] = 1;
          if(expo[step.char]) expo[step.char][step.dir] = (expo[step.char][step.dir] || 0) + 1;
          break;
        }
        case 'match': {
          (step.pairs || []).forEach(function(p){
            if(step.kind === 'hanja_hun' || step.kind === 'hanja_eum'){
              if(!taught[p[0]]) unseen(day, 'match:' + step.title, p[0]);
              recognized[p[0]] = 1;
              if(expo[p[0]]) expo[p[0]].match++;
            } else if(step.kind === 'word_struct'){
              if(!wordsSeen[p[0]]) res.target_detail.push({day:day, step:'match', w:p[0], msg:'안 배운 단어'});
              p[0].split('').forEach(function(ch){ if(!taught[ch]) unseen(day, 'match:' + p[0], ch); });
              if(!covered[p[1]]) conceptViol(day, p[1], 'match:' + p[0]);
            } else if(step.kind === 'idiom_inner'){
              if(!wordsSeen[p[0]]) res.target_detail.push({day:day, step:'match', w:p[0], msg:'안 배운 성어'});
              p[0].split('').forEach(function(ch){ if(!taught[ch]) unseen(day, 'match:' + p[0], ch); });
            }
          });
          break;
        }
        case 'textbookQuiz': {
          var tq = step.q; var t = tq.t;
          var tgt = tq.char || tq.word || tq.idiom || '';
          if(t === 'hanja_hun' || t === 'hanja_eum' || t === 'hanja_pr'){
            if(!taught[tgt]) res.target_detail.push({day:day, step:t, c:tgt, msg:'안 배운 글자 문제'});
            recognized[tgt] = 1;
          } else {
            if(!wordsSeen[tgt]) res.target_detail.push({day:day, step:t, w:tgt, msg:'안 배운 단어·성어 문제'});
            tgt.split('').forEach(function(ch){ if(charBase(ch) && !taught[ch]) unseen(day, t + ':target:' + tgt, ch); });
          }
          if((tq.options || []).length < 2) res.short_option_quiz.push({day:day, type:t, target:tgt, options:tq.options});
          var seenOpts = {};
          (tq.options || []).forEach(function(o){ if(seenOpts[o]) res.short_option_quiz.push({day:day, type:t + ':dup', target:tgt, options:tq.options}); seenOpts[o] = 1; });
          (tq.options || []).forEach(function(o, i){
            if(i === tq.answer) return;
            if(!optionSafe(t, o, {hanja: taught, words: wordsSeen, idioms: idiomsSeen, covered: covered})){
              if(t === 'hanja_pr' || t === 'vocab_struct') conceptViol(day, o, t + ':' + tgt);
              else unseen(day, t + ':' + tgt, o);
            }
          });
          if(tq._v3){
            res.sanitized_replaced += tq._v3.replaced; res.sanitized_dropped += tq._v3.dropped;
            if(tq._v3.replaced || tq._v3.dropped) res.sanitized_quizzes++;
            dayStat.replaced += tq._v3.replaced; dayStat.dropped += tq._v3.dropped;
          }
          quizCount++;
          break;
        }
        case 'trace': {
          // v4: 세션 필수 따라쓰기 0건이어야 한다
          dayStat.traces.push(step.char);
          res.required_trace_detail.push({day:day, char:step.char, msg:'v4 세션에 필수 따라쓰기(trace)가 남아 있음'});
          break;
        }
        case 'infer': {
          dayStat.infer++;
          res.infer.total++;
          res.infer.by_kind[step.kind] = (res.infer.by_kind[step.kind] || 0) + 1;
          res.infer.by_day[day] = (res.infer.by_day[day] || 0) + 1;
          var ich = step.char;
          if(!taught[ich]) inferIssue(day, ich, step.kind, '안 배운 글자로 유추 카드');
          if(!CHAR_INDEX[ich]) inferIssue(day, ich, step.kind, '교과서 219자 밖 글자');
          var dws = derivedOf(ich);
          if(!dws.length) res.infer.alpha_no_derived.push({day:day, char:ich});
          if(step.kind === 'A'){
            var baseH = CHAR_INDEX[ich] ? CHAR_INDEX[ich].hun : '';
            if((step.options || []).length < 2 || (step.options || []).length > 3) inferIssue(day, ich, 'A', '보기 개수가 2~3개가 아님: ' + (step.options || []).length);
            if(step.options && step.options[step.answer] !== baseH) inferIssue(day, ich, 'A', '정답 라벨이 훈과 다름: ' + (step.options ? step.options[step.answer] : '') + ' / ' + baseH);
            (step.options || []).forEach(function(lbl){
              var cs = HUN_CHARS[lbl] || [];
              var okSeen = cs.some(function(ch){ return taught[ch]; });
              if(!okSeen) res.infer.unseen_options.push({day:day, char:ich, label:lbl});
            });
            (step.words || []).forEach(function(dw){
              if(dws.indexOf(dw) < 0) inferIssue(day, ich, 'A', '파생단어 DB 밖 단어: ' + dw.w);
            });
            if((step.words || []).length < 2) inferIssue(day, ich, 'A', '유추 단어가 2개 미만');
          } else if(step.kind === 'B'){
            var tg = step.target || {};
            var dww = dws.map(function(x){ return x.w; });
            if(dww.indexOf(tg.w) < 0) inferIssue(day, ich, 'B', 'target 이 파생단어 DB 밖: ' + tg.w);
            if(String(tg.ex || '').indexOf(tg.w) < 0) inferIssue(day, ich, 'B', '예문에 target 단어 없음: ' + tg.w);
            if((step.options || []).length < 2) inferIssue(day, ich, 'B', '보기가 2개 미만');
            if(step.options && step.options[step.answer] !== tg.w) inferIssue(day, ich, 'B', '정답 위치 불일치');
            (step.options || []).forEach(function(o){ if(dww.indexOf(o) < 0) inferIssue(day, ich, 'B', '보기가 이 글자의 파생단어가 아님: ' + o); });
            var dup = {}; (step.options || []).forEach(function(o){ if(dup[o]) inferIssue(day, ich, 'B', '보기 중복: ' + o); dup[o] = 1; });
          } else if(step.kind === 'C'){
            var tgc = step.target || {};
            var dwwc = dws.map(function(x){ return x.w; });
            if(dwwc.indexOf(tgc.w) < 0) inferIssue(day, ich, 'C', 'target 이 파생단어 DB 밖: ' + tgc.w);
            if(String(tgc.ex || '').indexOf(tgc.w) < 0) inferIssue(day, ich, 'C', '예문에 target 단어 없음: ' + tgc.w);
            if(!(step.words && step.words.length)) inferIssue(day, ich, 'C', '파생단어 목록 없음');
          } else {
            inferIssue(day, ich, step.kind, '알 수 없는 유추 유형');
          }
          break;
        }
      }
    });
    todayHanja.forEach(function(c){
      var e = expo[c] || {};
      if(!(e.a >= 1 && e.b >= 1) || ((e.a || 0) + (e.b || 0) + (e.match || 0)) < 3) res.exposure_fail.push({day:day, char:c, a:e.a||0, b:e.b||0, match:e.match||0});
    });
    res.days.push(dayStat);
  }
  for(var dd2 = 1; dd2 <= DATA.days.length; dd2++){ if(!res.infer.by_day[dd2]) res.infer.missing_days.push(dd2); }
  res.unseen_distractor_count = res.unseen_detail.length + res.infer.unseen_options.length;
  res.required_trace_count = res.required_trace_detail.length;
  res.write_before_meet_count = 0;
  res.meet_without_trace_count = 0;
  res.legacy_write_before_recognize_count = res.write_detail.length;
  res.write_before_recognize_count = res.write_detail.length;
  res.concept_violation_count = res.concept_detail.length;
  res.phase_order_violation_count = res.phase_detail.length;
  res.target_unseen_count = res.target_detail.length;
  res.exposure_fail_count = res.exposure_fail.length;
  res.short_option_quiz_count = res.short_option_quiz.length;
  res.violation_count = res.unseen_distractor_count + res.required_trace_count + res.concept_violation_count + res.phase_order_violation_count + res.target_unseen_count + res.exposure_fail_count + res.short_option_quiz_count;
  res.review.warmup_day_count = res.review.warmup_days.length;
  res.review.weekly_day_count = res.review.weekly_days.length;
  res.review.missing_count = res.review.missing.length;
  res.review.position_violation_count = res.review.position_violation.length;
  res.review.unseen_count = res.review.unseen.length;
  res.review_violation_count = res.review.missing_count + res.review.position_violation_count + res.review.write_steps + res.review.unseen_count;
  res.violation_count += res.review_violation_count;
  // v4: 🔍 단어 탐정 감사 합계
  res.infer.issues_count = res.infer.issues.length;
  res.infer.unseen_options_count = res.infer.unseen_options.length;
  res.infer.missing_days_count = res.infer.missing_days.length;
  res.infer.alpha_no_derived_count = res.infer.alpha_no_derived.length;
  res.infer_violation_count = res.infer.issues_count + res.infer.unseen_options_count + res.infer.missing_days_count;
  res.violation_count += res.infer_violation_count;
  // v4.2: 예문 필수 게이트 감사 합계
  if(res.sentence_gate.min_per_day === 99) res.sentence_gate.min_per_day = 0;
  res.sentence_gate.issues_count = res.sentence_gate.issues.length;
  res.sentence_gate_violation_count = res.sentence_gate.issues_count;
  res.violation_count += res.sentence_gate_violation_count;

  // 교과서 누락 0건 확인
  var dayWordItems = []; var dayIdiomItems = {};
  DATA.days.forEach(function(dd){ dd.items.forEach(function(it){ if(it.k === 'word') dayWordItems.push(it.w); else if(it.k === 'idiom') dayIdiomItems[it.w] = 1; }); });
  var wordItemUnique = {}; dayWordItems.forEach(function(w){ wordItemUnique[w] = 1; });
  var missingChars = DICT_LIST.filter(function(c){ return !allMeets[c]; });
  var missingWords = Object.keys(wordItemUnique).filter(function(w){ return !blockWords[w]; });
  var missingIdioms = Object.keys(dayIdiomItems).filter(function(w){ return !blockIdioms[w]; });
  var vocabUnique = {};
  VOCAB_LIST.forEach(function(v){ vocabUnique[v.w] = 1; });
  var idiomVocab = VOCAB_LIST.filter(function(v){ return v.t === 'idiom'; }).map(function(v){ return v.w; });
  res.content = {
    dictChars: DICT_LIST.length, charsMet: DICT_LIST.length - missingChars.length, missingChars: missingChars,
    textbookHanjaTotal: DICT_LIST.length,
    extraWordChars: Object.keys(allMeets).filter(function(c){ return !CHAR_INDEX[c]; }).sort(),
    vocabTotal: VOCAB_LIST.length, vocabUnique: Object.keys(vocabUnique).length, vocabWords: Object.keys(vocabUnique).filter(function(w){ return vocabTypeOf(w) !== 'idiom'; }).length,
    idiomVocabTotal: idiomVocab.length,
    wordItemOccurrences: dayWordItems.length, uniqueWordItems: Object.keys(wordItemUnique).length, wordBlocks: wordBlocks, missingWords: missingWords,
    idiomCount: Object.keys(dayIdiomItems).length, idiomBlocks: idiomBlocks, missingIdioms: missingIdioms,
    textbookQuizQuestions: quizCount,
    traceSteps: res.days.reduce(function(a, x){ return a + x.traces.length; }, 0),
    traceRequiredReps: 0,
    totalWritesRequired: 0,
    meetsTotal: res.days.reduce(function(a, x){ return a + x.meets; }, 0),
    meetsWithoutTraceHighStroke: res.high_stroke_meet_detail.length,
    inferTotal: res.infer.total,
    daysWithInfer: Object.keys(res.infer.by_day).length,
    daysMissingPhase: res.days.filter(function(x){ return !(x.phase1 > 0 && x.phase2 > 0); }).map(function(x){ return x.day; })
  };

  // v4: 파생단어 DB 감사
  var dstat = {charCount: Object.keys(DERIVED).length, coreTotal: DICT_LIST.length, coreCovered: 0, extraCovered: 0, missingCore: [], missingExtra: [], wordCount: 0,
    subwayTagged: 0, lawTagged: 0, lifeTagged: 0, uniqueSubway: 0, uniqueLaw: 0, lowWords: [], badPos: []};
  var subSet = {}, lawSet = {};
  function tallyDerived(c, isCore){
    var ws = derivedOf(c);
    if(!ws.length){ if(isCore) dstat.missingCore.push(c); else dstat.missingExtra.push(c); return; }
    if(isCore) dstat.coreCovered++; else dstat.extraCovered++;
    if(ws.length < 2) dstat.lowWords.push({char:c, n:ws.length});
    ws.forEach(function(dw){
      dstat.wordCount++;
      if(dw.tag === 'subway'){ dstat.subwayTagged++; subSet[dw.w] = 1; }
      else if(dw.tag === 'law'){ dstat.lawTagged++; lawSet[dw.w] = 1; }
      else dstat.lifeTagged++;
      if(dw.w.charAt(dw.pos) === undefined) dstat.badPos.push({char:c, word:dw.w});
    });
  }
  DICT_LIST.forEach(function(c){ tallyDerived(c, true); });
  Object.keys(WORD_EXTRA).forEach(function(c){ tallyDerived(c, false); });
  dstat.uniqueSubway = Object.keys(subSet).length;
  dstat.uniqueLaw = Object.keys(lawSet).length;
  res.derived = dstat;
  return res;
}
function vocabTypeOf(w){
  for(var i=0;i<VOCAB_LIST.length;i++){ if(VOCAB_LIST[i].w === w) return VOCAB_LIST[i].t; }
  return 'word';
}

/* ---------- test hooks ---------- */
window.__hanmunTest = {
  getState: function(){
    return {
      curView: curView,
      sess: sess ? {mode: sess.mode, day: sess.day, idx: sess.idx, queueLen: sess.queue.length, finished: sess.finished, xp: sess.xp, combo: sess.combo, bestCombo: sess.bestCombo, firstTry: sess.firstTry, queue: sess.queue.map(function(s){ return s.type + (s.retry ? '*r' + (s.retryCount || 0) : '') + ':' + s.uid; })} : null,
      srs: Object.keys(srsState.chars), stamps: stampState.stamps, prog: progState, sheetOpen: !!sheetS, noteCount: noteState.length, notes: noteState
    };
  },
  debugStep: function(){
    if(!sess || !sess.cur) return null;
    var step = sess.cur.step; var st = step.st || {};
    var out = {type: step.type, uid: step.uid, retry: !!step.retry, retryCount: step.retryCount || 0, solved: !!st.solved, revealed: !!st.revealed, done: !!st.done, skipped: !!st.skipped, wrongCount: st.wrongCount || 0, retryScheduled: !!st._retryScheduled};
    if(step.type === 'hanjaQuiz' || step.type === 'textbookQuiz'){ var info = getQuizInfo(step); out.answer = info.answer; out.options = info.options; }
    if(step.type === 'infer'){ out.kind = step.kind; out.options = step.options || null; out.answer = (typeof step.answer === 'number') ? step.answer : null; out.words = (step.words || []).map(function(x){ return x.w; }); out.target = step.target || null; out.memoOpen = !!st.memoOpen; out.memoSaved = !!st.memoSaved; out.memoMsg = st.memoMsg || ''; out.memoText = st.memoText || ''; out.memoBadge = st.memoBadge || null; out.sentenceRequired = isRequiredSentenceStep(step); out.sentenceGateReady = sentenceGateReady(st); out.memoSavedText = st.memoSavedText || ''; }
    if(step.type === 'block'){ var v = blockVocab(step); out.word = v.word; out.pool = st.pool ? st.pool.map(function(t){ return t.ch; }) : null; out.placed = st.placed || []; out.hintTile = st.hintTile; }
    if(step.type === 'trace'){ out.char = step.char; out.n = st.n; out.strokes = st.strokes || 0; out.msg = st.msg || ''; out.rep = st.rep || 0; out.writerRep = st.writerRep || 0; out.xpReps = st.xpReps || 0; }
    if(step.type === 'meet'){ out.meetDone = !!st.meetDone; out.meetWatched = meetWatched(step, st); out.listenDone = meetListenDone(step, st); out.ready = meetReady(step, st); }
    if(step.type === 'match'){ out.pairs = step.pairs; out.matched = st.matched ? Object.keys(st.matched) : []; }
    if(step.reviewKind) out.reviewKind = step.reviewKind;
    if(step.type === 'meet' || step.type === 'hanjaQuiz' || step.type === 'trace') out.char = out.char || step.char;
    return out;
  },
  startDay: startDay,
  startReviewSession: startReviewSession,
  startEyesReviewSession: startEyesReviewSession,
  getEyesInfo: function(){ var i = eyesSeenInfo(); return {pool: i.pool.length, upto: i.upto, sample: i.pool.slice(0, 6)}; },
  openStrokeSheet: openStrokeSheet,
  closeSheet: closeSheet,
  switchSheetMode: switchSheetMode,
  getSheet: function(){ return sheetS ? {char:sheetS.char, mode:sheetS.mode, n:sheetS.n, done:sheetS.done, skipped:sheetS.skipped, strokes:sheetS.strokes, speed:sheetS.speed, idx:sheetS.idx, hasWriter: !!sheetS.writer, msg:sheetS.msg, writerPos: sheetS.writer ? currentStrokeIndex(sheetS.writer) : -1} : null; },
  getSheetWriter: function(){ return sheetS ? sheetS.writer : null; },
  getWriter: function(){ return sess && sess.cur ? (sess.cur.writer || sess.cur.meetWriter || null) : null; },
  getMeetInfo: function(){
    if(!sess || !sess.cur || sess.cur.step.type !== 'meet') return null;
    var step = sess.cur.step, st = ensureSt(step);
    var c = $('meetCount'), r = $('meetReplay'), h = $('meetHint'), b = $('gbar') ? $('gbar').querySelector('button') : null;
    var cheer = $('readCheer'); var gcheer = $('gbarMeetCheer');
    return {char: step.char, n: strokeCount(step.char), count: c ? c.textContent : null, hint: h ? h.textContent : null, replayDisabled: r ? r.disabled : null,
      done: !!st.meetDone, watched: meetWatched(step, st), listenDone: meetListenDone(step, st), ready: meetReady(step, st),
      cheer: cheer ? !cheer.classList.contains('hidden') : null, gbarCheer: gcheer ? gcheer.textContent : null,
      bar: b ? {text:b.textContent, disabled:b.disabled, cls:b.className} : null};
  },
  getTraceInfo: function(){
    if(!sess || !sess.cur || sess.cur.step.type !== 'trace') return null;
    var step = sess.cur.step, st = ensureSt(step);
    var dots = document.querySelectorAll('#repDots .rep-dot'), arr = [];
    for(var i=0;i<dots.length;i++) arr.push(dots[i].textContent + '|' + dots[i].className);
    var b = $('gbar') ? $('gbar').querySelector('button') : null;
    return {char: step.char, n: st.n, rep: st.rep || 0, done: !!st.done, repTitle: $('repTitle') ? $('repTitle').textContent : null, dots: arr, count: $('traceCount') ? $('traceCount').textContent : null, msg: $('traceMsg') ? $('traceMsg').textContent : null, hasSkip: !!document.querySelector('[data-act="trace:skip"]'), guide: $('guideLine') ? $('guideLine').textContent : null, writerRep: st.writerRep || 0, bar: b ? {text:b.textContent, disabled:b.disabled, cls:b.className} : null};
  },
  getBadgeInfo: function(which){
    var ids = snumIds(which || 'trace'), stage = $(ids.stage), svg = $(ids.svg);
    if(!stage || !svg) return null;
    var sn = stage._snum || null, L = sn ? sn.layout : null;
    var gs = svg.querySelectorAll('g.snum'), vis = [], cur = [], boxes = [];
    for(var i=0;i<gs.length;i++){
      var cls = gs[i].getAttribute('class') || '';
      var idx = parseInt(gs[i].getAttribute('data-i'), 10);
      if(cls.indexOf('show') >= 0) vis.push(idx + 1);
      if(cls.indexOf('cur') >= 0) cur.push(idx + 1);
    }
    if(L){ for(var j=0;j<L.n;j++) boxes.push({i:j+1, x:Math.round(L.pts[j].x*10)/10, y:Math.round(L.pts[j].y*10)/10, sx:Math.round(L.starts[j].x*10)/10, sy:Math.round(L.starts[j].y*10)/10}); }
    return {char: L ? L.char : null, n: L ? L.n : 0, k: sn ? sn.k : null, mode: sn ? sn.mode : null, visible: vis, current: cur, hasLayout: !!L, svgPointerEvents: window.getComputedStyle(svg).pointerEvents, r: L ? L.base : null, layoutR: L ? L.layoutR : null, fs: L ? L.fs : null, boxes: boxes};
  },
  meetReplay: onMeetReplay,
  dictCount: function(){ return DICT_LIST.length; },
  dictByStation: function(){ return DICT_BY_STATION; },
  strokeDataCount: function(){ var n = 0; DICT_LIST.forEach(function(c){ if(HZ[c]) n++; }); return n; },
  missingStroke: function(){ return DICT_LIST.filter(function(c){ return !HZ[c]; }); },
  srsCount: srsCount,
  goHome: goHome,
  goDict: function(){ go('dict'); },
  addSrsTest: function(c){ addSrsChar(c); },
  resetAllTest: function(){ stampState = {v:1, stamps:{}}; progState = {v:1, perf:{journal:0, formation:0}, lastDayDone:null, xp:0, metSeen:{}, metListened:{}, noteBonus:{}}; srsState = {v:2, chars:{}, updated:null}; noteState = []; saveNote(); saveStamp(); saveProg(); saveSrs(); },
  traceHintText: traceHintText,
  HZ: HZ,
  CHAR_INDEX: CHAR_INDEX,
  /* ---- 테스트 드라이버 (화면에는 안 보임) ---- */
  next: function(){ onSessionNext(); },
  answer: function(i){ if(sess && sess.cur && (sess.cur.step.type === 'hanjaQuiz' || sess.cur.step.type === 'textbookQuiz')) onChoice(i); else if(subS) onSubqChoice(i); },
  inferChoice: function(i){ onInferChoice(i); },
  inferMemo: function(){ onInferMemo(); },
  inferSave: function(){ onInferSave(); },
  setMemoText: function(t){ if(sess && sess.cur && sess.cur.step.type === 'infer'){ ensureSt(sess.cur.step).memoText = String(t || ''); var el = $('memoInput'); if(el) el.value = String(t || ''); } },
  getInferInfo: function(){
    if(!sess || !sess.cur || sess.cur.step.type !== 'infer') return null;
    var step = sess.cur.step, st = ensureSt(step);
    var b = $('gbar') ? $('gbar').querySelector('button') : null;
    return {char: step.char, kind: step.kind, solved: !!st.solved, revealed: !!st.revealed, target: step.target || null, words: step.words || [], options: step.options || null, answer: (typeof step.answer === 'number') ? step.answer : null,
      picks: st.picks || [], memoOpen: !!st.memoOpen, memoSaved: !!st.memoSaved, memoMsg: st.memoMsg || '', memoText: st.memoText || '', hasMemoInput: !!$('memoInput'), hasBonusPreview: !!$('memoBonusPreview'),
      required: isRequiredSentenceStep(step), sentenceGateReady: sentenceGateReady(st), memoCharCount: memoCharCount(st.memoText || ''), memoMinChars: SENTENCE_MIN_CHARS, memoSavedText: st.memoSavedText || '', memoWordPraise: !!st.memoWordPraise, memoGuide: $('memoGuide') ? $('memoGuide').textContent : null, memoPlaceholder: $('memoInput') ? $('memoInput').getAttribute('placeholder') : null,
      bonusAlready: sentenceGateTarget(step) ? noteHasBonus(step.char, sentenceGateTarget(step).w) : false, label: document.querySelector('#viewSession .q-label') ? document.querySelector('#viewSession .q-label').textContent : null,
      prompt: document.querySelector('#viewSession .q-prompt') ? document.querySelector('#viewSession .q-prompt').textContent : null,
      sentence: document.querySelector('#viewSession .infer-sentence .ex-ko') ? document.querySelector('#viewSession .infer-sentence .ex-ko').textContent : null,
      bar: b ? {text:b.textContent, disabled:b.disabled, cls:b.className} : null};
  },
  getNoteState: function(){ return {count: noteState.length, notes: noteState.slice(), badge: noteBadgeText(), bonusKeys: Object.keys(progState.noteBonus || {})}; },
  getConfettiInfo: function(){ var c = $('confettiLayer'); var b = $('celebrateBanner'); return {canvas: !!c, banner: b ? b.textContent : null, bannerVisible: !!(b && b.parentNode)}; },
  openNote: noteModal,
  getMemoInputValue: function(){ var el = $('memoInput'); return el ? el.value : null; },
  blockTile: function(i){ onBlockTile(i); },
  blockHint: function(){ onBlockHint(); },
  matchTap: function(side, i){ onMatchTap(side, i); },
  reveal: function(){ onReveal(); },
  traceHint: function(){ onTraceHint(); },
  traceSkip: function(){ onTraceSkip(); },
  sheetSkip: function(){ sheetSkip(); },
  sheetHint: function(){ sheetHint(); },
  getSheetBadgeInfo: function(){ return this.getBadgeInfo('sheet'); },
  sheetNav: function(dir){ sheetNav(dir); },
  sheetReplay: function(){ if(sheetS){ if(sheetS.mode === 'anim') startSheetAnim(); else startSheetTrace(); } },
  sheetSpeed: function(sp){ if(sheetS && sheetS.speed !== sp){ sheetS.speed = sp; sheetS.msg = ''; sheetS.msgCls = ''; renderSheet(); } },
  restChoice: function(i){ onRestChoice(i); },
  modalClose: function(){ closeModal(); },
  guide: guideModal,
  settings: settingsModal,
  perfStart: function(mode){ if(mode === 'formation') startFormation(); else startJournal(); },
  perfNext: onPerfNext,
  perfChoice: onPerfChoice,
  simulateStroke: function(strokeIdx, opts){
    opts = opts || {};
    var w = null;
    if(curView === 'session' && sess && sess.cur && sess.cur.writer) w = sess.cur.writer;
    else if(sheetS && sheetS.writer) w = sheetS.writer;
    if(!w) return {ok:false, why:'no writer'};
    if(!w._character || !w._positioner) return {ok:false, why:'not ready'};
    var svg = w.target && w.target.node; if(!svg) return {ok:false, why:'no svg'};
    var ch = w._character.symbol; var data = HZ[ch];
    var med = data && data.medians ? data.medians[strokeIdx] : null;
    if(!med) return {ok:false, why:'no median'};
    var pos = w._positioner; var rect = svg.getBoundingClientRect();
    function ext(p){ return {x: rect.left + pos.xOffset + pos.scale * p[0], y: rect.top + pos.height - pos.yOffset - pos.scale * p[1]}; }
    function fire(target, type, pt){ target.dispatchEvent(new MouseEvent(type, {bubbles:true, cancelable:true, clientX:pt.x, clientY:pt.y, view:window})); }
    var pts = [];
    var stepN = opts.step || 3;
    for(var i=0;i<med.length;i+=stepN) pts.push(ext(med[i]));
    if(pts.length === 0 || pts[0].x !== ext(med[0]).x) pts.unshift(ext(med[0]));
    pts.push(ext(med[med.length-1]));
    fire(svg, 'mousedown', pts[0]);
    for(var j=1;j<pts.length;j++) fire(svg, 'mousemove', pts[j]);
    fire(document, 'mouseup', pts[pts.length-1]);
    return {ok:true, char:ch, strokeIdx:strokeIdx, points:pts.length};
  },
  simulateWrongStroke: function(){
    var w = null;
    if(curView === 'session' && sess && sess.cur && sess.cur.writer) w = sess.cur.writer;
    else if(sheetS && sheetS.writer) w = sheetS.writer;
    if(!w) return {ok:false, why:'no writer'};
    if(!w._character || !w._positioner) return {ok:false, why:'not ready'};
    var svg = w.target && w.target.node; if(!svg) return {ok:false, why:'no svg'};
    var pos = w._positioner; var rect = svg.getBoundingClientRect();
    function ext(p){ return {x: rect.left + pos.xOffset + pos.scale * p[0], y: rect.top + pos.height - pos.yOffset - pos.scale * p[1]}; }
    function fire(target, type, pt){ target.dispatchEvent(new MouseEvent(type, {bubbles:true, cancelable:true, clientX:pt.x, clientY:pt.y, view:window})); }
    var pts = [ext([120, 120]), ext([200, 140]), ext([300, 150]), ext([420, 150])];
    fire(svg, 'mousedown', pts[0]);
    for(var j=1;j<pts.length;j++) fire(svg, 'mousemove', pts[j]);
    fire(document, 'mouseup', pts[pts.length-1]);
    return {ok:true};
  },
  getCurrentHit: function(){ return $('traceCount') ? $('traceCount').textContent : null; },
  getTraceMsg: function(){ return $('traceMsg') ? $('traceMsg').textContent : null; },
  getSheetMsg: function(){ return $('sheetMsg') ? $('sheetMsg').textContent : null; },
  getSheetCount: function(){ return $('sheetCount') ? $('sheetCount').textContent : null; },
  getProgFill: function(){ return $('gProgFill') ? $('gProgFill').style.width : null; },
  getComboText: function(){ return $('gCombo') ? $('gCombo').textContent : null; },
  getXpText: function(){ return $('gXp') ? $('gXp').textContent : null; },
  getBarText: function(){ var b = $('gbar') ? $('gbar').querySelector('button') : null; return b ? {text:b.textContent, disabled:b.disabled} : null; },
  getFinishHtml: function(){ return $('viewSession') ? $('viewSession').textContent.slice(0,300) : null; },
  /* ---- v2.1: 어절별 노란 추적 + 듣기 완료 게이트 검증용 ---- */
  rates: function(){ return {main: RATE_MAIN, slow: RATE_SLOW}; },
  sayPart: function(part, rate){ return sayPart(part, rate); },
  getReading: function(){
    var now = document.querySelector('#viewSession .word-tok.now');
    var toks = document.querySelectorAll('#viewSession .word-tok');
    var step = (sess && sess.cur) ? sess.cur.step : null;
    var tr = activeSpeech && activeSpeech.track ? activeSpeech.track : null;
    return {
      now: now ? now.textContent : null,
      nowCount: document.querySelectorAll('#viewSession .word-tok.now').length,
      tokenCount: toks.length,
      talking: !!activeSpeech,
      active: !!activeSpeech,
      rate: activeSpeech ? activeSpeech.rate : null,
      saying: activeSpeech ? activeSpeech.text : null,
      boundarySeen: tr ? tr.boundarySeen() : false,
      trackTotalMs: tr ? tr.totalMs : null,
      trackMapped: tr ? tr.mappedCount : null,
      listened: !!(step && step.st && step.st.listened),
      gate: isReadGateStep(step),
      cheer: $('readCheer') ? !$('readCheer').classList.contains('hidden') : null
    };
  },
  getTokens: function(part){
    part = part || 'main';
    return collectSayTokens(part).map(function(el){ return el.textContent; });
  },
  gotoStep: function(pred){
    if(!sess) return -1;
    for(var i=Math.max(0, sess.idx);i<sess.queue.length;i++){
      var st = sess.queue[i];
      if((typeof pred === 'function' && pred(st)) || (typeof pred === 'string' && st.type === pred)){ sess.idx = i; renderStep(false); return i; }
    }
    return -1;
  },
  /* ---- v3: 3단계 배지 + 전수 감사 ---- */
  auditV3: auditV4All,
  auditV4: auditV4All,
  getPhase: function(){
    if(!sess || !sess.cur) return null;
    var step = sess.cur.step;
    var b = $('phaseBadge');
    return {phase: step.phase || null, type: step.type, badge: b ? b.textContent : null, cls: b ? b.className : null};
  },
  getQueueSummary: function(){
    if(!sess) return null;
    return sess.queue.map(function(s){ return {uid:s.uid, type:s.type, phase:s.phase, char:s.char, w:s.w, l:s.l, kind:s.kind, dir:s.dir, retry:!!s.retry, reviewKind:s.reviewKind || null, reviewIdx:s.reviewIdx || null}; });
  },
  dumpAllQueues: function(){
    var out = [];
    for(var day = 1; day <= DATA.days.length; day++){
      var q = buildDayQueue(day);
      out.push({day:day, steps: q.map(function(s){
        var o = {type:s.type, phase:s.phase};
        if(s.reviewKind) o.reviewKind = s.reviewKind;
        if(s.type === 'meet') o.char = s.char;
        if(s.type === 'hanjaQuiz'){ o.char = s.char; o.dir = s.dir; o.dis = s.dis || []; }
        if(s.type === 'match'){ o.kind = s.kind; o.pairs = s.pairs; }
        if(s.type === 'block' || s.type === 'wordIntro' || s.type === 'idiomMean' || s.type === 'idiomStory'){ o.w = s.w; o.kind = s.kind; }
        if(s.type === 'textbookQuiz'){ o.q = {t:s.q.t, char:s.q.char, word:s.q.word, idiom:s.q.idiom, options:s.q.options, answer:s.q.answer}; }
        if(s.type === 'trace') o.char = s.char;
        if(s.type === 'infer'){ o.char = s.char; o.kind = s.kind; o.target = s.target ? s.target.w : null; o.options = s.options || null; o.wordTags = s.kind === 'A' ? (s.words || []).map(function(x){ return x.tag; }) : [s.target ? s.target.tag : '']; o.targetTag = s.target ? s.target.tag : null; o.answer = (typeof s.answer === 'number') ? s.answer : null; o.sentenceRequired = !!s.sentenceRequired; }
        if(s.type === 'primer') o.terms = s.terms;
        if(s.type === 'concept') o.concept = s.l + '#' + s.i;
        if(s.type === 'review') o.review = s.u + '#' + s.i;
        return o;
      })});
    }
    return out;
  }
};
})();
