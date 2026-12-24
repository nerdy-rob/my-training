/* Workout coach: tempo per rep, spoken counts, rest timers. Ported from the Android Health Plan app.
   Uses globals from data.js and app.js. */
(function(){

/* ---------- per-exercise cadence ----------
   seq: "DU" = lowering first (start at the top), "UD" = lifting first.
   D/U = what the screen calls each half. pause = hold after the lowering.
   mode: tempo (default) | hold (timed each side) | walk (stopwatch) | circuit */
const META = {
  gsq:    {seq:"DU", D:"DOWN",       U:"DRIVE UP"},
  rdl:    {seq:"DU", D:"HINGE",      U:"SQUEEZE UP"},
  rlunge: {seq:"DU", D:"STEP BACK",  U:"DRIVE UP", sides:"leg"},
  bridge: {seq:"UD", U:"HIPS UP",    D:"LOWER"},
  calf:   {seq:"UD", U:"RISE",       D:"LOWER"},
  deadbug:{seq:"UD", U:"EXTEND",     D:"RETURN", alt:true},
  fpress: {seq:"DU", D:"LOWER",      U:"PRESS"},
  row1:   {seq:"UD", U:"PULL",       D:"LOWER", sides:"arm"},
  ohp:    {seq:"UD", U:"PRESS",      D:"LOWER"},
  rfly:   {seq:"UD", U:"RAISE",      D:"LOWER"},
  hammer: {seq:"UD", U:"CURL",       D:"LOWER"},
  pushup: {seq:"DU", D:"LOWER",      U:"PUSH", open:true},
  dl:     {seq:"UD", U:"STAND TALL", D:"LOWER"},
  split:  {seq:"DU", D:"DOWN",       U:"DRIVE UP", sides:"leg"},
  stepup: {seq:"UD", U:"STEP UP",    D:"STEP DOWN", sides:"leg"},
  pgsq:   {seq:"DU", D:"DOWN",       U:"DRIVE UP", pause:2},
  splank: {mode:"hold", secs:25, sides:"side"},
  carry:  {mode:"walk"},
  ngfp:   {seq:"DU", D:"LOWER",      U:"PRESS", pause:1},
  bor:    {seq:"UD", U:"ROW",        D:"LOWER"},
  arnold: {seq:"UD", U:"PRESS",      D:"LOWER"},
  lat:    {seq:"UD", U:"RAISE",      D:"LOWER"},
  tri:    {seq:"DU", D:"LOWER",      U:"EXTEND"},
  circuit:{mode:"circuit", moves:["Goblet squat","DB row","Step-up","March with DBs"], work:30, rest:30}
};
const BIG = new Set(["gsq","rdl","dl","fpress","ngfp","bor","row1"]); // 2 min rest, per the plan
/* Coaching details for any exercise, including ones added on the Plan tab */
function M(id){
  const e = EX[id], b = META[id] || {seq:"UD", U:"LIFT", D:"LOWER"};
  if (b.mode === "circuit") return b;
  const m = Object.assign({}, b, {open:!!e.open, sides:b.alt && e.per ? "" : e.per, alt:!!b.alt && !!e.per, mode:e.unit === "s" ? "hold" : e.unit === "m" ? "walk" : ""});
  if (m.mode === "hold") m.secs = Math.round((e.lo + e.hi) / 2);
  if (!m.U){ m.seq = "UD"; m.U = "LIFT"; m.D = "LOWER"; }
  return m;
}


const TEMPOS = {
  rp:    {up:1, down:3, name:"Lift fast, lower slow", desc:"1 s lift, 3 s lower (recommended)"},
  steady:{up:2, down:2, name:"Steady", desc:"2 s lift, 2 s lower"},
  slow:  {up:1, down:4, name:"Extra-slow lowering", desc:"1 s lift, 4 s lower (for when a dumbbell is maxed out)"},
  brisk: {up:1, down:2, name:"Brisk", desc:"1 s lift, 2 s lower"}
};

const HYPE = {
  start:[
    "You showed up. Now let's make it count.",
    "Breathe in, brace, own every rep.",
    "Clean reps, stop with some in the tank. Let's work.",
    "Slow and controlled beats fast and sloppy.",
    "Every rep counts.",
    "Plant your feet. Lock in.",
    "Strong body, calm head. You've got this.",
    "Quality over ego. Smooth reps.",
    "Future you will thank you for this set.",
    "This is where the change happens."
  ],
  mid:["Smooth.","That's it.","Controlled.","Breathe.","Strong.","Own the lowering.","Beautiful rep.","Stay tight.","Keep that back neutral.","Easy power."],
  half:["Halfway. Looking strong.","Halfway there. Keep it smooth.","Halfway. Stay with it."],
  last:["Last one. Make it count.","Last rep. Own it.","Final rep. Finish proud."],
  done:["Set done. Money in the bank.","Boom. That's how it's done.","Strong set.","Nailed it.","Another brick in the wall.","That's progress, right there."],
  rest:[
    "Breathe. Shake it out. Sip some water.",
    "Recovery is part of the work.",
    "Heart rate down, focus up.",
    "Rest is where the muscle gets built.",
    "Loosen the shoulders. Next set's yours.",
    "You're stronger than you were last week.",
    "Long exhale. Reset. Go again."
  ],
  lastSet:["Final set. Finish strong.","Last set of this one. Leave it all, minus two in the tank.","Final set. Nice and clean."],
  pr:["New personal best! That's progress you can see.","New P B! The plan is working.","Heavier than ever. Huge."],
  finish:[
    "Workout done. You kept a promise to yourself.",
    "That's another session in the bank. Be proud of that.",
    "Done. Strength is built one session at a time.",
    "Session complete. See you at the next one."
  ]
};
const lastPick = {};
function hype(k){
  const a = HYPE[k]; let i;
  do { i = Math.floor(Math.random()*a.length); } while (a.length > 1 && i === lastPick[k]);
  lastPick[k] = i; return a[i];
}

/* ---------- settings + device hooks ---------- */
const S = () => DB.settings;
function say(t, flush){
  if (!S().voice || !t) return;
  if (window.speechSynthesis){ if (flush) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = navigator.language || "en"; speechSynthesis.speak(u); }
}
function hush(){ if (window.speechSynthesis) speechSynthesis.cancel(); }
let ac;
function beep(freq, ms, vol){
  if (!S().beeps) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== "running") ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime, d = (ms||120)/1000;
    o.type = "sine"; o.frequency.value = freq || 880;
    g.gain.setValueAtTime(vol || 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
  } catch(e){}
}
/* Keep the screen awake during a workout (iOS drops the lock whenever the app is hidden, so take it again) */
let lock = null, wantLock = false;
async function keepOn(on){
  wantLock = on;
  try {
    if (on && navigator.wakeLock && !document.hidden){ const l = await navigator.wakeLock.request("screen"); if (wantLock){ if (lock) lock.release(); lock = l; } else l.release(); }
    else if (!on && lock){ lock.release(); lock = null; }
  } catch(e){}
}
document.addEventListener("visibilitychange", () => {
  if (!W) return;
  if (document.hidden){ if (W.view === "run" && R && !R.paused) act("pause"); }  // don't count reps nobody is doing
  else { keepOn(true); if (ac && ac.state !== "running") ac.resume(); }
});

/* ---------- helpers ---------- */
const logOf = (id, i) => setLog(W.date, id, i);
function isDone(id, i){ const s = ((DB.logs[W.date]||{})[id]||{})[i]; return !!(s && s.done); }
function lastKg(id){
  // this session's latest set first, then the most recent earlier session
  const today = (DB.logs[W.date]||{})[id] || {};
  for (let i = EX[id].sets-1; i >= 0; i--) if (today[i] && today[i].kg) return today[i].kg;
  const sug = suggestFor(id, W.date);
  if (sug && sug.kg != null) return fmtNum(sug.kg);
  const dates = Object.keys(DB.logs).filter(d => d < W.date).sort().reverse();
  for (const d of dates){
    const sets = (DB.logs[d]||{})[id]; if (!sets) continue;
    const ks = Object.values(sets).map(s => parseFloat(s && s.kg)).filter(k => k > 0);
    if (ks.length) return String(Math.max(...ks));
  }
  return "";
}
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s/60) + ":" + String(s%60).padStart(2,"0"); };

