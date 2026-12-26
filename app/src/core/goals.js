// Goals come in sets of three. Finishing a set raises the score multiplier for good.
// `run` goals must be met inside one run; `all` goals add up across runs.
const g = (text, scope, stat, n) => ({ text, scope, stat, n });
export const GOAL_SETS = [
  [g('Collect 50 shards in one run', 'run', 'shards', 50), g('Run 600 m in one run', 'run', 'dist', 600), g('Jump 25 times', 'all', 'jumps', 25)],
  [g('Fire a Sunburst', 'all', 'bursts', 1), g('Slide 25 times', 'all', 'slides', 25), g('Take 20 turns', 'all', 'turns', 20)],
  [g('Pick up 4 powers', 'all', 'pickups', 4), g('Run 1,000 m in one run', 'run', 'dist', 1000), g('Smash 5 obstacles', 'all', 'smashes', 5)],
  [g('Run 500 m without a stumble', 'run', 'cleanDist', 500), g('Collect 150 shards in one run', 'run', 'shards', 150), g('Score 5,000 in one run', 'run', 'score', 5000)],
  [g('Run 200 m without touching a shard', 'run', 'dryDist', 200), g('Fire 3 Sunbursts in one run', 'run', 'bursts', 3), g('Find 3 great shards', 'all', 'bigShards', 3)],
  [g('Run 2,000 m in one run', 'run', 'dist', 2000), g('Make 5 close calls', 'all', 'near', 5), g('Collect 1,000 shards', 'all', 'shards', 1000)],
  [g('Take 15 turns in one run', 'run', 'turns', 15), g('Pick up 5 powers in one run', 'run', 'pickups', 5), g('Score 20,000 in one run', 'run', 'score', 20000)],
  [g('Run 1,500 m without a stumble', 'run', 'cleanDist', 1500), g('Smash 60 obstacles', 'all', 'smashes', 60), g('Slide 200 times', 'all', 'slides', 200)],
  [g('Run 3,500 m in one run', 'run', 'dist', 3500), g('Collect 400 shards in one run', 'run', 'shards', 400), g('Make 40 close calls', 'all', 'near', 40)],
  [g('Fire 8 Sunbursts in one run', 'run', 'bursts', 8), g('Run 400 m without touching a shard', 'run', 'dryDist', 400), g('Score 100,000 in one run', 'run', 'score', 100000)],
];

const value = (goal, run) => (goal.stat in run.stats ? run.stats[goal.stat] : run[goal.stat]);

export const goalsFor = (profile) => {
  const set = GOAL_SETS[profile.goalSet];
  return set ? set.map((goal, i) => ({ ...goal, have: Math.min(goal.n, profile.goalHave[i]), done: profile.goalHave[i] >= goal.n })) : [];
};

const credited = (goal, run) => run.credit?.[goal.stat] ?? 0;

/** Live check during a run. Returns indexes that have just been met. */
export function newlyMet(profile, run, already) {
  const set = GOAL_SETS[profile.goalSet];
  if (!set) return [];
  const met = [];
  set.forEach((goal, i) => {
    if (already.has(i) || profile.goalHave[i] >= goal.n) return;
    const have = goal.scope === 'all' ? profile.goalHave[i] + value(goal, run) - credited(goal, run) : value(goal, run);
    if (have >= goal.n) { already.add(i); met.push(i); }
  });
  return met;
}

/**
 * Put a run's results into the profile. Safe to call again as the run goes on (the tab may close at any
 * moment): `run.credit` remembers what has been counted, so only the difference is added.
 * Returns the goals this call finished, and whether that completed the set.
 */
export function bankGoals(profile, run, met = new Set()) {
  const set = GOAL_SETS[profile.goalSet], done = [];
  if (set) set.forEach((goal, i) => {
    const was = profile.goalHave[i] >= goal.n, v = Math.floor(value(goal, run));
    if (met.has(i)) profile.goalHave[i] = Math.max(goal.n, profile.goalHave[i]); // some stats fall back to zero mid-run
    else if (goal.scope === 'all') profile.goalHave[i] += Math.max(0, v - Math.floor(credited(goal, run)));
    else profile.goalHave[i] = Math.max(profile.goalHave[i], v);
    if (!was && profile.goalHave[i] >= goal.n) done.push(goal.text);
  });
  run.credit = { ...run.credit, ...run.stats, shards: run.shards, dist: run.dist, score: run.score };
  const complete = !!set && set.every((goal, i) => profile.goalHave[i] >= goal.n);
  if (complete) { profile.goalSet++; profile.goalHave = [0, 0, 0]; met.clear(); }
  return { done, set: complete };
}

/** Bank shards, distance, best score and goals. Returns null when there is nothing new to save. */
export function bankRun(profile, run, met) {
  const old = run.credit ?? {}, dist = Math.floor(run.dist);
  if (!run.dist || (old.dist === run.dist && old.shards === run.shards)) return null;
  profile.shards += run.shards - (old.shards ?? 0);
  profile.metres += dist - Math.floor(old.dist ?? 0);
  if (!run.credit) profile.runs++;
  profile.best[run.mode] = Math.max(profile.best[run.mode], run.score);
  return bankGoals(profile, run, met);
}
export const multiplierFor = (profile) => 1 + profile.goalSet;
