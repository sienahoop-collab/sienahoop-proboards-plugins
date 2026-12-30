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

## Complete Tournament Simulation & QA Test Script

Use the built-in **SienaHoop Bracket → TEST:** menu inside your Google Sheet (your real ProBoards submission is kept untouched during every step!):

1. **Test Your Own Entry & Clear / Redo**
   - On ProBoards, pick teams through all 9 games, choose a Chalk Breaker team (verify dropdown is tall & readable), enter TB1/TB2/TB3.
   - Click **Clear / Start Over** once → verify button switches to **Click Again to Clear**; click again → confirm board wipes cleanly.
   - Re-fill your bracket and click **Submit Bracket** → confirm your row appears in the `Entries` tab (and refresh the page to verify it reloads).
   - Edit one pick and submit again → confirm your existing row updates (`editCount` increments to `2`) with no duplicate row.
2. **Test Pre-Lock Privacy**
   - Run **TEST: Seed 12 Sample Brackets (Keep Mine)**.
   - Refresh ProBoards → verify **Siena Watch** shows ~62–67%, while **Leaderboard** hides other members' Champion picks & tiebreakers, and **Compare** / **Pick Trends** stay locked.
   - Check the **Rules** tab → verify every row (including **Total Possible**) has crisp dark-green/slate backgrounds and readable white/gold text.
3. **Step Through Day 1 → Day 4**
   - **TEST: Step → Day 1 Final (R1)**: Verify Bracket Reveal unlocks, `#10 Mount St. Mary's` upset over `#7 Rider` shows in **Biggest Upset Called**, and **Perfect Bracket Watch** updates.
   - **TEST: Step → Day 2 Final (Quarters)**: Verify **Bracket Busts** increments (e.g., `RedFoxHunter` Marist champ eliminated), **Chalk Bonus** hits for `merrimack` / `saintpeters` pickers, and **Compare** highlights swing games.
   - **TEST: Step → Day 3 Final (Semis)**: Verify `#6 Saint Peter's` over `#2 Quinnipiac` (+4 seed diff) takes over **Biggest Upset Called**, and Daily Leaderboard buttons switch cleanly between **Day 1 / Day 2 / Day 3 / Overall**.
   - **TEST: Step → Day 4 Final (Championship)**: Verify **LoudonvilleLegend** beats **SaintsSec109** via **TB3 (3-Pointers Made)** — both finish tied on Points (`275`), TB1 (`139`), and TB2 (`7`), while `15` beats `19` against actual `16`!
4. **Test Exports & Guest Gate**
   - Click **Download My Bracket (CSV)** and **Download Community Brackets (CSV)** and confirm both open cleanly in Excel/Sheets.
   - Open your ProBoards Custom Page in an incognito window (logged out) → confirm `#sh-bracket` stays hidden.
5. **Reset Before Going Live**
   - Run **TEST: Reset for Real Launch (Clear TEST_*)** inside Google Sheets (delete your own test row manually in `Entries` if you want a fresh start).
   - Confirm `forceLocked` is `FALSE`, `Bracket` winners are blank, and your **Apps Script Web App** is re-deployed (**Deploy → Manage deployments → Edit → New version**) after pasting the updated `Code.gs`!

## Rules Summary
- **Format:** Official 10-team Metro Conference Tournament (Seeds 1–6 receive First Round byes into the Quarterfinals at Jim Whelan Boardwalk Hall, Atlantic City).
- **Scoring:** First Round **10** · Quarterfinals **20** · Semifinals **40** · Championship **80** (**260 pts**).
- **Chalk Breaker Bonus (Option D):** Pick 1 non-Siena team to reach the Semifinals (**+15 pts** → **275 pts max**).
- **3-Tier Tiebreaker (Option A):**
  1. Closest Championship combined total points
  2. Closest Championship winning margin
  3. Closest Championship total 3-pointers made
  4. Earliest server submission timestamp