/* ---------- state ---------- */
let W = null;      // session
let R = null;      // running timer state
let loop = null;

function buildSteps(date){
  const day = sessionFor(date);
  const steps = [{kind:"warmup"}];
  day.ex.forEach((id, ei) => {
    if (M(id).mode === "circuit") steps.push({kind:"circuit", id, ei});
    else for (let i = 0; i < EX[id].sets; i++) steps.push({kind:"set", id, i, ei});
  });
  if (day.finisher) steps.push({kind:"finisher"}); steps.push({kind:"done"});
  return {day, steps};
}
function stepDone(st){
  const x = DB.extras[W.date] || {};
  if (st.kind === "warmup") return !!x.warmup;
  if (st.kind === "finisher") return !!x.finisher;
  if (st.kind === "set") return isDone(st.id, st.i);
  if (st.kind === "circuit"){ for (let i = 0; i < EX[st.id].sets; i++) if (!isDone(st.id, i)) return false; return true; }
  return false;
}
function totals(){
  let total = 0, done = 0;
  W.day.ex.forEach(id => { for (let i = 0; i < EX[id].sets; i++){ total++; if (isDone(id, i)) done++; } });
  return {total, done};
}

function open(date){
  setsDate = date;   // deload weeks have fewer sets
  const b = buildSteps(date);
  W = {date, day:b.day, steps:b.steps, idx:0, view:"ready", startedAt:Date.now(), prs:[], settings:false, kg:"", reps:""};
  while (W.idx < W.steps.length-1 && stepDone(W.steps[W.idx])) W.idx++;
  let el = document.getElementById("wm");
  if (!el){
    el = document.createElement("div"); el.id = "wm"; document.body.appendChild(el);
    el.addEventListener("click", onClick);
  }
  el.style.display = "flex";
  document.body.style.overflow = "hidden";
  keepOn(true);
  beep(1, 1, 0.0001); // unlocks audio on this tap
  enter();
}
function close(){
  stopLoop(); hush(); keepOn(false);
  const el = document.getElementById("wm"); if (el) el.style.display = "none";
  document.body.style.overflow = "";
  W = null;
  if (typeof render === "function") render();
}
function stopLoop(){ if (loop){ clearInterval(loop); loop = null; } R = null; }
function startLoop(fn){ if (loop) clearInterval(loop); loop = setInterval(fn, 50); }

const step = () => W.steps[W.idx];

