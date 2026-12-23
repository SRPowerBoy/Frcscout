# FRS Scout

A scouting site for [FRS Simulator](https://frsim.com) REBUILT events and drivers.

**Live site:** https://srpowerboy.github.io/Frcscout/

## What it does

- **Rankings:** an overall leaderboard of every REBUILT driver the data pull can find, with region, activity and ranked-only filters.
- **You:** pick your frsim name to see your overall rank, where you'd land in an event, your projected alliance, your best partners and your toughest opponents.
- **Events:** official events by default (community events behind a toggle). Each one has an overview, division boards, projected and actual alliances (or team power rankings for bracket events) and the full field.
- **Scout one division:** once an event's divisions are drawn, a division picker appears next to the event picker. Choosing one scopes every tab (Overview, Drivers, You, Pick list, Predict) to that division. The Overview then adds live standings against scout rank, who's beating or below their scouting, and how many of the division's played quals the predictor called correctly.
- **Live results count:** quals already played in an event that's still running feed the match rating and win rate right away. Its standings only count as a finished result once the event ends.
- **Ranked seasons:** only the current ranked season is used. When frsim resets the ladders, last season's ratings and rating history are dropped and everyone shows as unplaced until they place again.
- **Bad-game outliers:** a match where a driver did far worse than they normally do (below their own Q1 − 1.5×IQR of performance vs expectation, 12+ matches needed) is left out of that driver's match rating, adjusted scoring and Elo. Teammates and opponents keep the match.
- **New robots:** every robot with a tracked 3v3 game is ranked. Robots with few games are pulled toward an average robot (60) and tagged "few games"; new ones are tagged NEW for 10 days. Your robots splits robots you've played from ones you haven't (those only get a marked guess).
- **Score weights:** see [The scout score](#the-scout-score). Defense = points opponents score against you vs their norm; foul points frsim awards the other alliance land there too.
- **3v3 only (off):** `ONLY3` in index.html limits the match models to 3v3. Backtest: 73.6% of later 3v3 winners called vs 77.3% with every mode, so it stays off.
- **No credit for carries:** event results are 90% qual rank and only 10% playoff depth, and titles add little, because playoffs and titles are alliance results. Per-driver event points count 5%.
- **Robot learning:** the robot model has a shared term for how practised each driver is on their robot at the time of the match (games on it, banded), so new robots aren't blamed for first-game drivers.
- **Fast loading:** the workflow runs `node precompute.mjs _site` after each data pull. It runs the site's model code in Node and writes `boot.js` (events, light profiles, every driver's finished numbers in columns, robot summary, heatmap buckets; ~0.9 MB gzipped), then points `_site/index.html` at it instead of `data.js` and stamps it with a hash of the model code. The page shows from `boot.js` in well under a second; `data.js` loads in the background (or as soon as You, Robots, a driver panel or shared matches need it). Opened locally without `boot.js`, the page computes everything itself.
- **Alliance selection:** predicts seeds (final rankings, or current RP + expected RP from remaining quals, or scout strength), a snake draft by strength (1→8, 8→1, 1→8; seeds 1-3 may pull a captain from 2+ seeds down in round 1, which moves everyone below up), and title odds from 5,000 simulated double-elimination brackets. Shows every pick in order, keeps real picks while a selection is running, and opens on the actual draft once it's finished.
- **Robot specs:** `SPECS` in index.html holds each robot's stats from frsim's robot files. The Robots page fits robot score = base + a sum of the stats (fire rate is additive, not a multiplier), non-negative and ridge-shrunk; practice advice leans on that for new robots with few games. Adjusted scoring and match rating take teammates out, so being carried doesn't lift you.
- **Driver panel:** every official qual and playoff match, community event results, lifetime match totals, ranked ladders and rating history.
- **Robots:** three tabs. *Best with each robot*: pick a robot and see everyone who drove it in the past month, ranked (recent games count most, 1v1 left out). *Robot rankings*: every robot from best to worst. Each 3v3 match's winning margin is split between the drivers and their robots and solved for all of them together, so a robot only gets credit beyond its drivers' skill. Ranked games give every player's robot. Backtested on unseen matches: 72.4% of winners picked with robots vs 69.5% from drivers alone. *Your robots*: fit = robot score × your skill on it, where your skill is the points per robot you score on it vs what that robot normally scores (×1.00 = its norm).
- **Junk games:** casual matches where a player's alliance scored under half their usual per robot, or the other side barely scored, are left out of every rating. Ranked and event games always count.
- **Partners:** for any driver, who they win with and who beats them, in team games. *Edge* is wins above what the ratings expected in those exact games, pulled toward zero when there are few. *Worth trying* lists drivers near their level, active this week, that they've never teamed with.
- **Records:** top scores, biggest upsets (by today's ratings), longest win streaks, best duos (or 1v1 rivalries) and best shootouts, by mode, for all tracked games, the past 7 days or official events.
- **Challenge (Beat the model):** call the winner of real past event matches against the predictor. Your record is saved in your browser. The model has an edge, since its ratings have already learned from those games.
- **Compare** up to 4 drivers: how each scores on every robot and robot type (turrets, dumpers, no shooter), and a "Why better than me?" button that splits the Scout score gap into its parts plus robot differences, with an improvement plan to catch that driver. The robot rankings also show how robots rank among all drivers, the top 5% and the top 1%. Also a **match predictor** for any red vs blue lineup.

## The scout score

Every driver is rated on one scale (50 = the median driver, 99 = the best):

| Weight | Input |
| --- | --- |
| 30% | Match rating: how much each driver adds to their alliance's winning margin, solved match by match over every game that counts (1v1 games count 0.2× a team game) |
| 28% | Adjusted scoring: points you put up per match beyond what your teammates, your robot and the level of the opponents explain (all solved together over every match) |
| 15% | Elo: updated after every match in order, event games count more |
| 10% | Defense: points opponents score against you vs their norm |
| 10% | Experience (matches, hours, events entered) |
| 5% | Own event points |
| 2% | Tournament results (mostly qual rank) |
| 0% | Ranked ladder rating, while the new season settles |
| 0% | Win rate and recent form (shown on the site, but they added nothing on top of the rest) |
| 0% | Blocks (ignored on purpose) |

Recent results count most: a match or event from today counts fully, and its weight drops in a straight line to 1/10 at 30 days old. Anything older than a month counts 1/10 as much. No lifetime averages go into the score, but Experience does use lifetime totals.

**Win chances** add up the drivers' strength (the scout score before it's put on the 1–99 scale), with two adjustments: an alliance's best driver counts 0.7×, and drivers with under 5 tracked games are marked down a little. They don't know which robot each driver will bring.

## How accurate it is

The site shows the current number. `holdout.mjs` hides each of the last 2 weeks in turn, rates everyone on what came before, and predicts the hidden matches. Lifetime totals behind Experience can't be rewound, so it's slightly generous.

The table below is from the original Dec 12 fit; the weights have changed since. Those weights come from a backtest in `backtest/`: every match we have (about 52,000) is predicted using only data from before it, and the weights that pick the most winners are kept. Picking the alliance with the higher total strength:

| Test | Before | Now |
| --- | --- | --- |
| WCP Corgi Cup quals, predicted from data pulled before the event (413 matches) | 72.7% | 76.3% |
| Past official quals (rolling, about 1,100 matches) | 73.7% | 76.1% |
| Ranked games (about 33,000) | 72.0% | 73.0% |
| Casual games (about 16,500) | 66.6% | 67.3% |

To rerun it: `git show ffecb9d:data.js > backtest/data_pre.js`, then `node backtest/baseline.mjs`. `features.mjs` + `fit.mjs` refit the weights.

## Updating the data

frsim's API refuses requests from other websites, so the data is pulled by a Node script and saved as `data.js`:

```
node fetch.mjs                  # refresh everything
node fetch.mjs <event id>       # also scout this event (find ids with: node fetch.mjs list)
node fetch.mjs --me "YourName"  # make sure a driver is included
```

Then commit and push `data.js` to update the live site.

Unofficial; not affiliated with FRS Simulator or WCP.

## Renamed players

frsim lists every player's old names and when they changed. The fetcher merges an old name's profile into the current one and rewrites every match, event and ranking to the current name, using whoever held the name at that time (in case a name gets reused). On the site, old names work in search, in "You", Compare, the predictor and the builder, and a driver's page shows "Formerly …".

## Live updates

`.github/workflows/live.yml` runs `node fetch.mjs --live` every 5 minutes. That pull fetches only the events and the drivers in live or upcoming events, takes a few seconds, and deploys to Pages. A full pull runs once a day; drivers who are playing regularly are pulled again every time, everyone else every 3 days (frsim only shows a player's latest 20 matches, 30 for ranked). Open pages check `version.json` and reload in place when new data is out. GitHub can start scheduled runs a few minutes late.

The **You** page also has **What to improve**: your biggest score gains compared with the drivers just above you, plus patterns from your recent games. **Match analysis** shows your best and worst games, and games where opponents played below their level, with the robots everyone used. The **Robots** page ranks every robot for you: robot edge + practice effect + your own results on it.
