/* ===================== STORAGE ===================== */
const KEY = "mytraining.v1";
const clone = o => JSON.parse(JSON.stringify(o));
const isObj = o => !!o && typeof o === "object" && !Array.isArray(o);
let DB, EX = {};

/* DB.logs[date][exId][setIdx] = {done, kg, reps}
   DB.sess[date]  = what the workout looked like that day {w, ex, sets, deload}, so later plan edits don't rewrite history
   DB.swap[date]  = a different workout chosen for that day
   DB.extras[date] = {warmup, finisher, walk, flow}
   DB.unsaved = true when something was logged after the last backup
   DB.swims = list of swims, see swim.js
   DB.plan = {ex, workouts, week} */
function normalise(d){
  d = isObj(d) ? d : {};
  ["logs","sess","swap","extras","settings"].forEach(k => { if (!isObj(d[k])) d[k] = {}; });
  if (!isObj(d.plan)) d.plan = {};
  d.swims = cleanSwims(d.swims);
  if (!isObj(d.prev) || !isObj(d.prev.plan) || !isObj(d.prev.plan.workouts)) delete d.prev;
  d.plan.ex = Object.assign(clone(DEFAULT_EX), isObj(d.plan.ex) ? d.plan.ex : {});
  if (!isObj(d.plan.workouts)) d.plan.workouts = clone(DEFAULT_WORKOUTS);
  if (!Array.isArray(d.plan.week) || d.plan.week.length !== 7) d.plan.week = DEFAULT_WEEK.slice();
  Object.values(d.plan.workouts).forEach(w => { w.ex = (Array.isArray(w.ex) ? w.ex : []).filter(id => d.plan.ex[id]); });
  d.settings = Object.assign({voice:true, beeps:true, tempo:"rp", maxKg:24, step:"auto"}, d.settings);
  return d;
}
function load(){
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch(e){}
  DB = normalise(d);
  buildEX();
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; } catch(e){ toast("Couldn't save. Is your phone's storage full?"); return false; } }

/* ===================== HELPERS ===================== */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const iso = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parseIso = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate()+n); return iso(d); };
const todayIso = () => iso(new Date());
const fmtDate = s => parseIso(s).toLocaleDateString(undefined, {weekday:"short", day:"numeric", month:"short"});
const fmtShort = s => parseIso(s).toLocaleDateString(undefined, {day:"numeric", month:"short"});
const fmtNum = n => String(Math.round(n*10)/10);
const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isNaN(n) || n < 0 ? null : n; };
const DAYNAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const YT = q => "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
const shortName = s => String(s).replace(/\s*\(.*?\)/g, "").split(/[,:] /)[0].trim();
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2400); }
const isStandalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

let tab = "today", viewDate = todayIso(), progEx = null, progMetric = "top";

/* ===================== TRAINING BLOCK =====================
   6-week blocks: start further from failure, finish closer, then deload (about half the sets).
   Weeks run Monday to Sunday. */
const BLOCK_WEEKS = 6;
const RIR_BY_WEEK = [3, 3, 2, 2, 1, null];
function mondayOf(s){ const d = parseIso(s); d.setDate(d.getDate() - (d.getDay()+6)%7); return iso(d); }
function blockStart(){
  if (!isObj(DB.block) || !DB.block.start){ DB.block = {start: mondayOf(todayIso())}; save(); }
  return DB.block.start;
}
function blockWeek(date){
  const w = Math.round((parseIso(mondayOf(date)) - parseIso(blockStart())) / 604800000);
  return ((w % BLOCK_WEEKS) + BLOCK_WEEKS) % BLOCK_WEEKS + 1;
}
/* The saved shape of a past workout, or of today's if the plan was changed after it was started */
const pastSess = date => { const s = DB.sess[date]; return s && (date < todayIso() || s.keep) ? s : null; };
const isDeload = date => { const s = pastSess(date); return s ? !!s.deload : blockWeek(date) === BLOCK_WEEKS; };
function blockInfo(date){
  const week = blockWeek(date), rir = RIR_BY_WEEK[week-1];
  if (isDeload(date) || rir == null) return {week, deload:true, cue:"easy week: stop with 3 or more reps left",
    line:`Week ${week} of ${BLOCK_WEEKS} · <b>Easy week (deload)</b>: about half the sets, same weights, nothing hard. A new block starts next week.`};
  const r = `${rir} rep${rir>1?"s":""}`;
  return {week, deload:false, cue:`stop with about ${r} left in you`,
    line:`Week ${week} of ${BLOCK_WEEKS} · stop each set with about <b>${r} left</b> in you${week===5?" (hardest week, easy week next)":""}`};
}

/* ===================== EXERCISES =====================
   EX[id] is the plan's exercise plus display text. EX[id].sets is the number of sets for the day being shown. */
let setsDate = todayIso();
function repText(e){
  if (e.rounds) return "30 s on / 30 s off each move";
  if (e.open) return "as many clean reps as you can";
  const r = e.lo === e.hi ? String(e.hi) : `${e.lo}–${e.hi}`;
  return r + (e.unit === "reps" ? "" : " " + e.unit) + (e.per ? " each " + e.per : "");
}
function buildEX(){
  EX = {};
  Object.entries(DB.plan.ex).forEach(([id, p]) => {
    const e = Object.assign({}, p, {baseSets:p.sets, bw:p.load === "bw", reps:repText(p), url:p.q ? YT(p.q) : ""});
    delete e.sets;
    Object.defineProperty(e, "sets", {get(){
      const s = pastSess(setsDate);
      if (s && s.sets && s.sets[id]) return s.sets[id];
      return isDeload(setsDate) ? Math.max(1, Math.round(p.sets/2)) : p.sets;
    }});
    EX[id] = e;
  });
}