/* Enter the current step's first view */
function enter(){
  stopLoop();
  const st = step();
  W.view = "ready";
  if (st.kind === "set"){
    W.kg = lastKg(st.id);
    if (EX[st.id].bw) W.kg = "";
  }
  if (st.kind === "warmup") say("Let's warm up. Six minutes, nice and easy.", true);
  if (st.kind === "done") finishSession();
  draw();
}

function next(fromSave){
  const prev = step();
  W.idx++;
  while (W.idx < W.steps.length-1 && stepDone(W.steps[W.idx])) W.idx++;
  const st = step();
  if (fromSave && (st.kind === "set" || st.kind === "circuit")) startRest(prev);
  else enter();
}

/* ---------- drawing ---------- */
function frame(body, actions){
  const st = step();
  const t = totals();
  let label = "";
  if (st.kind === "set" || st.kind === "circuit") label = `Exercise ${st.ei+1} of ${W.day.ex.length}` + (st.kind === "set" ? ` · Set ${st.i+1} of ${EX[st.id].sets}` : "");
  else if (st.kind === "warmup") label = "Warm-up";
  else if (st.kind === "finisher") label = "Mobility finisher";
  else label = "Finished";
  if (W.view === "rest") label = "Rest";
  // Split each screen into a main pane (exercise, cue, count) and a side pane (inputs, hype, buttons).
  // Phones stack them (side sits at the bottom, by your thumb); wide landscape screens put them side by side.
  // The split point is an explicit <!--side--> marker, or else the hype line.
  let side = "";
  let cut = body.indexOf("<!--side-->");
  if (cut < 0) cut = body.indexOf('<div class="wm-hype"');
  if (cut >= 0){ side = body.slice(cut).replace("<!--side-->", ""); body = body.slice(0, cut); }
  return `<div class="wm-top"><button data-a="exit" aria-label="Exit workout mode">✕</button><div class="wm-prog">${label}</div><button data-a="settings" aria-label="Settings">⚙</button></div>
    <div class="wm-bar"><div style="width:${t.total ? Math.round(t.done*100/t.total) : 0}%"></div></div>
    <div class="wm-main"><div class="wm-body">${body}</div><div class="wm-side">${side}<div class="wm-actions">${actions}</div></div></div>${W.settings ? settingsSheet() : ""}`;
}
function stepper(id, val, unit, aria){
  return `<div class="wm-step"><button data-a="${id}-" aria-label="Less ${aria}">−</button><input id="${id}" inputmode="decimal" value="${esc(val)}" aria-label="${aria}"><span>${unit}</span><button data-a="${id}+" aria-label="More ${aria}">+</button></div>`;
}
function draw(){
  const el = document.getElementById("wm"); if (!el || !W) return;
  const st = step();
  let body = "", actions = "";

  if (W.view === "rest"){ drawRest(el); return; }
  if (W.view === "run"){ drawRun(el); return; }
  if (W.view === "log"){ el.innerHTML = logView(); return; }

  if (st.kind === "warmup"){
    body = `<div class="wm-kicker">${esc(W.day.type)}</div><h1 class="wm-ex">6-minute warm-up</h1>
      <ol class="wm-list">${WARMUP.map(w => `<li>${esc(w)}</li>`).join("")}</ol>
      <div class="wm-hype">${esc(hype("start"))}</div>`;
    actions = `<button class="wm-go" data-a="warmdone">Warmed up. Let's lift</button><button class="wm-sec" data-a="warmskip">Skip warm-up</button>`;
  }
  else if (st.kind === "set"){
    const e = EX[st.id], m = M(st.id), tp = TEMPOS[S().tempo];
    const last = st.i === e.sets-1;
    let target = "";
    if (m.mode === "hold") target = `Hold ${m.secs} s${m.sides ? " each " + m.sides : ""} · target ${esc(e.reps)}`;
    else if (m.mode === "walk") target = `Walk ${esc(e.reps)} · tall posture, slow steps`;
    else target = `${m.open ? "As many clean reps as you can" : esc(e.reps) + " reps"} · ${tp.name.toLowerCase()} tempo (${tp.up} s lift, ${m.pause ? m.pause + " s pause, " : ""}${tp.down} s lower)`;
    if (m.mode !== "hold" && m.mode !== "walk" && !m.open) target += ` · ${blockInfo(W.date).cue}`;
    body = `<div class="wm-kicker">Set ${st.i+1} of ${e.sets}${last ? " · final set" : ""}</div>
      <h1 class="wm-ex">${esc(e.name)}</h1>
      ${e.url ? `<a class="wm-demo" target="_blank" rel="noopener" href="${esc(e.url)}">Watch demo ▶</a>` : ""}
      <div class="wm-target">${target}</div>
      ${sugBox(st)}<!--side-->
      ${e.bw ? `<div class="wm-target">Bodyweight</div>` : `<div class="wm-lbl">Weight${e.load === "one" ? " (one dumbbell)" : " (each hand)"}</div>${stepper("wmKg", W.kg, "kg", "weight")}`}
      <div class="wm-hype">${esc(last && st.i > 0 ? hype("lastSet") : hype("start"))}</div>`;
    const go = m.mode === "hold" ? "Start hold" : m.mode === "walk" ? "Start carry" : "Start set";
    actions = `<button class="wm-go" data-a="start">${go}</button><button class="wm-sec" data-a="logonly">Just log it (no coach)</button><button class="wm-link" data-a="skipex">Skip this exercise</button>`;
  }
  else if (st.kind === "circuit"){
    const e = EX[st.id], m = M(st.id);
    let firstRound = 0; while (firstRound < e.sets && isDone(st.id, firstRound)) firstRound++;
    body = `<div class="wm-kicker">Conditioning · ${e.sets} rounds</div><h1 class="wm-ex">Circuit</h1>
      <div class="wm-target">${m.work} s on / ${m.rest} s off for each move, ${e.sets} rounds${firstRound ? ` (starting at round ${firstRound+1})` : ""}. Go light, keep moving.</div>
      <ol class="wm-list">${m.moves.map(x => `<li>${esc(x)}</li>`).join("")}</ol>
      <div class="wm-hype">${esc(hype("start"))}</div>`;
    actions = `<button class="wm-go" data-a="start">Start circuit</button><button class="wm-sec" data-a="skipstep">Skip circuit</button>`;
  }
  else if (st.kind === "finisher"){
    body = `<div class="wm-kicker">Almost there</div><h1 class="wm-ex">Mobility finisher</h1>
      <div class="wm-target" style="font-size:18px;line-height:1.5">${esc(W.day.finisher)}</div>
      <div class="wm-hype">Slow breaths. Let the muscles cool down.</div>`;
    actions = `<button class="wm-go" data-a="findone">Finisher done</button><button class="wm-sec" data-a="skipstep">Skip</button>`;
  }
  else if (st.kind === "done"){
    const t = totals(); const mins = Math.max(1, Math.round((Date.now() - W.startedAt)/60000));
    let reps = 0;
    W.day.ex.forEach(id => Object.values((DB.logs[W.date]||{})[id]||{}).forEach(s => { if (s && s.done && EX[id].unit === "reps" && !EX[id].rounds) reps += parseInt(s.reps)||0; }));
    body = `<div class="wm-kicker">${esc(W.day.type)} complete</div><h1 class="wm-ex wm-huge">${esc(W.finishLine || hype("finish"))}</h1><!--side-->
      <div class="wm-stats"><div><b>${t.done}/${t.total}</b><span>sets</span></div><div><b>${reps}</b><span>reps</span></div><div><b>${mins}</b><span>minutes</span></div></div>
      ${W.prs.length ? `<div class="wm-lbl">New personal bests</div><ul class="wm-list">${W.prs.map(p => `<li>${esc(p.text)}</li>`).join("")}</ul>` : ""}`;
    actions = `<button class="wm-go" data-a="close">Finish</button>`;
  }
  el.innerHTML = frame(body, actions);
}

