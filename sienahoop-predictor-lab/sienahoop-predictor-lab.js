/* ============================================================================
 * SienaHoop — Predictor Lab & Spread Tracker v1.2
 *
 * Tracks Siena's Pregame Intelligence v2.0.8 Game-Winning Predictor against
 * DraftKings opening/closing point spreads, ESPN BPI projections, and actual
 * final scores using live ESPN public API data (zero mock data, zero API keys).
 *
 * Sign Convention (strictly consistent across every table, KPI, and chart):
 *   - All margins are Siena minus Opponent (positive = Siena win/favorite).
 *   - Sportsbook line "SIE -4.5" => Vegas expected Siena margin = +4.5.
 *   - Sportsbook line "PRIN -2.5" => Vegas expected Siena margin = -2.5.
 *   - Model Edge = Model Margin - Vegas Expected Margin.
 *
 * Note: Metro Conference is ESPN group=13.
 * ============================================================================ */
(function () {
  "use strict";

  if (window.SienaHoopPredictorLab && window.SienaHoopPredictorLab.version === "1.2") {
    return;
  }

  var SITE_ROOT = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";
  var CORE_ROOT = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/";
  var WEB_STANDINGS = "https://site.web.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings";
  var SIENA_ID = "2561";
  var METRO_GROUP = "13";
  var VERSION = "1.2";

  var STORE_PREFIX = "sh_pred_lab_v1_";
  var CACHE_KEY = STORE_PREFIX + "espn_cache";
  var OVERRIDES_KEY = STORE_PREFIX + "overrides";
  var PRESET_KEY = STORE_PREFIX + "preset";
  var CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6h for historical completed data
  var UPCOMING_TTL_MS = 20 * 60 * 1000;  // 20m for live upcoming lines

  var BASELINE_PARAMS = {
    hca: 3.5,        // v2.0.8: +1.75 home / -1.75 away = 3.5-pt D1 home-court advantage
    formWeight: 0.20,
    sosMult: 6.0,
    priorGames: 0    // 0 = pure v2.0.8 (current season only, no prior-season bridge)
  };
  var V206_PARAMS = { hca: 0.0, formWeight: 0.20, sosMult: 6.0, priorGames: 0 };

  var CURRENT_SEASON = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);
  // Ensure 2026-27 (season=2027) is default when date is late Dec 2026+
  if (CURRENT_SEASON < 2027) CURRENT_SEASON = 2027;

  var state = {
    mountEl: null,
    seasonMode: String(CURRENT_SEASON), // "2027" | "2026" | "both"
    sosMode: "exact", // "exact" (2-hop v2.0.8) | "direct" (1-hop fast)
    tab: "overview", // overview | charts | tuning | upcoming | log | method
    filter: "all",
    sortKey: "date",
    sortDir: "desc",
    expandedId: null,
    editingId: null,
    showTunedOverlay: true,
    loading: false,
    progressText: "Ready",
    progressPct: 0,
    error: "",
    lastLoadedAt: null,
    params: Object.assign({}, BASELINE_PARAMS),
    savedPreset: null,
    overrides: {},
    metroIds: {},
    seasonsLoaded: {},
    completedGames: [], // enriched raw game objects
    upcomingGames: [],
    memCache: Object.create(null),
    diskCache: {},
    toastTimer: null,
    confirmAction: null
  };

  /* -------------------- Utilities -------------------- */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function num(v) {
    if (v == null || v === "") return null;
    var n = Number(String(v).replace(/%|,|\+/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }

  function round1(v) {
    return Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
  }

  function fmt(v, d) {
    return Number.isFinite(v) ? v.toFixed(d == null ? 1 : d) : "—";
  }

  function signed(v, d) {
    if (!Number.isFinite(v)) return "—";
    var digits = d == null ? 1 : d;
    var fixed = v.toFixed(digits);
    return (Number(fixed) > 0 ? "+" : "") + fixed;
  }

  function avg(arr) {
    var clean = arr.filter(function (v) { return Number.isFinite(v); });
    return clean.length ? clean.reduce(function (a, b) { return a + b; }, 0) / clean.length : null;
  }

  function easternDateKey(value) {
    if (!value) return "";
    var d = new Date(value);
    if (isNaN(d.getTime())) return "";
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(d);
    var p = {};
    parts.forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }

  function shortDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "America/New_York"
    });
  }

  function fullDateTime(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/New_York"
    }) + " ET";
  }

  function seasonLabel(s) {
    var y = Number(s);
    if (!Number.isFinite(y)) return String(s);
    return (y - 1) + "–" + String(y).slice(-2);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function safeStorageGet(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function showToast(msg) {
    if (!state.mountEl) return;
    var existing = state.mountEl.querySelector(".pl-toast");
    if (existing) existing.remove();
    var div = document.createElement("div");
    div.className = "pl-toast";
    div.textContent = msg;
    state.mountEl.appendChild(div);
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      if (div.parentNode) div.remove();
    }, 3400);
  }

  /* -------------------- Persistent Overrides & Preset -------------------- */
  function loadLocalState() {
    state.overrides = safeStorageGet(OVERRIDES_KEY, {}) || {};
    var saved = safeStorageGet(PRESET_KEY, null);
    if (saved && Number.isFinite(Number(saved.hca))) {
      state.savedPreset = {
        hca: Number(saved.hca),
        formWeight: Number(saved.formWeight),
        sosMult: Number(saved.sosMult),
        priorGames: Number(saved.priorGames) || 0
      };
    }
    state.diskCache = safeStorageGet(CACHE_KEY, {}) || {};
  }

  function saveOverrides() {
    safeStorageSet(OVERRIDES_KEY, state.overrides);
  }

  function saveDiskCache() {
    // Keep cache compact so localStorage never blows up
    var keys = Object.keys(state.diskCache);
    if (keys.length > 260) {
      keys.sort(function (a, b) {
        return (state.diskCache[a].t || 0) - (state.diskCache[b].t || 0);
      });
      keys.slice(0, keys.length - 200).forEach(function (k) {
        delete state.diskCache[k];
      });
    }
    safeStorageSet(CACHE_KEY, state.diskCache);
  }

  /* -------------------- ESPN Cached Fetch Layer -------------------- */
  function fetchJson(cacheKey, url, ttlMs) {
    var ttl = ttlMs == null ? CACHE_TTL_MS : ttlMs;
    var now = Date.now();

    if (state.memCache[cacheKey]) {
      return state.memCache[cacheKey];
    }

    var stored = state.diskCache[cacheKey];
    if (stored && stored.t && (now - stored.t) < ttl && stored.d !== undefined) {
      var resolved = Promise.resolve(stored.d);
      state.memCache[cacheKey] = resolved;
      return resolved;
    }

    var p = fetch(url, { credentials: "omit" })
      .then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error("ESPN HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        state.diskCache[cacheKey] = { t: Date.now(), d: data };
        return data;
      })
      .catch(function (err) {
        delete state.memCache[cacheKey];
        if (stored && stored.d !== undefined) return stored.d;
        throw err;
      });

    state.memCache[cacheKey] = p;
    return p;
  }

  function runPool(items, concurrency, fn) {
    var results = new Array(items.length);
    var idx = 0;
    var workers = [];
    for (var w = 0; w < Math.min(concurrency, items.length); w++) {
      workers.push(
        (async function () {
          while (idx < items.length) {
            var current = idx++;
            results[current] = await fn(items[current], current);
          }
        })()
      );
    }
    return Promise.all(workers).then(function () { return results; });
  }

  function teamIdOf(c) {
    return String((c && c.team && c.team.id) || (c && c.id) || "");
  }

  function teamAbbrOf(c) {
    var t = (c && c.team) || c || {};
    return String(t.abbreviation || "").toUpperCase();
  }

  function teamNameOf(c) {
    var t = (c && c.team) || c || {};
    return String(t.shortDisplayName || t.displayName || t.name || "Opponent");
  }

  function scoreOf(c) {
    if (!c || c.score == null) return null;
    if (typeof c.score === "object") {
      return num(c.score.value != null ? c.score.value : c.score.displayValue);
    }
    return num(c.score);
  }

  function stateOfEvent(ev) {
    var comp = ev && ev.competitions && ev.competitions[0];
    var status = (comp && comp.status) || (ev && ev.status) || {};
    var type = status.type || {};
    if (type.state) return type.state;
    if (type.completed === true) return "post";
    if (/final|completed/i.test(String(type.name || ""))) return "post";
    if (/in.?progress|halftime/i.test(String(type.name || ""))) return "in";
    return "pre";
  }

  function parseScheduleGames(scheduleJson, ownerId) {
    var evs = (scheduleJson && (scheduleJson.events || scheduleJson.items)) || [];
    var out = [];
    evs.forEach(function (ev) {
      var comp = ev && ev.competitions && ev.competitions[0];
      if (!comp) return;
      var competitors = comp.competitors || [];
      var own = competitors.find(function (c) { return teamIdOf(c) === String(ownerId); });
      var other = competitors.find(function (c) { return teamIdOf(c) !== String(ownerId); });
      if (!own || !other) return;
      var st = stateOfEvent(ev);
      var ownScore = scoreOf(own);
      var oppScore = scoreOf(other);
      var venue = comp.venue && comp.venue.fullName ? comp.venue.fullName : "";
      var neutral = Boolean(comp.neutralSite);
      var homeAway = neutral ? "neutral" : (own.homeAway || "unknown");
      out.push({
        id: String(ev.id),
        date: ev.date || "",
        dateKey: easternDateKey(ev.date),
        state: st,
        opponentId: teamIdOf(other),
        opponentAbbr: teamAbbrOf(other),
        opponentName: teamNameOf(other),
        ownAbbr: teamAbbrOf(own),
        ownScore: ownScore,
        oppScore: oppScore,
        margin: (ownScore != null && oppScore != null) ? ownScore - oppScore : null,
        total: (ownScore != null && oppScore != null) ? ownScore + oppScore : null,
        won: (ownScore != null && oppScore != null) ? ownScore > oppScore : null,
        homeAway: homeAway,
        neutral: neutral,
        venue: venue,
        shortName: ev.shortName || ""
      });
    });
    return out.sort(function (a, b) {
      return new Date(a.date) - new Date(b.date);
    });
  }

  function slimSchedule(scheduleJson, ownerId) {
    // Store minimal completed games array in diskCache to stay super tiny!
    return parseScheduleGames(scheduleJson, ownerId)
      .filter(function (g) { return g.state === "post" && g.ownScore != null && g.oppScore != null; })
      .map(function (g) {
        return {
          id: g.id,
          date: g.date,
          dateKey: g.dateKey,
          oId: g.opponentId,
          s: g.ownScore,
          a: g.oppScore,
          m: g.margin,
          w: g.won ? 1 : 0,
          ha: g.homeAway
        };
      });
  }

  function fetchSlimSchedule(teamId, season) {
    var key = "sched:" + season + ":" + teamId;
    var now = Date.now();
    if (state.memCache[key]) return state.memCache[key];

    var stored = state.diskCache[key];
    var ttl = Number(season) < CURRENT_SEASON ? CACHE_TTL_MS * 10 : CACHE_TTL_MS;
    if (stored && stored.t && (now - stored.t) < ttl && Array.isArray(stored.d)) {
      var res = Promise.resolve(stored.d);
      state.memCache[key] = res;
      return res;
    }

    var url = SITE_ROOT + "teams/" + encodeURIComponent(teamId) + "/schedule?season=" + encodeURIComponent(season);
    var p = fetch(url, { credentials: "omit" })
      .then(function (r) {
        if (!r.ok) return [];
        return r.json();
      })
      .then(function (json) {
        var slim = json ? slimSchedule(json, teamId) : [];
        state.diskCache[key] = { t: Date.now(), d: slim };
        return slim;
      })
      .catch(function () {
        delete state.memCache[key];
        return (stored && Array.isArray(stored.d)) ? stored.d : [];
      });

    state.memCache[key] = p;
    return p;
  }

  /* -------------------- Parse Sportsbook Spread & BPI -------------------- */
  function parseDetailsToSienaMargin(details, sienaAbbr, oppAbbr) {
    if (!details) return null;
    var raw = String(details).trim().toUpperCase();
    if (raw === "EVEN" || raw === "PK" || raw === "PICK" || raw === "PICK'EM") return 0;
    var m = raw.match(/^([A-Z0-9&'.-]+)\s*([+-]?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    var fav = m[1];
    var lineVal = Number(m[2]); // typically negative for favorite e.g. -3.5
    if (!Number.isFinite(lineVal)) return null;
    var absVal = Math.abs(lineVal);
    var sAbbr = String(sienaAbbr || "SIE").toUpperCase();
    if (fav === sAbbr || fav === "SIENA" || fav === "SIE") {
      return lineVal <= 0 ? absVal : -absVal;
    }
    if (oppAbbr && fav === String(oppAbbr).toUpperCase()) {
      return lineVal <= 0 ? -absVal : absVal;
    }
    // Any non-Siena team listed as favorite
    return lineVal <= 0 ? -absVal : absVal;
  }

  function formatSienaLine(expectedMargin) {
    if (!Number.isFinite(expectedMargin)) return "—";
    if (expectedMargin === 0) return "PK";
    if (expectedMargin > 0) return "SIE -" + expectedMargin.toFixed(1).replace(/\.0$/, ".0");
    return "SIE +" + Math.abs(expectedMargin).toFixed(1).replace(/\.0$/, ".0");
  }

  function extractOddsFromSources(coreOddsJson, summaryJson, isSienaHome, sienaAbbr, oppAbbr) {
    var result = {
      provider: "",
      closeDetails: "",
      closeMargin: null,
      openMargin: null,
      lineMove: null,
      overUnder: null,
      openOverUnder: null,
      sienaMoneyLine: null,
      oppMoneyLine: null,
      spreadOdds: null
    };

    var coreItem = null;
    if (coreOddsJson && Array.isArray(coreOddsJson.items) && coreOddsJson.items.length) {
      coreItem = coreOddsJson.items.find(function (it) {
        return /draftkings/i.test(String(it.provider && it.provider.name || ""));
      }) || coreOddsJson.items[0];
    }

    var pcItem = null;
    var pcList = (summaryJson && summaryJson.pickcenter) || [];
    if (pcList.length) {
      pcItem = pcList.find(function (it) {
        return /draftkings/i.test(String(it.provider && it.provider.name || ""));
      }) || pcList[0];
    }

    var src = coreItem || pcItem;
    if (!src) return result;

    result.provider = (src.provider && src.provider.name) || "Consensus";
    result.closeDetails = String(src.details || (pcItem && pcItem.details) || "");
    result.overUnder = num(src.overUnder != null ? src.overUnder : (pcItem && pcItem.overUnder));

    var sienaSide = isSienaHome ? src.homeTeamOdds : src.awayTeamOdds;
    var oppSide = isSienaHome ? src.awayTeamOdds : src.homeTeamOdds;

    if (sienaSide) {
      result.sienaMoneyLine = num(sienaSide.moneyLine);
      result.spreadOdds = num(sienaSide.spreadOdds);
      if (sienaSide.open && sienaSide.open.pointSpread && sienaSide.open.pointSpread.american != null) {
        var openStr = String(sienaSide.open.pointSpread.american).trim().toUpperCase();
        if (openStr === "PK" || openStr === "EVEN") {
          result.openMargin = 0;
        } else {
          var openVal = num(openStr);
          if (openVal != null) result.openMargin = -openVal; // -3.5 => +3.5 expected
        }
      }
      if (sienaSide.close && sienaSide.close.pointSpread && sienaSide.close.pointSpread.american != null) {
        var closeStr = String(sienaSide.close.pointSpread.american).trim().toUpperCase();
        if (closeStr === "PK" || closeStr === "EVEN") {
          result.closeMargin = 0;
        } else {
          var closeVal = num(closeStr);
          if (closeVal != null) result.closeMargin = -closeVal;
        }
      }
    }
    if (oppSide) {
      result.oppMoneyLine = num(oppSide.moneyLine);
    }

    if (result.closeMargin == null) {
      result.closeMargin = parseDetailsToSienaMargin(result.closeDetails, sienaAbbr, oppAbbr);
    }
    if (result.closeMargin == null && src.spread != null && Number.isFinite(Number(src.spread))) {
      var homeLine = Number(src.spread); // ESPN spread is from home perspective
      result.closeMargin = isSienaHome ? -homeLine : homeLine;
    }

    if (result.openMargin != null && result.closeMargin != null) {
      result.lineMove = round1(result.closeMargin - result.openMargin);
    }

    // Also pull opening O/U if ESPN core provides it
    if (coreItem && coreItem.open && coreItem.open.total && coreItem.open.total.american != null) {
      result.openOverUnder = num(coreItem.open.total.american);
    }

    return result;
  }

  function extractBpi(predJson, isSienaHome) {
    if (!predJson) return { winPct: null, mov: null, matchupQuality: null };
    var side = isSienaHome ? predJson.homeTeam : predJson.awayTeam;
    var stats = (side && side.statistics) || [];
    function getStat(name) {
      var found = stats.find(function (s) { return s.name === name; });
      return found ? num(found.value != null ? found.value : found.displayValue) : null;
    }
    return {
      winPct: getStat("teampredwinpct"),
      mov: getStat("teampredmov"),
      matchupQuality: getStat("matchupquality")
    };
  }

  /* -------------------- Pregame Zero-Lookahead Stats -------------------- */
  function summarizeTeamBefore(slimGames, cutoffDateKey) {
    var prior = slimGames.filter(function (g) { return g.dateKey && g.dateKey < cutoffDateKey; });
    prior.sort(function (a, b) { return new Date(b.date) - new Date(a.date); }); // newest first
    var last5 = prior.slice(0, 5);
    return {
      games: prior.length,
      last5Count: last5.length,
      seasonPpg: avg(prior.map(function (g) { return g.s; })),
      seasonPapg: avg(prior.map(function (g) { return g.a; })),
      last5Ppg: avg(last5.map(function (g) { return g.s; })),
      last5Papg: avg(last5.map(function (g) { return g.a; })),
      winPct: prior.length ? prior.filter(function (g) { return g.w === 1; }).length / prior.length : null,
      priorGames: prior
    };
  }

  function computePregameSos(teamPriorGames, oppScheduleMap, exactMode) {
    if (!teamPriorGames || !teamPriorGames.length) return null;
    var strengths = [];
    teamPriorGames.forEach(function (g) {
      var oppGames = oppScheduleMap[g.oId] || [];
      if (!oppGames.length) return;
      var before = oppGames.filter(function (og) { return og.dateKey && og.dateKey < g.dateKey; });
      if (!before.length) return;
      var wins = before.filter(function (og) { return og.w === 1; }).length;
      strengths.push(wins / before.length);
    });
    if (!strengths.length && exactMode) return null;
    return strengths.length ? avg(strengths) : null;
  }

  /* -------------------- Core v2.0.8 + Tuned Prediction Math -------------------- */
  function predictGame(game, params) {
    var sp = game.sienaPre;
    var op = game.oppPre;
    var spPrev = game.sienaPrevSeason;
    var opPrev = game.oppPrevSeason;

    var sOff = sp.seasonPpg;
    var sDef = sp.seasonPapg;
    var oOff = op.seasonPpg;
    var oDef = op.seasonPapg;
    var usedPriorBridge = false;

    // Optional early-season shrinkage toward own prior-season averages (never invented!)
    var pGames = Number(params.priorGames) || 0;
    if (pGames > 0) {
      if (spPrev && spPrev.games > 0 && sp.games < pGames) {
        var wS = sp.games / pGames;
        sOff = sp.games > 0 ? (wS * sOff + (1 - wS) * spPrev.seasonPpg) : spPrev.seasonPpg;
        sDef = sp.games > 0 ? (wS * sDef + (1 - wS) * spPrev.seasonPapg) : spPrev.seasonPapg;
        usedPriorBridge = true;
      }
      if (opPrev && opPrev.games > 0 && op.games < pGames) {
        var wO = op.games / pGames;
        oOff = op.games > 0 ? (wO * oOff + (1 - wO) * opPrev.seasonPpg) : opPrev.seasonPpg;
        oDef = op.games > 0 ? (wO * oDef + (1 - wO) * opPrev.seasonPapg) : opPrev.seasonPapg;
        usedPriorBridge = true;
      }
    }

    if (sOff == null || sDef == null || oOff == null || oDef == null) {
      return {
        available: false,
        reason: sp.games === 0 || op.games === 0
          ? "No prior current-season games before tip-off"
          : "Missing scoring averages",
        usedPriorBridge: usedPriorBridge
      };
    }

    var sBase = (sOff + oDef) / 2;
    var oBase = (oOff + sDef) / 2;

    var fw = Number(params.formWeight);
    if (!Number.isFinite(fw)) fw = 0.20;

    var sRecentAdj = 0;
    var oRecentAdj = 0;
    if (Number.isFinite(sp.last5Ppg)) sRecentAdj += fw * (sp.last5Ppg - sOff);
    if (Number.isFinite(op.last5Papg)) sRecentAdj += fw * (op.last5Papg - oDef);
    if (Number.isFinite(op.last5Ppg)) oRecentAdj += fw * (op.last5Ppg - oOff);
    if (Number.isFinite(sp.last5Papg)) oRecentAdj += fw * (sp.last5Papg - sDef);

    var sSOS = game.sienaSOS;
    var oSOS = game.oppSOS;
    var sosDiff = (sSOS != null && oSOS != null) ? (sSOS - oSOS) : 0;
    var sosMult = Number.isFinite(Number(params.sosMult)) ? Number(params.sosMult) : 6.0;
    var sosAdj = sosDiff * sosMult;

    // Home-Court Advantage (v2.0.8 baseline uses 3.5: +1.75 home / -1.75 away, 0 neutral)
    var hca = Number.isFinite(Number(params.hca)) ? Number(params.hca) : 0.0;
    var hcaDelta = 0;
    if (game.homeAway === "home") hcaDelta = hca / 2;
    else if (game.homeAway === "away") hcaDelta = -(hca / 2);

    var sProj = Math.max(0, sBase + sRecentAdj + sosAdj + hcaDelta);
    var oProj = Math.max(0, oBase + oRecentAdj - sosAdj - hcaDelta);

    // Rounded regulation + v2.0.8 OT rule
    var sRound = Math.round(sProj);
    var oRound = Math.round(oProj);
    var projectedOT = false;
    var sFinal = sRound;
    var oFinal = oRound;
    if (sRound === oRound) {
      projectedOT = true;
      var sOTRaw = sProj / 8;
      var oOTRaw = oProj / 8;
      var sOT = Math.round(sOTRaw);
      var oOT = Math.round(oOTRaw);
      if (sOT === oOT && sOTRaw !== oOTRaw) {
        if (sOTRaw > oOTRaw) sOT += 1;
        else oOT += 1;
      }
      sFinal = sRound + sOT;
      oFinal = oRound + oOT;
    }

    return {
      available: true,
      sProj: sProj,
      oProj: oProj,
      sScore: sFinal,
      oScore: oFinal,
      rawMargin: sProj - oProj,
      margin: sFinal - oFinal,
      rawTotal: sProj + oProj,
      total: sFinal + oFinal,
      projectedOT: projectedOT,
      sBase: sBase,
      oBase: oBase,
      sRecentAdj: sRecentAdj,
      oRecentAdj: oRecentAdj,
      sosAdj: sosAdj,
      hcaTotal: hcaDelta * 2,
      sOff: sOff,
      sDef: sDef,
      oOff: oOff,
      oDef: oDef,
      usedPriorBridge: usedPriorBridge
    };
  }

  /* -------------------- Merge Manual Overrides + Live v2.0.8 Locks -------------------- */
  function readLiveLockedPrediction(gameId) {
    try {
      var raw = window.localStorage.getItem("sh_pi_locked_pred_v3_" + String(gameId));
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.version === 3 && parsed.ready) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function getEffectiveGame(g) {
    var ov = state.overrides[g.id] || null;
    var liveLock = (!ov || !ov.locked) ? readLiveLockedPrediction(g.id) : null;
    var basePred = predictGame(g, BASELINE_PARAMS);
    var tunedPred = predictGame(g, state.params);

    var effectiveBase = basePred;
    if (ov && ov.locked && ov.predMargin != null && Number.isFinite(Number(ov.predMargin))) {
      var pm = Number(ov.predMargin);
      effectiveBase = Object.assign({}, basePred, {
        available: true,
        rawMargin: pm,
        margin: pm,
        sScore: ov.predSienaScore != null ? Number(ov.predSienaScore) : basePred.sScore,
        oScore: ov.predOppScore != null ? Number(ov.predOppScore) : basePred.oScore,
        total: (ov.predSienaScore != null && ov.predOppScore != null)
          ? Number(ov.predSienaScore) + Number(ov.predOppScore)
          : (ov.predTotal != null ? Number(ov.predTotal) : basePred.total),
        rawTotal: ov.predTotal != null ? Number(ov.predTotal) : basePred.rawTotal,
        lockedSnapshot: true
      });
    } else if (liveLock && Number.isFinite(Number(liveLock.sProjection)) && Number.isFinite(Number(liveLock.oProjection))) {
      var ls = Number(liveLock.sProjection);
      var lo = Number(liveLock.oProjection);
      effectiveBase = Object.assign({}, basePred, {
        available: true,
        sProj: ls,
        oProj: lo,
        rawMargin: ls - lo,
        margin: (liveLock.sFinal != null ? Number(liveLock.sFinal) : Number(liveLock.sScore)) - (liveLock.oFinal != null ? Number(liveLock.oFinal) : Number(liveLock.oScore)),
        sScore: liveLock.sFinal != null ? Number(liveLock.sFinal) : Number(liveLock.sScore),
        oScore: liveLock.oFinal != null ? Number(liveLock.oFinal) : Number(liveLock.oScore),
        rawTotal: ls + lo,
        total: (liveLock.sFinal != null ? Number(liveLock.sFinal) : Number(liveLock.sScore)) + (liveLock.oFinal != null ? Number(liveLock.oFinal) : Number(liveLock.oScore)),
        lockedSnapshot: true,
        fromLiveCenter: true
      });
    }

    var vegasMargin = (ov && ov.customSpread != null && ov.customSpread !== "")
      ? Number(ov.customSpread)
      : g.odds.closeMargin;
    var vegasOU = (ov && ov.customOU != null && ov.customOU !== "")
      ? Number(ov.customOU)
      : g.odds.overUnder;

    var actualMargin = g.margin;
    var actualTotal = g.total;

    var earlySample = (g.sienaPre.games < 3 || g.oppPre.games < 3);

    return Object.assign({}, g, {
      ov: ov,
      base: effectiveBase,
      tuned: tunedPred,
      vegasMargin: Number.isFinite(vegasMargin) ? vegasMargin : null,
      vegasOU: Number.isFinite(vegasOU) ? vegasOU : null,
      actualMargin: actualMargin,
      actualTotal: actualTotal,
      earlySample: earlySample,
      edgeBase: (effectiveBase.available && Number.isFinite(vegasMargin))
        ? effectiveBase.rawMargin - vegasMargin : null,
      edgeTuned: (tunedPred.available && Number.isFinite(vegasMargin))
        ? tunedPred.rawMargin - vegasMargin : null
    });
  }

  /* -------------------- Metrics / Calibration Engine -------------------- */
  function computeMetrics(rows, trackKey) {
    var suW = 0, suL = 0, suP = 0;
    var atsW = 0, atsL = 0, atsP = 0;
    var absErrs = [];
    var sqErrs = [];
    var signedErrs = [];
    var vsVegasAbs = [];
    var ouAbsErrs = [];
    var ouSignedErrs = [];
    var brierItems = [];
    var sienaCoverW = 0, sienaCoverL = 0, sienaCoverP = 0;

    rows.forEach(function (r) {
      var predMargin = null;
      var predTotal = null;
      var prob = null;

      if (trackKey === "base") {
        if (!r.base.available) return;
        predMargin = r.base.rawMargin;
        predTotal = r.base.rawTotal;
      } else if (trackKey === "tuned") {
        if (!r.tuned.available) return;
        predMargin = r.tuned.rawMargin;
        predTotal = r.tuned.rawTotal;
      } else if (trackKey === "vegas") {
        if (r.vegasMargin == null) return;
        predMargin = r.vegasMargin;
        predTotal = r.vegasOU;
      } else if (trackKey === "bpi") {
        if (r.bpi.mov == null) return;
        predMargin = r.bpi.mov;
        if (r.bpi.winPct != null) prob = r.bpi.winPct / 100;
      }

      if (predMargin == null || r.actualMargin == null) return;

      var err = predMargin - r.actualMargin; // positive = too optimistic on Siena
      absErrs.push(Math.abs(err));
      sqErrs.push(err * err);
      signedErrs.push(err);

      // Straight-up winner accuracy
      if (predMargin === 0 || r.actualMargin === 0) {
        suP++;
      } else if ((predMargin > 0 && r.actualMargin > 0) || (predMargin < 0 && r.actualMargin < 0)) {
        suW++;
      } else {
        suL++;
      }

      // Comparison to closing spread
      if (r.vegasMargin != null && trackKey !== "vegas") {
        vsVegasAbs.push(Math.abs(predMargin - r.vegasMargin));
        var spreadDiff = r.actualMargin - r.vegasMargin;
        var modelEdge = predMargin - r.vegasMargin;
        if (Math.abs(modelEdge) > 0.001) {
          if (spreadDiff === 0) atsP++;
          else if ((modelEdge > 0 && spreadDiff > 0) || (modelEdge < 0 && spreadDiff < 0)) atsW++;
          else atsL++;
        }
      }

      if (trackKey === "vegas") {
        var sd = r.actualMargin - r.vegasMargin;
        if (sd === 0) sienaCoverP++;
        else if (sd > 0) sienaCoverW++;
        else sienaCoverL++;
      }

      if (predTotal != null && r.actualTotal != null) {
        ouAbsErrs.push(Math.abs(predTotal - r.actualTotal));
        ouSignedErrs.push(predTotal - r.actualTotal);
      }

      // Simple logistic win-prob proxy for calibration Brier score (std ~11 pts CBB)
      var pEst = prob != null ? prob : (1 / (1 + Math.exp(-predMargin / 7.2)));
      var outcome = r.actualMargin > 0 ? 1 : (r.actualMargin < 0 ? 0 : 0.5);
      brierItems.push(Math.pow(pEst - outcome, 2));
    });

    var n = absErrs.length;
    var atsTotal = atsW + atsL;
    var suTotal = suW + suL;
    // Standard -110 hypothetical ROI in units
    var roiUnits = atsTotal > 0 ? (atsW * (100 / 110) - atsL) : 0;

    return {
      n: n,
      mae: avg(absErrs),
      rmse: sqErrs.length ? Math.sqrt(avg(sqErrs)) : null,
      bias: avg(signedErrs),
      vsVegasMae: avg(vsVegasAbs),
      ouMae: avg(ouAbsErrs),
      ouBias: avg(ouSignedErrs),
      suW: suW,
      suL: suL,
      suP: suP,
      suPct: suTotal > 0 ? (suW / suTotal) * 100 : null,
      atsW: atsW,
      atsL: atsL,
      atsP: atsP,
      atsPct: atsTotal > 0 ? (atsW / atsTotal) * 100 : null,
      roiUnits: roiUnits,
      sienaCoverW: sienaCoverW,
      sienaCoverL: sienaCoverL,
      sienaCoverP: sienaCoverP,
      brier: avg(brierItems)
    };
  }

  function computeEdgeBuckets(rows, useTuned) {
    var buckets = [
      { label: "0.0 – 1.9 pts", min: 0, max: 2, w: 0, l: 0, p: 0 },
      { label: "2.0 – 3.9 pts", min: 2, max: 4, w: 0, l: 0, p: 0 },
      { label: "4.0 – 5.9 pts", min: 4, max: 6, w: 0, l: 0, p: 0 },
      { label: "6.0+ pts",      min: 6, max: 999, w: 0, l: 0, p: 0 }
    ];
    rows.forEach(function (r) {
      var edge = useTuned ? r.edgeTuned : r.edgeBase;
      if (edge == null || r.vegasMargin == null || r.actualMargin == null) return;
      var absE = Math.abs(edge);
      var b = buckets.find(function (x) { return absE >= x.min && absE < x.max; });
      if (!b) return;
      var diff = r.actualMargin - r.vegasMargin;
      if (diff === 0) b.p++;
      else if ((edge > 0 && diff > 0) || (edge < 0 && diff < 0)) b.w++;
      else b.l++;
    });
    return buckets;
  }

  /* -------------------- Data Loading Pipeline -------------------- */
  function setProgress(pct, txt) {
    state.progressPct = clamp(Math.round(pct), 0, 100);
    state.progressText = txt;
    var bar = state.mountEl && state.mountEl.querySelector(".pl-progress-bar");
    var lbl = state.mountEl && state.mountEl.querySelector(".pl-status-msg");
    if (bar) bar.style.width = state.progressPct + "%";
    if (lbl) lbl.textContent = txt;
  }

  async function loadSeasonData(season) {
    var prevSeason = String(Number(season) - 1);
    setProgress(10, "Loading Siena " + seasonLabel(season) + " schedule...");

    var schedUrl = SITE_ROOT + "teams/" + SIENA_ID + "/schedule?season=" + encodeURIComponent(season);
    var schedJson = await fetchJson("siena_sched:" + season, schedUrl, season === String(CURRENT_SEASON) ? UPCOMING_TTL_MS : CACHE_TTL_MS * 10);
    var allGames = parseScheduleGames(schedJson, SIENA_ID);
    var sienaSlim = slimSchedule(schedJson, SIENA_ID);
    var sienaPrevSlim = await fetchSlimSchedule(SIENA_ID, prevSeason);
    var sienaPrevSummary = summarizeTeamBefore(sienaPrevSlim, "9999-99-99");

    // Fetch Metro Conference (group=13) team IDs in parallel
    try {
      var stUrl = WEB_STANDINGS + "?region=us&lang=en&contentorigin=espn&season=" + encodeURIComponent(season) + "&group=" + METRO_GROUP + "&type=0&level=1";
      var stJson = await fetchJson("metro:" + season, stUrl, CACHE_TTL_MS * 4);
      var entries = (stJson && stJson.standings && stJson.standings.entries) || [];
      entries.forEach(function (e) {
        if (e && e.team && e.team.id) state.metroIds[String(e.team.id)] = true;
      });
    } catch (e) { /* non-fatal */ }

    var post = allGames.filter(function (g) { return g.state === "post" && g.ownScore != null && g.oppScore != null; });
    var pre = allGames.filter(function (g) { return g.state === "pre"; });
    var targets = post.concat(pre.slice(0, 5)); // enrich all completed + next 5 upcoming

    setProgress(22, "Loading DraftKings lines & ESPN BPI for " + targets.length + " games...");

    var oppIdsSet = {};
    targets.forEach(function (g) { oppIdsSet[g.opponentId] = true; });
    var oppIds = Object.keys(oppIdsSet);

    // Fetch opponent current & previous season schedules
    var oppSchedMap = {};
    var oppPrevMap = {};
    var doneOpps = 0;
    await runPool(oppIds, 8, async function (oid) {
      var cur = await fetchSlimSchedule(oid, season);
      var prv = await fetchSlimSchedule(oid, prevSeason);
      oppSchedMap[oid] = cur;
      oppPrevMap[oid] = summarizeTeamBefore(prv, "9999-99-99");
      doneOpps++;
      setProgress(22 + (doneOpps / Math.max(1, oppIds.length)) * 23, "Loaded opponent histories (" + doneOpps + "/" + oppIds.length + ")...");
    });

    // Optional 2-hop schedules for exact v2.0.8 Factor 6 pregame SOS
    var secondHopMap = {};
    if (state.sosMode === "exact") {
      var hopSet = {};
      sienaSlim.forEach(function (g) { if (g.oId) hopSet[g.oId] = true; });
      oppIds.forEach(function (oid) {
        (oppSchedMap[oid] || []).forEach(function (g) {
          if (g.oId && !oppSchedMap[g.oId]) hopSet[g.oId] = true;
        });
      });
      var hopIds = Object.keys(hopSet).filter(function (id) { return !oppSchedMap[id] && id !== SIENA_ID; });
      var hopDone = 0;
      if (hopIds.length) {
        setProgress(46, "Fetching pregame SOS opponent schedules (" + hopIds.length + ")...");
        await runPool(hopIds, 10, async function (hid) {
          secondHopMap[hid] = await fetchSlimSchedule(hid, season);
          hopDone++;
          if (hopDone % 10 === 0 || hopDone === hopIds.length) {
            setProgress(46 + (hopDone / hopIds.length) * 24, "SOS schedules (" + hopDone + "/" + hopIds.length + ")...");
          }
        });
      }
    }

    var allSchedulesById = Object.assign({}, oppSchedMap, secondHopMap);
    allSchedulesById[SIENA_ID] = sienaSlim;

    // Fetch per-game summary (pickcenter fallback + conf flag), core odds (open+close), and core predictor (BPI)
    var doneGames = 0;
    var enriched = await runPool(targets, 6, async function (g) {
      var isUpcoming = g.state === "pre";
      var ttl = isUpcoming ? UPCOMING_TTL_MS : (Number(season) < CURRENT_SEASON ? CACHE_TTL_MS * 10 : CACHE_TTL_MS);

      var summPromise = fetchJson("summ:" + g.id, SITE_ROOT + "summary?event=" + encodeURIComponent(g.id), ttl).catch(function () { return null; });
      var oddsPromise = fetchJson("odds:" + g.id, CORE_ROOT + "events/" + encodeURIComponent(g.id) + "/competitions/" + encodeURIComponent(g.id) + "/odds", ttl).catch(function () { return null; });
      var predPromise = fetchJson("pred:" + g.id, CORE_ROOT + "events/" + encodeURIComponent(g.id) + "/competitions/" + encodeURIComponent(g.id) + "/predictor", ttl).catch(function () { return null; });

      var res = await Promise.all([summPromise, oddsPromise, predPromise]);
      var summ = res[0], coreOdds = res[1], corePred = res[2];

      var headerComp = summ && summ.header && summ.header.competitions && summ.header.competitions[0];
      var isMetro = Boolean((headerComp && headerComp.conferenceCompetition === true) || state.metroIds[g.opponentId]);
      var isSienaHome = g.homeAway === "home";
      // For neutral site, check ESPN's homeAway slot directly for odds/predictor mapping
      if (g.neutral && headerComp && headerComp.competitors) {
        var sc = headerComp.competitors.find(function (c) { return teamIdOf(c) === SIENA_ID; });
        if (sc) isSienaHome = sc.homeAway === "home";
      }

      var odds = extractOddsFromSources(coreOdds, summ, isSienaHome, g.ownAbbr || "SIE", g.opponentAbbr);
      var bpi = extractBpi(corePred, isSienaHome);

      var sienaPre = summarizeTeamBefore(sienaSlim, g.dateKey);
      var oppPre = summarizeTeamBefore(oppSchedMap[g.opponentId] || [], g.dateKey);

      var sienaSOS = computePregameSos(sienaPre.priorGames, allSchedulesById, state.sosMode === "exact");
      var oppSOS = computePregameSos(oppPre.priorGames, allSchedulesById, state.sosMode === "exact");

      doneGames++;
      setProgress(70 + (doneGames / Math.max(1, targets.length)) * 28, "Evaluating game " + doneGames + "/" + targets.length + "...");

      return {
        id: g.id,
        season: String(season),
        date: g.date,
        dateKey: g.dateKey,
        state: g.state,
        opponentId: g.opponentId,
        opponentAbbr: g.opponentAbbr,
        opponentName: g.opponentName,
        homeAway: g.homeAway,
        neutral: g.neutral,
        venue: g.venue || (summ && summ.gameInfo && summ.gameInfo.venue && summ.gameInfo.venue.fullName) || "",
        isMetro: isMetro,
        ownScore: g.ownScore,
        oppScore: g.oppScore,
        margin: g.margin,
        total: g.total,
        won: g.won,
        odds: odds,
        bpi: bpi,
        sienaPre: {
          games: sienaPre.games,
          last5Count: sienaPre.last5Count,
          seasonPpg: sienaPre.seasonPpg,
          seasonPapg: sienaPre.seasonPapg,
          last5Ppg: sienaPre.last5Ppg,
          last5Papg: sienaPre.last5Papg,
          winPct: sienaPre.winPct
        },
        oppPre: {
          games: oppPre.games,
          last5Count: oppPre.last5Count,
          seasonPpg: oppPre.seasonPpg,
          seasonPapg: oppPre.seasonPapg,
          last5Ppg: oppPre.last5Ppg,
          last5Papg: oppPre.last5Papg,
          winPct: oppPre.winPct
        },
        sienaPrevSeason: {
          games: sienaPrevSummary.games,
          seasonPpg: sienaPrevSummary.seasonPpg,
          seasonPapg: sienaPrevSummary.seasonPapg
        },
        oppPrevSeason: oppPrevMap[g.opponentId] ? {
          games: oppPrevMap[g.opponentId].games,
          seasonPpg: oppPrevMap[g.opponentId].seasonPpg,
          seasonPapg: oppPrevMap[g.opponentId].seasonPapg
        } : null,
        sienaSOS: sienaSOS,
        oppSOS: oppSOS
      };
    });

    return {
      completed: enriched.filter(function (g) { return g.state === "post"; }),
      upcoming: enriched.filter(function (g) { return g.state === "pre"; })
    };
  }

  async function refreshAll(forceFresh) {
    if (state.loading) return;
    if (forceFresh) {
      state.memCache = Object.create(null);
      state.diskCache = {};
      state.seasonsLoaded = {};
      safeStorageSet(CACHE_KEY, {});
    }
    state.loading = true;
    state.error = "";
    render();

    try {
      var mode = state.seasonMode;
      var needed = mode === "both" ? ["2026", "2027"] : [mode];
      var completed = [];
      var upcoming = [];

      for (var i = 0; i < needed.length; i++) {
        var s = needed[i];
        if (!state.seasonsLoaded[s]) {
          state.seasonsLoaded[s] = await loadSeasonData(s);
        }
        completed = completed.concat(state.seasonsLoaded[s].completed);
        if (s === String(CURRENT_SEASON)) {
          upcoming = state.seasonsLoaded[s].upcoming;
        }
      }

      // Dedupe & sort chronologically
      var seenC = {};
      state.completedGames = completed.filter(function (g) {
        if (seenC[g.id]) return false;
        seenC[g.id] = true;
        return true;
      }).sort(function (a, b) { return new Date(a.date) - new Date(b.date); });

      state.upcomingGames = upcoming.sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
      state.lastLoadedAt = new Date();
      saveDiskCache();
      setProgress(100, "Loaded " + state.completedGames.length + " completed & " + state.upcomingGames.length + " upcoming games from ESPN.");
    } catch (err) {
      state.error = (err && err.message) ? err.message : "Could not load ESPN data.";
      setProgress(0, "Load error: " + state.error);
    } finally {
      state.loading = false;
      render();
    }
  }

  /* -------------------- Filtering & Sorting -------------------- */
  function getFilteredRows() {
    var rows = state.completedGames.map(getEffectiveGame);

    rows = rows.filter(function (r) {
      switch (state.filter) {
        case "home": return r.homeAway === "home";
        case "away": return r.homeAway === "away";
        case "metro": return r.isMetro;
        case "noncon": return !r.isMetro;
        case "edge3": return r.edgeBase != null && Math.abs(r.edgeBase) >= 3;
        case "close": return r.actualMargin != null && Math.abs(r.actualMargin) <= 6;
        case "mature": return !r.earlySample;
        case "last5":
          var last5Ids = state.completedGames.slice(-5).map(function (x) { return x.id; });
          return last5Ids.indexOf(r.id) !== -1;
        default: return true;
      }
    });

    var dir = state.sortDir === "asc" ? 1 : -1;
    rows.sort(function (a, b) {
      var av, bv;
      switch (state.sortKey) {
        case "opponent":
          return a.opponentName.localeCompare(b.opponentName) * dir;
        case "actual":
          av = a.actualMargin; bv = b.actualMargin; break;
        case "vegas":
          av = a.vegasMargin; bv = b.vegasMargin; break;
        case "base":
          av = a.base.available ? a.base.rawMargin : null;
          bv = b.base.available ? b.base.rawMargin : null; break;
        case "bpi":
          av = a.bpi.mov; bv = b.bpi.mov; break;
        case "edge":
          av = a.edgeBase != null ? Math.abs(a.edgeBase) : null;
          bv = b.edgeBase != null ? Math.abs(b.edgeBase) : null; break;
        case "err":
          av = (a.base.available && a.actualMargin != null) ? Math.abs(a.base.rawMargin - a.actualMargin) : null;
          bv = (b.base.available && b.actualMargin != null) ? Math.abs(b.base.rawMargin - b.actualMargin) : null; break;
        default:
          return (new Date(a.date) - new Date(b.date)) * dir;
      }
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av - bv) * dir;
    });

    return rows;
  }

  /* -------------------- SVG Charts (Pure Vanilla, Zero Deps) -------------------- */
  function buildMarginChartSvg(rows) {
    var chrono = rows.slice().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    if (!chrono.length) return '<div class="pl-empty">No games match this filter.</div>';

    var W = Math.max(680, chrono.length * 46 + 90);
    var H = 310;
    var padL = 48, padR = 24, padT = 24, padB = 56;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var vals = [-15, 15];
    chrono.forEach(function (r) {
      if (r.actualMargin != null) vals.push(r.actualMargin);
      if (r.vegasMargin != null) vals.push(r.vegasMargin);
      if (r.base.available) vals.push(r.base.rawMargin);
      if (state.showTunedOverlay && r.tuned.available) vals.push(r.tuned.rawMargin);
    });
    var minY = Math.floor(Math.min.apply(null, vals) / 5) * 5 - 5;
    var maxY = Math.ceil(Math.max.apply(null, vals) / 5) * 5 + 5;
    var rangeY = Math.max(10, maxY - minY);

    function yOf(v) { return padT + ((maxY - v) / rangeY) * plotH; }
    function xOf(i) { return padL + (i + 0.5) * (plotW / chrono.length); }

    var out = '<svg class="pl-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Siena margin comparison chart">';

    // Gridlines
    var step = rangeY > 70 ? 20 : 10;
    for (var yv = Math.ceil(minY / step) * step; yv <= maxY; yv += step) {
      var yy = yOf(yv);
      out += '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) + '" stroke="' + (yv === 0 ? "#4a5d53" : "#e2e8e4") + '" stroke-width="' + (yv === 0 ? "1.6" : "1") + '"' + (yv === 0 ? '' : ' stroke-dasharray="3,3"') + '/>';
      out += '<text x="' + (padL - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#506159" font-family="monospace">' + (yv > 0 ? "+" + yv : yv) + '</text>';
    }

    // Bars for Actual Margin + markers for Spread / v2.0.8 / Tuned
    var barW = Math.min(20, Math.max(8, (plotW / chrono.length) * 0.44));
    chrono.forEach(function (r, i) {
      var cx = xOf(i);
      var y0 = yOf(0);
      if (r.actualMargin != null) {
        var ya = yOf(r.actualMargin);
        var topY = Math.min(y0, ya);
        var h = Math.max(2, Math.abs(ya - y0));
        var col = r.actualMargin >= 0 ? "rgba(15,118,72,0.28)" : "rgba(180,35,24,0.24)";
        var stroke = r.actualMargin >= 0 ? "#0f7648" : "#b42318";
        out += '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + col + '" stroke="' + stroke + '" stroke-width="1">';
        out += '<title>' + esc(shortDate(r.date) + " " + (r.homeAway === "away" ? "@ " : "vs ") + r.opponentName + " | Actual: " + signed(r.actualMargin, 0)) + '</title></rect>';
      }
      if (r.vegasMargin != null) {
        var yv2 = yOf(r.vegasMargin);
        out += '<rect x="' + (cx - 4.5).toFixed(1) + '" y="' + (yv2 - 4.5).toFixed(1) + '" width="9" height="9" fill="#1d4ed8" stroke="#fff" stroke-width="1.2">';
        out += '<title>' + esc(r.opponentAbbr + " | DraftKings Close: " + signed(r.vegasMargin, 1)) + '</title></rect>';
      }
      if (r.base.available) {
        var yb = yOf(r.base.rawMargin);
        out += '<circle cx="' + cx.toFixed(1) + '" cy="' + yb.toFixed(1) + '" r="4.8" fill="#0b4f32" stroke="#fff" stroke-width="1.2">';
        out += '<title>' + esc(r.opponentAbbr + " | v2.0.8 Model: " + signed(r.base.rawMargin, 1)) + '</title></circle>';
      }
      if (state.showTunedOverlay && r.tuned.available) {
        var yt = yOf(r.tuned.rawMargin);
        out += '<polygon points="' + cx.toFixed(1) + ',' + (yt - 5.5).toFixed(1) + ' ' + (cx + 5).toFixed(1) + ',' + (yt + 4).toFixed(1) + ' ' + (cx - 5).toFixed(1) + ',' + (yt + 4).toFixed(1) + '" fill="#f5b800" stroke="#132019" stroke-width="0.9">';
        out += '<title>' + esc(r.opponentAbbr + " | Tuned Sandbox: " + signed(r.tuned.rawMargin, 1)) + '</title></polygon>';
      }
      // X-axis label
      var lbl = (r.homeAway === "away" ? "@" : "") + (r.opponentAbbr || r.opponentName.slice(0, 4));
      out += '<text x="' + cx.toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle" font-size="9.5" fill="#3a4c43" font-family="monospace">' + esc(lbl) + '</text>';
      out += '<text x="' + cx.toFixed(1) + '" y="' + (H - padB + 29) + '" text-anchor="middle" font-size="8.5" fill="#708078">' + esc(shortDate(r.date).replace(" ", "")) + '</text>';
    });

    out += '</svg>';
    return out;
  }

  function buildCumulativeMaeSvg(rows) {
    var chrono = rows.slice().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var ptsBase = [], ptsVegas = [], ptsTuned = [], ptsBpi = [];
    var sB = 0, cB = 0, sV = 0, cV = 0, sT = 0, cT = 0, sP = 0, cP = 0;
    var labels = [];

    chrono.forEach(function (r, idx) {
      labels.push(r.opponentAbbr || ("G" + (idx + 1)));
      if (r.base.available && r.actualMargin != null) { sB += Math.abs(r.base.rawMargin - r.actualMargin); cB++; }
      if (r.vegasMargin != null && r.actualMargin != null) { sV += Math.abs(r.vegasMargin - r.actualMargin); cV++; }
      if (r.tuned.available && r.actualMargin != null) { sT += Math.abs(r.tuned.rawMargin - r.actualMargin); cT++; }
      if (r.bpi.mov != null && r.actualMargin != null) { sP += Math.abs(r.bpi.mov - r.actualMargin); cP++; }
      ptsBase.push(cB ? sB / cB : null);
      ptsVegas.push(cV ? sV / cV : null);
      ptsTuned.push(cT ? sT / cT : null);
      ptsBpi.push(cP ? sP / cP : null);
    });

    var allVals = ptsBase.concat(ptsVegas, ptsTuned, ptsBpi).filter(function (v) { return v != null; });
    if (!allVals.length) return '<div class="pl-empty">Not enough games to plot cumulative MAE.</div>';

    var W = 680, H = 240, padL = 44, padR = 20, padT = 18, padB = 38;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var maxY = Math.ceil(Math.max.apply(null, allVals) / 5) * 5 + 2;
    var minY = 0;
    function yOf(v) { return padT + ((maxY - v) / (maxY - minY)) * plotH; }
    function xOf(i) { return chrono.length === 1 ? padL + plotW / 2 : padL + (i / (chrono.length - 1)) * plotW; }

    function poly(arr, color, dash) {
      var segs = [];
      arr.forEach(function (v, i) {
        if (v != null) segs.push(xOf(i).toFixed(1) + "," + yOf(v).toFixed(1));
      });
      if (segs.length < 2) return "";
      return '<polyline fill="none" stroke="' + color + '" stroke-width="2.2"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' points="' + segs.join(" ") + '"/>';
    }

    var out = '<svg class="pl-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cumulative MAE trend chart">';
    var step = maxY > 20 ? 5 : 4;
    for (var yv = 0; yv <= maxY; yv += step) {
      var yy = yOf(yv);
      out += '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) + '" stroke="#e4ebe7" stroke-width="1"/>';
      out += '<text x="' + (padL - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#506159" font-family="monospace">' + yv + '</text>';
    }
    out += poly(ptsVegas, "#1d4ed8", "4,3");
    out += poly(ptsBpi, "#6d28d9", "2,3");
    out += poly(ptsBase, "#0b4f32", "");
    if (state.showTunedOverlay) out += poly(ptsTuned, "#d99f00", "");

    var xStep = Math.max(1, Math.ceil(chrono.length / 10));
    labels.forEach(function (lbl, i) {
      if (i % xStep === 0 || i === labels.length - 1) {
        out += '<text x="' + xOf(i).toFixed(1) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="9.5" fill="#506159" font-family="monospace">' + esc(lbl) + '</text>';
      }
    });
    out += '</svg>';
    return out;
  }

  function buildEdgeBucketSvg(buckets) {
    var W = 520, H = 220, padL = 42, padR = 20, padT = 22, padB = 46;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var out = '<svg class="pl-chart-svg" style="min-width:340px" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ATS Cover Rate by Model Edge Bucket">';

    [0, 25, 50, 75, 100].forEach(function (pct) {
      var yy = padT + ((100 - pct) / 100) * plotH;
      out += '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) + '" stroke="' + (pct === 50 ? "#a15207" : "#e4ebe7") + '" stroke-dasharray="' + (pct === 50 ? "4,3" : "") + '" stroke-width="' + (pct === 50 ? "1.3" : "1") + '"/>';
      out += '<text x="' + (padL - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="#506159" font-family="monospace">' + pct + '%</text>';
    });

    var slotW = plotW / buckets.length;
    buckets.forEach(function (b, i) {
      var total = b.w + b.l;
      var pct = total > 0 ? (b.w / total) * 100 : 0;
      var bw = Math.min(54, slotW * 0.56);
      var bx = padL + i * slotW + (slotW - bw) / 2;
      var by = padT + ((100 - pct) / 100) * plotH;
      var bh = total > 0 ? Math.max(3, padT + plotH - by) : 0;
      var fill = total === 0 ? "#dfe6e2" : (pct >= 52.4 ? "#0f7648" : (pct >= 45 ? "#d99f00" : "#b42318"));

      out += '<rect x="' + bx.toFixed(1) + '" y="' + (total ? by.toFixed(1) : padT + plotH) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" fill="' + fill + '"/>';
      out += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (total ? Math.max(14, by - 5) : padT + plotH - 6).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#132019" font-family="monospace">' + (total ? Math.round(pct) + "%" : "—") + '</text>';
      out += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#132019">' + esc(b.label) + '</text>';
      out += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (H - padB + 30) + '" text-anchor="middle" font-size="9.5" fill="#506159" font-family="monospace">' + b.w + "-" + b.l + (b.p ? "-" + b.p : "") + '</text>';
    });
    out += '</svg>';
    return out;
  }

  /* -------------------- Auto-Optimize Grid Search -------------------- */
  function autoOptimizeParams() {
    var rows = state.completedGames.map(getEffectiveGame);
    if (rows.length < 3) {
      showToast("Need at least 3 completed games to optimize.");
      return;
    }
    var best = null;
    var bestMae = Infinity;
    for (var hca = 0; hca <= 6.01; hca += 0.5) {
      for (var fw = 0; fw <= 0.451; fw += 0.05) {
        for (var sos = 0; sos <= 12.01; sos += 1.0) {
          var cand = {
            hca: round1(hca),
            formWeight: Math.round(fw * 100) / 100,
            sosMult: round1(sos),
            priorGames: state.params.priorGames
          };
          var errs = [];
          for (var i = 0; i < rows.length; i++) {
            var p = predictGame(rows[i], cand);
            if (p.available && rows[i].actualMargin != null) {
              errs.push(Math.abs(p.rawMargin - rows[i].actualMargin));
            }
          }
          if (errs.length >= 3) {
            var m = avg(errs);
            if (m < bestMae) {
              bestMae = m;
              best = cand;
            }
          }
        }
      }
    }
    if (best) {
      state.params = best;
      showToast("Best MAE fit found: HCA " + fmt(best.hca, 1) + ", Form " + Math.round(best.formWeight * 100) + "%, SOS " + fmt(best.sosMult, 0) + " (MAE " + fmt(bestMae, 2) + ")");
      render();
    }
  }

  /* -------------------- Exports (CSV, JSON, BBCode) -------------------- */
  function buildCsv(rows) {
    var headers = [
      "Date", "Season", "Opponent", "Location", "MetroConf", "SienaScore", "OppScore",
      "ActualMargin", "DK_OpenMargin", "DK_CloseMargin", "DK_OU", "LineMove",
      "v206_Margin", "v206_Total", "Tuned_Margin", "ESPN_BPI_Margin", "ESPN_BPI_WinPct",
      "Model_vs_Vegas_Edge", "Model_Error_Pts", "Vegas_Error_Pts", "ATS_Result", "Siena_PriorG", "Opp_PriorG", "Note"
    ];
    function csvCell(v) {
      var s = v == null ? "" : String(v);
      return '"' + s.replace(/"/g, '""') + '"';
    }
    var lines = [headers.join(",")];
    rows.forEach(function (r) {
      var diff = (r.vegasMargin != null && r.actualMargin != null) ? (r.actualMargin - r.vegasMargin) : null;
      var ats = "";
      if (diff != null && r.edgeBase != null && Math.abs(r.edgeBase) > 0.001) {
        ats = diff === 0 ? "PUSH" : ((r.edgeBase > 0 && diff > 0) || (r.edgeBase < 0 && diff < 0) ? "WIN" : "LOSS");
      }
      lines.push([
        r.dateKey, seasonLabel(r.season), r.opponentName, r.homeAway, r.isMetro ? "Yes" : "No",
        r.ownScore, r.oppScore, r.actualMargin,
        r.odds.openMargin != null ? r.odds.openMargin : "",
        r.vegasMargin != null ? r.vegasMargin : "",
        r.vegasOU != null ? r.vegasOU : "",
        r.odds.lineMove != null ? r.odds.lineMove : "",
        r.base.available ? r.base.rawMargin.toFixed(2) : "",
        r.base.available ? r.base.rawTotal.toFixed(2) : "",
        r.tuned.available ? r.tuned.rawMargin.toFixed(2) : "",
        r.bpi.mov != null ? r.bpi.mov.toFixed(2) : "",
        r.bpi.winPct != null ? r.bpi.winPct.toFixed(1) : "",
        r.edgeBase != null ? r.edgeBase.toFixed(2) : "",
        (r.base.available && r.actualMargin != null) ? (r.base.rawMargin - r.actualMargin).toFixed(2) : "",
        (r.vegasMargin != null && r.actualMargin != null) ? (r.vegasMargin - r.actualMargin).toFixed(2) : "",
        ats, r.sienaPre.games, r.oppPre.games, (r.ov && r.ov.note) || ""
      ].map(csvCell).join(","));
    });
    return lines.join("\n");
  }

  function buildBbcode(rows) {
    var mBase = computeMetrics(rows, "base");
    var mVegas = computeMetrics(rows, "vegas");
    var mBpi = computeMetrics(rows, "bpi");
    var lines = [];
    lines.push("[b][color=#0b4f32]SIENAHOOP PREDICTOR vs. SPREAD vs. ACTUAL REPORT[/color][/b]");
    lines.push("Season view: " + (state.seasonMode === "both" ? "2025-26 & 2026-27 Combined" : seasonLabel(state.seasonMode)) + " | Games analyzed: " + rows.length);
    lines.push("");
    lines.push("[b]Head-to-Head Accuracy (Lower MAE = Closer to Final Margin)[/b]");
    lines.push("• [b]SienaHoop v2.0.8 Model:[/b] SU " + mBase.suW + "-" + mBase.suL + " | MAE " + fmt(mBase.mae, 2) + " pts | Bias " + signed(mBase.bias, 2) + " | vs. Vegas MAE " + fmt(mBase.vsVegasMae, 2) + " | ATS " + mBase.atsW + "-" + mBase.atsL + (mBase.atsP ? "-" + mBase.atsP : ""));
    lines.push("• [b]DraftKings Closing Spread:[/b] SU " + mVegas.suW + "-" + mVegas.suL + " | MAE " + fmt(mVegas.mae, 2) + " pts | Bias " + signed(mVegas.bias, 2) + " | Siena ATS " + mVegas.sienaCoverW + "-" + mVegas.sienaCoverL + (mVegas.sienaCoverP ? "-" + mVegas.sienaCoverP : ""));
    lines.push("• [b]ESPN BPI Projection:[/b] SU " + mBpi.suW + "-" + mBpi.suL + " | MAE " + fmt(mBpi.mae, 2) + " pts | Bias " + signed(mBpi.bias, 2) + " | ATS " + mBpi.atsW + "-" + mBpi.atsL + (mBpi.atsP ? "-" + mBpi.atsP : ""));
    lines.push("");
    lines.push("[b]Recent Games (Margin = Siena minus Opponent)[/b]");
    rows.slice(-8).forEach(function (r) {
      var loc = r.homeAway === "away" ? "@ " : (r.homeAway === "neutral" ? "vs " : "");
      lines.push("• " + shortDate(r.date) + " " + loc + r.opponentName + " | Final " + r.ownScore + "-" + r.oppScore + " (" + signed(r.actualMargin, 0) + ") | DK: " + signed(r.vegasMargin, 1) + " | Model: " + (r.base.available ? signed(r.base.rawMargin, 1) : "N/A") + " | BPI: " + signed(r.bpi.mov, 1));
    });
    return lines.join("\n");
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  /* -------------------- View Renderers -------------------- */
  function renderHeader() {
    return (
      '<header class="pl-header">' +
        '<div class="pl-header-top">' +
          '<div>' +
            '<p class="pl-kicker">SienaHoop Analytics • Live ESPN Backtest</p>' +
            '<h1 class="pl-title">Predictor Lab &amp; Spread Tracker</h1>' +
            '<p class="pl-subtitle">Compare your Pregame Intelligence v2.0.8 model against DraftKings point spreads, ESPN BPI, and actual final scores — strictly time-ordered before each tip-off.</p>' +
          '</div>' +
          '<div class="pl-controls">' +
            '<select class="pl-select" data-action="season" aria-label="Season">' +
              '<option value="2027"' + (state.seasonMode === "2027" ? " selected" : "") + '>2026–27 Season</option>' +
              '<option value="2026"' + (state.seasonMode === "2026" ? " selected" : "") + '>2025–26 Season</option>' +
              '<option value="both"' + (state.seasonMode === "both" ? " selected" : "") + '>Both Seasons Combined</option>' +
            '</select>' +
            '<select class="pl-select" data-action="sos-mode" aria-label="SOS Calculation Mode">' +
              '<option value="exact"' + (state.sosMode === "exact" ? " selected" : "") + '>Exact SOS (v2.0.8)</option>' +
              '<option value="direct"' + (state.sosMode === "direct" ? " selected" : "") + '>Fast Direct SOS</option>' +
            '</select>' +
            '<button type="button" class="pl-btn pl-btn-gold" data-action="refresh"' + (state.loading ? " disabled" : "") + '>' +
              (state.loading ? "Refreshing..." : "Refresh ESPN") +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="pl-status-bar">' +
          '<span class="pl-status-msg">' + esc(state.progressText) + '</span>' +
          '<div class="pl-progress-wrap" aria-hidden="true"><div class="pl-progress-bar" style="width:' + state.progressPct + '%"></div></div>' +
        '</div>' +
      '</header>'
    );
  }

  function renderTabs() {
    var tabs = [
      { id: "overview", label: "Overview & Games" },
      { id: "charts",   label: "Charts & Splits" },
      { id: "tuning",   label: "Tuning Lab" },
      { id: "upcoming", label: "Upcoming & Lock" },
      { id: "log",      label: "Export & Overrides" },
      { id: "method",   label: "Formula & Guide" }
    ];
    return '<nav class="pl-tabs" role="tablist">' + tabs.map(function (t) {
      return '<button type="button" role="tab" class="pl-tab' + (state.tab === t.id ? " is-active" : "") + '" data-action="tab" data-tab="' + t.id + '">' + esc(t.label) + '</button>';
    }).join("") + '</nav>';
  }

  function renderFilterBar(count) {
    var filters = [
      ["all", "All Completed"],
      ["mature", "Skip Early G1–G2"],
      ["home", "Home Only"],
      ["away", "Away Only"],
      ["metro", "Metro Conf."],
      ["noncon", "Non-Conference"],
      ["edge3", "Model Edge ≥ 3 pts"],
      ["close", "Close Games (≤ 6)"],
      ["last5", "Last 5 Games"]
    ];
    return (
      '<div class="pl-filter-bar">' +
        '<div class="pl-filter-group">' +
          '<span class="pl-filter-label">Filter:</span>' +
          '<select class="pl-select" data-action="filter">' +
            filters.map(function (f) {
              return '<option value="' + f[0] + '"' + (state.filter === f[0] ? " selected" : "") + '>' + esc(f[1]) + '</option>';
            }).join("") +
          '</select>' +
          '<span style="font-size:12px;color:#506159;">Showing <strong>' + count + '</strong> game' + (count === 1 ? "" : "s") + '</span>' +
        '</div>' +
        '<div class="pl-filter-group">' +
          '<span class="pl-filter-label">Margin = Siena − Opp</span>' +
          '<button type="button" class="pl-btn pl-btn-sm" data-action="export-csv">Export CSV</button>' +
          '<button type="button" class="pl-btn pl-btn-sm" data-action="copy-bbcode">Copy BBCode</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderKpis(rows) {
    var mBase = computeMetrics(rows, "base");
    var mVegas = computeMetrics(rows, "vegas");
    var mBpi = computeMetrics(rows, "bpi");

    var maeDelta = (mBase.mae != null && mVegas.mae != null) ? (mBase.mae - mVegas.mae) : null;
    var maeClass = maeDelta == null ? "" : (maeDelta <= 0 ? "is-good" : (maeDelta <= 2.5 ? "is-warn" : "is-bad"));
    var biasClass = mBase.bias == null ? "" : (Math.abs(mBase.bias) <= 2 ? "is-good" : "is-warn");
    var atsClass = mBase.atsPct == null ? "" : (mBase.atsPct >= 52.4 ? "is-good" : (mBase.atsPct >= 45 ? "is-warn" : "is-bad"));

    return (
      '<div class="pl-kpi-grid">' +
        '<div class="pl-kpi ' + maeClass + '">' +
          '<span class="pl-kpi-label">v2.0.8 Avg Error (MAE)</span>' +
          '<span class="pl-kpi-val">' + (mBase.mae != null ? fmt(mBase.mae, 1) + " pts" : "—") + '</span>' +
          '<span class="pl-kpi-sub">Vegas: ' + fmt(mVegas.mae, 1) + ' • BPI: ' + fmt(mBpi.mae, 1) + (maeDelta != null ? ' (' + signed(maeDelta, 1) + ' vs DK)' : '') + '</span>' +
        '</div>' +
        '<div class="pl-kpi">' +
          '<span class="pl-kpi-label">Model vs. Vegas Gap</span>' +
          '<span class="pl-kpi-val">' + (mBase.vsVegasMae != null ? fmt(mBase.vsVegasMae, 1) + " pts" : "—") + '</span>' +
          '<span class="pl-kpi-sub">Avg absolute gap vs. closing spread</span>' +
        '</div>' +
        '<div class="pl-kpi ' + biasClass + '">' +
          '<span class="pl-kpi-label">Model Signed Bias</span>' +
          '<span class="pl-kpi-val">' + signed(mBase.bias, 1) + '</span>' +
          '<span class="pl-kpi-sub">' + (mBase.bias == null ? "No scored games" : (Math.abs(mBase.bias) < 1.2 ? "Nearly unbiased" : (mBase.bias > 0 ? "Too high on Siena" : "Too low on Siena"))) + '</span>' +
        '</div>' +
        '<div class="pl-kpi ' + atsClass + '">' +
          '<span class="pl-kpi-label">Model ATS Lean Record</span>' +
          '<span class="pl-kpi-val">' + mBase.atsW + '-' + mBase.atsL + (mBase.atsP ? '-' + mBase.atsP : '') + '</span>' +
          '<span class="pl-kpi-sub">' + (mBase.atsPct != null ? fmt(mBase.atsPct, 1) + '% cover • ' + signed(mBase.roiUnits, 2) + 'u @ -110' : 'Needs spread data') + '</span>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTrackCards(rows) {
    var tracks = [
      { key: "base",  name: "Your v2.0.8 Model",       m: computeMetrics(rows, "base"),  extra: "Baseline" },
      { key: "tuned", name: "Tuned Sandbox Model",     m: computeMetrics(rows, "tuned"), extra: "HCA " + fmt(state.params.hca, 1) + " · Form " + Math.round(state.params.formWeight * 100) + "% · SOS " + fmt(state.params.sosMult, 0) },
      { key: "vegas", name: "DraftKings Closing Line", m: computeMetrics(rows, "vegas"), extra: "Market Benchmark" },
      { key: "bpi",   name: "ESPN BPI Predictor",      m: computeMetrics(rows, "bpi"),   extra: "External Benchmark" }
    ];
    return '<div class="pl-track-grid">' + tracks.map(function (t) {
      var m = t.m;
      return (
        '<div class="pl-track-card" data-track="' + t.key + '">' +
          '<h3 class="pl-track-name">' + esc(t.name) + '</h3>' +
          '<div class="pl-track-row"><span>Sample / SU</span><strong>' + m.suW + '-' + m.suL + (m.suPct != null ? ' (' + Math.round(m.suPct) + '%)' : '') + '</strong></div>' +
          '<div class="pl-track-row"><span>Margin MAE</span><strong>' + (m.mae != null ? fmt(m.mae, 2) : "—") + '</strong></div>' +
          '<div class="pl-track-row"><span>RMSE (Blowouts)</span><strong>' + (m.rmse != null ? fmt(m.rmse, 2) : "—") + '</strong></div>' +
          '<div class="pl-track-row"><span>Signed Bias</span><strong>' + signed(m.bias, 2) + '</strong></div>' +
          '<div class="pl-track-row"><span>' + (t.key === "vegas" ? "Siena ATS" : "vs Spread MAE") + '</span><strong>' + (t.key === "vegas" ? (m.sienaCoverW + "-" + m.sienaCoverL + (m.sienaCoverP ? "-" + m.sienaCoverP : "")) : fmt(m.vsVegasMae, 2)) + '</strong></div>' +
          '<div class="pl-track-row"><span>O/U Total MAE</span><strong>' + (m.ouMae != null ? fmt(m.ouMae, 1) : "—") + '</strong></div>' +
          '<div style="margin-top:6px;font-size:11px;color:#506159;">' + esc(t.extra) + '</div>' +
        '</div>'
      );
    }).join("") + '</div>';
  }

  function sortIndicator(key) {
    if (state.sortKey !== key) return "";
    return state.sortDir === "asc" ? " ▲" : " ▼";
  }

  function renderGameDetail(r) {
    var b = r.base;
    var ov = r.ov || {};
    var isEditing = state.editingId === r.id;

    var modelBox = b.available ? (
      '<div class="pl-detail-kv"><span>Base Blend (S / O)</span><strong class="pl-num">' + fmt(b.sBase, 1) + ' / ' + fmt(b.oBase, 1) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Last-5 Form Adj</span><strong class="pl-num">' + signed(b.sRecentAdj, 2) + ' / ' + signed(b.oRecentAdj, 2) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Factor 6 SOS Adj</span><strong class="pl-num">' + signed(b.sosAdj, 2) + ' / ' + signed(-b.sosAdj, 2) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Home-Court Adj</span><strong class="pl-num">' + signed((b.hcaTotal || 0) / 2, 2) + ' / ' + signed(-((b.hcaTotal || 0) / 2), 2) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Proj Reg. Score</span><strong class="pl-num">SIE ' + b.sScore + ' – ' + b.oScore + (b.projectedOT ? ' (OT)' : '') + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Exact Margin / Total</span><strong class="pl-num">' + signed(b.rawMargin, 2) + ' / ' + fmt(b.rawTotal, 1) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Prior Games (S / O)</span><strong class="pl-num">' + r.sienaPre.games + ' / ' + r.oppPre.games + '</strong></div>'
    ) : '<div style="font-size:12px;color:#506159;">' + esc(b.reason || "Awaiting comparable season data.") + ' (Prior games: Siena ' + r.sienaPre.games + ', Opp ' + r.oppPre.games + ')</div>';

    var marketBox = (
      '<div class="pl-detail-kv"><span>Provider</span><strong>' + esc(r.odds.provider || "Unavailable") + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Open → Close Line</span><strong class="pl-num">' + signed(r.odds.openMargin, 1) + ' → ' + signed(r.vegasMargin, 1) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Line Movement</span><strong class="pl-num">' + (r.odds.lineMove != null ? signed(r.odds.lineMove, 1) + ' pts' : '—') + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Over / Under</span><strong class="pl-num">' + (r.vegasOU != null ? fmt(r.vegasOU, 1) : '—') + (r.actualTotal != null ? ' (Act ' + r.actualTotal + ')' : '') + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Moneyline (S / O)</span><strong class="pl-num">' + (r.odds.sienaMoneyLine != null ? signed(r.odds.sienaMoneyLine, 0) : '—') + ' / ' + (r.odds.oppMoneyLine != null ? signed(r.odds.oppMoneyLine, 0) : '—') + '</strong></div>' +
      '<div class="pl-detail-kv"><span>ESPN BPI Win% / MOV</span><strong class="pl-num">' + (r.bpi.winPct != null ? fmt(r.bpi.winPct, 1) + '%' : '—') + ' / ' + signed(r.bpi.mov, 1) + '</strong></div>'
    );

    var contextBox = (
      '<div class="pl-detail-kv"><span>Venue</span><strong>' + esc(r.venue || (r.homeAway === "home" ? "Home" : "Away")) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Conference</span><strong>' + (r.isMetro ? "Metro Conference" : "Non-Conference") + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Siena Pregame PPG/PAPG</span><strong class="pl-num">' + fmt(r.sienaPre.seasonPpg, 1) + ' / ' + fmt(r.sienaPre.seasonPapg, 1) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Opp Pregame PPG/PAPG</span><strong class="pl-num">' + fmt(r.oppPre.seasonPpg, 1) + ' / ' + fmt(r.oppPre.seasonPapg, 1) + '</strong></div>' +
      '<div class="pl-detail-kv"><span>Pregame SOS (S / O)</span><strong class="pl-num">' + (r.sienaSOS != null ? fmt(r.sienaSOS * 100, 1) + '%' : '—') + ' / ' + (r.oppSOS != null ? fmt(r.oppSOS * 100, 1) + '%' : '—') + '</strong></div>' +
      '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">' +
        '<button type="button" class="pl-btn pl-btn-sm pl-btn-primary" data-action="edit-game" data-id="' + esc(r.id) + '">' + (isEditing ? "Close Editor" : "Edit / Lock Snapshot") + '</button>' +
        (ov.locked ? '<span class="pl-tag pl-tag-info">Snapshot Locked</span>' : (b.fromLiveCenter ? '<span class="pl-tag pl-tag-info">Live Lock</span>' : '')) +
      '</div>'
    );

    var editorHtml = "";
    if (isEditing) {
      editorHtml = (
        '<form class="pl-panel" style="margin:12px 0 0;padding:12px;" data-action="save-override" data-id="' + esc(r.id) + '">' +
          '<div class="pl-editor-grid">' +
            '<div class="pl-field"><label>Locked Model Margin (Siena − Opp)</label><input class="pl-input" name="predMargin" type="number" step="0.1" value="' + esc(ov.predMargin != null ? ov.predMargin : (b.available ? b.rawMargin.toFixed(1) : "")) + '"></div>' +
            '<div class="pl-field"><label>Custom Spread (Siena Exp. Margin)</label><input class="pl-input" name="customSpread" type="number" step="0.5" placeholder="Use DraftKings" value="' + esc(ov.customSpread != null ? ov.customSpread : "") + '"></div>' +
            '<div class="pl-field"><label>Custom O/U Total</label><input class="pl-input" name="customOU" type="number" step="0.5" placeholder="Use DraftKings" value="' + esc(ov.customOU != null ? ov.customOU : "") + '"></div>' +
            '<div class="pl-field pl-field-wide"><label>Scouting / Audit Note (injury, KenPom, forum line)</label><input class="pl-input" name="note" type="text" placeholder="e.g., Star guard out, closed SIE -2.5 locally" value="' + esc(ov.note || "") + '"></div>' +
          '</div>' +
          '<div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
            '<label style="font-size:12px;display:inline-flex;align-items:center;gap:5px;"><input type="checkbox" name="locked"' + (ov.locked !== false ? " checked" : "") + '> Lock this snapshot so future reloads keep it</label>' +
            '<button type="submit" class="pl-btn pl-btn-primary pl-btn-sm">Save Override</button>' +
            (r.ov ? '<button type="button" class="pl-btn pl-btn-danger pl-btn-sm" data-action="delete-override" data-id="' + esc(r.id) + '">Clear Override</button>' : '') +
          '</div>' +
        '</form>'
      );
    }

    var noteHtml = ov.note ? '<div style="margin-top:10px;font-size:12px;background:#fff7d6;border:1px solid #ecd27a;border-radius:6px;padding:7px 10px;"><strong>Note:</strong> ' + esc(ov.note) + '</div>' : '';

    return (
      '<div class="pl-detail-grid">' +
        '<div class="pl-detail-box"><h4>v2.0.8 Model Breakdown</h4>' + modelBox + '</div>' +
        '<div class="pl-detail-box"><h4>Sportsbook &amp; ESPN BPI</h4>' + marketBox + '</div>' +
        '<div class="pl-detail-box"><h4>Game Context &amp; Inputs</h4>' + contextBox + '</div>' +
      '</div>' +
      noteHtml +
      editorHtml
    );
  }

  function renderOverviewTab(rows) {
    var html = renderFilterBar(rows.length);

    if (rows.some(function (r) { return r.earlySample; }) && state.filter === "all") {
      html += '<div class="pl-callout pl-callout-warn"><strong>Early-season sample notice:</strong> Games 1–2 often lack enough prior current-season games for a full baseline. Use the <em>Skip Early G1–G2</em> filter above or open the <strong>Tuning Lab</strong> to test the optional Prior-Season Bridge (using real 2025–26 averages). Click any game row to inspect inputs or lock a manual snapshot.</div>';
    }

    html += renderKpis(rows);
    html += renderTrackCards(rows);

    html += '<div class="pl-panel"><div class="pl-panel-head"><div><h2 class="pl-panel-title">Game-by-Game Comparison</h2><p class="pl-panel-sub">Click column headers to sort · Click any row to expand exact v2.0.8 formula inputs, line movement, &amp; manual override editor.</p></div></div>';

    if (!rows.length) {
      html += '<div class="pl-empty">' + (state.loading ? "Loading real ESPN game logs, DraftKings spreads, and BPI projections..." : "No completed games match the current filter.") + '</div></div>';
      return html;
    }

    html += '<div class="pl-table-wrap"><table class="pl-table"><thead><tr>' +
      '<th data-action="sort" data-key="date">Date' + sortIndicator("date") + '</th>' +
      '<th data-action="sort" data-key="opponent">Matchup' + sortIndicator("opponent") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="actual">Actual' + sortIndicator("actual") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="vegas">DK Close' + sortIndicator("vegas") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="base">v2.0.8' + sortIndicator("base") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="bpi">ESPN BPI' + sortIndicator("bpi") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="edge">Edge vs DK' + sortIndicator("edge") + '</th>' +
      '<th class="is-right" data-action="sort" data-key="err">Model Err' + sortIndicator("err") + '</th>' +
      '<th class="is-center">ATS</th>' +
      '</tr></thead><tbody>';

    rows.forEach(function (r) {
      var expanded = state.expandedId === r.id;
      var locTag = r.homeAway === "away" ? "@ " : (r.homeAway === "neutral" ? "vs " : "vs ");
      var siteLabel = r.homeAway === "home" ? "Home" : (r.homeAway === "away" ? "Away" : "Neutral");
      var confLabel = r.isMetro ? "Metro" : "Non-Con";

      var actHtml = '<span class="pl-num ' + (r.actualMargin >= 0 ? "pl-good" : "pl-bad") + '">' + r.ownScore + '–' + r.oppScore + ' (' + signed(r.actualMargin, 0) + ')</span>';
      var dkHtml = r.vegasMargin != null
        ? '<span class="pl-num">' + signed(r.vegasMargin, 1) + '</span>' + (r.odds.lineMove ? '<div style="font-size:10px;color:#506159;">move ' + signed(r.odds.lineMove, 1) + '</div>' : '')
        : '<span style="color:#8b9b93;">—</span>';
      var bHtml = r.base.available
        ? '<span class="pl-num">' + signed(r.base.rawMargin, 1) + '</span>' + (r.ov && r.ov.locked ? ' <span class="pl-tag pl-tag-info">Lock</span>' : (r.base.fromLiveCenter ? ' <span class="pl-tag pl-tag-info">Live Lock</span>' : ''))
        : '<span class="pl-tag pl-tag-muted">No Data</span>';
      var bpiHtml = r.bpi.mov != null
        ? '<span class="pl-num">' + signed(r.bpi.mov, 1) + '</span>'
        : '<span style="color:#8b9b93;">—</span>';

      var edgeHtml = r.edgeBase != null
        ? '<span class="pl-num ' + (Math.abs(r.edgeBase) >= 3 ? (r.edgeBase > 0 ? "pl-good" : "pl-warn") : "") + '">' + signed(r.edgeBase, 1) + '</span>'
        : '<span style="color:#8b9b93;">—</span>';

      var errVal = (r.base.available && r.actualMargin != null) ? Math.abs(r.base.rawMargin - r.actualMargin) : null;
      var vegasErr = (r.vegasMargin != null && r.actualMargin != null) ? Math.abs(r.vegasMargin - r.actualMargin) : null;
      var beatVegas = (errVal != null && vegasErr != null && errVal < vegasErr);
      var errHtml = errVal != null
        ? '<span class="pl-num ' + (beatVegas ? "pl-good" : "") + '">' + fmt(errVal, 1) + '</span>' + (beatVegas ? '<div style="font-size:10px;color:#0f7648;">beat DK</div>' : '')
        : '<span style="color:#8b9b93;">—</span>';

      var atsBadge = '<span class="pl-tag pl-tag-muted">—</span>';
      if (r.edgeBase != null && r.vegasMargin != null && r.actualMargin != null && Math.abs(r.edgeBase) > 0.001) {
        var sd = r.actualMargin - r.vegasMargin;
        if (sd === 0) atsBadge = '<span class="pl-tag pl-tag-push">PUSH</span>';
        else if ((r.edgeBase > 0 && sd > 0) || (r.edgeBase < 0 && sd < 0)) atsBadge = '<span class="pl-tag pl-tag-win">WIN</span>';
        else atsBadge = '<span class="pl-tag pl-tag-loss">LOSS</span>';
      }

      html += '<tr class="pl-game-row' + (expanded ? " is-expanded" : "") + '" data-action="toggle-row" data-id="' + esc(r.id) + '">' +
        '<td class="pl-num" style="white-space:nowrap;">' + esc(shortDate(r.date)) + (state.seasonMode === "both" ? '<div style="font-size:10px;color:#687a71;">' + esc(seasonLabel(r.season)) + '</div>' : '') + '</td>' +
        '<td><div class="pl-opp-cell"><span class="pl-opp-main">' + esc(locTag + r.opponentName) + '</span><span class="pl-opp-meta">' + siteLabel + ' · ' + confLabel + (r.earlySample ? ' · Early G' + (r.sienaPre.games + 1) : '') + (r.ov && r.ov.note ? ' · Has note' : '') + '</span></div></td>' +
        '<td class="is-right">' + actHtml + '</td>' +
        '<td class="is-right">' + dkHtml + '</td>' +
        '<td class="is-right">' + bHtml + '</td>' +
        '<td class="is-right">' + bpiHtml + '</td>' +
        '<td class="is-right">' + edgeHtml + '</td>' +
        '<td class="is-right">' + errHtml + '</td>' +
        '<td class="is-center">' + atsBadge + '</td>' +
        '</tr>';

      if (expanded) {
        html += '<tr class="pl-detail-row"><td colspan="9">' + renderGameDetail(r) + '</td></tr>';
      }
    });

    html += '</tbody></table></div></div>';
    return html;
  }

  function renderChartsTab(rows) {
    var html = renderFilterBar(rows.length);

    html += (
      '<div class="pl-panel">' +
        '<div class="pl-panel-head">' +
          '<div><h2 class="pl-panel-title">Game-by-Game Margin Reality Check</h2><p class="pl-panel-sub">Bars show actual final margin (Siena − Opp). Compare dots against DraftKings closing line and your model.</p></div>' +
          '<label style="font-size:12px;display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-action="toggle-tuned"' + (state.showTunedOverlay ? " checked" : "") + '> Show Tuned Sandbox overlay</label>' +
        '</div>' +
        '<div class="pl-panel-body">' +
          '<div class="pl-chart-box">' + buildMarginChartSvg(rows) + '</div>' +
          '<div class="pl-legend">' +
            '<span class="pl-legend-item"><span class="pl-dot" style="background:#0f7648;"></span>Actual Win Margin</span>' +
            '<span class="pl-legend-item"><span class="pl-dot" style="background:#b42318;"></span>Actual Loss Margin</span>' +
            '<span class="pl-legend-item"><span class="pl-dot" style="background:#1d4ed8;border-radius:1px;"></span>DraftKings Close</span>' +
            '<span class="pl-legend-item"><span class="pl-dot" style="background:#0b4f32;"></span>v2.0.8 Model</span>' +
            (state.showTunedOverlay ? '<span class="pl-legend-item"><span class="pl-dot" style="background:#f5b800;"></span>Tuned Sandbox</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>'
    );

    var buckets = computeEdgeBuckets(rows, false);
    html += (
      '<div class="pl-two-col">' +
        '<div class="pl-panel">' +
          '<div class="pl-panel-head"><div><h2 class="pl-panel-title">Running Error Trend (Cumulative MAE)</h2><p class="pl-panel-sub">Lower is sharper. Shows whether the model improves as the sample grows.</p></div></div>' +
          '<div class="pl-panel-body">' +
            '<div class="pl-chart-box">' + buildCumulativeMaeSvg(rows) + '</div>' +
            '<div class="pl-legend">' +
              '<span class="pl-legend-item"><span class="pl-dot" style="background:#0b4f32;"></span>v2.0.8</span>' +
              '<span class="pl-legend-item"><span class="pl-dot" style="background:#1d4ed8;"></span>DraftKings</span>' +
              '<span class="pl-legend-item"><span class="pl-dot" style="background:#6d28d9;"></span>ESPN BPI</span>' +
              (state.showTunedOverlay ? '<span class="pl-legend-item"><span class="pl-dot" style="background:#d99f00;"></span>Tuned</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="pl-panel">' +
          '<div class="pl-panel-head"><div><h2 class="pl-panel-title">ATS Cover Rate by Model Edge Size</h2><p class="pl-panel-sub">Dashed amber line = 50% (break-even at -110 is ~52.4%).</p></div></div>' +
          '<div class="pl-panel-body">' +
            '<div class="pl-chart-box">' + buildEdgeBucketSvg(buckets) + '</div>' +
            '<p style="margin:8px 0 0;font-size:11.5px;color:#506159;">Edge = |v2.0.8 Margin − DraftKings Close|. If bigger disagreements win less often, Vegas likely priced in info the box-score model lacks (injuries, pace, matchup quirks).</p>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    // Splits breakdown
    var allEffective = state.completedGames.map(getEffectiveGame);
    var splits = [
      { label: "Home Games",        rows: allEffective.filter(function (r) { return r.homeAway === "home"; }) },
      { label: "Away Games",        rows: allEffective.filter(function (r) { return r.homeAway === "away"; }) },
      { label: "Metro Conference",  rows: allEffective.filter(function (r) { return r.isMetro; }) },
      { label: "Non-Conference",    rows: allEffective.filter(function (r) { return !r.isMetro; }) },
      { label: "Siena Favored (DK)",rows: allEffective.filter(function (r) { return r.vegasMargin != null && r.vegasMargin > 0; }) },
      { label: "Siena Dog (DK)",    rows: allEffective.filter(function (r) { return r.vegasMargin != null && r.vegasMargin < 0; }) },
      { label: "Early (G1–G2)",     rows: allEffective.filter(function (r) { return r.earlySample; }) },
      { label: "Mature (G3+)",      rows: allEffective.filter(function (r) { return !r.earlySample; }) },
      { label: "Last 5 Completed",  rows: allEffective.slice(-5) }
    ];

    html += '<div class="pl-panel"><div class="pl-panel-head"><div><h2 class="pl-panel-title">Situational Accuracy Splits (All Season Games)</h2><p class="pl-panel-sub">Spots hidden blind spots — compare Home vs. Away now that v2.0.8 includes a 3.5-point home-court swing.</p></div></div>' +
      '<div class="pl-panel-body"><div class="pl-splits-grid">' +
      splits.map(function (sp) {
        var mb = computeMetrics(sp.rows, "base");
        var mv = computeMetrics(sp.rows, "vegas");
        return (
          '<div class="pl-split-card">' +
            '<h4><span>' + esc(sp.label) + '</span><span class="pl-num">' + sp.rows.length + 'G</span></h4>' +
            '<div class="pl-track-row"><span>v2.0.8 MAE / DK MAE</span><strong>' + fmt(mb.mae, 1) + ' / ' + fmt(mv.mae, 1) + '</strong></div>' +
            '<div class="pl-track-row"><span>v2.0.8 Bias</span><strong>' + signed(mb.bias, 1) + '</strong></div>' +
            '<div class="pl-track-row"><span>Model ATS</span><strong>' + mb.atsW + '-' + mb.atsL + (mb.atsP ? '-' + mb.atsP : '') + '</strong></div>' +
            '<div class="pl-track-row"><span>Siena ATS</span><strong>' + mv.sienaCoverW + '-' + mv.sienaCoverL + (mv.sienaCoverP ? '-' + mv.sienaCoverP : '') + '</strong></div>' +
          '</div>'
        );
      }).join("") +
      '</div></div></div>';

    return html;
  }

  function renderTuningTab() {
    var allRows = state.completedGames.map(getEffectiveGame);
    var mBase = computeMetrics(allRows, "base");
    var mTuned = computeMetrics(allRows, "tuned");
    var mVegas = computeMetrics(allRows, "vegas");
    var dMae = (mTuned.mae != null && mBase.mae != null) ? (mTuned.mae - mBase.mae) : null;
    var dRmse = (mTuned.rmse != null && mBase.rmse != null) ? (mTuned.rmse - mBase.rmse) : null;
    var readinessPct = clamp((mBase.n / 40) * 100, 0, 100);

    return (
      '<div class="pl-callout"><strong>Backtest Sandbox:</strong> Tune the parameters below and watch every completed game re-score instantaneously (still strictly zero-lookahead before tip-off). Remember to validate on <strong>Both Seasons Combined</strong> before changing your live v2.0.8 model so you don’t overfit a small sample.</div>' +
      '<div class="pl-panel">' +
        '<div class="pl-panel-head">' +
          '<div><h2 class="pl-panel-title">Model Parameters</h2><p class="pl-panel-sub">Defaults match your live Pregame Intelligence v2.0.8 engine: HCA 3.5 (±1.75), Form 20%, SOS ×6, Prior Bridge 0.</p></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="pl-btn pl-btn-gold pl-btn-sm" data-action="auto-optimize">Auto-Fit Best MAE</button>' +
            '<button type="button" class="pl-btn pl-btn-sm" data-action="compare-v206">Try Old v2.0.6 (HCA 0)</button>' +
            '<button type="button" class="pl-btn pl-btn-primary pl-btn-sm" data-action="save-preset">Save Preset</button>' +
            '<button type="button" class="pl-btn pl-btn-sm" data-action="reset-params">Reset to v2.0.8</button>' +
          '</div>' +
        '</div>' +
        '<div class="pl-panel-body">' +
          '<div class="pl-slider-grid">' +
            '<div class="pl-slider-card">' +
              '<div class="pl-slider-head"><label for="pl-hca">Home-Court Advantage (pts)</label><output>' + fmt(state.params.hca, 1) + ' pts</output></div>' +
              '<input id="pl-hca" type="range" min="0" max="6" step="0.5" value="' + state.params.hca + '" data-param="hca">' +
              '<p class="pl-slider-help">v2.0.8 uses 3.5 (+1.75 home / -1.75 away, 0 neutral). College basketball home court is typically 3.0–3.5 pts total.</p>' +
            '</div>' +
            '<div class="pl-slider-card">' +
              '<div class="pl-slider-head"><label for="pl-fw">Last-5 Form Weight</label><output>' + Math.round(state.params.formWeight * 100) + '%</output></div>' +
              '<input id="pl-fw" type="range" min="0" max="0.5" step="0.05" value="' + state.params.formWeight + '" data-param="formWeight">' +
              '<p class="pl-slider-help">v2.0.8 uses 20%. Higher reacts faster to hot/cold streaks; lower trusts full-season averages more.</p>' +
            '</div>' +
            '<div class="pl-slider-card">' +
              '<div class="pl-slider-head"><label for="pl-sos">Factor 6 SOS Multiplier</label><output>×' + fmt(state.params.sosMult, 1) + '</output></div>' +
              '<input id="pl-sos" type="range" min="0" max="12" step="0.5" value="' + state.params.sosMult + '" data-param="sosMult">' +
              '<p class="pl-slider-help">v2.0.8 uses ×6.0 on (Siena pregame SOS − Opponent pregame SOS). Set to 0 to disable.</p>' +
            '</div>' +
            '<div class="pl-slider-card">' +
              '<div class="pl-slider-head"><label for="pl-prior">Early-Season Prior Bridge (games)</label><output>' + state.params.priorGames + ' games</output></div>' +
              '<input id="pl-prior" type="range" min="0" max="8" step="1" value="' + state.params.priorGames + '" data-param="priorGames">' +
              '<p class="pl-slider-help">Blends early-season games toward each team’s real prior-season PPG/PAPG so Games 1–4 aren’t noisy or blank.</p>' +
            '</div>' +
          '</div>' +
          '<div class="pl-kpi-grid">' +
            '<div class="pl-kpi ' + (dMae != null && dMae < -0.05 ? "is-good" : (dMae != null && dMae > 0.05 ? "is-bad" : "")) + '">' +
              '<span class="pl-kpi-label">Tuned Margin MAE</span>' +
              '<span class="pl-kpi-val">' + fmt(mTuned.mae, 2) + '</span>' +
              '<span class="pl-kpi-sub">vs v2.0.8: ' + signed(dMae, 2) + ' · DK: ' + fmt(mVegas.mae, 2) + '</span>' +
            '</div>' +
            '<div class="pl-kpi ' + (dRmse != null && dRmse < -0.05 ? "is-good" : "") + '">' +
              '<span class="pl-kpi-label">Tuned RMSE</span>' +
              '<span class="pl-kpi-val">' + fmt(mTuned.rmse, 2) + '</span>' +
              '<span class="pl-kpi-sub">vs v2.0.8: ' + signed(dRmse, 2) + ' · DK: ' + fmt(mVegas.rmse, 2) + '</span>' +
            '</div>' +
            '<div class="pl-kpi">' +
              '<span class="pl-kpi-label">Tuned Signed Bias</span>' +
              '<span class="pl-kpi-val">' + signed(mTuned.bias, 2) + '</span>' +
              '<span class="pl-kpi-sub">v2.0.8 was ' + signed(mBase.bias, 2) + '</span>' +
            '</div>' +
            '<div class="pl-kpi">' +
              '<span class="pl-kpi-label">Tuned ATS Record</span>' +
              '<span class="pl-kpi-val">' + mTuned.atsW + '-' + mTuned.atsL + (mTuned.atsP ? '-' + mTuned.atsP : '') + '</span>' +
              '<span class="pl-kpi-sub">v2.0.8: ' + mBase.atsW + '-' + mBase.atsL + ' · ' + signed(mTuned.roiUnits, 2) + 'u</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pl-panel">' +
        '<div class="pl-panel-head"><div><h2 class="pl-panel-title">Win-Probability Calibration Readiness</h2><p class="pl-panel-sub">Your v2.0.8 header intentionally withholds win % until a historical backtest dataset is ready.</p></div></div>' +
        '<div class="pl-panel-body">' +
          '<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>Sample Progress: ' + mBase.n + ' / 40 scored games</span><span>' + Math.round(readinessPct) + '%</span></div>' +
          '<div class="pl-meter"><div class="pl-meter-fill" style="width:' + readinessPct + '%"></div></div>' +
          '<div class="pl-detail-grid" style="margin-top:10px;">' +
            '<div class="pl-detail-box"><h4>Brier Score (Lower = Better)</h4><div class="pl-detail-kv"><span>v2.0.8 (logistic /7.2)</span><strong class="pl-num">' + fmt(mBase.brier, 3) + '</strong></div><div class="pl-detail-kv"><span>DraftKings Implied</span><strong class="pl-num">' + fmt(mVegas.brier, 3) + '</strong></div><div class="pl-detail-kv"><span>ESPN BPI Direct</span><strong class="pl-num">' + fmt(mBpi_brier(allRows), 3) + '</strong></div></div>' +
            '<div class="pl-detail-box"><h4>Status</h4><p style="margin:0;font-size:12px;color:#506159;">' + (mBase.n >= 40 ? '<strong>Ready for initial calibration!</strong> Switch to <em>Both Seasons Combined</em> to verify your Tuned settings improve MAE over v2.0.8 across both years before publishing win %.' : 'Keep gathering games (or switch to <strong>Both Seasons Combined</strong> at the top to reach 45+ completed games right now!).') + '</p></div>' +
            '<div class="pl-detail-box"><h4>Copy Tuned Formula Snippet</h4><button type="button" class="pl-btn pl-btn-sm pl-btn-primary" data-action="copy-snippet">Copy JS Constants for v2.0.9</button><p style="margin:6px 0 0;font-size:11px;color:#506159;">Copies the exact HCA / Form / SOS values to paste into your Pregame Intelligence module when ready.</p></div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function mBpi_brier(rows) {
    return computeMetrics(rows, "bpi").brier;
  }

  function renderUpcomingTab() {
    if (!state.upcomingGames.length) {
      return '<div class="pl-panel"><div class="pl-empty">No upcoming Siena games loaded for the current season.</div></div>';
    }
    var html = '<div class="pl-callout"><strong>Pregame Snapshot Lock:</strong> Before tip-off, click <strong>Lock Snapshot</strong> to freeze your exact v2.0.8 projection in this browser. Live locks saved by Pregame Intelligence (<code>sh_pi_locked_pred_v3_*</code>) sync here automatically on ProBoards.</div>';
    html += '<div class="pl-panel"><div class="pl-panel-head"><div><h2 class="pl-panel-title">Upcoming Siena Slate (Next ' + state.upcomingGames.length + ' Games)</h2><p class="pl-panel-sub">DraftKings live line + ESPN BPI appear automatically as books post odds.</p></div></div>' +
      '<div class="pl-table-wrap"><table class="pl-table"><thead><tr>' +
      '<th>Tip-Off (ET)</th><th>Matchup</th><th class="is-right">v2.0.8 Proj</th><th class="is-right">Tuned Proj</th><th class="is-right">DraftKings</th><th class="is-right">ESPN BPI</th><th class="is-right">Edge vs DK</th><th class="is-center">Audit</th>' +
      '</tr></thead><tbody>';

    state.upcomingGames.forEach(function (g) {
      var r = getEffectiveGame(g);
      var liveV208 = predictGame(g, BASELINE_PARAMS);
      var loc = r.homeAway === "away" ? "@ " : "vs ";
      var isLocked = Boolean(r.ov && r.ov.locked);
      var isLiveLock = Boolean(!isLocked && r.base && r.base.fromLiveCenter);
      var differsFromLive = Boolean(
        (isLocked || isLiveLock) &&
        liveV208.available &&
        r.base.available &&
        (r.base.sScore !== liveV208.sScore || r.base.oScore !== liveV208.oScore)
      );
      var diffHint = differsFromLive
        ? '<div style="font-size:10px;color:#9a6700;font-weight:700;">live v2.0.8: SIE ' + liveV208.sScore + '–' + liveV208.oScore + '</div>'
        : '';
      html += '<tr>' +
        '<td style="white-space:nowrap;font-size:12px;">' + esc(fullDateTime(r.date)) + '</td>' +
        '<td><div class="pl-opp-cell"><span class="pl-opp-main">' + esc(loc + r.opponentName) + '</span><span class="pl-opp-meta">' + (r.isMetro ? "Metro Conf." : "Non-Con") + (r.venue ? " · " + esc(r.venue) : "") + '</span></div></td>' +
        '<td class="is-right pl-num">' + (r.base.available ? 'SIE ' + r.base.sScore + '–' + r.base.oScore + '<div style="font-size:10.5px;color:#506159;">' + signed(r.base.rawMargin, 1) + '</div>' + diffHint : '—') + '</td>' +
        '<td class="is-right pl-num">' + (r.tuned.available ? signed(r.tuned.rawMargin, 1) : '—') + '</td>' +
        '<td class="is-right pl-num">' + (r.vegasMargin != null ? esc(formatSienaLine(r.vegasMargin)) + (r.vegasOU != null ? '<div style="font-size:10.5px;color:#506159;">O/U ' + fmt(r.vegasOU, 1) + '</div>' : '') : '<span style="color:#8b9b93;">Not posted</span>') + '</td>' +
        '<td class="is-right pl-num">' + (r.bpi.mov != null ? signed(r.bpi.mov, 1) + (r.bpi.winPct != null ? '<div style="font-size:10.5px;color:#506159;">' + fmt(r.bpi.winPct, 1) + '% win</div>' : '') : '—') + '</td>' +
        '<td class="is-right pl-num">' + (r.edgeBase != null ? '<span class="' + (Math.abs(r.edgeBase) >= 3 ? (r.edgeBase > 0 ? "pl-good" : "pl-warn") : "") + '">' + signed(r.edgeBase, 1) + '</span>' : '—') + '</td>' +
        '<td class="is-center">' + (isLocked
          ? '<div style="display:inline-flex;gap:5px;align-items:center;justify-content:center;flex-wrap:wrap;"><span class="pl-tag pl-tag-info">Locked</span><button type="button" class="pl-btn pl-btn-sm" data-action="unlock-upcoming" data-id="' + esc(r.id) + '">Unlock</button></div>'
          : (isLiveLock
            ? '<span class="pl-tag pl-tag-info">Live Lock</span>'
            : '<button type="button" class="pl-btn pl-btn-primary pl-btn-sm" data-action="lock-upcoming" data-id="' + esc(r.id) + '"' + (r.base.available ? "" : " disabled") + '>Lock Snapshot</button>')) +
        '</td></tr>';
    });

    html += '</tbody></table></div></div>';
    return html;
  }

  function renderLogTab(rows) {
    var overrideKeys = Object.keys(state.overrides);
    var bb = buildBbcode(rows);

    return (
      '<div class="pl-two-col">' +
        '<div class="pl-panel">' +
          '<div class="pl-panel-head"><div><h2 class="pl-panel-title">Export / Backup Data</h2><p class="pl-panel-sub">Take your full game log into Excel, Google Sheets, or back up locked snapshots.</p></div></div>' +
          '<div class="pl-panel-body" style="display:flex;flex-direction:column;gap:10px;">' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="pl-btn pl-btn-primary" data-action="export-csv">Download CSV Spreadsheet</button>' +
              '<button type="button" class="pl-btn" data-action="export-json">Backup Overrides JSON</button>' +
              '<label class="pl-btn" style="cursor:pointer;">Import JSON<input type="file" accept=".json,application/json" style="display:none;" data-action="import-json"></label>' +
            '</div>' +
            '<p style="margin:0;font-size:12px;color:#506159;">Saved overrides / locked pregame snapshots in this browser: <strong>' + overrideKeys.length + '</strong>. You can also edit any game directly by clicking its row on the Overview tab.</p>' +
            (overrideKeys.length ? '<div style="margin-top:4px;"><button type="button" class="pl-btn pl-btn-danger pl-btn-sm" data-action="clear-overrides">' + (state.confirmAction === "clear-overrides" ? "Confirm Delete All Overrides" : "Clear All Saved Overrides") + '</button></div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="pl-panel">' +
          '<div class="pl-panel-head"><div><h2 class="pl-panel-title">Forum BBCode Summary</h2><p class="pl-panel-sub">Paste directly into a SienaHoop thread for weekly accuracy recaps.</p></div><button type="button" class="pl-btn pl-btn-gold pl-btn-sm" data-action="copy-bbcode">Copy BBCode</button></div>' +
          '<div class="pl-panel-body"><textarea class="pl-code-box" readonly>' + esc(bb) + '</textarea></div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderMethodTab() {
    var cacheKeys = Object.keys(state.diskCache).length;
    return (
      '<div class="pl-panel">' +
        '<div class="pl-panel-head"><div><h2 class="pl-panel-title">How Your Tracking Works (Zero Lookahead)</h2></div></div>' +
        '<div class="pl-panel-body" style="font-size:13px;line-height:1.58;">' +
          '<p><strong>1. Exact Time-Ordered Replay:</strong> For every completed game, the Tracker filters both teams’ schedules to games completed <em>strictly before</em> the tip-off date in Eastern Time (<code>dateKey &lt; gameDateKey</code>) — matching your Pregame Intelligence <code>v2.0.8</code> rule so future scores never leak backward.</p>' +
          '<p><strong>2. Exact v2.0.8 Formula:</strong></p>' +
          '<pre class="pl-code-box" style="min-height:auto;">sBase = (Siena_PPG + Opp_PAPG) / 2\n' +
          'oBase = (Opp_PPG   + Siena_PAPG) / 2\n' +
          'sRecentAdj = 0.20 × (Siena_Last5_PPG − Siena_PPG) + 0.20 × (Opp_Last5_PAPG − Opp_PAPG)\n' +
          'oRecentAdj = 0.20 × (Opp_Last5_PPG   − Opp_PPG)   + 0.20 × (Siena_Last5_PAPG − Siena_PAPG)\n' +
          'Factor6_SOS = (Siena_Pregame_SOS − Opp_Pregame_SOS) × 6.0\n' +
          'Home_Court_Adj = ±1.75 pts (3.5-pt home swing, 0 neutral)\n' +
          'Proj_Siena = sBase + sRecentAdj + Factor6_SOS + Home_Court_Adj\n' +
          'Proj_Opp   = oBase + oRecentAdj − Factor6_SOS − Home_Court_Adj</pre>' +
          '<p><strong>3. Sign Convention:</strong> Every margin is <strong>Siena minus Opponent</strong> (<code>+6.0</code> means Siena by 6; <code>−4.5</code> means Opponent by 4.5). DraftKings <code>SIE -3.5</code> is stored as <code>+3.5</code> expected margin; <code>PRIN -2.5</code> is stored as <code>−2.5</code>.</p>' +
          '<p><strong>4. Key Metrics Explained:</strong></p>' +
          '<ul>' +
            '<li><strong>MAE (Mean Absolute Error):</strong> Average points off from the final margin. Lower is better. Typical sharp college basketball spreads average ~8.5–9.5 pts MAE over a full season.</li>' +
            '<li><strong>RMSE:</strong> Root Mean Squared Error — penalizes big blowout misses heavily (e.g., St. John’s or Colgate).</li>' +
            '<li><strong>Signed Bias:</strong> Positive means your predictor is too optimistic about Siena on average; negative means too pessimistic.</li>' +
            '<li><strong>Model vs. Vegas MAE:</strong> Measures how close your predictor tracks the closing DraftKings line directly.</li>' +
            '<li><strong>Brier Score:</strong> Measures win-probability calibration (0.00 = perfect, 0.25 = coin flip). Useful for deciding when to turn win % back on in <code>v2.0.8</code>.</li>' +
          '</ul>' +
          '<p><strong>5. Data Sources &amp; Cache:</strong> All games, scores, DraftKings opening/closing lines, over/unders, moneylines, and ESPN BPI predictions are pulled live from ESPN public endpoints in your browser. Cached entries currently stored: <strong>' + cacheKeys + '</strong>.</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">' +
            '<button type="button" class="pl-btn pl-btn-danger pl-btn-sm" data-action="clear-cache">Clear ESPN Cache &amp; Reload Fresh</button>' +
          '</div>' +
          '<p style="margin-top:12px;font-size:11.5px;color:#506159;"><em>Disclaimer: Spreads, ATS cover percentages, and hypothetical -110 unit numbers are provided purely for statistical evaluation and model calibration — not betting advice.</em></p>' +
        '</div>' +
      '</div>'
    );
  }

  function render() {
    if (!state.mountEl) return;
    var rows = getFilteredRows();
    var bodyHtml = "";

    if (state.error) {
      bodyHtml += '<div class="pl-callout pl-callout-warn"><strong>ESPN Sync Warning:</strong> ' + esc(state.error) + ' — click <strong>Refresh ESPN</strong> to retry.</div>';
    }

    if (state.tab === "overview") bodyHtml += renderOverviewTab(rows);
    else if (state.tab === "charts") bodyHtml += renderChartsTab(rows);
    else if (state.tab === "tuning") bodyHtml += renderTuningTab();
    else if (state.tab === "upcoming") bodyHtml += renderUpcomingTab();
    else if (state.tab === "log") bodyHtml += renderLogTab(rows);
    else if (state.tab === "method") bodyHtml += renderMethodTab();

    var loadedStr = state.lastLoadedAt
      ? "Last ESPN sync: " + state.lastLoadedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      : "Not yet synced";

    state.mountEl.innerHTML =
      renderHeader() +
      renderTabs() +
      '<main class="pl-body">' + bodyHtml + '</main>' +
      '<footer class="pl-footer">' +
        '<span>SienaHoop Predictor Lab v' + VERSION + ' · Replays Pregame Intelligence v2.0.8 with zero lookahead</span>' +
        '<span>' + esc(loadedStr) + '</span>' +
      '</footer>';
  }

  /* -------------------- Event Delegation -------------------- */
  function bindEvents() {
    state.mountEl.addEventListener("click", function (ev) {
      var target = ev.target.closest("[data-action]");
      if (!target) return;
      var action = target.getAttribute("data-action");

      if (action === "tab") {
        state.tab = target.getAttribute("data-tab");
        state.confirmAction = null;
        render();
      } else if (action === "refresh") {
        state.seasonsLoaded = {};
        state.memCache = Object.create(null);
        refreshAll(false);
      } else if (action === "clear-cache") {
        refreshAll(true);
        showToast("Cleared local ESPN cache and reloaded fresh data.");
      } else if (action === "sort") {
        var key = target.getAttribute("data-key");
        if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        else { state.sortKey = key; state.sortDir = key === "opponent" ? "asc" : "desc"; }
        render();
      } else if (action === "toggle-row") {
        var id = target.getAttribute("data-id");
        state.expandedId = state.expandedId === id ? null : id;
        if (state.expandedId !== id) state.editingId = null;
        render();
      } else if (action === "edit-game") {
        ev.stopPropagation();
        var eid = target.getAttribute("data-id");
        state.editingId = state.editingId === eid ? null : eid;
        render();
      } else if (action === "delete-override") {
        ev.stopPropagation();
        var did = target.getAttribute("data-id");
        delete state.overrides[did];
        saveOverrides();
        state.editingId = null;
        showToast("Override cleared.");
        render();
      } else if (action === "lock-upcoming") {
        var uid = target.getAttribute("data-id");
        var ug = state.upcomingGames.find(function (x) { return x.id === uid; });
        if (ug) {
          var pred = predictGame(ug, BASELINE_PARAMS);
          if (pred.available) {
            state.overrides[uid] = {
              locked: true,
              modelVersion: "2.0.8",
              predMargin: round1(pred.rawMargin),
              predSienaScore: pred.sScore,
              predOppScore: pred.oScore,
              predTotal: round1(pred.rawTotal),
              customSpread: ug.odds.closeMargin != null ? ug.odds.closeMargin : "",
              customOU: ug.odds.overUnder != null ? ug.odds.overUnder : "",
              note: "Locked pregame snapshot v2.0.8 (" + new Date().toLocaleDateString("en-US") + ")"
            };
            saveOverrides();
            showToast("Locked pregame snapshot for " + ug.opponentName + " (" + signed(pred.rawMargin, 1) + ").");
            render();
          }
        }
      } else if (action === "unlock-upcoming") {
        var unId = target.getAttribute("data-id");
        delete state.overrides[unId];
        saveOverrides();
        showToast("Unlocked snapshot — now showing live v2.0.8 projection.");
        render();
      } else if (action === "auto-optimize") {
        autoOptimizeParams();
      } else if (action === "compare-v206") {
        state.params = Object.assign({}, V206_PARAMS);
        showToast("Loaded old v2.0.6 parameters (HCA 0.0) in Tuned Sandbox.");
        render();
      } else if (action === "reset-params") {
        state.params = Object.assign({}, BASELINE_PARAMS);
        showToast("Reset to v2.0.8 baseline parameters.");
        render();
      } else if (action === "save-preset") {
        state.savedPreset = Object.assign({}, state.params);
        safeStorageSet(PRESET_KEY, state.savedPreset);
        showToast("Saved tuned parameter preset locally.");
      } else if (action === "copy-snippet") {
        var snippet = "// SienaHoop Pregame Intelligence tuned constants\n" +
          "var HOME_COURT_EDGE = " + (state.params.hca / 2).toFixed(2) + "; // +" + (state.params.hca / 2).toFixed(2) + " home / -" + (state.params.hca / 2).toFixed(2) + " away (" + state.params.hca.toFixed(1) + "-pt swing)\n" +
          "var LAST_FIVE_WEIGHT = " + state.params.formWeight.toFixed(2) + ";\n" +
          "var FACTOR6_SOS_MULT = " + state.params.sosMult.toFixed(1) + ";\n" +
          "var PRIOR_SEASON_BRIDGE_GAMES = " + state.params.priorGames + ";";
        copyText(snippet, "Copied tuned JS constants!");
      } else if (action === "export-csv") {
        var csv = buildCsv(getFilteredRows());
        downloadFile("sienahoop-predictor-tracker-" + state.seasonMode + ".csv", csv, "text/csv;charset=utf-8");
        showToast("Downloaded CSV game log.");
      } else if (action === "export-json") {
        var payload = JSON.stringify({ version: VERSION, preset: state.params, overrides: state.overrides }, null, 2);
        downloadFile("sienahoop-predictor-overrides.json", payload, "application/json");
        showToast("Downloaded overrides backup JSON.");
      } else if (action === "copy-bbcode") {
        copyText(buildBbcode(getFilteredRows()), "Copied BBCode summary for SienaHoop!");
      } else if (action === "clear-overrides") {
        if (state.confirmAction !== "clear-overrides") {
          state.confirmAction = "clear-overrides";
          render();
        } else {
          state.overrides = {};
          saveOverrides();
          state.confirmAction = null;
          showToast("All saved overrides cleared.");
          render();
        }
      }
    });

    state.mountEl.addEventListener("change", function (ev) {
      var t = ev.target;
      var action = t.getAttribute("data-action");
      if (action === "season") {
        state.seasonMode = t.value;
        state.expandedId = null;
        refreshAll(false);
      } else if (action === "sos-mode") {
        state.sosMode = t.value;
        state.seasonsLoaded = {};
        refreshAll(false);
      } else if (action === "filter") {
        state.filter = t.value;
        render();
      } else if (action === "toggle-tuned") {
        state.showTunedOverlay = t.checked;
        render();
      } else if (action === "import-json" && t.files && t.files[0]) {
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var data = JSON.parse(String(reader.result || "{}"));
            if (data.overrides && typeof data.overrides === "object") {
              state.overrides = Object.assign({}, state.overrides, data.overrides);
              saveOverrides();
            }
            if (data.preset && Number.isFinite(Number(data.preset.hca))) {
              state.params = Object.assign({}, BASELINE_PARAMS, data.preset);
            }
            showToast("Imported overrides & preset successfully.");
            render();
          } catch (e) {
            showToast("Invalid JSON file.");
          }
        };
        reader.readAsText(t.files[0]);
      }
    });

    state.mountEl.addEventListener("input", function (ev) {
      var p = ev.target.getAttribute("data-param");
      if (!p) return;
      state.params[p] = Number(ev.target.value);
      var out = ev.target.parentNode.querySelector("output");
      if (out) {
        if (p === "hca") out.textContent = fmt(state.params.hca, 1) + " pts";
        else if (p === "formWeight") out.textContent = Math.round(state.params.formWeight * 100) + "%";
        else if (p === "sosMult") out.textContent = "×" + fmt(state.params.sosMult, 1);
        else if (p === "priorGames") out.textContent = state.params.priorGames + " games";
      }
      // Debounce full re-render on range drag for butter-smooth feel
      clearTimeout(state._sliderTimer);
      state._sliderTimer = setTimeout(render, 60);
    });

    state.mountEl.addEventListener("submit", function (ev) {
      var form = ev.target.closest('form[data-action="save-override"]');
      if (!form) return;
      ev.preventDefault();
      var id = form.getAttribute("data-id");
      var fd = new FormData(form);
      var pm = String(fd.get("predMargin") || "").trim();
      var cs = String(fd.get("customSpread") || "").trim();
      var co = String(fd.get("customOU") || "").trim();
      state.overrides[id] = {
        locked: fd.get("locked") === "on",
        predMargin: pm !== "" ? Number(pm) : null,
        customSpread: cs !== "" ? Number(cs) : "",
        customOU: co !== "" ? Number(co) : "",
        note: String(fd.get("note") || "").trim()
      };
      saveOverrides();
      state.editingId = null;
      showToast("Saved game override.");
      render();
    });
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
    } catch (e) {
      showToast("Select and copy manually from the text box.");
    }
    document.body.removeChild(ta);
  }

  /* -------------------- Init -------------------- */
  function init() {
    var el = document.getElementById("sh-predictor-lab");
    if (!el) return;
    state.mountEl = el;
    loadLocalState();
    bindEvents();
    render();
    refreshAll(false);
  }

  window.SienaHoopPredictorLab = {
    version: VERSION,
    refresh: function () { return refreshAll(false); },
    clearCache: function () { return refreshAll(true); },
    getMetrics: function () { return computeMetrics(getFilteredRows(), "base"); },
    getGames: function () { return state.completedGames.map(getEffectiveGame); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
