# SienaHoop Predictor Lab & Spread Tracker v1.1

Tracks your **Pregame Intelligence v2.0.8** Game-Winning Predictor against **DraftKings opening/closing point spreads**, **ESPN BPI**, and **actual final scores** — strictly time-ordered before tip-off with zero lookahead.

## Files Included
- `sienahoop-predictor-lab.css` — Siena Green & Gold scoreboard stylesheet (scoped under `#sh-predictor-lab`)
- `sienahoop-predictor-lab.js` — Live ESPN backtest engine, SVG charts, Tuning Lab, snapshot locking, and CSV/JSON/BBCode exports
- `proboards-custom-page.html` — Ready-to-paste embed snippet for ProBoards Custom Pages

## Quick Install on ProBoards
1. Upload `sienahoop-predictor-lab.css` and `sienahoop-predictor-lab.js` to:
   `sienahoop-collab/sienahoop-proboards-plugins/sienahoop-predictor-lab/`
2. In **ProBoards Admin → Structure → Custom Pages**, create a new page named **Predictor Lab** (slug: `predictor-lab`).
   *(Optional: restrict visibility to Staff while calibrating before opening it to members!)*
3. Paste the contents of `proboards-custom-page.html` into the page's HTML editor and save.

## Sign Convention
- All margins are **Siena minus Opponent** (`+6.0` = Siena wins by 6, `-4.5` = Siena loses by 4.5).
- DraftKings `SIE -3.5` = Vegas expected Siena margin **`+3.5`**.
- DraftKings `PRIN -2.5` = Vegas expected Siena margin **`-2.5`**.
- **Model Edge** = `Model Margin - DraftKings Closing Margin`.

## Key Features
- **Season Switcher:** Backtest **2026–27** (current), **2025–26** (full season), or **Both Seasons Combined** (49+ completed games).
- **Exact Zero-Lookahead Replay:** Matches your `v2.0.8` formula (`season blend + 20% Last-5 + Factor 6 pregame SOS × 6 + ±1.75 home-court edge / 3.5-pt swing, 0 neutral`) using only games completed strictly before tip-off.
- **Auto-Sync with Live Game Center:** Automatically reads pregame snapshots locked by Pregame Intelligence (`sh_pi_locked_pred_v3_<gameId>`) from `localStorage` on ProBoards.
- **Charts & Splits:** Margin reality check, cumulative MAE error trend, ATS cover rate by edge bucket, plus Home/Away/Metro Conference/Non-Con/Favorite/Underdog/Early/Mature splits.
- **Tuning Lab:** Interactive sliders for **Home-Court Advantage**, **Last-5 Form Weight**, **Factor 6 SOS Multiplier**, and **Prior-Season Bridge**, plus **Try Old v2.0.6 (HCA 0)** comparison, **Auto-Fit Best MAE**, and **Win-Probability Calibration Readiness (Brier score)**.
- **Upcoming & Snapshot Lock:** Freeze your pregame prediction before tip-off in `localStorage`, add scouting notes/custom spreads, export **CSV / JSON**, or copy a **BBCode recap** straight into a SienaHoop thread.