/* Progression note on the first set of each exercise */
function sugBox(st){
  if (st.i !== 0) return "";
  const sug = suggestFor(st.id, W.date);
  if (!sug) return EX[st.id].bw ? "" : `<div class="wm-sug">First time: pick a weight you could lift for about 3 more reps than the target. If in doubt, go lighter.</div>`;
  const slowTip = sug.maxed && S().tempo !== "slow" ? " Tap ⚙ and pick Extra-slow lowering." : "";
  return `<div class="wm-sug${sug.up ? " up" : ""}">${sug.up ? "↑ " : ""}${esc(sug.msg + slowTip)}</div>`;
}
function sugSpeech(st){
  if (st.i !== 0) return "";
  const sug = suggestFor(st.id, W.date);
  if (!sug) return "";
  if (sug.up && !sug.bw) return ` You earned it. Go up to ${fmtNum(sug.kg)} kilos.`;
  if (sug.maxed) return " You've maxed the dumbbell. Slow the lowering.";
  return "";
}

function logView(){
  const st = step(), e = EX[st.id], m = M(st.id);
  const unit = m.mode === "hold" ? "s" : m.mode === "walk" ? "m" : "reps";
  const body = `<div class="wm-kicker">Set ${st.i+1} of ${e.sets} done</div><h1 class="wm-ex">${esc(W.doneLine)}</h1><!--side-->
    <div class="wm-lbl">${unit === "reps" ? "Reps" + (m.sides ? " (each " + m.sides + ")" : "") : unit === "s" ? "Seconds held" : "Distance"}</div>
    ${stepper("wmReps", W.reps, unit, unit)}
    ${e.bw ? "" : `<div class="wm-lbl">Weight</div>${stepper("wmKg", W.kg, "kg", "weight")}`}
    <div class="wm-target" style="margin-top:14px">${m.open ? "" : "Hit the top of the range on every set? You'll get a heavier suggestion next session."}</div>`;
  const actions = `<button class="wm-go" data-a="save">Save set</button><button class="wm-sec" data-a="redo">Redo set</button>`;
  return frame(body, actions);
}