/* ===================== WHAT'S ON FOR A DAY ===================== */
function sessionFor(date){
  const s = pastSess(date);
  const known = k => DB.plan.workouts[k] || OFFDAYS[k];
  const w = s ? s.w : known(DB.swap[date]) ? DB.swap[date] : DB.plan.week[parseIso(date).getDay()];
  const wo = DB.plan.workouts[w];
  if (s) return {w, type:s.name || (wo ? wo.name : "Workout"), ex:s.ex.filter(id => EX[id]), finisher:wo ? wo.finisher : ""};
  if (wo) return {w, type:wo.name, ex:wo.ex, finisher:wo.finisher || "", note:"No exercises here yet. Add some on the Plan tab."};
  const off = OFFDAYS[w] || OFFDAYS.rest;
  return {w: OFFDAYS[w] ? w : "rest", type:off.name, ex:[], note:off.note};
}
/* Remember the shape of the workout whenever something is logged */
function touchSession(date){
  if (pastSess(date)) return;
  const s = sessionFor(date); if (!s.ex.length) return;
  const was = setsDate; setsDate = date;
  const sets = {}; s.ex.forEach(id => sets[id] = EX[id].sets);
  DB.sess[date] = {w:s.w, name:s.type, ex:s.ex.slice(), sets, deload:isDeload(date)};
  setsDate = was;
}
function setLog(date, id, i){
  const L = DB.logs[date] = DB.logs[date] || {};
  const S = L[id] = L[id] || {};
  return S[i] = S[i] || {};
}
const doneSets = (date, id) => Object.values((DB.logs[date] || {})[id] || {}).filter(s => s && s.done);
const loggedDates = () => Object.keys(DB.logs).filter(d => Object.keys(DB.logs[d]).some(id => doneSets(d, id).length)).sort();

/* ===================== PROGRESSION =====================
   Top of the rep range on every set -> go heavier next time. Easy-week sessions never count. */
function stepUp(kg){
  const s = DB.settings.step;
  const inc = s === "auto" ? (kg === 0 ? 2 : kg < 10 ? 1 : 2) : Number(s) || 1;
  return Math.min(Number(DB.settings.maxKg) || 24, kg + inc);
}
function suggestFor(id, before){
  const e = EX[id];
  if (!e || e.rounds) return null;
  const easy = isDeload(before), max = Number(DB.settings.maxKg) || 24;
  const dates = Object.keys(DB.logs).filter(d => d < before && !isDeload(d)).sort().reverse();
  for (const d of dates){
    const sets = doneSets(d, id);
    if (!sets.length) continue;
    const u = e.unit === "reps" ? "" : " " + e.unit;
    if (e.bw){
      const r = sets.map(s => num(s.reps)).filter(v => v != null); if (!r.length) continue;
      const txt = r.join(", ") + u, top = r.every(v => v >= e.hi);
      if (easy) return {bw:true, short:`last ${txt}, take it easy`, msg:`Last time: ${txt}. Easy week, so no need to beat it.`};
      return top ? {bw:true, up:true, short:`last ${txt}: make it harder`, msg:`Last time: ${txt}. You've topped the range, so try a harder version or raise the target on the Plan tab.`}
                 : {bw:true, short:`last ${txt}`, msg:`Last time: ${txt}. See if you can beat one of those.`};
    }
    const w = sets.filter(s => num(s.kg) != null);
    if (!w.length) continue;
    const kg = Math.max(...w.map(s => num(s.kg)));
    const at = w.filter(s => num(s.kg) === kg), reps = at.map(s => num(s.reps));
    const K = fmtNum(kg), last = `Last time: ${reps.map(r => r == null ? "?" : r).join(", ")}${u} at ${K} kg.`;
    if (easy) return {kg, short:`easy week: ${K} kg`, msg:`${last} Easy week: keep ${K} kg, do fewer sets and leave 3 or more reps in you.`};
    if (reps.some(r => r == null)) return {kg, short:`${K} kg, log your reps`, msg:`${last} Log your reps so I can tell when to go heavier.`};
    if (!(at.length >= Math.min(e.baseSets, 3) && reps.every(r => r >= e.hi)))
      return {kg, short:`stay ${K} kg, aim for ${e.hi}${u}`, msg:`${last} Stay at ${K} kg and aim for ${e.hi}${u} on every set.`};
    if (kg >= max) return {kg, maxed:true, short:`${K} kg is your heaviest: go slow`, msg:`${last} That's your heaviest dumbbell. Lower extra slowly (4 s) or add reps.`};
    const next = stepUp(kg);
    return {kg:next, up:true, short:`↑ go up to ${fmtNum(next)} kg`, msg:`${last} Time to go up: ${fmtNum(next)} kg.`};
  }
  return null;
}
/* Heaviest weight (or most reps for bodyweight) before a date */
function bestBefore(id, date){
  const k = EX[id].bw ? "reps" : "kg";
  let best = 0;
  Object.keys(DB.logs).forEach(d => { if (d < date) doneSets(d, id).forEach(s => best = Math.max(best, num(s[k]) || 0)); });
  return best;
}

/* ===================== TODAY ===================== */
function kgHint(id, i){
  for (let j = i-1; j >= 0; j--){ const s = ((DB.logs[viewDate]||{})[id]||{})[j]; if (s && num(s.kg) != null) return fmtNum(num(s.kg)); }
  const g = suggestFor(id, viewDate);
  return g && g.kg != null ? fmtNum(g.kg) : "";
}
function countSets(ses, date){
  let total = 0, done = 0;
  ses.ex.forEach(id => { for (let i = 0; i < EX[id].sets; i++){ total++; const s = ((DB.logs[date]||{})[id]||{})[i]; if (s && s.done) done++; } });
  return {total, done};
}
function nextWorkout(from){
  for (let i = 1; i <= 7; i++){ const d = addDays(from, i), s = sessionFor(d); if (s.ex.length) return `${DAYNAMES[parseIso(d).getDay()]}: ${s.type}`; }
  return "";
}
const kindOptions = sel => Object.entries(DB.plan.workouts).map(([k,w]) => [k, w.name]).concat(Object.entries(OFFDAYS).map(([k,o]) => [k, o.name]))
  .map(([k,n]) => `<option value="${esc(k)}"${k === sel ? " selected" : ""}>${esc(n)}</option>`).join("");

