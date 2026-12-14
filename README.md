# Train the Robo Batsman

An AI competition game for Classes 5 to 8. Every player trains a robot batsman in the nets
(which shot for which ball), then the robot bats on its own in 5 matches:
Street Cricket, Club Cup, PSL Night Match, Pace Attack, National Trials.
At the end the teacher plays the Grand Final: every trained robot bats in one big match.
Everything runs by itself. Winning a match opens the next level (after 2 tries it opens anyway).

## Files
- index.html: the game for players (name, school, class)
- final.html: the Grand Final for the projector (every trained robot bats, then the top 3 podium)
- dashboard.html: the teacher dashboard (PIN protected)
- api/ck.js: the server (scores are worked out here, so they cannot be faked)
- api/_cricket.js: levels, balls, the robot's brain and match rules
- api/_db.js: database connection

## Setup on Vercel
1. Upload all files to a new GitHub repo (keep the api folder).
2. Vercel: Add New → Project → import the repo → Deploy.
3. Storage: connect an Upstash for Redis database (an existing one is fine), then Redeploy.
4. Settings → Environment Variables: add DASHBOARD_PIN with your PIN, then Redeploy.

Players: your-site.vercel.app
Dashboard: your-site.vercel.app/dashboard.html
Grand Final: open it from the dashboard (Open Grand Final)