/* ---------- tempo run (reps) ---------- */
function phasesFor(id){
  const m = M(id), tp = TEMPOS[S().tempo];
  const D = {key:"down", label:m.D, d:tp.down}, U = {key:"up", label:m.U, d:tp.up};
  const P = m.pause ? {key:"hold", label:"HOLD", d:m.pause} : null;
  return m.seq === "DU" ? [D, P, U].filter(Boolean) : [U, D, P].filter(Boolean);
}
function startRun(){
  const st = step(), e = EX[st.id], m = M(st.id);
  readInputs();
  W.view = "run";
  if (m.mode === "hold") R = {type:"hold", side:0, sides:m.sides ? 2 : 1, secs:m.secs, stage:"pre", t0:now(), said:{}};
  else if (m.mode === "walk") R = {type:"walk", stage:"pre", t0:now(), said:{}};
  else {
    let target = m.open ? 0 : e.hi;
    if (m.alt) target *= 2;
    R = {type:"tempo", phases:phasesFor(st.id), pi:0, rep:0, side:0, sides:m.sides ? 2 : 1, firstSide:0, target, alt:!!m.alt, stage:"pre", t0:now(), said:{}};
  }
  R.paused = false;
  say(m.mode === "walk" ? "Walk tall, shoulders back. Starting in three." : "Get set.", true);
  draw();
  startLoop(tick);
}
function startCircuit(){
  const st = step(), e = EX[st.id], m = M(st.id);
  let r0 = 0; while (r0 < e.sets && isDone(st.id, r0)) r0++;
  const ivs = [];
  for (let r = r0; r < e.sets; r++) m.moves.forEach((mv, k) => {
    ivs.push({work:true, move:mv, round:r, d:m.work, lastOfRound:k === m.moves.length-1});
    const nextMove = k < m.moves.length-1 ? m.moves[k+1] : (r < e.sets-1 ? m.moves[0] : null);
    if (nextMove) ivs.push({work:false, next:nextMove, round:r, d:m.rest});
  });
  W.view = "run";
  R = {type:"circuit", ivs, ii:0, stage:"pre", t0:now(), said:{}, paused:false};
  say("Circuit. Go light, keep moving. Get set.", true);
  draw(); startLoop(tick);
}
const now = () => Date.now();

