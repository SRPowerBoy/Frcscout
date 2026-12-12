# FRS Scout

A scouting site for [FRS Simulator](https://frsim.com) REBUILT events and drivers.

**Live site:** https://srpowerboy.github.io/Frcscout/

## What it does

- **Rankings:** an overall leaderboard of every REBUILT driver the data pull can find, with region, activity and ranked-only filters.
- **You:** pick your frsim name to see your overall rank, where you'd land in an event, your projected alliance, your best partners and your toughest opponents.
- **Events:** official events by default (community events behind a toggle). Each one has an overview, division boards, projected and actual alliances (or team power rankings for bracket events) and the full field.
- **Scout one division:** once an event's divisions are drawn, a division picker appears next to the event picker. Choosing one scopes every tab (Overview, Drivers, You, Pick list, Predict) to that division. The Overview then adds live standings against scout rank, who's beating or below their scouting, and how many of the division's played quals the predictor called correctly.
- **Live results count:** quals already played in an event that's still running feed the match rating and win rate right away. Its standings only count as a finished result once the event ends.
- **Driver panel:** every official qual and playoff match, community event results, lifetime match totals, ranked ladders and rating history.
- **Compare** up to 4 drivers, and a **match predictor** for any red vs blue lineup.

## The scout score

Every driver is rated on one scale (50 = the median driver, 99 = the best):

| Weight | Input |
| --- | --- |
| 32% | Match rating: points each driver adds to their alliance, solved match by match over official quals, playoffs and finals, community tournaments and their latest frsim games (1v1 games count less) |
| 20% | Ranked rating: 3v3 counts most, 2v2 a bit less, 1v1 much less |
| 18% | Tournament results (qual rank, playoff depth, finals, titles, community placings) |
| 12% | Win rate, game by game (event games 1.5×, 1v1 games 0.4×) |
| 7% | Experience (matches, hours, events entered) |
| 6% | Own scoring per official event |
| 5% | Recent form (latest 20 matches, 3v3 rating trend) |
| 0% | Blocks (ignored on purpose) |

Recent results count most: a match or event from today counts fully, and its weight drops in a straight line to 1/10 at 30 days old. Anything older than a month counts 1/10 as much. No lifetime averages go into the score.

## Updating the data

frsim's API refuses requests from other websites, so the data is pulled by a Node script and saved as `data.js`:

```
node fetch.mjs                  # refresh everything
node fetch.mjs <event id>       # also scout this event (find ids with: node fetch.mjs list)
node fetch.mjs --me "YourName"  # make sure a driver is included
```

Then commit and push `data.js` to update the live site.

Unofficial; not affiliated with FRS Simulator or WCP.
