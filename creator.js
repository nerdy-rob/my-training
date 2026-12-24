/* 5-day plan creator: pick a goal, days and length, preview, use. Everything stays editable on the Plan tab.
   Each goal lists five workouts, most important exercise first, alternating muscle groups so hard days don't stack up. */
const LOWER_FIN = DEFAULT_WORKOUTS.lowerA.finisher, UPPER_FIN = DEFAULT_WORKOUTS.upperA.finisher;
const MAIN_LIFTS = new Set(["gsq","rdl","dl","split","rlunge","stepup","bridge","fpress","ngfp","bor","row1","ohp"]);
// main / extra = [sets, lowest reps, highest reps]
const GOALS = {
  strength:{name:"Get stronger", desc:"Heavier weights, fewer reps, more sets of the big lifts", main:[4,5,8], extra:[3,8,12], days:[
    ["Lower strength A","L",["gsq","rdl","split","calf","deadbug"]],
    ["Upper strength A","U",["fpress","row1","ohp","hammer","tri"]],
    ["Lower strength B","L",["dl","rlunge","bridge","splank","carry"]],
    ["Upper strength B","U",["ngfp","bor","arnold","rfly","pushup"]],
    ["Full body","L",["stepup","row1","ohp","deadbug","carry"]]]},
  muscle:{name:"Build muscle and tone", desc:"Moderate weights, 8–12 reps, a bit of everything", main:[3,8,12], extra:[3,10,15], days:[
    ["Legs A","L",["gsq","rdl","split","calf","deadbug"]],
    ["Chest, shoulders and triceps","U",["fpress","ohp","lat","tri","pushup"]],
    ["Glutes and hamstrings","L",["dl","bridge","rlunge","stepup","splank"]],
    ["Back and biceps","U",["bor","row1","rfly","hammer","carry"]],
    ["Full body","L",["pgsq","ngfp","bridge","arnold","lat","deadbug"]]]},
  glutes:{name:"Legs and glutes", desc:"Three lower body days, two upper body days", main:[3,8,12], extra:[3,12,15], days:[
    ["Glutes and hamstrings","L",["rdl","bridge","rlunge","calf","splank"]],
    ["Upper body A","U",["fpress","row1","lat","tri","deadbug"]],
    ["Legs","L",["gsq","split","stepup","calf","deadbug"]],
    ["Upper body B","U",["ohp","bor","rfly","hammer","pushup"]],
    ["Glutes and core","L",["dl","bridge","pgsq","splank","carry"]]]},
  fitness:{name:"Get fitter and lose fat", desc:"Lighter weights, more reps, two conditioning circuits", main:[3,10,15], extra:[2,12,15], days:[
    ["Lower body","L",["gsq","rdl","stepup","calf","deadbug"]],
    ["Upper body + circuit","U",["fpress","row1","ohp","circuit"]],
    ["Glutes and core","L",["bridge","rlunge","splank","carry"]],
    ["Upper body","U",["ngfp","bor","lat","hammer","tri"]],
    ["Full body + circuit","L",["dl","pushup","split","circuit"]]]},
  upper:{name:"Upper body and posture", desc:"Three upper body days with extra back work, two lower body days", main:[3,8,12], extra:[3,10,15], days:[
    ["Back and shoulders","U",["row1","ohp","rfly","lat","deadbug"]],
    ["Lower body A","L",["gsq","rdl","bridge","calf","splank"]],
    ["Chest and arms","U",["fpress","pushup","hammer","tri"]],
    ["Lower body B","L",["dl","split","stepup","carry"]],
    ["Back and posture","U",["bor","ngfp","rfly","arnold","deadbug"]]]},
  custom:{name:"Build my own", desc:"Five empty days that you fill yourself", days:[1,2,3,4,5].map(n => ["Day " + n,"",[]])}
};
const MON_FIRST = [1,2,3,4,5,6,0];