function tick(){
  if (!R || R.paused) return;
  const el = (id) => document.getElementById(id);
  const t = (now() - R.t0) / 1000;

  // 3-2-1 lead-in shared by all run types
  if (R.stage === "pre"){
    const left = 3 - t;
    const n = Math.ceil(left);
    if (n > 0 && !R.said["pre"+n]){ R.said["pre"+n] = 1; beep(660, 120); }
    if (left <= 0){
      R.stage = "go"; R.t0 += 3000; R.said = {};
      beep(1046, 250);
      if (R.type !== "circuit") drawRun(document.getElementById("wm"));
      if (R.type === "tempo") phaseStart();
      if (R.type === "hold") say("Hold. Breathe.", true);
      if (R.type === "walk") say("Go.", true);
      if (R.type === "circuit") intervalStart();
    }
    if (el("wmBig")) el("wmBig").textContent = Math.max(1, n);
    if (el("wmFill")) el("wmFill").style.width = Math.min(100, (t/3)*100) + "%";
    return;
  }
  if (R.stage === "switch"){
    const left = 5 - t;
    if (el("wmBig")) el("wmBig").textContent = Math.max(1, Math.ceil(left));
    if (el("wmFill")) el("wmFill").style.width = Math.min(100, (t/5)*100) + "%";
    const n = Math.ceil(left);
    if (n <= 3 && n > 0 && !R.said["sw"+n]){ R.said["sw"+n] = 1; beep(660, 120); }
    if (left <= 0){
      R.stage = "go"; R.t0 += 5000; R.said = {}; beep(1046, 250);
      if (R.type === "tempo"){ R.pi = 0; phaseStart(); }
      if (R.type === "hold") say("Hold.", true);
      drawRun(document.getElementById("wm"));
    }
    return;
  }

  if (R.type === "tempo"){
    const ph = R.phases[R.pi];
    if (t >= ph.d){
      R.t0 += ph.d * 1000;
      R.pi++;
      if (R.pi >= R.phases.length){ R.pi = 0; if (repDone()) return; }
      phaseStart();
    }
    const cur = R.phases[R.pi], tt = (now() - R.t0)/1000;
    if (el("wmFill")) el("wmFill").style.width = Math.min(100, (tt/cur.d)*100) + "%";
    return;
  }
  if (R.type === "hold"){
    const left = R.secs - t;
    if (el("wmBig")) el("wmBig").textContent = Math.max(0, Math.ceil(left));
    if (el("wmFill")) el("wmFill").style.width = Math.min(100, (t/R.secs)*100) + "%";
    if (left <= 10 && left > 9 && !R.said.ten){ R.said.ten = 1; say("Ten seconds. Stay strong.", true); }
    const n = Math.ceil(left);
    if (n <= 3 && n > 0 && !R.said["h"+n]){ R.said["h"+n] = 1; beep(880, 100); }
    if (left <= 0){
      if (R.sides === 2 && R.side === 0){ R.side = 1; R.stage = "switch"; R.t0 = now(); R.said = {}; say("Switch sides.", true); drawRun(document.getElementById("wm")); }
      else { W.reps = String(R.secs); endSet(); }
    }
    return;
  }
  if (R.type === "walk"){
    if (el("wmBig")) el("wmBig").textContent = mmss(t);
    if (t > 20 && !R.said.mid){ R.said.mid = 1; say("Shoulders back. Strong grip.", true); }
    return;
  }
  if (R.type === "circuit"){
    const iv = R.ivs[R.ii], left = iv.d - t;
    if (el("wmBig")) el("wmBig").textContent = Math.max(0, Math.ceil(left));
    if (el("wmFill")) el("wmFill").style.width = Math.min(100, (t/iv.d)*100) + "%";
    if (iv.work && left <= 10 && left > 9 && !R.said.ten){ R.said.ten = 1; say("Ten seconds!", true); }
    const n = Math.ceil(left);
    if (n <= 3 && n > 0 && !R.said["c"+n]){ R.said["c"+n] = 1; beep(iv.work ? 880 : 660, 100); }
    if (left <= 0){
      if (iv.work && iv.lastOfRound){
        const st = step(); logOf(st.id, iv.round).done = true; DB.unsaved = true; touchSession(W.date); save();
        updateBar();
      }
      R.ii++; R.t0 += iv.d * 1000; R.said = {};
      if (R.ii >= R.ivs.length){
        stopLoop(); beep(1046, 400);
        say("Circuit done! " + hype("done"), true);
        W.idx++; while (W.idx < W.steps.length-1 && stepDone(W.steps[W.idx])) W.idx++;
        enter(); return;
      }
      intervalStart();
    }
  }
}
function intervalStart(){
  const iv = R.ivs[R.ii];
  if (iv.work){ beep(1046, 250); say(`${iv.move}. Go!`, true); }
  else { beep(520, 300); say(`Rest. Next, ${iv.next}.`, true); }
  drawRun(document.getElementById("wm"));
}
function phaseStart(){
  const ph = R.phases[R.pi];
  beep(ph.key === "up" ? 988 : ph.key === "down" ? 587 : 440, ph.key === "hold" ? 80 : 140);
  const p = document.getElementById("wmPhase");
  if (p){ p.textContent = ph.label; p.className = "wm-phase " + ph.key; }
}
/* returns true if the set (or side) finished */
function repDone(){
  R.rep++;
  const n = R.rep, tgt = R.target;
  const c = document.getElementById("wmCount");
  if (c) c.innerHTML = n + (tgt ? `<small> / ${tgt}</small>` : "");
  if (n % 2 === 0){ const l = document.getElementById("wmLine"); if (l) l.textContent = hype("mid"); }

  if (tgt && n >= tgt){
    if (R.sides === 2 && R.side === 0){
      R.firstSide = n; R.side = 1; R.rep = 0; R.stage = "switch"; R.t0 = now(); R.said = {};
      beep(1046, 200); say(`${n}. Switch sides.`, true);
      drawRun(document.getElementById("wm"));
      return true;
    }
    W.reps = String(R.alt ? Math.ceil(n/2) : n);
    endSet();
    return true;
  }
  const left = tgt ? tgt - n : 0;
  if (tgt && left === 1) say(`${n}. ${hype("last")}`, true);
  else if (tgt && left === 2) say(`${n}. Two more!`, true);
  else if (tgt >= 8 && n === Math.floor(tgt/2)) say(`${n}. ${hype("half")}`, true);
  else if (!tgt && n % 5 === 0) say(`${n}. ${hype("mid")}`, true);
  else say(String(n), true);
  return false;
}
function endSet(){
  stopLoop();
  beep(1046, 150); setTimeout(() => beep(1318, 250), 170);
  W.doneLine = hype("done");
  say(W.doneLine, true);
  W.view = "log";
  draw();
}
function drawRun(el){
  if (!el || !R) return;
  const st = step();
  let body = "", actions = "";
  const pauseBtn = `<button class="wm-sec" data-a="pause">${R.paused ? "Resume" : "Pause"}</button>`;
  if (R.stage === "pre" || R.stage === "switch"){
    const sideTxt = R.stage === "switch" ? "Switch sides" : "Get set";
    body = `<div class="wm-kicker">${st.kind === "circuit" ? "Circuit" : esc(EX[st.id].name)}</div>
      <div class="wm-phase hold">${sideTxt.toUpperCase()}</div>
      <div class="wm-meter hold"><div id="wmFill"></div></div>
      <div class="wm-count" id="wmBig">3</div>
      <div class="wm-hype" id="wmLine">${esc(R.stage === "switch" ? "Same tempo, other side." : hype("start"))}</div>`;
    actions = `<div class="wm-row">${pauseBtn}<button class="wm-sec" data-a="abort">Cancel</button></div>`;
  }
  else if (R.type === "tempo"){
    const ph = R.phases[R.pi];
    const sideLbl = R.sides === 2 ? `<div class="wm-center">${R.side === 0 ? "First" : "Second"} ${M(st.id).sides}</div>` : "";
    body = `<div class="wm-kicker">${esc(EX[st.id].name)}</div>
      <div class="wm-phase ${ph.key}" id="wmPhase">${ph.label}</div>
      <div class="wm-meter"><div id="wmFill"></div></div>
      <div class="wm-count" id="wmCount">${R.rep}${R.target ? `<small> / ${R.target}</small>` : ""}</div>${sideLbl}
      <div class="wm-hype" id="wmLine">${esc(hype("mid"))}</div>`;
    actions = `<div class="wm-row">${pauseBtn}<button class="wm-sec" data-a="endset">End set</button></div>`;
  }
  else if (R.type === "hold"){
    body = `<div class="wm-kicker">${esc(EX[st.id].name)}</div>
      <div class="wm-phase up">HOLD</div><div class="wm-meter up"><div id="wmFill"></div></div>
      <div class="wm-count" id="wmBig">${R.secs}</div><div class="wm-center">${R.sides === 2 ? (R.side === 0 ? "First " : "Second ") + M(st.id).sides : ""}</div>
      <div class="wm-hype" id="wmLine">Long, steady breaths.</div>`;
    actions = `<div class="wm-row">${pauseBtn}<button class="wm-sec" data-a="endset">End hold</button></div>`;
  }
  else if (R.type === "walk"){
    body = `<div class="wm-kicker">${esc(EX[st.id].name)}</div>
      <div class="wm-phase up">WALK</div>
      <div class="wm-count" id="wmBig">0:00</div><div class="wm-center">Target ${esc(EX[st.id].reps)}</div>
      <div class="wm-hype" id="wmLine">Tall posture. Slow, steady steps.</div>`;
    actions = `<button class="wm-go" data-a="endset">Done</button>`;
  }
  else if (R.type === "circuit"){
    const iv = R.ivs[R.ii], e = EX[st.id];
    const nextIv = R.ivs[R.ii+1];
    body = `<div class="wm-kicker">Round ${iv.round+1} of ${e.sets}</div>
      <div class="wm-phase ${iv.work ? "up" : "down"}">${iv.work ? "WORK" : "REST"}</div>
      <div class="wm-meter ${iv.work ? "up" : "down"}"><div id="wmFill"></div></div>
      <div class="wm-count" id="wmBig">${iv.d}</div>
      <h1 class="wm-ex" style="text-align:center">${esc(iv.work ? iv.move : "Next: " + iv.next)}</h1>
      <div class="wm-center">${nextIv && iv.work ? (nextIv.work ? "" : "Then rest " + nextIv.d + " s") : ""}</div>`;
    actions = `<div class="wm-row">${pauseBtn}<button class="wm-sec" data-a="abort">Stop circuit</button></div>`;
  }
  el.innerHTML = frame(body, actions);
}

