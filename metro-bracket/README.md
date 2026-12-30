# SienaHoop 2027 Metro Conference Bracket Contest

Drop-in GitHub + ProBoards plugin package modeled directly after your existing `#sh-pickem` plugin, using a **completely separate Google Sheet and Apps Script Web App**.

## Files in This Package
- `bracket.html` — Isolated `#sh-bracket` markup (starts hidden for guests).
- `bracket.css` — Isolated `#sh-bracket` dark green & gold stylesheet (zero conflict with `#sh-pickem`).
- `bracket.js` — Zero-dependency vanilla JS (`proboards.data("user")`, JSONP reads, 64-hex `getChallenge` POST handshake, CSV exports, collapse state).
- `Code.gs` — Dedicated Google Apps Script backend for your new Metro Bracket Google Sheet.

## Setup Checklist (~45 minutes total)
1. **Create a brand-new Google Sheet** named `SienaHoop 2027 Metro Bracket`.
2. Open **Extensions → Apps Script**, paste `Code.gs`, save, and reload the Sheet.
3. From the new top menu **SienaHoop Bracket**, click **1. Setup Contest Tabs** to create `Config`, `Teams`, `Bracket`, `Entries`, and `Standings`.
4. Click **Deploy → New deployment → Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone
   - Copy the generated `/exec` URL.
5. In `bracket.js`, replace `REPLACE_WITH_NEW_BRACKET_WEB_APP_ID` with your new Web App URL.
6. Commit `bracket.html`, `bracket.css`, and `bracket.js` to your GitHub repo and load the CSS/JS on a dedicated ProBoards Custom Page (or plugin container).
7. When official seeds are set (late Feb/early Mar), update the `Teams` tab and verify `lockAt` in the `Config` tab.
8. During tournament week (Mar 4–9), enter each game winner in the `Bracket` tab and click **SienaHoop Bracket → 2. Recalculate Standings**. Use **3. Copy ProBoards BBCode Table** for instant forum recap posts!

## Rules Summary
- **Format:** Official 10-team Metro Conference Tournament (Seeds 1–6 receive First Round byes into the Quarterfinals at Jim Whelan Boardwalk Hall, Atlantic City).
- **Scoring:** First Round **10** · Quarterfinals **20** · Semifinals **40** · Championship **80** (**260 pts**).
- **Chalk Breaker Bonus (Option D):** Pick 1 non-Siena team to reach the Semifinals (**+15 pts** → **275 pts max**).
- **3-Tier Tiebreaker (Option A):**
  1. Closest Championship combined total points
  2. Closest Championship winning margin
  3. Closest Championship total 3-pointers made
  4. Earliest server submission timestamp
