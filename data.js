/* The starting plan. After first launch the phone keeps its own copy, edited on the Plan tab.
   load: "each" (a dumbbell in each hand) | "one" (one dumbbell) | "bw" (bodyweight)
   per:  "leg" | "arm" | "side" | ""     unit: "reps" | "s" | "m" */
const WARMUP = [
  "March on the spot or brisk walk: 2 min",
  "Arm circles, forwards and back: 10 each way",
  "Bodyweight good mornings: 10",
  "Bodyweight squats to a chair: 10",
  "Cat-cow on hands and knees: 8 slow reps",
  "World's greatest stretch: 4 each side"
];
const MOBILITY_FLOW = "10-minute mobility flow: cat-cow × 8, child's pose 45 s, hip flexor lunge stretch 45 s each side, seated hamstring stretch 45 s each side, open-book × 6 each side.";
const MOBILITY_LINKS = [
  ["90/90 hip switch","90 90 hip switch beginner"],["Couch stretch","couch stretch beginner"],["Thread the needle","thread the needle stretch"],
  ["Open book","open book thoracic rotation stretch"],["World's greatest stretch","worlds greatest stretch beginner"],
  ["Ankle wall rocks","knee to wall ankle mobility"],["Figure-4 stretch","figure 4 stretch"]
];
const x = (name, sets, lo, hi, load, q, more) => Object.assign({name, sets, lo, hi, load, q, per:"", unit:"reps"}, more);
const DEFAULT_EX = {
  gsq:    x("Goblet squat to a chair or box",3,8,12,"one","dumbbell goblet squat to box form"),
  rdl:    x("Dumbbell Romanian deadlift",3,8,12,"each","dumbbell romanian deadlift form"),
  rlunge: x("Reverse lunge (hold a chair if needed)",3,8,8,"each","dumbbell reverse lunge form beginner",{per:"leg"}),
  bridge: x("Glute bridge, dumbbell on hips",3,12,15,"one","dumbbell glute bridge form"),
  calf:   x("Standing calf raise",2,15,15,"each","dumbbell standing calf raise form"),
  deadbug:x("Dead bug",3,6,6,"bw","dead bug exercise form beginner",{per:"side"}),
  fpress: x("Floor press",3,8,12,"each","dumbbell floor press form"),
  row1:   x("One-arm row, hand and knee on the chair seat",4,10,10,"one","one arm dumbbell row on chair form",{per:"arm"}),
  ohp:    x("Seated overhead press (chair, back upright)",3,8,10,"each","seated dumbbell shoulder press chair form"),
  rfly:   x("Seated bent-over reverse fly",2,12,15,"each","seated bent over dumbbell reverse fly form"),
  hammer: x("Hammer curl",3,10,12,"each","dumbbell hammer curl form"),
  pushup: x("Incline push-up (kitchen bench; chair seat when 15 is easy)",2,5,15,"bw","incline push up kitchen counter beginner",{open:true}),
  dl:     x("Dumbbell deadlift (dumbbells beside feet)",3,8,10,"each","dumbbell deadlift form beginner"),
  split:  x("Split squat, back foot on floor",3,8,8,"each","dumbbell split squat form",{per:"leg"}),
  stepup: x("Step-up onto a low step (20–30 cm)",3,8,8,"each","dumbbell step up form beginner",{per:"leg"}),
  splank: x("Side plank from knees",3,20,30,"bw","side plank from knees form",{per:"side",unit:"s"}),
  carry:  x("Farmer carry around the house",3,30,40,"each","dumbbell farmer carry form",{unit:"m"}),
  ngfp:   x("Neutral-grip floor press (1 s pause, elbows on floor)",3,8,12,"each","neutral grip dumbbell floor press form"),
  bor:    x("Two-arm bent-over row",4,10,12,"each","dumbbell bent over row form"),
  arnold: x("Arnold press, seated",2,10,10,"each","seated arnold press form"),
  lat:    x("Lateral raise",2,12,15,"each","dumbbell lateral raise form"),
  tri:    x("Overhead triceps extension",3,10,12,"one","dumbbell overhead triceps extension form"),
  circuit:x("Conditioning circuit: goblet squat, row, step-up, march with dumbbells",4,30,30,"bw","",{rounds:true}),
  pgsq:   x("Goblet squat pause (2 s at bottom)",2,8,8,"one","pause goblet squat form")
};
const DEFAULT_WORKOUTS = {
  lowerA:{name:"Lower body A", ex:["gsq","rdl","rlunge","bridge","calf","deadbug"], finisher:"Mobility finisher (8 min): 90/90 hip switches × 8 each side, couch stretch 45 s each side, deep squat hold to a support 3 × 30 s."},
  upperA:{name:"Upper body A", ex:["fpress","row1","ohp","rfly","hammer","pushup"], finisher:"Mobility finisher (8 min): thread-the-needle × 6 each side, doorway chest stretch 45 s, open-book rotation × 8 each side."},
  lowerB:{name:"Lower body B", ex:["dl","split","stepup","splank","carry"], finisher:"Mobility finisher (8 min): ankle wall rocks × 10 each side, pigeon or figure-4 stretch 45 s each side, 90/90 hip switches × 8."},
  upperB:{name:"Upper body B + conditioning", ex:["ngfp","bor","arnold","lat","tri","circuit"], finisher:"Mobility finisher (6 min): thread-the-needle, doorway chest stretch, child's pose."}
};
const DEFAULT_WEEK = ["rest","lowerA","upperA","walk","lowerB","walk","upperB"]; // index 0 = Sunday
const OFFDAYS = {
  swim:{name:"Swim", note:"Log your distance and time when you're done. A few minutes of mobility helps your shoulders."},
  walk:{name:"Walk + mobility", note:"30–45 minute walk (hills if you have them) plus the 10-minute mobility flow."},
  rest:{name:"Rest day", note:"Walk anywhere you like, and do the mobility flow if you feel stiff."}
};