/* ---------- rest ---------- */
function startRest(prevStep){
  const secs = BIG.has(prevStep.id) ? 120 : 75;
  W.view = "rest";
  R = {type:"rest", end: now() + secs*1000, total: secs, said:{}, paused:false};
  W.restLine = hype("rest");
  draw();
  startLoop(restTick);
}
function restTick(){
  if (!R || R.paused) return;
  const left = (R.end - now())/1000;
  const b = document.getElementById("wmBig"), f = document.getElementById("wmFill");
  if (b) b.textContent = mmss(left);
  if (f) f.style.width = Math.max(0, Math.min(100, 100 - (left/R.total)*100)) + "%";
  if (left <= 10 && left > 9 && !R.said.ten){ R.said.ten = 1; say("Ten seconds. Get ready.", true); }
  const n = Math.ceil(left);
  if (n <= 3 && n > 0 && !R.said["r"+n]){ R.said["r"+n] = 1; beep(880, 100); }
  if (left <= 0) restOver();
}
function restOver(){
  stopLoop(); beep(1046, 350);
  const st = step();
  W.view = "ready";
  if (st.kind === "set"){
    const e = EX[st.id];
    const last = st.i === e.sets-1 && st.i > 0;
    say(`Next up: ${e.name.replace(/\(.*?\)/g, "")}. Set ${st.i+1} of ${e.sets}.${sugSpeech(st)} ${last ? hype("lastSet") : ""}`, true);
    W.kg = e.bw ? "" : lastKg(st.id);
  } else if (st.kind === "circuit") say("Next up: the conditioning circuit.", true);
  draw();
}
function drawRest(el){
  const st = step();
  let nextTxt = "";
  if (st.kind === "set") nextTxt = `${esc(EX[st.id].name)} · set ${st.i+1} of ${EX[st.id].sets}`;
  else if (st.kind === "circuit") nextTxt = "Conditioning circuit";
  const left = R ? (R.end - now())/1000 : 0;
  const body = `<div class="wm-kicker">Rest</div>
    <div class="wm-count" id="wmBig" style="margin-top:18px">${mmss(left)}</div>
    <div class="wm-meter down"><div id="wmFill"></div></div><!--side-->
    <div class="wm-lbl">Next up</div><div class="wm-target" style="font-size:18px">${nextTxt}</div>
    <div class="wm-hype">${esc(W.restLine)}</div>`;
  const actions = `<div class="wm-row"><button class="wm-sec" data-a="rest-">−15 s</button><button class="wm-sec" data-a="rest+">+15 s</button></div>
    <button class="wm-go" data-a="restskip">I'm ready</button>`;
  el.innerHTML = frame(body, actions);
}

/* ---------- saving ---------- */
function readInputs(){
  const k = document.getElementById("wmKg"); if (k) W.kg = k.value.trim().replace(",", ".");
  const r = document.getElementById("wmReps"); if (r) W.reps = r.value.trim();
}
function saveSet(){
  readInputs();
  const st = step(), e = EX[st.id];
  const u = e.unit === "s" ? "seconds" : e.unit === "m" ? "metres" : "reps";
  if (!e.bw && num(W.kg) == null) return toast("Add the weight (0 for no weight)");
  if (!num(W.reps)) return toast(`Add your ${u}`);
  const best = bestBefore(st.id, W.date), key = e.bw ? "reps" : "kg";
  const s = logOf(st.id, st.i);
  s.done = true;
  if (!e.bw) s.kg = fmtNum(num(W.kg)); else delete s.kg;
  s.reps = fmtNum(num(W.reps));
  DB.unsaved = true; touchSession(W.date); save();
  const v = num(s[key]), unit = e.bw ? e.unit : "kg";
  const today = Math.max(0, ...doneSets(W.date, st.id).filter(q => q !== s).map(q => num(q[key]) || 0));
  if (best > 0 && v > best && v > today){
    W.prs = W.prs.filter(p => p.id !== st.id);
    W.prs.push({id:st.id, text:`${shortName(e.name)}: ${fmtNum(v)} ${unit} (was ${fmtNum(best)})`});
    say(hype("pr"), true); toast("New personal best! 🏆");
  }
  next(true);
}
function updateBar(){ const t = totals(); const b = document.querySelector("#wm .wm-bar div"); if (b) b.style.width = (t.total ? Math.round(t.done*100/t.total) : 0) + "%"; }