function installCard(){
  return `<div class="card nudge"><b>Put this on your Home Screen first</b>
    <ol class="steps small"><li>In Safari, tap the Share button (square with an arrow). It may be under the ••• menu.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>My Training</b> from its new icon.</li></ol>
    <p class="muted small" style="margin:8px 0 0">Anything you log here in the browser won't carry over to the Home Screen app.</p></div>`;
}
function renderToday(){
  setsDate = viewDate;
  const t = todayIso(), isToday = viewDate === t, ses = sessionFor(viewDate), log = DB.logs[viewDate] || {}, extras = DB.extras[viewDate] || {};
  $("#title").textContent = isToday ? "Today" : DAYNAMES[parseIso(viewDate).getDay()];
  $("#subtitle").textContent = fmtDate(viewDate) + " · " + ses.type;
  $("#gotoday").style.visibility = isToday ? "hidden" : "visible";
  const chk = (k, lbl) => `<label class="chk${extras[k]?" got":""}"><input type="checkbox" data-extra="${k}"${extras[k]?" checked":""}><span>${lbl}</span></label>`;
  let h = "";
  if (isToday && !isStandalone()) h += installCard();
  else if (isToday && !midWorkout() && (backupDue() || DB.unsaved)) h += `<div class="card nudge"><div class="row"><div style="flex:1"><b>${DB.unsaved ? "Back up your latest session" : "Back up your progress"}</b><div class="muted small">${esc(backupStatus())}</div></div><button class="btn" data-act="backup">Save</button></div></div>`;

  h += `<div class="card"><div class="row"><h2 style="flex:1">${esc(ses.type)}</h2>`;
  if (ses.ex.length){
    const {total, done} = countSets(ses, viewDate);
    h += `<span class="pill" id="setPill">${done}/${total} sets</span></div><div class="progress"><div id="setBar" style="width:${Math.round(done*100/total)}%"></div></div>`;
    const bi = blockInfo(viewDate);
    h += `<div class="block-note${bi.deload?" deload":""}">${bi.line}</div>`;
    if (viewDate <= t) h += `<button class="wm-start" data-act="coach">${done === total ? "Workout done. See summary" : done ? "Resume workout" : "Start workout"} ▶</button>`;
    h += `<details><summary>6-minute warm-up</summary><ul class="plain">${WARMUP.map(w=>`<li>${esc(w)}</li>`).join("")}</ul>${chk("warmup","Warm-up done")}</details><div style="margin-top:6px">`;
    ses.ex.forEach(id => {
      const e = EX[id], s = log[id] || {}, sug = suggestFor(id, viewDate);
      h += `<div class="ex"><div class="ex-head"><div class="ex-name">${esc(e.name)}</div>${e.url ? `<a class="demo" target="_blank" rel="noopener" href="${esc(e.url)}">Demo ▶</a>` : ""}</div>
        <div class="ex-meta">${e.rounds ? e.sets + " rounds" : e.sets + " × " + esc(e.reps)}${e.load === "each" ? " · kg in each hand" : e.load === "one" ? " · one dumbbell" : ""}${sug ? ` · <b class="${sug.up?"up":""}">${esc(sug.short)}</b>` : ""}</div>`;
      for (let i = 0; i < e.sets; i++){
        const st = s[i] || {}, at = `data-ex="${esc(id)}" data-i="${i}"`, nm = `${esc(shortName(e.name))} set ${i+1}`;
        h += `<div class="set"><button class="tick${st.done?" on":""}" ${at} aria-label="${nm} done" aria-pressed="${!!st.done}">${st.done?"✓":i+1}</button>`;
        if (e.rounds) h += `<div class="muted small" style="grid-column:span 2">Round ${i+1}</div>`;
        else h += (e.bw ? `<div class="muted small">Bodyweight</div>` : `<label class="field"><input inputmode="decimal" autocomplete="off" aria-label="${nm} weight" placeholder="${esc(kgHint(id,i))}" ${at} data-k="kg" value="${esc(st.kg||"")}"><span>kg</span></label>`)
          + `<label class="field"><input inputmode="numeric" autocomplete="off" aria-label="${nm} ${esc(e.unit)}" placeholder="${e.open?"max":e.lo===e.hi?e.hi:e.lo+"–"+e.hi}" ${at} data-k="reps" value="${esc(st.reps||"")}"><span>${esc(e.unit)}</span></label>`;
        h += `</div>`;
      }
      h += `</div>`;
    });
    h += `</div>`;
    if (ses.finisher) h += `<details open><summary>Mobility finisher</summary><p class="muted" style="margin:6px 0">${esc(ses.finisher)}</p>${chk("finisher","Finisher done")}</details>`;
  } else if (DB.plan.workouts[ses.w]){
    h += `</div><p style="margin:8px 0 4px">${esc(ses.note)}</p>`;
  } else {
    const nx = nextWorkout(viewDate);
    h += `</div><p style="margin:8px 0 4px">${esc(ses.note)}</p><p class="muted" style="margin:4px 0 8px">${esc(MOBILITY_FLOW)}</p>${ses.w === "swim" ? "" : chk("walk","Walk done")}${chk("flow","Mobility flow done")}`;
    if (nx) h += `<div class="block-note">Next workout: <b>${esc(nx)}</b></div>`;
  }
  h += `</div>`;
  h = swimCard(viewDate) + h;
  if (!pastSess(viewDate)) h += `<div class="card"><label class="lbl" style="margin-top:0" for="swap">Want to do something else this day?</label><select id="swap">${kindOptions(ses.w)}</select></div>`;
  $("#main").innerHTML = h;
}
/* Update one exercise's rows in place, so the keyboard and cursor aren't disturbed */
function refreshSets(id){
  document.querySelectorAll(`.tick`).forEach(b => {
    if (b.dataset.ex !== id) return;
    const st = ((DB.logs[viewDate]||{})[id]||{})[b.dataset.i] || {};
    b.classList.toggle("on", !!st.done); b.textContent = st.done ? "✓" : +b.dataset.i + 1; b.setAttribute("aria-pressed", !!st.done);
  });
  document.querySelectorAll(`input[data-k]`).forEach(n => {
    if (n.dataset.ex !== id) return;
    const st = ((DB.logs[viewDate]||{})[id]||{})[n.dataset.i] || {};
    if (n !== document.activeElement) n.value = st[n.dataset.k] || "";
    if (n.dataset.k === "kg") n.placeholder = kgHint(id, +n.dataset.i);
  });
  const c = countSets(sessionFor(viewDate), viewDate);
  $("#setPill").textContent = `${c.done}/${c.total} sets`; $("#setBar").style.width = Math.round(c.done*100/c.total) + "%";
}
/* Marks a set done if it has what it needs; returns the missing field's name otherwise */
function completeSet(id, i){
  const e = EX[id], st = setLog(viewDate, id, i);
  if (!e.rounds){
    if (!e.bw && num(st.kg) == null){ const k = kgHint(id, +i); if (k === "") return "kg"; st.kg = k; }
    if (num(st.reps) == null) return "reps";
    const k = e.bw ? "reps" : "kg", best = bestBefore(id, viewDate);
    const other = Math.max(0, ...doneSets(viewDate, id).filter(s => s !== st).map(s => num(s[k]) || 0));
    if (!st.done && best > 0 && num(st[k]) > best && num(st[k]) > other) toast(`New personal best: ${st[k]} ${e.bw ? e.unit : "kg"} 🏆`);
  }
  if (!st.done) DB.unsaved = true;
  st.done = true; touchSession(viewDate); save();
  return "";
}
function onTick(b){
  const {ex:id, i} = b.dataset, st = setLog(viewDate, id, i), before = allDone(viewDate);
  if (st.done){ st.done = false; save(); }
  else {
    const miss = completeSet(id, i);
    if (miss){
      toast(miss === "kg" ? "Add the weight first (0 for no weight)" : `Add your ${EX[id].unit === "reps" ? "reps" : EX[id].unit === "s" ? "seconds" : "metres"} first`);
      const n = b.parentElement.querySelector(`input[data-k="${miss}"]`); if (n) n.focus();
    }
  }
  refreshSets(id);
  if (!before && allDone(viewDate)) askBackup();
}
function onSetChange(n){
  const {ex:id, i, k} = n.dataset, st = setLog(viewDate, id, i), v = num(n.value), before = allDone(viewDate);
  st[k] = v == null ? "" : fmtNum(v); n.value = st[k];
  if (st.reps && num(st.reps) > 0) { if (completeSet(id, i)) st.done = false; }
  else if (k === "reps") st.done = false;
  save(); refreshSets(id);
  if (!before && allDone(viewDate)) askBackup();
}

