/* Swim log: pool or ocean, distance, time and pace.
   DB.swims = [{id, d, place:"pool"|"ocean", dist (metres), secs, len (pool length in metres), stroke, note}]; secs may be missing */
const STROKES = ["Freestyle","Breaststroke","Backstroke","Butterfly","Mixed"];
const PACE_MIN = 400;   // shorter swims don't count for the fastest pace, or sprints would always win
let swimPlace = "all", swimMetric = "dist";
const swimsOn = d => DB.swims.filter(s => s.d === d);
const swimsSorted = () => DB.swims.slice().sort((a,b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
const paceOf = s => s.secs ? s.secs * 100 / s.dist : null;
const metres = m => Math.round(m).toLocaleString() + " m";
const km = m => (Math.round(m/10)/100).toLocaleString() + " km";
const sum = (l, k) => l.reduce((a,s) => a + (s[k] || 0), 0);
function clock(secs){ secs = Math.round(secs); const h = Math.floor(secs/3600), m = Math.floor(secs%3600/60); return (h ? h + ":" + pad(m) : m) + ":" + pad(secs%60); }
function cleanSwims(l){
  return (Array.isArray(l) ? l : []).filter(s => isObj(s) && /^\d{4}-\d\d-\d\d$/.test(s.d) && num(s.dist) > 0)
    .map((s, i) => ({id:String(s.id || "s" + i), d:s.d, place:s.place === "ocean" ? "ocean" : "pool", dist:num(s.dist), secs:num(s.secs) || 0, len:num(s.len) || 0, stroke:STROKES.includes(s.stroke) ? s.stroke : "", note:String(s.note || "")}));
}
function swimItem(s, showDate){
  const p = paceOf(s), more = [showDate ? fmtDate(s.d) : "", s.place === "ocean" ? "" : s.len ? fmtNum(s.len) + " m pool" : "", s.stroke].filter(Boolean).join(" · ");
  return `<button class="item" data-swim="${esc(s.id)}"><span class="g">${s.place === "ocean" ? "Ocean" : "Pool"} · ${metres(s.dist)}${more ? `<small>${esc(more)}</small>` : ""}${s.note ? `<small>${esc(s.note)}</small>` : ""}</span><span class="v">${s.secs ? clock(s.secs) + `<small>${clock(p)} /100 m</small>` : ""}</span><span class="chev">›</span></button>`;
}
/* Card on the Today tab */
function swimCard(date){
  const l = swimsOn(date);
  if (date > todayIso()) return "";
  return `<div class="card"><h2>Swimming</h2>${l.map(s => swimItem(s)).join("")}<button class="btn ${l.length ? "ghost " : ""}wide" data-act="swim">${l.length ? "Log another swim" : "Log a swim"}</button></div>`;
}

/* ---------- add or edit ---------- */
function swimHtml(s){
  const l = swimsSorted(), last = l[l.length-1], old = s.id && DB.swims.find(x => x.id === s.id);
  const lastPool = l.filter(x => x.place === "pool" && x.len).pop();
  const v = old || {d:s.date, place:last ? last.place : "pool", stroke:last ? last.stroke : "Freestyle", dist:"", secs:0, note:""};
  const len = (old && old.len) || (lastPool ? lastPool.len : 25), std = [25, 50].includes(len);
  s.place = v.place;
  const n = (id, label, val, hint) => `<div><label class="lbl" for="${id}">${label}</label><input class="txt" id="${id}" inputmode="numeric" autocomplete="off" placeholder="${hint}" value="${val}"></div>`;
  return `<h2>${old ? "Edit swim" : "Log a swim"}</h2>
    <div class="seg" id="swPlace"><button data-place="pool" class="${v.place==="pool"?"on":""}" aria-pressed="${v.place==="pool"}">Pool</button><button data-place="ocean" class="${v.place==="ocean"?"on":""}" aria-pressed="${v.place==="ocean"}">Ocean</button></div>
    ${n("swDist","Distance (metres)", v.dist, "e.g. 1500")}
    <div class="two">${n("swMin","Minutes", v.secs ? Math.floor(v.secs/60) : "", "e.g. 32")}${n("swSec","Seconds", v.secs ? pad(Math.round(v.secs%60)) : "", "00")}</div>
    <div class="block-note" id="swPace" role="status"></div>
    <div id="swPool"${v.place === "pool" ? "" : " hidden"}><label class="lbl" for="swLen">Pool length</label><select id="swLen"><option value="25"${len===25?" selected":""}>25 m</option><option value="50"${len===50?" selected":""}>50 m</option><option value="other"${std?"":" selected"}>Another length</option></select>
      <div id="swOther"${std ? " hidden" : ""}>${n("swLenM","Length in metres", std ? "" : len, "e.g. 33")}</div></div>
    <label class="lbl" for="swStroke">Main stroke</label><select id="swStroke"><option value="">Not set</option>${STROKES.map(k => `<option${k===v.stroke?" selected":""}>${k}</option>`).join("")}</select>
    <label class="lbl" for="swDate">Date</label><input class="txt" type="date" id="swDate" max="${todayIso()}" value="${v.d}">
    <label class="lbl" for="swNote">Notes (optional)</label><input class="txt" id="swNote" maxlength="200" placeholder="Where, conditions, how it felt" value="${esc(v.note)}">
    <button class="btn wide" data-s="swimsave" style="margin-top:18px">Save</button>${old ? `<button class="btn danger wide" data-s="swimdelete">Delete this swim</button>` : ""}`;
}
function readSwim(){
  const pool = sheet.place === "pool", pick = $("#swLen").value;
  return {place:sheet.place, dist:num($("#swDist").value.replace(/[,\s](?=\d{3}\b)/g, "")) || 0, secs:Math.round((num($("#swMin").value) || 0)*60 + (num($("#swSec").value) || 0)),
    len:pool ? (pick === "other" ? num($("#swLenM").value) || 0 : +pick) : 0, stroke:$("#swStroke").value, d:$("#swDate").value, note:$("#swNote").value.trim()};
}
/* Keeps the pace line and the pool fields up to date while she types */
function swimPreview(){
  if (!sheet || sheet.kind !== "swim") return;
  const v = readSwim(), lengths = v.len ? v.dist / v.len : 0;
  $("#swPool").hidden = v.place !== "pool"; $("#swOther").hidden = $("#swLen").value !== "other";
  $("#swPace").innerHTML = [v.dist && v.secs ? `<b>${clock(paceOf(v))}</b> per 100 m` : "", v.dist && lengths ? fmtNum(lengths) + (lengths === 1 ? " length" : " lengths") : ""].filter(Boolean).join(" · ");
}
function swimTap(t){
  const b = t.closest("button"); if (!b || !sheet || sheet.kind !== "swim") return false;
  const a = b.dataset.s, s = sheet;
  if (b.dataset.place){
    s.place = b.dataset.place;
    document.querySelectorAll("#swPlace button").forEach(x => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
    swimPreview(); return true;
  }
  if (a === "swimdelete"){
    if (confirm("Delete this swim?")){ DB.swims = DB.swims.filter(x => x.id !== s.id); swimDone("Deleted"); }
    return true;
  }
  if (a !== "swimsave") return false;
  const v = readSwim();
  if (!v.dist) toast("Add the distance first");
  else if (v.dist < 10) toast("Enter the distance in metres, so 1.5 km is 1500");
  else if (v.dist > 100000) toast("That distance looks too long. It's in metres");
  else if (v.secs && (paceOf(v) < 40 || paceOf(v) > 1200)) toast("Check the distance and time. That pace doesn't look right");
  else if (!v.d || v.d > todayIso()) toast("Check the date");
  else {
    const others = DB.swims.filter(x => x.id !== s.id && x.place === v.place), p = paceOf(v);
    const paces = others.filter(x => x.secs && x.dist >= PACE_MIN).map(paceOf);
    let msg = "Swim saved";
    if (!s.id && others.length){
      if (v.dist > Math.max(...others.map(x => x.dist))) msg = `Your longest ${v.place} swim yet 🏆`;
      else if (p && v.dist >= PACE_MIN && paces.length && p < Math.min(...paces)) msg = `Your fastest ${v.place} pace yet 🏆`;
    }
    if (s.id) Object.assign(DB.swims.find(x => x.id === s.id), v); else DB.swims.push(Object.assign({id:"s" + Date.now()}, v));
    DB.unsaved = true; swimDone(msg);
    if (!s.id) askBackup();
  }
  return true;
}
function swimDone(msg){ const y = scrollY; if (save()) toast(msg); closeSheet(); render(); scrollTo(0, y); }

/* ---------- progress ---------- */
function swimSummary(){
  if (!DB.swims.length) return "";
  const l = swimsSorted(), last = l[l.length-1], week = sum(l.filter(s => s.d >= mondayOf(todayIso())), "dist");
  return `<div class="card"><h2>Swimming</h2><button class="item" data-prog="swim"><span class="g">All swims<small>${l.length} swim${l.length>1?"s":""} · last ${fmtShort(last.d)}</small></span><span class="v">${km(week)}<small>this week</small></span><span class="chev">›</span></button></div>`;
}
function renderSwims(){
  $("#title").textContent = "Swimming"; $("#subtitle").textContent = "Distance, time and pace";
  const t = todayIso(), all = swimsSorted(), l = all.filter(s => swimPlace === "all" || s.place === swimPlace);
  const seg = (attr, cur, o) => `<div class="seg">${o.map(([k,n]) => `<button data-${attr}="${k}" class="${k===cur?"on":""}" aria-pressed="${k===cur}">${n}</button>`).join("")}</div>`;
  let h = `<button class="back" data-act="progback">‹ All progress</button><div class="card"><button class="btn wide" data-act="swim" style="margin-top:0">Log a swim</button>${seg("swplace", swimPlace, [["all","All"],["pool","Pool"],["ocean","Ocean"]])}`;
  if (!l.length){ $("#main").innerHTML = h + `<div class="empty">No ${swimPlace === "all" ? "" : swimPlace + " "}swims logged yet.</div></div>`; return; }
  const box = (v, n) => `<div><b>${v}</b><span class="muted small">${n}</span></div>`;
  const longest = l.reduce((a,b) => b.dist > a.dist ? b : a), timed = l.filter(s => s.secs && s.dist >= PACE_MIN), fast = timed.length ? timed.reduce((a,b) => paceOf(b) < paceOf(a) ? b : a) : null;
  h += `<div class="stats three">${box(km(sum(l.filter(s => s.d >= mondayOf(t)), "dist")), "this week")}${box(km(sum(l.filter(s => s.d.slice(0,7) === t.slice(0,7)), "dist")), "this month")}${box(km(sum(l, "dist")), "in total")}</div>
    <div class="stats">${box(metres(longest.dist), "longest, " + fmtShort(longest.d))}${box(fast ? clock(paceOf(fast)) : "–", fast ? "fastest per 100 m, " + fmtShort(fast.d) : `fastest per 100 m (needs a timed swim of ${PACE_MIN} m or more)`)}</div></div>`;
  // One point per day, so two swims in a day add up
  const pace = swimMetric === "pace", days = {};
  l.forEach(s => { if (!pace || s.secs) (days[s.d] = days[s.d] || []).push(s); });
  const rows = Object.keys(days).sort().map(d => ({d, dist:sum(days[d], "dist"), pace:sum(days[d], "secs")*100/sum(days[d], "dist")}));
  h += `<div class="card">${seg("swmetric", swimMetric, [["dist","Distance"],["pace","Pace"]]).replace('class="seg"', 'class="seg" style="margin-top:0"')}`;
  h += rows.length ? `<div class="readout muted" id="readout"></div>${chart(rows, swimMetric, pace ? clock : undefined)}<p class="muted small" style="margin:8px 0 0">${pace ? "Time per 100 m, so lower is faster." + (swimPlace === "all" ? " Pool and ocean paces aren't really comparable, so choose one above." : "") : "Metres swum each day."} Slide along the chart to see each day.</p>` : `<div class="empty">Add times to your swims to see your pace.</div>`;
  h += `</div><div class="card"><h2>Every swim</h2>${l.slice().reverse().map(s => swimItem(s, true)).join("")}</div>`;
  $("#main").innerHTML = h;
  if (rows.length) chartTouch(pace ? "per 100 m" : "m", pace ? clock : undefined);
}