/* Work out the plan without changing anything: {ex:{id:changes}, workouts, week} */
function draftPlan(goal, days, size){
  const G = GOALS[goal], ex = {}, workouts = {}, week = Array(7).fill("rest"), stamp = Date.now().toString(36);
  const order = MON_FIRST.filter(d => days.includes(d));
  G.days.forEach(([name, kind, ids], i) => {
    let list = ids.filter(id => DB.plan.ex[id]);
    if (size === "short" && list.length > 4) list = list.slice(0, 4);
    list.forEach(id => {
      const e = DB.plan.ex[id]; if (e.rounds) return;
      const [sets, lo, hi] = MAIN_LIFTS.has(id) ? G.main : G.extra;
      // timed, distance and bodyweight moves keep their own targets
      ex[id] = e.unit === "reps" && e.load !== "bw" ? {sets, lo, hi} : {sets};
    });
    const id = "p" + stamp + i;
    workouts[id] = {name, ex:list, finisher:kind === "L" ? LOWER_FIN : kind === "U" ? UPPER_FIN : ""};
    week[order[i]] = id;
  });
  if (goal !== "custom"){ const off = MON_FIRST.filter(d => week[d] === "rest"); if (off.length) week[off[0]] = "walk"; }
  return {ex, workouts, week};
}
/* A workout already under way today stays as it is; the change starts tomorrow */
function freezeToday(){
  const t = todayIso();
  if (DB.sess[t] && DB.sess[t].ex.some(id => doneSets(t, id).length)) DB.sess[t].keep = true;
  Object.keys(DB.swap).forEach(d => { if (d >= t) delete DB.swap[d]; });
}
function usePlan(p){
  DB.prev = {plan:clone(DB.plan), block:clone(DB.block || {})};
  freezeToday();
  Object.entries(p.ex).forEach(([id, c]) => Object.assign(DB.plan.ex[id], c));
  DB.plan.workouts = p.workouts; DB.plan.week = p.week;
  DB.block = {start:mondayOf(todayIso())};
}
function undoPlan(){
  const p = DB.prev; if (!p) return;
  freezeToday();
  DB.plan = {ex:Object.assign({}, DB.plan.ex, p.plan.ex), workouts:p.plan.workouts, week:p.plan.week};
  if (p.block && p.block.start) DB.block = p.block;
  delete DB.prev; DB = normalise(DB);
}

function creatorHtml(s){
  if (s.step === 1) return `<h2>What's the main goal?</h2><p class="muted small" style="margin:0 0 8px">Five workouts a week. You can change everything afterwards.</p>
    ${Object.entries(GOALS).map(([k,g]) => `<button class="item" data-goal="${k}"><span class="g">${esc(g.name)}<small>${esc(g.desc)}</small></span><span class="chev">›</span></button>`).join("")}`;
  if (s.step === 2) return `<h2>${esc(GOALS[s.goal].name)}</h2><div class="lbl">Which five days?</div>
    <div class="chips">${MON_FIRST.map(d => `<button data-day5="${d}" class="${s.days.includes(d)?"on":""}" aria-pressed="${s.days.includes(d)}">${DAYNAMES[d].slice(0,3)}</button>`).join("")}</div>
    ${s.goal === "custom" ? "" : `<div class="lbl">How long is each workout?</div><div class="seg"><button data-size="short" class="${s.size==="short"?"on":""}">Shorter (up to 4)</button><button data-size="full" class="${s.size==="full"?"on":""}">Full (4–6 exercises)</button></div>`}
    <button class="btn wide" data-s="preview" style="margin-top:18px">See the plan</button><button class="btn ghost wide" data-s="step1">Back</button>`;
  const p = s.draft;
  return `<h2>Your 5-day plan</h2><p class="muted small" style="margin:0">Goal: ${esc(GOALS[s.goal].name)}</p>
    ${MON_FIRST.map(d => { const w = p.workouts[p.week[d]]; if (!w) return "";
      return `<div class="day5"><b>${DAYNAMES[d]}: ${esc(w.name)}</b>${w.ex.length ? w.ex.map(id => { const e = Object.assign({}, DB.plan.ex[id], p.ex[id]); return `<div><span>${esc(shortName(e.name))}</span><span class="muted">${e.rounds ? e.sets + " rounds" : e.open ? e.sets + " × max" : e.sets + " × " + esc(repText(e))}</span></div>`; }).join("") : `<div class="muted">Empty: add exercises on the Plan tab</div>`}</div>`; }).join("")}
    <p class="muted small">This replaces the current week and starts a new 6-week block. Everything already logged is kept, and you can go back to the old plan.</p>
    <button class="btn wide" data-s="useplan">Use this plan</button><button class="btn ghost wide" data-s="step2">Back</button>`;
}
/* Returns true if the tap belonged to the creator */
function creatorTap(t){
  const s = sheet; if (!s || s.kind !== "create") return false;
  const b = t.closest("button"); if (!b) return false;
  const d = b.dataset, go = x => openSheet(Object.assign({}, s, x));
  if (d.goal) go({goal:d.goal, step:2});
  else if (d.day5){ const n = +d.day5; go({days:s.days.includes(n) ? s.days.filter(v => v !== n) : s.days.concat(n)}); }
  else if (d.size) go({size:d.size});
  else if (d.s === "step1") go({step:1});
  else if (d.s === "step2") go({step:2});
  else if (d.s === "preview"){ if (s.days.length !== 5) toast(`Pick five days (${s.days.length} picked)`); else go({step:3, draft:draftPlan(s.goal, s.days, s.size)}); }
  else if (d.s === "useplan"){ usePlan(s.draft); planSaved("Your new plan is ready"); scrollTo(0, 0); }
  else return false;
  return true;
}