/* ===================== PROGRESS ===================== */
function historyOf(id){
  const e = EX[id];
  const out = Object.keys(DB.logs).sort().map(d => {
    const sets = doneSets(d, id).map(s => ({kg:num(s.kg), reps:num(s.reps)})).filter(s => s.kg != null || s.reps != null);
    if (!sets.length) return null;
    return {d, sets, kg:Math.max(0, ...sets.map(s => s.kg || 0)), reps:Math.max(0, ...sets.map(s => s.reps || 0)), vol:sets.reduce((a,s) => a + (s.kg||0)*(s.reps||0), 0)};
  }).filter(Boolean);
  const weighted = !e.bw && out.some(h => h.kg > 0);
  return {rows:out, weighted, key:weighted ? "kg" : "reps", unit:weighted ? "kg" : e.unit};
}
function countPBs(since){
  let n = 0;
  Object.keys(EX).forEach(id => { if (EX[id].rounds) return; const h = historyOf(id); let best = null; h.rows.forEach(r => { const v = r[h.key]; if (best != null && v > best && r.d >= since) n++; best = Math.max(best || 0, v); }); });
  return n;
}
function renderProgress(){
  if (progEx === "swim") return renderSwims();
  if (progEx && EX[progEx]) return renderExercise(progEx);
  $("#title").textContent = "Progress"; $("#subtitle").textContent = "Tap an exercise to see how it's changed";
  const t = todayIso(), dates = loggedDates(), mon = mondayOf(t), planned = DB.plan.week.filter(k => DB.plan.workouts[k]).length;
  const wk = dates.filter(d => d >= mon && d <= t).length;
  let h = `<div class="card"><h2>Overview</h2><div class="stats three"><div><b>${wk}/${planned}</b><span class="muted small">workouts this week</span></div><div><b>${dates.length}</b><span class="muted small">workouts in total</span></div><div><b>${countPBs(addDays(t,-30))}</b><span class="muted small">bests in 30 days</span></div></div></div>` + swimSummary();
  const placed = new Set();
  const group = (name, ids) => {
    const items = ids.filter(id => EX[id] && !EX[id].rounds && !placed.has(id)).map(id => {
      placed.add(id);
      const {rows, key, unit} = historyOf(id);
      if (!rows.length) return "";
      const a = rows[0][key], b = rows[rows.length-1][key], diff = b - a;
      return `<button class="item" data-prog="${esc(id)}"><span class="g">${esc(shortName(EX[id].name))}<small>${rows.length} session${rows.length>1?"s":""} · last ${fmtShort(rows[rows.length-1].d)}</small></span><span class="v">${fmtNum(b)} ${esc(unit)}<small class="${diff>0?"up":""}">${rows.length < 2 ? "first one" : diff > 0 ? "▲ +" + fmtNum(diff) + " since start" : diff < 0 ? "▼ " + fmtNum(-diff) + " since start" : "same as start"}</small></span><span class="chev">›</span></button>`;
    }).join("");
    return items ? `<div class="card"><h2>${esc(name)}</h2>${items}</div>` : "";
  };
  let lists = Object.values(DB.plan.workouts).map(w => group(w.name, w.ex)).join("") + group("Earlier exercises", Object.keys(EX));
  h += lists || `<div class="card"><div class="empty">Log your first workout and your weights will show up here.</div></div>`;
  if (dates.length) h += `<div class="card"><h2>Recent workouts</h2>${dates.slice(-12).reverse().map(d => {
    const n = Object.keys(DB.logs[d]).reduce((a,id) => a + doneSets(d,id).length, 0);
    return `<button class="item" data-day="${d}"><span class="g">${esc((DB.sess[d]||{}).name || "Workout")}<small>${fmtDate(d)}</small></span><span class="v">${n} sets</span><span class="chev">›</span></button>`; }).join("")}</div>`;
  $("#main").innerHTML = h;
}
let chartPts = [];
function renderExercise(id){
  const e = EX[id], {rows, weighted, key, unit} = historyOf(id);
  $("#title").textContent = shortName(e.name); $("#subtitle").textContent = `Target ${e.baseSets} × ${e.reps}`;
  let h = `<button class="back" data-act="progback">‹ All exercises</button>`;
  if (!rows.length){ $("#main").innerHTML = h + `<div class="card"><div class="empty">Nothing logged yet.</div></div>`; return; }
  const best = rows.reduce((a,b) => b[key] > a[key] ? b : a), first = rows[0], last = rows[rows.length-1];
  const vol = weighted && progMetric === "vol", k = vol ? "vol" : key, u = vol ? "kg lifted" : unit;
  h += `<div class="card"><div class="stats three" style="margin-top:0"><div><span class="muted small">First</span><b>${fmtNum(first[key])}</b><span class="muted small">${esc(unit)}</span></div><div><span class="muted small">Latest</span><b>${fmtNum(last[key])}</b><span class="muted small">${esc(unit)}</span></div><div><span class="muted small">Best</span><b>${fmtNum(best[key])}</b><span class="muted small">${esc(unit)}, ${fmtShort(best.d)}</span></div></div>`;
  if (weighted) h += `<div class="seg"><button data-metric="top" class="${vol?"":"on"}">Heaviest set</button><button data-metric="vol" class="${vol?"on":""}">Total lifted</button></div>`;
  h += `<div class="readout muted" id="readout"></div>${chart(rows, k)}`;
  h += `<p class="muted small" style="margin:8px 0 0">${vol ? "Weight × reps, added up over all sets. It rises when you add reps, even before the weight goes up." : weighted ? `The heaviest weight you used each session${e.load === "each" ? ", per hand" : ""}.` : `Your best set each session.`} Slide along the chart to see each session.</p></div>`;
  const sug = suggestFor(id, addDays(todayIso(), 1));
  if (sug) h += `<div class="card"><h2>Next time</h2><p style="margin:4px 0">${esc(sug.msg)}</p></div>`;
  h += `<div class="card"><h2>Every session</h2><table class="hist">${rows.slice().reverse().map(r => `<tr><td>${fmtDate(r.d)}${r === best && rows.length > 1 ? " 🏆" : ""}</td><td>${esc(setsText(r.sets, weighted, e.unit))}</td></tr>`).join("")}</table></div>`;
  $("#main").innerHTML = h;
  chartTouch(u);
}
function chartTouch(unit, fmt){
  chartPts.unit = unit; chartPts.fmt = fmt || fmtNum; readout(chartPts.length-1);
  const svg = $(".chart");
  const move = ev => { const b = svg.getBoundingClientRect(), px = (ev.clientX - b.left) * 340 / b.width; let bi = 0; chartPts.forEach((p,i) => { if (Math.abs(p.x-px) < Math.abs(chartPts[bi].x-px)) bi = i; }); readout(bi); };
  svg.addEventListener("pointerdown", move); svg.addEventListener("pointermove", move);
}
/* "12 kg × 12, 12, 10" with consecutive sets at the same weight grouped */
function setsText(sets, weighted, unit){
  const u = unit === "reps" ? "" : " " + unit, g = [];
  sets.forEach(s => { const k = s.kg || 0; if (g.length && g[g.length-1].k === k) g[g.length-1].r.push(s.reps == null ? "?" : s.reps); else g.push({k, r:[s.reps == null ? "?" : s.reps]}); });
  return g.map(o => (weighted ? fmtNum(o.k) + " kg × " : "") + o.r.join(", ") + u).join(" · ");
}
function readout(i){
  const p = chartPts[i], r = $("#readout"); if (!p || !r) return;
  r.innerHTML = `<b style="color:var(--ink)">${chartPts.fmt(p.v)} ${esc(chartPts.unit)}</b> · ${fmtDate(p.d)}`;
  const c = $("#cross"), m = $("#mark"); if (c){ c.setAttribute("x1", p.x); c.setAttribute("x2", p.x); m.setAttribute("cx", p.x); m.setAttribute("cy", p.y); }
}
function chart(rows, key, fmt = fmtNum){
  const W = 340, H = 190, L = 40, R = 16, T = 14, B = 26;
  const vs = rows.map(r => r[key]), t0 = +parseIso(rows[0].d), t1 = +parseIso(rows[rows.length-1].d);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const span = Math.max(hi - lo, hi * 0.1, 2), raw = span / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const st = [1,2,5,10].map(m => m*mag).find(s => s >= raw);
  lo = Math.max(0, Math.floor(lo/st)*st); hi = Math.ceil(hi/st)*st; if (hi === lo) hi += st;
  const X = d => t1 === t0 ? (L + W - R)/2 : L + 6 + (+parseIso(d) - t0) * (W-L-R-6) / (t1-t0), Y = v => T + (hi-v)*(H-T-B)/(hi-lo);
  chartPts = rows.map(r => ({x:X(r.d), y:Y(r[key]), v:r[key], d:r.d}));
  let g = "";
  for (let v = lo; v <= hi + st/100; v += st) g += `<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#252840"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end">${fmt(v)}</text>`;
  const dots = chartPts.length <= 30 ? chartPts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#00E5FF" stroke="#11121C" stroke-width="2"/>`).join("") : "";
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart, ${rows.length} sessions. Every value is in the table below.">${g}
    <line id="cross" y1="${T}" y2="${H-B}" stroke="#565A7A"/>
    <polyline points="${chartPts.map(p => p.x.toFixed(1)+","+p.y.toFixed(1)).join(" ")}" fill="none" stroke="#00E5FF" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}
    <circle id="mark" r="6" fill="#ECEEFF" stroke="#11121C" stroke-width="2"/>
    ${t1 === t0 ? `<text x="${(L+W-R)/2}" y="${H-6}" text-anchor="middle">${fmtShort(rows[0].d)}</text>` : `<text x="${L}" y="${H-6}">${fmtShort(rows[0].d)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${fmtShort(rows[rows.length-1].d)}</text>`}</svg>`;
}

/* ===================== PLAN ===================== */
function renderPlan(){
  $("#title").textContent = "Plan"; $("#subtitle").textContent = "Change days, exercises, sets and reps";
  const bi = blockInfo(todayIso());
  let h = `<div class="card"><h2>Create a 5-day plan</h2><p class="muted small" style="margin:4px 0 0">Choose a goal and get a full week built from the exercises here, or start with empty days.</p>
    <button class="btn wide" data-act="create">Create a plan</button>${DB.prev ? `<button class="btn ghost wide" data-act="undoplan">Go back to the previous plan</button>` : ""}</div>
    <div class="card"><h2>Your week</h2>${[1,2,3,4,5,6,0].map(d => `<div class="weekrow"><label for="wk${d}">${DAYNAMES[d].slice(0,3)}</label><select id="wk${d}" data-week="${d}">${kindOptions(DB.plan.week[d])}</select></div>`).join("")}</div>`;
  Object.entries(DB.plan.workouts).forEach(([wid, w]) => {
    h += `<div class="card"><div class="row"><h2 style="flex:1">${esc(w.name)}</h2><button class="demo" style="background:none" data-wedit="${esc(wid)}" aria-label="Edit ${esc(w.name)}">Edit day</button></div>${w.ex.map(id => `<button class="item" data-edit="${esc(id)}" data-w="${esc(wid)}"><span class="g">${esc(shortName(EX[id].name))}<small>${EX[id].rounds ? EX[id].baseSets + " rounds" : EX[id].baseSets + " × " + esc(EX[id].reps)}</small></span><span class="chev">Edit ›</span></button>`).join("")}
      <button class="btn ghost wide" data-add="${esc(wid)}">Add an exercise</button></div>`;
  });
  h += `<button class="btn ghost wide" data-act="addworkout" style="margin:0 0 12px">Add another workout</button><div class="card"><h2>Training block</h2><div class="block-note" style="margin-top:4px">${bi.line}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost" data-blk="-1" aria-label="Earlier week">‹</button><div style="flex:1;text-align:center" class="muted small">Move to a different week, for example after a holiday</div><button class="btn ghost" data-blk="1" aria-label="Later week">›</button></div></div>`;
  $("#main").innerHTML = h;
}
let sheet = null; // {kind:"edit"|"pick"|"new"|"workout"|"create", w, id, swap}
function closeSheet(){ const s = $("#sheet"); if (s) s.remove(); sheet = null; document.body.style.overflow = ""; }
function openSheet(s){
  closeSheet(); sheet = s;
  const w = DB.plan.workouts[s.w];
  let h = "";
  if (s.kind === "create") h = creatorHtml(s);
  else if (s.kind === "swim") h = swimHtml(s);
  else if (s.kind === "backup") h = `<h2>Session logged. Back it up?</h2><p class="muted" style="margin:4px 0 0">Your log only lives on this phone. Tap Save backup, then <b>Save to Files</b>, and choose iCloud Drive. Each backup has everything in it, so you can delete the older ones.</p><button class="btn wide" data-s="backup">Save backup</button>`;
  else if (s.kind === "workout"){
    h = `<h2>${w ? "Edit workout" : "New workout"}</h2><label class="lbl" for="wName">Name</label><input class="txt" id="wName" maxlength="60" value="${esc(w ? w.name : "")}">
      <label class="lbl" for="wFin">Finisher or notes (optional)</label><textarea class="txt" id="wFin" maxlength="600">${esc(w ? w.finisher || "" : "")}</textarea>
      <button class="btn wide" data-s="wsave">Save</button>${w ? `<button class="btn danger wide" data-s="wdelete">Delete this workout</button><p class="muted small">Its days become rest days. Everything already logged is kept.</p>` : `<p class="muted small">Then add exercises to it and choose its day under Your week.</p>`}`;
  }
  else if (s.kind === "pick"){
    const free = Object.keys(EX).filter(id => !w.ex.includes(id));
    h = `<h2>${s.swap ? "Swap " + esc(shortName(EX[s.swap].name)) + " for" : "Add to " + esc(w.name)}</h2><button class="btn wide" data-s="new" style="margin-bottom:12px">Create a new exercise</button>
      ${free.map(id => `<button class="item" data-pick="${esc(id)}"><span class="g">${esc(EX[id].name)}<small>${EX[id].baseSets} × ${esc(EX[id].reps)}</small></span></button>`).join("")}`;
  } else {
    const e = s.kind === "new" ? {name:"", sets:3, lo:8, hi:12, load:"each", per:"", unit:"reps"} : DB.plan.ex[s.id];
    const n = (id, l, v) => `<div><label class="lbl" for="${id}">${l}</label><input class="txt" id="${id}" inputmode="numeric" value="${esc(v)}"></div>`;
    const sel = (id, l, v, o) => `<label class="lbl" for="${id}">${l}</label><select id="${id}">${o.map(([k,t]) => `<option value="${k}"${k===v?" selected":""}>${t}</option>`).join("")}</select>`;
    h = `<h2>${s.kind === "new" ? "New exercise" : "Edit exercise"}</h2><label class="lbl" for="fName">Name</label><input class="txt" id="fName" maxlength="80" value="${esc(e.name)}">${n("fSets", e.rounds ? "Rounds" : "Sets", e.sets)}`;
    if (!e.rounds) h += (e.open ? "" : `<div class="two">${n("fLo","Lowest target",e.lo)}${n("fHi","Highest target",e.hi)}</div>`)
      + sel("fUnit","Counted in",e.unit,[["reps","Reps"],["s","Seconds"],["m","Metres"]])
      + sel("fLoad","Weight",e.load,[["each","A dumbbell in each hand"],["one","One dumbbell"],["bw","Bodyweight only"]])
      + sel("fPer","Done on",e.per,[["","Both sides together"],["leg","Each leg"],["arm","Each arm"],["side","Each side"]]);
    h += `<button class="btn wide" data-s="save" style="margin-top:18px">Save</button>`;
    const also = Object.entries(DB.plan.workouts).filter(([k,o]) => k !== s.w && s.id && o.ex.includes(s.id)).map(([,o]) => o.name);
    if (also.length) h += `<p class="muted small">Also in ${esc(also.join(", "))}. Changes apply there too.</p>`;
    if (s.kind === "edit") h += `<div class="two"><button class="btn ghost wide" data-s="up">Move up</button><button class="btn ghost wide" data-s="down">Move down</button></div><button class="btn ghost wide" data-s="swap">Swap for another</button><button class="btn danger wide" data-s="remove">Remove from this workout</button><p class="muted small">Removing or swapping keeps everything already logged.</p>`;
  }
  const el = document.createElement("div"); el.id = "sheet"; el.className = "sheet-wrap";
  el.innerHTML = `<div class="wm-sheet" role="dialog" aria-modal="true">${h}<button class="btn ghost wide" data-s="cancel">${s.kind === "backup" ? "Not now" : "Cancel"}</button></div>`;
  el.addEventListener("click", onSheet); el.addEventListener("input", swimPreview); document.body.appendChild(el); swimPreview(); document.body.style.overflow = "hidden";
}
function placeEx(id){
  const l = DB.plan.workouts[sheet.w].ex;
  if (sheet.swap) l[l.indexOf(sheet.swap)] = id;
  else { const c = l.findIndex(q => EX[q] && EX[q].rounds); c >= 0 && !EX[id].rounds ? l.splice(c, 0, id) : l.push(id); }
}
function onSheet(ev){
  if (ev.target.id === "sheet") return closeSheet();
  if (creatorTap(ev.target) || swimTap(ev.target)) return;
  const p = ev.target.closest("[data-pick]");
  if (p){ placeEx(p.dataset.pick); return planSaved("Plan updated"); }
  const b = ev.target.closest("[data-s]"); if (!b) return;
  const s = sheet, l = (DB.plan.workouts[s.w] || {ex:[]}).ex, a = b.dataset.s, i = l.indexOf(s.id);
  if (a === "cancel") closeSheet();
  else if (a === "backup"){ closeSheet(); saveBackup(); }
  else if (a === "wsave"){
    const name = $("#wName").value.trim(), finisher = $("#wFin").value.trim(); if (!name) return toast("Give it a name");
    if (s.w) Object.assign(DB.plan.workouts[s.w], {name, finisher}); else DB.plan.workouts["w" + Date.now()] = {name, finisher, ex:[]};
    planSaved("Saved");
  }
  else if (a === "wdelete"){
    if (!confirm("Delete " + DB.plan.workouts[s.w].name + " from the plan?")) return;
    const t = todayIso(); if (DB.sess[t] && DB.sess[t].w === s.w && DB.sess[t].ex.some(id => doneSets(t, id).length)) DB.sess[t].keep = true;
    delete DB.plan.workouts[s.w]; DB.plan.week = DB.plan.week.map(k => k === s.w ? "rest" : k); planSaved("Deleted");
  }
  else if (a === "new") openSheet({kind:"new", w:s.w, swap:s.swap});
  else if (a === "swap") openSheet({kind:"pick", w:s.w, swap:s.id});
  else if (a === "up" || a === "down"){ const j = i + (a === "up" ? -1 : 1); if (j < 0 || j >= l.length) return toast(a === "up" ? "Already first" : "Already last"); [l[i], l[j]] = [l[j], l[i]]; planSaved("Moved"); }
  else if (a === "remove"){ l.splice(i, 1); planSaved("Removed"); }
  else if (a === "save"){
    const e = s.kind === "new" ? {q:""} : clone(DB.plan.ex[s.id]);
    const val = id => $("#"+id) ? $("#"+id).value.trim() : null;
    const int = (id, max) => { const v = Math.round(num(val(id)) || 0); return v >= 1 && v <= max ? v : null; };
    e.name = val("fName"); if (!e.name) return toast("Give it a name");
    e.sets = int("fSets", 10); if (!e.sets) return toast("Use between 1 and 10");
    if ($("#fLo")){ e.lo = int("fLo", 500); e.hi = int("fHi", 500); if (!e.lo || !e.hi || e.lo > e.hi) return toast("Check the lowest and highest targets"); }
    if ($("#fUnit")){ e.unit = val("fUnit"); e.load = val("fLoad"); e.per = val("fPer"); }
    if (s.kind === "new"){ e.q = e.name + " form"; const id = "c" + Date.now(); DB.plan.ex[id] = e; buildEX(); placeEx(id); } else DB.plan.ex[s.id] = e;
    planSaved("Saved");
  }
}
function planSaved(msg){ const y = scrollY; buildEX(); if (save()) toast(msg); closeSheet(); renderPlan(); scrollTo(0, y); }