function finishSession(){
  W.finishLine = hype("finish");
  beep(784, 150); setTimeout(() => beep(1046, 150), 160); setTimeout(() => beep(1318, 400), 320);
 
  say(W.finishLine, true);
}

/* ---------- settings sheet ---------- */
function settingsSheet(){
  const s = S();
  const tog = (k, lbl) => `<label class="wm-tog"><span>${lbl}</span><input type="checkbox" data-set="${k}"${s[k] ? " checked" : ""}></label>`;
  return `<div class="wm-scrim" data-a="settings"></div><div class="wm-sheet">
    <h2>Coach settings</h2>
    ${tog("voice","Voice (counts reps, hype lines)")}${tog("beeps","Tempo beeps")}<p class="wm-target" style="font-size:13px">No beeps? Check the ring/silent switch and volume.</p>
    <div class="wm-lbl">Tempo</div>
    ${Object.entries(TEMPOS).map(([k,t]) => `<label class="wm-tog"><span><b>${t.name}</b><br><small>${t.desc}</small></span><input type="radio" name="tempo" data-tempo="${k}"${s.tempo === k ? " checked" : ""}></label>`).join("")}
    <button class="wm-go" data-a="settings" style="width:100%;margin-top:14px">Done</button></div>`;
}

/* ---------- input ---------- */
function bump(id, dir){
  const inp = document.getElementById(id); if (!inp) return;
  const isKg = id === "wmKg";
  let v = parseFloat(inp.value.replace(",", "."));
  if (isNaN(v)) v = 0;
  v = Math.max(0, v + dir * (isKg && DB.settings.step !== "auto" ? Number(DB.settings.step) || 1 : 1));
  inp.value = isKg ? String(Math.round(v*2)/2) : String(Math.round(v));
  readInputs();
}
function onClick(e){
  const t = e.target;
  if (t.dataset && (t.dataset.set || t.dataset.tempo)){
    const s = S();
    if (t.dataset.set) s[t.dataset.set] = t.checked;
    if (t.dataset.tempo) s.tempo = t.dataset.tempo;
    save();
    if (R && R.type === "tempo") R.phases = phasesFor(step().id);
    return;
  }
  const b = t.closest("[data-a]"); if (!b) return;
  act(b.dataset.a, b);
}
function act(a, b){
  const st = step();
  switch (a){
    case "exit":
      if (confirm("Leave workout mode? Sets you've saved are kept.")) close();
      break;
    case "close": { const any = totals().done > 0; close(); if (any) askBackup(); break; }
    case "settings": readInputs(); W.settings = !W.settings; if (W.view === "run") drawRun(document.getElementById("wm")); else draw(); break;
    case "warmdone": { const X = DB.extras[W.date] = DB.extras[W.date] || {}; X.warmup = true; save(); say("Warm-up done. Let's lift.", true); next(false); break; }
    case "warmskip": next(false); break;
    case "skipstep": W.idx++; enter(); break;
    case "skipex": { const id = st.id; while (step().id === id) W.idx++; enter(); break; }
    case "findone": { const X = DB.extras[W.date] = DB.extras[W.date] || {}; X.finisher = true; save(); W.idx++; enter(); break; }
    case "start": st.kind === "circuit" ? startCircuit() : startRun(); break;
    case "logonly":
      readInputs();
      W.reps = String(M(st.id).mode === "hold" ? M(st.id).secs : M(st.id).mode === "walk" ? EX[st.id].hi : M(st.id).open ? "" : EX[st.id].hi);
      W.doneLine = "Log it and keep moving."; W.view = "log"; draw(); break;
    case "pause":
      if (!R) break;
      R.paused = !R.paused;
      if (R.paused){ R.pausedAt = now(); hush(); say("Paused.", true); }
      else { const d = now() - R.pausedAt; if (R.t0) R.t0 += d; if (R.end) R.end += d; say("Back to it.", true); }
      { const pb = b || document.querySelector('#wm [data-a="pause"]'); if (pb) pb.textContent = R.paused ? "Resume" : "Pause"; }
      break;
    case "endset":
      if (!R) break;
      if (R.type === "tempo") W.reps = String(R.sides === 2 && R.side === 1 ? Math.min(R.firstSide, R.rep) || R.firstSide : R.alt ? Math.ceil(R.rep/2) : R.rep);
      else if (R.type === "hold") W.reps = String(Math.min(R.secs, Math.round((now() - R.t0)/1000)));
      else if (R.type === "walk") W.reps = String(EX[st.id].hi);
      endSet(); break;
    case "abort": stopLoop(); hush(); enter(); break;
    case "save": saveSet(); break;
    case "redo": W.view = "ready"; draw(); break;
    case "rest-": if (R) { R.end -= 15000; } break;
    case "rest+": if (R) { R.end += 15000; R.total += 15; } break;
    case "restskip": restOver(); break;
    case "wmKg-": bump("wmKg", -1); break;
    case "wmKg+": bump("wmKg", 1); break;
    case "wmReps-": bump("wmReps", -1); break;
    case "wmReps+": bump("wmReps", 1); break;
  }
}

window.WM = {open, close, isOpen: () => !!W};
})();
