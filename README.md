# My Training

An iPhone strength-training log, built as a Home Screen web app. It uses the training program from the Android Health Plan app, without meals, weigh-ins or the watch link.

- `data.js`: the starting plan (exercises, workouts, week)
- `app.js`: storage, progression rules, and the Today, Progress, Plan and More tabs
- `creator.js`: 5-day plan creator, with the goals and their workouts
- `swim.js`: swim log (pool or ocean, distance, time, pace)
- `coach.js`: guided workout with tempo, voice and rest timers
- `sw.js`: offline copy. **Change `VERSION` (and the version on the More tab) with every release**, or phones keep the old files.

No build step: serve this folder over HTTPS. All data stays in the phone's `localStorage` under `mytraining.v1`.