/* ===================== MORE ===================== */
function renderMore(){
  $("#title").textContent = "More"; $("#subtitle").textContent = "Settings, backup and help";
  const s = DB.settings;
  $("#main").innerHTML = (isStandalone() ? "" : installCard()) + `<div class="card"><h2>Your dumbbells</h2>
    <label class="lbl" for="maxKg">Heaviest dumbbell you have (kg)</label><input class="txt" id="maxKg" inputmode="decimal" value="${esc(s.maxKg)}">
    <label class="lbl" for="step">When it's time to go heavier, add</label><select id="step">${[["auto","1 kg under 10 kg, then 2 kg"],["0.5","0.5 kg"],["1","1 kg"],["2","2 kg"],["2.5","2.5 kg"],["5","5 kg"]].map(([k,t]) => `<option value="${k}"${String(s.step)===k?" selected":""}>${t}</option>`).join("")}</select></div>
  <div class="card"><h2>How to progress</h2><ul class="plain muted small">
    <li>First time on an exercise? Pick a weight you could lift for about 3 more reps than the target. If in doubt, go lighter.</li>
    <li>Reach the top of the rep range on every set and the app suggests a heavier weight next time.</li>
    <li>Training runs in 6-week blocks: weeks 1–2 stop with about 3 reps left, weeks 3–4 with 2, week 5 with 1. Week 6 is an easy week with about half the sets.</li>
    <li>Lift in about 1 second, lower in about 3.</li><li>Rest 60–90 seconds between sets, 2 minutes after the big lifts.</li><li>Stop if something hurts, and get it checked if it keeps hurting.</li></ul></div>
  <div class="card"><h2>Backup</h2><div class="muted small">${esc(backupStatus())}</div><div class="row" style="margin-top:10px"><button class="btn" data-act="backup" style="flex:1">Save backup</button><button class="btn ghost" data-act="restore" style="flex:1">Restore</button></div></div>
  <div class="card"><h2>Mobility demos</h2>${MOBILITY_LINKS.map(([n,q]) => `<a class="link" target="_blank" rel="noopener" href="${YT(q)}"><span>${esc(n)}</span><span class="go">Demo ▶</span></a>`).join("")}</div>
  <p class="muted small" style="text-align:center">Version 1.4 · your data stays on this phone</p>`;
}

/* ===================== BACKUP ===================== */
const allDone = date => { const c = countSets(sessionFor(date), date); return c.total > 0 && c.done === c.total; };
const midWorkout = () => { const t = todayIso(), c = countSets(sessionFor(t), t); return c.done > 0 && c.done < c.total; };
/* Asked at the end of every workout and swim. "Not now" leaves a reminder on Today until she saves one */
function askBackup(){
  if (!DB.unsaved) return;
  const y = scrollY; render(); scrollTo(0, y);
  openSheet({kind:"backup"});
}
function backupDue(){
  if (new Set(loggedDates().concat(DB.swims.map(s => s.d))).size < 2) return false;
  return !DB.lastBackup || Date.now() - new Date(DB.lastBackup) > 14 * 86400000;
}
function backupStatus(){
  if (!DB.lastBackup) return "Not backed up yet. Your log only lives on this phone, so save a copy to Files or iCloud Drive.";
  const n = Math.floor((Date.now() - new Date(DB.lastBackup)) / 86400000);
  return "Last backup: " + (n < 1 ? "today" : n === 1 ? "yesterday" : n + " days ago") + ".";
}
async function saveBackup(){
  const f = new File([JSON.stringify(Object.assign({}, DB, {unsaved:undefined, app:"mytraining", exportedAt:new Date().toISOString()}))], `training-backup-${todayIso()}.json`, {type:"application/json"});
  try {
    if (navigator.canShare && navigator.canShare({files:[f]}) && /iPhone|iPad|Macintosh/.test(navigator.userAgent)) await navigator.share({files:[f]});
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    DB.lastBackup = new Date().toISOString(); delete DB.unsaved; save(); toast("Backup saved"); render();
  } catch(e){ if (e.name !== "AbortError") toast("Backup not saved"); }
}
function restoreBackup(){
  const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json";
  i.onchange = () => { if (i.files[0]) i.files[0].text().then(applyBackup); };
  i.click();
}
function applyBackup(text){
  let d = null; try { d = JSON.parse(text); } catch(e){}
  if (!isObj(d) || d.app !== "mytraining" || !isObj(d.logs)) return toast("That isn't a My Training backup");
  if (!confirm("Replace everything in this app with the backup" + (d.exportedAt ? " from " + new Date(d.exportedAt).toLocaleDateString() : "") + "?")) return;
  const old = DB;
  try { DB = normalise(d); buildEX(); if (!save()) throw 0; render(); toast("Restored"); }
  catch(e){ DB = old; buildEX(); save(); render(); toast("That backup couldn't be read"); }
}

/* ===================== ROUTING ===================== */
function render(){
  document.querySelectorAll("nav.tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  $("#datenav").style.display = tab === "today" ? "flex" : "none";
  ({today:renderToday, progress:renderProgress, plan:renderPlan, more:renderMore})[tab]();
  window.scrollTo(0,0);
}
$("nav.tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.tab === "progress") progEx = null; tab = b.dataset.tab; render(); });
$("#prev").onclick = () => { viewDate = addDays(viewDate,-1); renderToday(); };
$("#next").onclick = () => { viewDate = addDays(viewDate, 1); renderToday(); };
$("#gotoday").onclick = () => { viewDate = todayIso(); renderToday(); };
$("#main").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.act === "coach") WM.open(viewDate);
  else if (d.act === "backup") saveBackup();
  else if (d.act === "restore") restoreBackup();
  else if (d.act === "progback"){ progEx = null; render(); }
  else if (d.act === "create") openSheet({kind:"create", step:1, days:[1,2,4,5,6], size:"full"});
  else if (d.act === "undoplan"){ if (confirm("Go back to the plan you had before? Everything logged is kept.")){ undoPlan(); planSaved("Previous plan restored"); scrollTo(0, 0); } }
  else if (d.act === "swim") openSheet({kind:"swim", date:tab === "today" ? viewDate : todayIso()});
  else if (d.swim) openSheet({kind:"swim", id:d.swim});
  else if (d.swplace){ swimPlace = d.swplace; const y = scrollY; renderSwims(); scrollTo(0, y); }
  else if (d.swmetric){ swimMetric = d.swmetric; const y = scrollY; renderSwims(); scrollTo(0, y); }
  else if (d.act === "addworkout") openSheet({kind:"workout"});
  else if (d.wedit) openSheet({kind:"workout", w:d.wedit});
  else if (d.prog){ progEx = d.prog; render(); }
  else if (d.metric){ progMetric = d.metric; renderProgress(); }
  else if (d.day){ viewDate = d.day; tab = "today"; render(); }
  else if (d.edit) openSheet({kind:"edit", id:d.edit, w:d.w});
  else if (d.add) openSheet({kind:"pick", w:d.add});
  else if (d.blk){ DB.block = {start: addDays(blockStart(), -7 * Number(d.blk))}; save(); const y = scrollY; renderPlan(); scrollTo(0, y); }
  else if (b.classList.contains("tick")) onTick(b);
});
$("#main").addEventListener("input", e => { const d = e.target.dataset; if (d.k){ setLog(viewDate, d.ex, d.i)[d.k] = e.target.value.trim().replace(",", "."); save(); } });
$("#main").addEventListener("change", e => {
  const n = e.target, d = n.dataset;
  if (d.k) onSetChange(n);
  else if (d.extra){ const X = DB.extras[viewDate] = DB.extras[viewDate] || {}; X[d.extra] = n.checked; n.closest(".chk").classList.toggle("got", n.checked); save(); }
  else if (d.week){ DB.plan.week[+d.week] = n.value; save(); toast("Week updated"); }
  else if (n.id === "swap"){ if (n.value === DB.plan.week[parseIso(viewDate).getDay()]) delete DB.swap[viewDate]; else DB.swap[viewDate] = n.value; save(); render(); }
  else if (n.id === "maxKg"){ const v = num(n.value); if (v) { DB.settings.maxKg = v; save(); toast("Saved"); } else n.value = DB.settings.maxKg; }
  else if (n.id === "step"){ DB.settings.step = n.value; save(); toast("Saved"); }
});
// Move on to the new day when the app is reopened after midnight
let lastDay = todayIso();
document.addEventListener("visibilitychange", () => {
  if (document.hidden || todayIso() === lastDay || (window.WM && WM.isOpen())) return;
  if (viewDate === lastDay) viewDate = todayIso();
  lastDay = todayIso(); render();
});

load(); render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
/* Updates: check when the app opens or comes back, and switch over only when nothing is in progress */
if ("serviceWorker" in navigator){
  const sw = navigator.serviceWorker;
  let had = !!sw.controller, updated = false;
  const busy = () => (window.WM && WM.isOpen()) || !!sheet || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  const apply = () => { if (updated && !busy()){ updated = false; location.reload(); } };
  sw.addEventListener("controllerchange", () => { if (had) updated = true; had = true; apply(); });
  sw.register("sw.js").then(reg => document.addEventListener("visibilitychange", () => { if (!document.hidden){ apply(); reg.update().catch(() => {}); } })).catch(() => {});
}
