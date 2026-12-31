/* =====================================================================
   SIENAHOOP — THE CHALK & THE DOG (METRO / MAAC BETTING INTEL HUB)
   Version 1.0.1
   All-in-one Metro Conference (MAAC) & Siena Men's Basketball Odds,
   Spreads, Season ATS & O/U Tracker, Pace vs. Line Strip, & News.
   ===================================================================== */
(function () {
  "use strict";

  var SIENA_ID = "2561";
  var SEASON = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);
  var STANDINGS_URL =
    "https://site.web.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?region=us&lang=en&contentorigin=espn&season=" +
    SEASON +
    "&group=13&type=0&level=1";
  var SCHED_BASE =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/";
  var SUMMARY_BASE =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=";
  var CORE_ODDS_BASE =
    "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/events/";
  var RSS2JSON_BASE = "https://api.rss2json.com/v1/api.json?rss_url=";
  var CHALK_DOG_FEED_URL = (typeof window !== "undefined" && window.SH_CHALK_DOG_NEWS_URL) || "";

  var ODDS_CACHE_KEY = "sh_chalk_dog_odds_v1_" + SEASON;
  var NEWS_CACHE_KEY = "sh_chalk_dog_news_v1";
  var NEWS_TTL_MS = 20 * 60 * 1000;

  var FALLBACK_MAAC = [
    { id: "2561", name: "Siena", abbr: "SIE", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2561.png" },
    { id: "2514", name: "Quinnipiac", abbr: "QUIN", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2514.png" },
    { id: "2368", name: "Marist", abbr: "MRST", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2368.png" },
    { id: "2771", name: "Merrimack", abbr: "MRMK", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2771.png" },
    { id: "314", name: "Iona", abbr: "IONA", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/314.png" },
    { id: "2363", name: "Manhattan", abbr: "MAN", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2363.png" },
    { id: "2217", name: "Fairfield", abbr: "FAIR", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2217.png" },
    { id: "2529", name: "Sacred Heart", abbr: "SHU", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2529.png" },
    { id: "116", name: "Mount St Marys", abbr: "MSM", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/116.png" },
    { id: "2612", name: "Saint Peter's", abbr: "SPU", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2612.png" },
    { id: "2520", name: "Rider", abbr: "RID", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2520.png" },
    { id: "315", name: "Niagara", abbr: "NIA", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/315.png" },
    { id: "2099", name: "Canisius", abbr: "CAN", logo: "https://a.espncdn.com/i/teamlogos/ncaa/500/2099.png" }
  ];

  var state = {
    root: null,
    teams: [],
    schedules: {},
    oddsByEvent: {},
    trackerRows: [],
    upcomingGames: [],
    sienaSpotlightMode: "auto", // auto | upcoming | last
    sienaSummary: null,
    sienaGame: null,
    sienaAltGame: null,
    sortBy: "atsPct",
    selectedTeamId: SIENA_ID,
    newsFilter: "all",
    newsItems: [],
    newsLoaded: false,
    loadingTracker: true,
    lastUpdatedAt: 0
  };

  function isTargetPage() {
    if (document.getElementById("sh-chalk-dog")) return true;
    var path = ((window.location && window.location.pathname) || "").replace(/\/+$/, "").toLowerCase();
    return path === "/page/the-chalk-and-the-dog" || path === "/the-chalk-and-the-dog.html";
  }

  function ensureRoot() {
    if (!isTargetPage()) return null;
    var root = document.getElementById("sh-chalk-dog");
    if (!root) {
      var host =
        document.querySelector(".page-content") ||
        document.querySelector("#content") ||
        document.body;
      root = document.createElement("div");
      root.id = "sh-chalk-dog";
      host.appendChild(root);
    }
    return root;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function num(v) {
    if (v == null || v === "") return null;
    var n = Number(String(v).replace(/[^0-9.\-+]/g, ""));
    return isFinite(n) ? n : null;
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store", credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function loadOddsCache() {
    try {
      var raw = localStorage.getItem(ODDS_CACHE_KEY);
      return raw ? JSON.parse(raw) || {} : {};
    } catch (_) {
      return {};
    }
  }

  function saveOddsCache(cache) {
    try {
      localStorage.setItem(ODDS_CACHE_KEY, JSON.stringify(cache));
    } catch (_) {}
  }

  function extractDkUrl(rawHref) {
    if (!rawHref) return "";
    try {
      var m = String(rawHref).match(/[?&]preurl=([^&]+)/i);
      if (m && m[1]) {
        var decoded = decodeURIComponent(m[1]);
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
      if (/^https?:\/\//i.test(rawHref) && rawHref.indexOf("__s__") === -1) return rawHref;
    } catch (_) {}
    return "https://sportsbook.draftkings.com/leagues/basketball/ncaab";
  }

  function normalizePick(pick) {
    if (!pick) return null;
    var ps = pick.pointSpread || {};
    var tot = pick.total || {};
    var ml = pick.moneyline || {};

    var homeCloseLine = ps.home && ps.home.close ? num(ps.home.close.line) : null;
    var homeSpread = homeCloseLine != null ? homeCloseLine : num(pick.spread);
    var homeOpenSpread = ps.home && ps.home.open ? num(ps.home.open.line) : null;

    var ouClose = tot.over && tot.over.close ? num(String(tot.over.close.line || "").replace(/^o/i, "")) : null;
    if (ouClose == null) ouClose = num(pick.overUnder);
    var ouOpen = tot.over && tot.over.open ? num(String(tot.over.open.line || "").replace(/^o/i, "")) : null;

    var homeMlClose = ml.home && ml.home.close ? String(ml.home.close.odds || "") : "";
    var awayMlClose = ml.away && ml.away.close ? String(ml.away.close.odds || "") : "";
    var homeMlOpen = ml.home && ml.home.open ? String(ml.home.open.odds || "") : "";
    var awayMlOpen = ml.away && ml.away.open ? String(ml.away.open.odds || "") : "";

    return {
      provider: (pick.provider && pick.provider.name) || "DraftKings",
      details: pick.details || "",
      homeSpread: homeSpread,
      homeOpenSpread: homeOpenSpread,
      overUnder: ouClose,
      openOverUnder: ouOpen,
      homeMlClose: homeMlClose,
      awayMlClose: awayMlClose,
      homeMlOpen: homeMlOpen,
      awayMlOpen: awayMlOpen,
      dkUrl: extractDkUrl(pick.link && pick.link.href)
    };
  }

  function fmtSpread(sp) {
    if (sp == null || !isFinite(sp)) return "—";
    if (sp === 0) return "PK";
    return (sp > 0 ? "+" : "") + sp.toFixed(1).replace(/\.0$/, ".0");
  }

  function fmtDateShort(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch (_) {
      return "";
    }
  }

  function fmtTipTime(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      });
    } catch (_) {
      return "";
    }
  }

  function parseScore(compSide) {
    if (!compSide) return null;
    if (compSide.score && typeof compSide.score === "object") {
      return num(compSide.score.value != null ? compSide.score.value : compSide.score.displayValue);
    }
    return num(compSide.score);
  }

  function compState(ev) {
    var comp = ev && ev.competitions && ev.competitions[0];
    return (comp && comp.status && comp.status.type && comp.status.type.state) || "pre";
  }

  function elapsedSecFromComp(comp, summary) {
    var st = comp && comp.status;
    var typeState = st && st.type && st.type.state;
    if (typeState === "post") return 2400;
    if (typeState !== "in") return 0;

    var per = Number(st && st.period) || 1;
    var clk = String((st && st.displayClock) || "").trim();
    if (clk) {
      var parts = clk.split(":");
      var rem = parts.length === 2 ? Number(parts[0]) * 60 + parseFloat(parts[1]) : parseFloat(parts[0]);
      if (isFinite(rem)) {
        if (per === 1) return Math.max(0, 1200 - rem);
        if (per === 2) return 1200 + Math.max(0, 1200 - rem);
        return 2400 + (per - 3) * 300 + Math.max(0, 300 - rem);
      }
    }
    var plays = (summary && summary.plays) || [];
    if (plays.length) {
      var last = plays[plays.length - 1];
      var lPer = Number(last.period && last.period.number) || per;
      var lClk = String((last.clock && last.clock.displayValue) || "");
      var lp = lClk.split(":");
      var lRem = lp.length === 2 ? Number(lp[0]) * 60 + parseFloat(lp[1]) : parseFloat(lp[0]);
      if (isFinite(lRem)) {
        if (lPer === 1) return Math.max(0, 1200 - lRem);
        if (lPer === 2) return 1200 + Math.max(0, 1200 - lRem);
        return 2400 + (lPer - 3) * 300 + Math.max(0, 300 - lRem);
      }
    }
    return 0;
  }

  /* =====================================================================
     DATA LOADERS
     ===================================================================== */
  function loadMaacTeams() {
    return fetchJson(STANDINGS_URL)
      .then(function (data) {
        var entries =
          (data && data.children && data.children[0] && data.children[0].standings && data.children[0].standings.entries) ||
          (data && data.standings && data.standings.entries) ||
          [];
        if (!entries.length) return FALLBACK_MAAC.slice();
        return entries.map(function (e) {
          var t = e.team || {};
          var logo = (t.logos && t.logos[0] && t.logos[0].href) || "https://a.espncdn.com/i/teamlogos/ncaa/500/" + t.id + ".png";
          return {
            id: String(t.id),
            name: t.shortDisplayName || t.displayName || "Team",
            abbr: t.abbreviation || "",
            logo: logo
          };
        });
      })
      .catch(function () {
        return FALLBACK_MAAC.slice();
      });
  }

  function fetchEventOdds(eventId, cache, saveWhenDone) {
    if (cache[eventId] !== undefined) return Promise.resolve(cache[eventId]);
    return fetchJson(CORE_ODDS_BASE + encodeURIComponent(eventId) + "/competitions/" + encodeURIComponent(eventId) + "/odds")
      .then(function (res) {
        var item = res && res.items && res.items[0] ? normalizePick(res.items[0]) : null;
        if (saveWhenDone) cache[eventId] = item;
        return item;
      })
      .catch(function () {
        if (saveWhenDone) cache[eventId] = null;
        return null;
      });
  }

  function buildTrackerAndSlate() {
    var cache = loadOddsCache();
    return loadMaacTeams().then(function (teams) {
      state.teams = teams;
      return Promise.all(
        teams.map(function (tm) {
          return fetchJson(SCHED_BASE + encodeURIComponent(tm.id) + "/schedule")
            .then(function (sc) { return { id: tm.id, events: (sc && sc.events) || [] }; })
            .catch(function () { return { id: tm.id, events: [] }; });
        })
      );
    }).then(function (schedArr) {
      var postEventIds = {};
      var upcomingMap = {};
      var now = Date.now();
      var horizon = now + 7 * 24 * 3600 * 1000;

      schedArr.forEach(function (entry) {
        state.schedules[entry.id] = entry.events;
        entry.events.forEach(function (ev) {
          var st = compState(ev);
          if (st === "post") {
            postEventIds[ev.id] = true;
          } else {
            var ts = Date.parse(ev.date || "");
            if (st === "in" || (isFinite(ts) && ts >= now - 6 * 3600000 && ts <= horizon)) {
              upcomingMap[ev.id] = ev;
            }
          }
        });
      });

      var missingPostIds = Object.keys(postEventIds).filter(function (id) {
        return cache[id] === undefined;
      });

      function fetchBatches(ids, liveMap, storeInCache) {
        var idx = 0;
        function nextBatch() {
          if (idx >= ids.length) return Promise.resolve();
          var slice = ids.slice(idx, idx + 18);
          idx += 18;
          return Promise.all(
            slice.map(function (id) {
              return fetchEventOdds(id, liveMap, storeInCache).then(function (o) {
                state.oddsByEvent[id] = o;
              });
            })
          ).then(nextBatch);
        }
        return nextBatch();
      }

      // Copy already cached post odds into state.oddsByEvent
      Object.keys(postEventIds).forEach(function (id) {
        if (cache[id] !== undefined) state.oddsByEvent[id] = cache[id];
      });

      var upcomingIds = Object.keys(upcomingMap);
      var liveOddsMap = {};

      return Promise.all([
        fetchBatches(missingPostIds, cache, true).then(function () {
          if (missingPostIds.length) saveOddsCache(cache);
        }),
        fetchBatches(upcomingIds, liveOddsMap, false)
      ]).then(function () {
        computeTrackerMetrics();
        computeUpcomingSlate(upcomingMap);
        return refreshSienaSpotlight();
      });
    });
  }

  function computeTrackerMetrics() {
    var rows = state.teams.map(function (tm) {
      var events = state.schedules[tm.id] || [];
      var suW = 0, suL = 0;
      var atsW = 0, atsL = 0, atsP = 0;
      var chalkW = 0, chalkL = 0, chalkP = 0;
      var dogW = 0, dogL = 0, dogP = 0;
      var homeW = 0, homeL = 0, homeP = 0;
      var awayW = 0, awayL = 0, awayP = 0;
      var overW = 0, underW = 0, ouP = 0;
      var coverMargins = [];
      var ouMargins = [];
      var gameLogs = [];

      events.forEach(function (ev) {
        var st = compState(ev);
        if (st !== "post") return;
        var comp = ev.competitions[0];
        var comps = comp.competitors || [];
        var mine = comps.find(function (c) { return String(c.id || (c.team && c.team.id)) === tm.id; });
        var opp = comps.find(function (c) { return c !== mine; });
        if (!mine || !opp) return;

        var myScore = parseScore(mine);
        var oppScore = parseScore(opp);
        if (myScore == null || oppScore == null) return;

        if (myScore > oppScore) suW++;
        else if (myScore < oppScore) suL++;

        var odds = state.oddsByEvent[ev.id];
        var isHome = mine.homeAway === "home";
        var oppName = (opp.team && (opp.team.shortDisplayName || opp.team.displayName)) || "Opp";

        var logItem = {
          id: ev.id,
          date: ev.date,
          oppName: oppName,
          isHome: isHome,
          neutral: Boolean(comp.neutralSite),
          myScore: myScore,
          oppScore: oppScore,
          teamSpread: null,
          atsRes: null,
          coverMargin: null,
          ouLine: null,
          ouRes: null,
          ouDiff: null
        };

        if (odds && odds.homeSpread != null) {
          var teamSpread = isHome ? odds.homeSpread : -odds.homeSpread;
          var coverMargin = myScore + teamSpread - oppScore;
          var atsRes = coverMargin > 0 ? "W" : coverMargin < 0 ? "L" : "P";

          logItem.teamSpread = teamSpread;
          logItem.atsRes = atsRes;
          logItem.coverMargin = coverMargin;
          coverMargins.push(coverMargin);

          if (atsRes === "W") atsW++;
          else if (atsRes === "L") atsL++;
          else atsP++;

          if (teamSpread < 0) {
            if (atsRes === "W") chalkW++;
            else if (atsRes === "L") chalkL++;
            else chalkP++;
          } else if (teamSpread > 0) {
            if (atsRes === "W") dogW++;
            else if (atsRes === "L") dogL++;
            else dogP++;
          }

          if (isHome) {
            if (atsRes === "W") homeW++;
            else if (atsRes === "L") homeL++;
            else homeP++;
          } else {
            if (atsRes === "W") awayW++;
            else if (atsRes === "L") awayL++;
            else awayP++;
          }
        }

        if (odds && odds.overUnder != null) {
          var total = myScore + oppScore;
          var ouDiff = total - odds.overUnder;
          var ouRes = ouDiff > 0 ? "O" : ouDiff < 0 ? "U" : "P";
          logItem.ouLine = odds.overUnder;
          logItem.ouRes = ouRes;
          logItem.ouDiff = ouDiff;
          ouMargins.push(ouDiff);

          if (ouRes === "O") overW++;
          else if (ouRes === "U") underW++;
          else ouP++;
        }

        gameLogs.push(logItem);
      });

      var atsDec = atsW + atsL;
      var ouDec = overW + underW;
      var avgCover = coverMargins.length
        ? coverMargins.reduce(function (a, b) { return a + b; }, 0) / coverMargins.length
        : null;
      var avgOu = ouMargins.length
        ? ouMargins.reduce(function (a, b) { return a + b; }, 0) / ouMargins.length
        : null;

      return {
        id: tm.id,
        name: tm.name,
        abbr: tm.abbr,
        logo: tm.logo,
        isSiena: tm.id === SIENA_ID,
        suW: suW,
        suL: suL,
        atsW: atsW,
        atsL: atsL,
        atsP: atsP,
        atsPct: atsDec > 0 ? (atsW / atsDec) * 100 : -1,
        chalkW: chalkW,
        chalkL: chalkL,
        chalkP: chalkP,
        chalkPct: chalkW + chalkL > 0 ? (chalkW / (chalkW + chalkL)) * 100 : -1,
        dogW: dogW,
        dogL: dogL,
        dogP: dogP,
        dogPct: dogW + dogL > 0 ? (dogW / (dogW + dogL)) * 100 : -1,
        homeW: homeW,
        homeL: homeL,
        awayW: awayW,
        awayL: awayL,
        overW: overW,
        underW: underW,
        ouP: ouP,
        overPct: ouDec > 0 ? (overW / ouDec) * 100 : -1,
        avgCover: avgCover,
        avgOu: avgOu,
        streak: gameLogs.filter(function (g) { return g.atsRes; }).slice(-5),
        logs: gameLogs.slice().reverse()
      };
    });

    state.trackerRows = rows;
  }

  function computeUpcomingSlate(upcomingMap) {
    var list = Object.keys(upcomingMap).map(function (id) {
      var ev = upcomingMap[id];
      var comp = ev.competitions[0];
      var comps = comp.competitors || [];
      var home = comps.find(function (c) { return c.homeAway === "home"; }) || comps[0];
      var away = comps.find(function (c) { return c.homeAway === "away"; }) || comps[1];
      var hId = String((home && (home.id || (home.team && home.team.id))) || "");
      var aId = String((away && (away.id || (away.team && away.team.id))) || "");
      var hasSiena = hId === SIENA_ID || aId === SIENA_ID;
      return {
        id: id,
        date: ev.date,
        ts: Date.parse(ev.date || "") || 0,
        state: compState(ev),
        statusText: (comp.status && comp.status.type && comp.status.type.shortDetail) || fmtTipTime(ev.date),
        hasSiena: hasSiena,
        home: {
          id: hId,
          name: (home && home.team && (home.team.shortDisplayName || home.team.displayName)) || "Home",
          score: parseScore(home),
          logo: (home && home.team && home.team.logos && home.team.logos[0] && home.team.logos[0].href) || ""
        },
        away: {
          id: aId,
          name: (away && away.team && (away.team.shortDisplayName || away.team.displayName)) || "Away",
          score: parseScore(away),
          logo: (away && away.team && away.team.logos && away.team.logos[0] && away.team.logos[0].href) || ""
        },
        odds: state.oddsByEvent[id] || null
      };
    });

    list.sort(function (a, b) {
      if (a.hasSiena !== b.hasSiena) return a.hasSiena ? -1 : 1;
      if (a.state === "in" && b.state !== "in") return -1;
      if (b.state === "in" && a.state !== "in") return 1;
      return a.ts - b.ts;
    });

    state.upcomingGames = list;
  }

  function pickSienaGames() {
    var events = state.schedules[SIENA_ID] || [];
    var live = null, recentPost = null, nextPre = null;
    var now = Date.now();

    events.forEach(function (ev) {
      var st = compState(ev);
      var ts = Date.parse(ev.date || "");
      if (st === "in") live = ev;
      else if (st === "post") recentPost = ev;
      else if (st === "pre" && !nextPre && (!isFinite(ts) || ts >= now - 3 * 3600000)) nextPre = ev;
    });

    if (live) return { primary: live, alt: recentPost };
    if (state.sienaSpotlightMode === "last" && recentPost) return { primary: recentPost, alt: nextPre };
    if (state.sienaSpotlightMode === "upcoming" && nextPre) return { primary: nextPre, alt: recentPost };

    // Auto mode: keep recent final up for 18h post-tip (or 6h if next game tips within 36h),
    // otherwise switch automatically to the next upcoming game.
    if (recentPost) {
      var postTs = Date.parse(recentPost.date || "");
      var nextTs = nextPre ? Date.parse(nextPre.date || "") : NaN;
      var ageMs = isFinite(postTs) ? now - postTs : Infinity;
      var nextSoon = isFinite(nextTs) && nextTs - now <= 36 * 3600000;
      if (ageMs <= 6 * 3600000 || (!nextSoon && ageMs <= 18 * 3600000)) {
        return { primary: recentPost, alt: nextPre };
      }
    }
    return { primary: nextPre || recentPost, alt: nextPre ? recentPost : null };
  }

  function currentSpotlightState() {
    var sum = state.sienaSummary;
    var sumComp = sum && sum.header && sum.header.competitions && sum.header.competitions[0];
    if (sumComp && sumComp.status && sumComp.status.type && sumComp.status.type.state) {
      return sumComp.status.type.state;
    }
    return state.sienaGame ? compState(state.sienaGame) : "pre";
  }

  function hasLiveOrImminentSienaGame() {
    var events = state.schedules[SIENA_ID] || [];
    var now = Date.now();
    return events.some(function (ev) {
      var st = compState(ev);
      if (st === "in") return true;
      if (st === "pre") {
        var ts = Date.parse(ev.date || "");
        if (isFinite(ts) && now >= ts - 15 * 60000 && now <= ts + 4 * 3600000) return true;
      }
      return false;
    });
  }

  function refreshSienaScheduleAndSpotlight() {
    return fetchJson(SCHED_BASE + encodeURIComponent(SIENA_ID) + "/schedule")
      .then(function (sc) {
        if (sc && Array.isArray(sc.events)) {
          state.schedules[SIENA_ID] = sc.events;
        }
        return refreshSienaSpotlight();
      })
      .catch(function () {
        return refreshSienaSpotlight();
      });
  }

  function refreshSienaSpotlight() {
    var picked = pickSienaGames();
    state.sienaGame = picked.primary;
    state.sienaAltGame = picked.alt;
    if (!state.sienaGame) return Promise.resolve();

    return fetchJson(SUMMARY_BASE + encodeURIComponent(state.sienaGame.id))
      .then(function (sum) {
        state.sienaSummary = sum;
        var sumComp = sum && sum.header && sum.header.competitions && sum.header.competitions[0];
        if (sumComp && state.sienaGame && state.sienaGame.competitions && state.sienaGame.competitions[0]) {
          state.sienaGame.competitions[0].status = sumComp.status || state.sienaGame.competitions[0].status;
        }
        if (sum && sum.pickcenter && sum.pickcenter[0]) {
          state.oddsByEvent[state.sienaGame.id] = normalizePick(sum.pickcenter[0]);
        }
      })
      .catch(function () {});
  }

  function loadGamblingNews() {
    try {
      var cachedRaw = localStorage.getItem(NEWS_CACHE_KEY);
      if (cachedRaw) {
        var cached = JSON.parse(cachedRaw);
        if (cached && cached.ts && Date.now() - cached.ts < NEWS_TTL_MS && Array.isArray(cached.items) && cached.items.length) {
          state.newsItems = cached.items;
          state.newsLoaded = true;
          renderNews();
        }
      }
    } catch (_) {}

    var qSiena = encodeURIComponent('"Siena" (odds OR spread OR picks OR "over under" OR prediction OR ATS) basketball');
    var qMaac = encodeURIComponent('("MAAC" OR "Metro Atlantic" OR "Quinnipiac" OR "Marist" OR "Iona" OR "Manhattan" OR "Fairfield" OR "Merrimack" OR "Saint Peter\'s" OR "Rider" OR "Niagara" OR "Canisius" OR "Sacred Heart" OR "Mount St. Mary\'s") (odds OR spread OR picks OR prediction) basketball');

    var rssSiena = "https://news.google.com/rss/search?q=" + qSiena + "+when:21d&hl=en-US&gl=US&ceid=US:en";
    var rssMaac = "https://news.google.com/rss/search?q=" + qMaac + "+when:14d&hl=en-US&gl=US&ceid=US:en";

    function cleanItems(rawList, bucket) {
      return (rawList || [])
        .map(function (it) {
          var rawTitle = String(it.title || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'");
          var dashIdx = rawTitle.lastIndexOf(" - ");
          var source = dashIdx > 0 ? rawTitle.slice(dashIdx + 3).trim() : (it.author || "Betting Intel");
          var title = dashIdx > 0 ? rawTitle.slice(0, dashIdx).trim() : rawTitle;
          return {
            title: title,
            source: source,
            url: it.link || "",
            publishedAt: it.pubDate || "",
            bucket: bucket
          };
        })
        .filter(function (it) {
          if (!it.url || !it.title) return false;
          if (/women|wbb|lady\s+saints|softball|baseball|lacrosse|soccer|hockey|high\s+school|justin-siena|robinhood/i.test(it.title + " " + it.source)) {
            return false;
          }
          return true;
        });
    }

    var pCustomFeed = CHALK_DOG_FEED_URL
      ? fetchJson(CHALK_DOG_FEED_URL + (CHALK_DOG_FEED_URL.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now())
          .then(function (d) { return Array.isArray(d && d.items) ? d.items : []; })
          .catch(function () { return []; })
      : Promise.resolve([]);

    var pSienaRss = fetchJson(RSS2JSON_BASE + encodeURIComponent(rssSiena))
      .then(function (d) { return cleanItems(d && d.items, "siena"); })
      .catch(function () { return []; });

    var pMaacRss = fetchJson(RSS2JSON_BASE + encodeURIComponent(rssMaac))
      .then(function (d) { return cleanItems(d && d.items, "maac"); })
      .catch(function () { return []; });

    return Promise.all([pCustomFeed, pSienaRss, pMaacRss]).then(function (res) {
      var seen = {};
      var merged = [].concat(res[0], res[1], res[2]).filter(function (it) {
        var key = it.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 48);
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
      });
      merged.sort(function (a, b) {
        var ta = Date.parse(a.publishedAt || "") || 0;
        var tb = Date.parse(b.publishedAt || "") || 0;
        return tb - ta;
      });
      if (merged.length) {
        state.newsItems = merged.slice(0, 24);
        try {
          localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: state.newsItems }));
        } catch (_) {}
      }
      state.newsLoaded = true;
      renderNews();
    });
  }

  /* =====================================================================
     RENDERERS
     ===================================================================== */
  function renderShell() {
    state.root.innerHTML =
      '<header class="cd-hero">' +
      '  <div>' +
      '    <div class="cd-kicker">SIENAHOOP &middot; METRO ATLANTIC BETTING INTEL</div>' +
      '    <h1 class="cd-title">THE <span>CHALK</span> &amp; THE <span>DOG</span></h1>' +
      '    <p class="cd-subtitle">Siena Front &amp; Center &middot; Live Pace vs. Line Strip &middot; 13-Team MAAC Season ATS &amp; O/U Tracker &middot; Odds &amp; Picks Intel</p>' +
      '  </div>' +
      '  <div class="cd-hero-actions">' +
      '    <a class="cd-nav-btn is-primary" href="/page/live-game-center">Live Game Center</a>' +
      '    <a class="cd-nav-btn" href="/page/metro-center">Metro Center</a>' +
      '    <a class="cd-nav-btn" href="/page/shakedown-street">Shakedown Street</a>' +
      '    <a class="cd-nav-btn" href="/board/2/sienahoop-men-basketball">MBB Board</a>' +
      '    <button type="button" class="cd-nav-btn" id="cd-refresh-all">&#8635; Refresh</button>' +
      '  </div>' +
      '</header>' +
      '<div class="cd-body">' +
      '  <section id="cd-pace-wrap"><div class="cd-loading">Loading Siena Live Pace vs. Line Strip...</div></section>' +
      '  <section class="cd-section" id="cd-siena-card"><div class="cd-loading">Calculating Siena Season ATS &amp; O/U splits...</div></section>' +
      '  <section class="cd-section" id="cd-slate-card"><div class="cd-loading">Loading Metro Conference (MAAC) Spreads &amp; Totals Board...</div></section>' +
      '  <section class="cd-section" id="cd-tracker-card"><div class="cd-loading">Building 13-Team MAAC Season ATS &amp; O/U Tracker...</div></section>' +
      '  <div class="cd-two-col">' +
      '    <section class="cd-section" id="cd-news-card"><div class="cd-loading">Fetching Siena &amp; MAAC betting headlines...</div></section>' +
      '    <section class="cd-section" id="cd-links-card"></section>' +
      '  </div>' +
      '</div>' +
      '<footer class="cd-footer">' +
      '  <span><strong>SienaHoop.proboards.com</strong> &middot; Created by Timothy Rogers &middot; Odds powered by ESPN / DraftKings feed</span>' +
      '  <span class="cd-rg" style="flex-basis:100%;line-height:1.5;">' +
      '    <strong>Disclaimer:</strong> The Chalk &amp; The Dog is provided strictly for informational and entertainment purposes only. ' +
      '    Odds, spreads, totals, and ATS history are sourced from third-party feeds (ESPN / DraftKings) and are only as accurate and timely as those providers &mdash; ' +
      '    SienaHoop makes no warranty of accuracy and provides no betting advice. SienaHoop cannot be used for placing, brokering, or facilitating wagers or gambling transactions; ' +
      '    violating accounts will be suspended. Intended for 21+ where legal. Gambling problem? Call 1-800-GAMBLER or 877-8-HOPENY (NY).' +
      '  </span>' +
      '</footer>';

    document.getElementById("cd-refresh-all").addEventListener("click", function () {
      refreshAll();
    });

    renderLinks();
  }

  function renderPaceStrip() {
    var wrap = document.getElementById("cd-pace-wrap");
    if (!wrap) return;

    if (!state.sienaGame) {
      wrap.innerHTML = '<div class="cd-pace-strip"><div class="cd-loading">No Siena game found on the current schedule.</div></div>';
      return;
    }

    var sum = state.sienaSummary;
    var comp = (sum && sum.header && sum.header.competitions && sum.header.competitions[0]) || (state.sienaGame.competitions && state.sienaGame.competitions[0]);
    var comps = (comp && comp.competitors) || [];
    var siena = comps.find(function (c) { return String(c.id || (c.team && c.team.id)) === SIENA_ID; });
    var opp = comps.find(function (c) { return c !== siena; });
    if (!siena || !opp) return;

    var st = (comp && comp.status && comp.status.type && comp.status.type.state) || "pre";
    var statusDesc = (comp && comp.status && comp.status.type && comp.status.type.shortDetail) || fmtTipTime(state.sienaGame.date);
    var isHome = siena.homeAway === "home";
    var oppName = (opp.team && (opp.team.shortDisplayName || opp.team.displayName)) || "Opponent";
    var sScore = parseScore(siena);
    var oScore = parseScore(opp);

    var pick = (sum && sum.pickcenter && sum.pickcenter[0]) ? normalizePick(sum.pickcenter[0]) : state.oddsByEvent[state.sienaGame.id];
    var sSpread = pick && pick.homeSpread != null ? (isHome ? pick.homeSpread : -pick.homeSpread) : null;
    var sOpenSpread = pick && pick.homeOpenSpread != null ? (isHome ? pick.homeOpenSpread : -pick.homeOpenSpread) : null;
    var ouClose = pick && pick.overUnder != null ? pick.overUnder : null;
    var ouOpen = pick && pick.openOverUnder != null ? pick.openOverUnder : null;
    var sMl = pick ? (isHome ? pick.homeMlClose : pick.awayMlClose) : "";
    var oMl = pick ? (isHome ? pick.awayMlClose : pick.homeMlClose) : "";

    var rolePill = sSpread != null
      ? (sSpread < 0 ? '<span class="cd-pill is-chalk">SIENA IS THE CHALK (' + fmtSpread(sSpread) + ')</span>'
        : sSpread > 0 ? '<span class="cd-pill is-dog">SIENA IS THE DOG (' + fmtSpread(sSpread) + ')</span>'
        : '<span class="cd-pill is-chalk">PICK\'EM (PK)</span>')
      : '<span class="cd-pill">LINE PENDING</span>';

    var statePill = st === "in"
      ? '<span class="cd-pill is-live">LIVE GAME CENTER &middot; PACE VS. LINE</span>'
      : st === "post"
      ? '<span class="cd-pill">FINAL &middot; SCORE VS. LINE</span>'
      : '<span class="cd-pill">PREGAME &middot; IMPLIED SCORE VS. LINE</span>';

    var switchBtn = state.sienaAltGame
      ? '<button type="button" class="cd-filter-btn" id="cd-toggle-spotlight">' +
        (st === "post" ? "Switch to Next Game" : "View Last Game Result") +
        '</button>'
      : "";

    var c1Label = "DRAFTKINGS LINE", c1Val = "Pending", c1Sub = "No line posted yet", c1Cls = "";
    var c2Label = "TOTAL (O/U)", c2Val = "Pending", c2Sub = "No total posted", c2Cls = "";
    var c3Label = "IMPLIED SCORE", c3Val = "—", c3Sub = "From spread & total", c3Cls = "is-gold";
    var c4Label = "PACE / COVER STATUS", c4Val = "—", c4Sub = "", c4Cls = "";
    var barHtml = "";

    if (sSpread != null) {
      c1Val = "Siena " + fmtSpread(sSpread);
      c1Sub = (sOpenSpread != null && sOpenSpread !== sSpread ? "Opened " + fmtSpread(sOpenSpread) + " · " : "") +
        (sMl ? "ML " + sMl + " / " + oppName + " " + oMl : "Moneyline TBD");
    }

    if (ouClose != null) {
      c2Val = ouClose.toFixed(1);
      var steam = ouOpen != null && ouOpen !== ouClose ? ouClose - ouOpen : 0;
      c2Sub = ouOpen != null && ouOpen !== ouClose
        ? "Opened " + ouOpen.toFixed(1) + " (" + (steam > 0 ? "+" : "") + steam.toFixed(1) + " steam)"
        : "DraftKings Closing Total";
    }

    if (sSpread != null && ouClose != null) {
      var impS = (ouClose - sSpread) / 2;
      var impO = (ouClose + sSpread) / 2;
      c3Val = "SIE " + impS.toFixed(1) + " – " + impO.toFixed(1);
      c3Sub = "Market expected score vs " + oppName;
    }

    if (st === "in" && sScore != null && oScore != null) {
      var elSec = elapsedSecFromComp(comp, sum);
      var curPer = Number(comp && comp.status && comp.status.period) || 1;
      var targetSec = curPer <= 2 ? 2400 : 2400 + (curPer - 2) * 300;
      c3Label = "CURRENT SCORE";
      c3Val = "SIE " + sScore + " – " + oppName + " " + oScore;
      c3Sub = statusDesc;

      var curTot = sScore + oScore;
      if (elSec >= 120 && targetSec > 0) {
        var sProj = Math.round((sScore / elSec) * targetSec);
        var oProj = Math.round((oScore / elSec) * targetSec);
        var totProj = sProj + oProj;
        c4Label = curPer > 2 ? "LIVE OT PACE VS. LINE" : "LIVE PACE VS. LINE";
        c4Val = "Proj " + sProj + "–" + oProj + " (" + totProj + ")";

        var paceNotes = [];
        if (sSpread != null) {
          var projCover = (sProj - oProj) + sSpread;
          paceNotes.push((projCover >= 0 ? "Pace COVERING +" : "Pace TRAILING ") + projCover.toFixed(1) + " vs " + fmtSpread(sSpread));
          c4Cls = projCover >= 0 ? "is-green" : "is-red";
        }
        if (ouClose != null) {
          var ouDelta = totProj - ouClose;
          paceNotes.push((ouDelta >= 0 ? "OVER +" : "UNDER ") + ouDelta.toFixed(1) + " vs " + ouClose.toFixed(1));
          var pctFill = Math.min(100, Math.max(4, (curTot / ouClose) * 100));
          barHtml =
            '<div class="cd-pace-bar-wrap">' +
            '  <div class="cd-pace-bar-head"><span>Live Total: ' + curTot + ' pts</span><span>Pace: ' + totProj + ' vs O/U ' + ouClose.toFixed(1) + '</span></div>' +
            '  <div class="cd-pace-bar-track"><div class="cd-pace-bar-fill" style="width:' + pctFill.toFixed(1) + '%"></div></div>' +
            '</div>';
        }
        c4Sub = paceNotes.join(" · ");
      } else {
        c4Label = "LIVE MARGIN VS. SPREAD";
        if (sSpread != null) {
          var liveCover = (sScore - oScore) + sSpread;
          c4Val = (liveCover >= 0 ? "COVERING +" : "FADING ") + liveCover.toFixed(1);
          c4Cls = liveCover >= 0 ? "is-green" : "is-red";
          c4Sub = "Live Total: " + curTot + (ouClose != null ? " vs O/U " + ouClose.toFixed(1) : "");
        } else {
          c4Val = "Total: " + curTot;
          c4Sub = ouClose != null ? "Live Total vs O/U " + ouClose.toFixed(1) : "Opening 2:00 of play";
        }
        if (ouClose != null) {
          var earlyFill = Math.min(100, Math.max(4, (curTot / ouClose) * 100));
          barHtml =
            '<div class="cd-pace-bar-wrap">' +
            '  <div class="cd-pace-bar-head"><span>Live Total: ' + curTot + ' pts</span><span>O/U Line: ' + ouClose.toFixed(1) + '</span></div>' +
            '  <div class="cd-pace-bar-track"><div class="cd-pace-bar-fill" style="width:' + earlyFill.toFixed(1) + '%"></div></div>' +
            '</div>';
        }
      }
    } else if (st === "post" && sScore != null && oScore != null) {
      c3Label = "FINAL SCORE";
      c3Val = "SIE " + sScore + " – " + oppName + " " + oScore;
      c3Sub = statusDesc;

      var totalFin = sScore + oScore;
      c4Label = "FINAL LINE RESULT";
      if (sSpread != null) {
        var finCov = (sScore - oScore) + sSpread;
        var resWord = finCov > 0 ? "COVERED" : finCov < 0 ? "MISSED" : "PUSH";
        c4Val = resWord + " (" + (finCov >= 0 ? "+" : "") + finCov.toFixed(1) + ")";
        c4Cls = finCov > 0 ? "is-green" : finCov < 0 ? "is-red" : "is-gold";
      } else {
        c4Val = "Final Total: " + totalFin;
      }
      if (ouClose != null) {
        var ouFinDiff = totalFin - ouClose;
        c4Sub = "Total " + totalFin + " → " + (ouFinDiff > 0 ? "OVER" : ouFinDiff < 0 ? "UNDER" : "PUSH") +
          " (" + (ouFinDiff >= 0 ? "+" : "") + ouFinDiff.toFixed(1) + " vs " + ouClose.toFixed(1) + ")";
      }
    } else {
      c4Label = "CHALK / DOG FORM";
      var sieRow = state.trackerRows.find(function (r) { return r.isSiena; });
      if (sieRow) {
        c4Val = sieRow.atsW + "-" + sieRow.atsL + (sieRow.atsP ? "-" + sieRow.atsP : "") + " ATS";
        c4Cls = sieRow.atsW >= sieRow.atsL ? "is-green" : "is-red";
        c4Sub = "Chalk: " + sieRow.chalkW + "-" + sieRow.chalkL + " · Dog: " + sieRow.dogW + "-" + sieRow.dogL + " · O/U: " + sieRow.overW + "-" + sieRow.underW;
      }
    }

    var dkHref = (pick && pick.dkUrl) || "https://sportsbook.draftkings.com/leagues/basketball/ncaab";

    wrap.innerHTML =
      '<div class="cd-pace-strip">' +
      '  <div class="cd-pace-top">' +
      '    <div>' +
      '      <div class="cd-pace-badge-row">' + statePill + rolePill + '</div>' +
      '      <div class="cd-pace-matchup" style="margin-top:6px;">Siena ' + (isHome ? "vs " : "@ ") + esc(oppName) + ' <span class="cd-pace-meta">&middot; ' + esc(statusDesc) + '</span></div>' +
      '    </div>' +
      '    <div class="cd-btn-group">' +
      switchBtn +
      '      <a class="cd-nav-btn" href="' + esc(dkHref) + '" target="_blank" rel="noopener noreferrer">DraftKings Game Odds &nearr;</a>' +
      '    </div>' +
      '  </div>' +
      '  <div class="cd-pace-grid">' +
      '    <div class="cd-metric-card"><div class="cd-metric-label">' + esc(c1Label) + '</div><div class="cd-metric-val is-gold">' + esc(c1Val) + '</div><div class="cd-metric-sub">' + esc(c1Sub) + '</div></div>' +
      '    <div class="cd-metric-card"><div class="cd-metric-label">' + esc(c2Label) + '</div><div class="cd-metric-val">' + esc(c2Val) + '</div><div class="cd-metric-sub">' + esc(c2Sub) + '</div></div>' +
      '    <div class="cd-metric-card"><div class="cd-metric-label">' + esc(c3Label) + '</div><div class="cd-metric-val ' + c3Cls + '">' + esc(c3Val) + '</div><div class="cd-metric-sub">' + esc(c3Sub) + '</div></div>' +
      '    <div class="cd-metric-card"><div class="cd-metric-label">' + esc(c4Label) + '</div><div class="cd-metric-val ' + c4Cls + '">' + esc(c4Val) + '</div><div class="cd-metric-sub">' + esc(c4Sub) + '</div></div>' +
      '  </div>' +
      barHtml +
      '</div>';

    var togBtn = document.getElementById("cd-toggle-spotlight");
    if (togBtn) {
      togBtn.addEventListener("click", function () {
        state.sienaSpotlightMode = st === "post" ? "upcoming" : "last";
        refreshSienaSpotlight().then(renderPaceStrip);
      });
    }
  }

  function renderSienaSection() {
    var card = document.getElementById("cd-siena-card");
    if (!card) return;

    var sie = state.trackerRows.find(function (r) { return r.isSiena; });
    if (!sie) {
      card.innerHTML = '<div class="cd-loading">Siena betting profile unavailable.</div>';
      return;
    }

    var atsPctTxt = sie.atsPct >= 0 ? sie.atsPct.toFixed(1) + "%" : "—";
    var overPctTxt = sie.overPct >= 0 ? sie.overPct.toFixed(1) + "% Over" : "—";
    var avgCovTxt = sie.avgCover != null ? (sie.avgCover > 0 ? "+" : "") + sie.avgCover.toFixed(1) + " pts" : "—";

    var logRows = sie.logs.map(function (g) {
      var resPill = g.atsRes
        ? '<span class="cd-pill ' + (g.atsRes === "W" ? "is-win" : g.atsRes === "L" ? "is-loss" : "is-push") + '">' +
          g.atsRes + ' (' + (g.coverMargin >= 0 ? "+" : "") + g.coverMargin.toFixed(1) + ')</span>'
        : "—";
      var ouPill = g.ouRes
        ? '<span class="cd-pill ' + (g.ouRes === "O" ? "is-chalk" : g.ouRes === "U" ? "is-dog" : "is-push") + '">' +
          g.ouRes + ' (' + (g.myScore + g.oppScore) + ' vs ' + g.ouLine.toFixed(1) + ')</span>'
        : "—";
      var roleTag = g.teamSpread == null
        ? "—"
        : g.teamSpread < 0
        ? '<span class="cd-pill is-chalk">CHALK ' + fmtSpread(g.teamSpread) + '</span>'
        : '<span class="cd-pill is-dog">DOG ' + fmtSpread(g.teamSpread) + '</span>';

      return (
        '<tr>' +
        '<td>' + esc(fmtDateShort(g.date)) + '</td>' +
        '<td><strong>' + (g.isHome ? "vs " : "@ ") + esc(g.oppName) + '</strong></td>' +
        '<td>' + g.myScore + '–' + g.oppScore + '</td>' +
        '<td>' + roleTag + '</td>' +
        '<td>' + resPill + '</td>' +
        '<td>' + ouPill + '</td>' +
        '</tr>'
      );
    }).join("");

    card.innerHTML =
      '<div class="cd-sec-head">' +
      '  <div><h2 class="cd-sec-title">SIENA SAINTS BETTING PROFILE &amp; GAME LOG</h2><div class="cd-sec-sub">' + SEASON + ' Full Season (' + sie.logs.length + ' games) &middot; Closing DraftKings Lines &middot; Straight-Up: ' + sie.suW + '–' + sie.suL + '</div></div>' +
      '</div>' +
      '<div class="cd-splits-grid">' +
      '  <div class="cd-split-box"><span>OVERALL ATS</span><strong>' + sie.atsW + '–' + sie.atsL + (sie.atsP ? '–' + sie.atsP : '') + '</strong><small>' + atsPctTxt + '</small></div>' +
      '  <div class="cd-split-box"><span>AS THE CHALK (FAV)</span><strong>' + sie.chalkW + '–' + sie.chalkL + (sie.chalkP ? '–' + sie.chalkP : '') + '</strong><small>' + (sie.chalkPct >= 0 ? sie.chalkPct.toFixed(0) + '% Cover' : 'No fav games') + '</small></div>' +
      '  <div class="cd-split-box"><span>AS THE DOG (UND)</span><strong>' + sie.dogW + '–' + sie.dogL + (sie.dogP ? '–' + sie.dogP : '') + '</strong><small>' + (sie.dogPct >= 0 ? sie.dogPct.toFixed(0) + '% Cover' : 'No dog games') + '</small></div>' +
      '  <div class="cd-split-box"><span>TOTALS (O / U)</span><strong>' + sie.overW + '–' + sie.underW + (sie.ouP ? '–' + sie.ouP : '') + '</strong><small>' + overPctTxt + '</small></div>' +
      '  <div class="cd-split-box"><span>HOME / ROAD ATS</span><strong>' + sie.homeW + '–' + sie.homeL + ' / ' + sie.awayW + '–' + sie.awayL + '</strong><small>Avg Cover: ' + avgCovTxt + '</small></div>' +
      '</div>' +
      '<div class="cd-table-wrap"><table class="cd-table">' +
      '  <thead><tr><th>DATE</th><th>MATCHUP</th><th>FINAL</th><th>CHALK / DOG</th><th>ATS RESULT</th><th>O/U RESULT</th></tr></thead>' +
      '  <tbody>' + (logRows || '<tr><td colspan="6" style="text-align:center;">No completed Siena games yet.</td></tr>') + '</tbody>' +
      '</table></div>';
  }

  function renderSlateSection() {
    var card = document.getElementById("cd-slate-card");
    if (!card) return;

    var games = state.upcomingGames.slice(0, 9);
    var bodyHtml = games.length
      ? '<div class="cd-slate-grid">' +
        games.map(function (g) {
          var o = g.odds;
          var lineTxt = o && o.details ? o.details : "Line Pending";
          var ouTxt = o && o.overUnder != null ? "O/U " + o.overUnder.toFixed(1) : "O/U TBD";
          var mlTxt = o && o.awayMlClose && o.homeMlClose ? "ML " + o.awayMlClose + " / " + o.homeMlClose : "";
          var dkHref = (o && o.dkUrl) || "https://sportsbook.draftkings.com/leagues/basketball/ncaab";

          return (
            '<div class="cd-slate-card ' + (g.hasSiena ? "is-siena" : "") + '">' +
            '  <div class="cd-slate-top">' +
            '    <span>' + (g.state === "in" ? '<span class="cd-pill is-live">LIVE</span> ' : "") + esc(g.statusText) + '</span>' +
            '    ' + (g.hasSiena ? '<span class="cd-siena-tag">SIENA</span>' : "") +
            '  </div>' +
            '  <div class="cd-slate-teams">' +
            '    <div class="cd-slate-row"><span>' + esc(g.away.name) + '</span><span>' + (g.away.score != null ? g.away.score : "") + '</span></div>' +
            '    <div class="cd-slate-row"><span>@ ' + esc(g.home.name) + '</span><span>' + (g.home.score != null ? g.home.score : "") + '</span></div>' +
            '  </div>' +
            '  <div class="cd-slate-odds">' +
            '    <span><strong>' + esc(lineTxt) + '</strong> &middot; ' + esc(ouTxt) + (mlTxt ? ' <small>(' + esc(mlTxt) + ')</small>' : "") + '</span>' +
            '    <a class="cd-ext-link" href="' + esc(dkHref) + '" target="_blank" rel="noopener noreferrer">DK &nearr;</a>' +
            '  </div>' +
            '</div>'
          );
        }).join("") +
        '</div>'
      : '<div class="cd-loading">No Metro Conference games scheduled in the next 7 days.</div>';

    card.innerHTML =
      '<div class="cd-sec-head">' +
      '  <div><h2 class="cd-sec-title">METRO CONFERENCE (MAAC) UPCOMING SPREADS &amp; TOTALS</h2><div class="cd-sec-sub">Live &amp; next 7 days across all 13 MAAC teams &middot; Siena pinned first</div></div>' +
      '</div>' +
      bodyHtml;
  }

  function renderTrackerSection() {
    var card = document.getElementById("cd-tracker-card");
    if (!card) return;

    var sorted = state.trackerRows.slice().sort(function (a, b) {
      if (state.sortBy === "overPct") return b.overPct - a.overPct;
      if (state.sortBy === "chalkPct") return b.chalkPct - a.chalkPct;
      if (state.sortBy === "dogPct") return b.dogPct - a.dogPct;
      if (state.sortBy === "avgCover") return (b.avgCover != null ? b.avgCover : -999) - (a.avgCover != null ? a.avgCover : -999);
      if (state.sortBy === "su") return (b.suW / Math.max(1, b.suW + b.suL)) - (a.suW / Math.max(1, a.suW + a.suL));
      if (b.atsPct !== a.atsPct) return b.atsPct - a.atsPct;
      return b.atsW - a.atsW;
    });

    function sortBtn(key, label) {
      return '<button type="button" class="cd-filter-btn ' + (state.sortBy === key ? "is-active" : "") + '" data-cd-sort="' + key + '">' + label + '</button>';
    }

    var rowsHtml = sorted.map(function (r) {
      var streakHtml = r.streak.map(function (g) {
        return '<span class="cd-dot ' + g.atsRes + '" title="' + esc(fmtDateShort(g.date) + " " + g.oppName + " " + g.atsRes) + '">' + g.atsRes + '</span>';
      }).join("");
      var avgCov = r.avgCover != null ? (r.avgCover > 0 ? "+" : "") + r.avgCover.toFixed(1) : "—";
      return (
        '<tr class="is-clickable ' + (r.isSiena ? "is-siena" : "") + '" data-cd-team="' + esc(r.id) + '">' +
        '  <td><span class="cd-team-cell"><img class="cd-team-logo" src="' + esc(r.logo) + '" alt="" /><span>' + esc(r.name) + '</span>' + (r.isSiena ? '<span class="cd-siena-tag">SIENA</span>' : "") + '</span></td>' +
        '  <td>' + r.suW + '–' + r.suL + '</td>' +
        '  <td><strong>' + r.atsW + '–' + r.atsL + (r.atsP ? '–' + r.atsP : '') + '</strong></td>' +
        '  <td>' + (r.atsPct >= 0 ? r.atsPct.toFixed(1) + "%" : "—") + '</td>' +
        '  <td>' + r.chalkW + '–' + r.chalkL + '</td>' +
        '  <td>' + r.dogW + '–' + r.dogL + '</td>' +
        '  <td>' + r.homeW + '–' + r.homeL + ' / ' + r.awayW + '–' + r.awayL + '</td>' +
        '  <td><strong>' + r.overW + '–' + r.underW + '</strong> <small>(' + (r.overPct >= 0 ? r.overPct.toFixed(0) + "% O" : "—") + ')</small></td>' +
        '  <td style="color:' + (r.avgCover > 0 ? "#59ee9f" : r.avgCover < 0 ? "#ff9494" : "#edf4ef") + ';font-weight:800;">' + avgCov + '</td>' +
        '  <td><span class="cd-streak">' + (streakHtml || "—") + '</span></td>' +
        '</tr>'
      );
    }).join("");

    var selTeam = state.trackerRows.find(function (r) { return r.id === state.selectedTeamId; });
    var drillHtml = "";
    if (selTeam) {
      var dRows = selTeam.logs.map(function (g) {
        return (
          '<tr>' +
          '<td>' + esc(fmtDateShort(g.date)) + '</td>' +
          '<td>' + (g.isHome ? "vs " : "@ ") + esc(g.oppName) + '</td>' +
          '<td>' + g.myScore + '–' + g.oppScore + '</td>' +
          '<td>' + fmtSpread(g.teamSpread) + '</td>' +
          '<td>' + (g.atsRes ? '<span class="cd-pill ' + (g.atsRes === "W" ? "is-win" : g.atsRes === "L" ? "is-loss" : "is-push") + '">' + g.atsRes + ' (' + (g.coverMargin >= 0 ? "+" : "") + g.coverMargin.toFixed(1) + ')</span>' : "—") + '</td>' +
          '<td>' + (g.ouRes ? g.ouRes + " (" + (g.myScore + g.oppScore) + " vs " + g.ouLine.toFixed(1) + ")" : "—") + '</td>' +
          '</tr>'
        );
      }).join("");
      drillHtml =
        '<div class="cd-drilldown">' +
        '  <div class="cd-sec-head" style="padding-bottom:6px;border-bottom-color:#264635;">' +
        '    <div class="cd-sec-title" style="font-size:13px;">' + esc(selTeam.name.toUpperCase()) + ' — FULL SEASON GAME-BY-GAME ATS &amp; TOTALS LOG (' + selTeam.logs.length + ' GAMES)</div>' +
        '    <div class="cd-sec-sub">Click any Metro team row above to inspect splits</div>' +
        '  </div>' +
        '  <div class="cd-table-wrap"><table class="cd-table">' +
        '    <thead><tr><th>DATE</th><th>OPPONENT</th><th>SCORE</th><th>LINE</th><th>ATS</th><th>O/U</th></tr></thead>' +
        '    <tbody>' + (dRows || '<tr><td colspan="6">No completed games logged.</td></tr>') + '</tbody>' +
        '  </table></div>' +
        '</div>';
    }

    card.innerHTML =
      '<div class="cd-sec-head">' +
      '  <div><h2 class="cd-sec-title">METRO CONFERENCE SEASON ATS &amp; O/U TRACKER</h2><div class="cd-sec-sub">All 13 MAAC teams &middot; Closing DraftKings spreads &amp; totals &middot; Click any team for game log</div></div>' +
      '  <div class="cd-btn-group">' +
      sortBtn("atsPct", "ATS %") +
      sortBtn("overPct", "Over %") +
      sortBtn("chalkPct", "Chalk (Fav)") +
      sortBtn("dogPct", "Dog (Und)") +
      sortBtn("avgCover", "Avg Cover") +
      sortBtn("su", "SU W-L") +
      '  </div>' +
      '</div>' +
      '<div class="cd-table-wrap"><table class="cd-table">' +
      '  <thead><tr><th>TEAM</th><th>SU</th><th>ATS</th><th>ATS %</th><th>CHALK</th><th>DOG</th><th>HOME / AWAY</th><th>O / U</th><th>AVG +/-</th><th>LAST 5 ATS</th></tr></thead>' +
      '  <tbody>' + rowsHtml + '</tbody>' +
      '</table></div>' +
      drillHtml;

    Array.prototype.forEach.call(card.querySelectorAll("[data-cd-sort]"), function (b) {
      b.addEventListener("click", function () {
        state.sortBy = b.getAttribute("data-cd-sort") || "atsPct";
        renderTrackerSection();
      });
    });

    Array.prototype.forEach.call(card.querySelectorAll("tr[data-cd-team]"), function (tr) {
      tr.addEventListener("click", function () {
        state.selectedTeamId = tr.getAttribute("data-cd-team") || SIENA_ID;
        renderTrackerSection();
      });
    });
  }

  function renderNews() {
    var card = document.getElementById("cd-news-card");
    if (!card) return;

    function fBtn(key, label) {
      return '<button type="button" class="cd-filter-btn ' + (state.newsFilter === key ? "is-active" : "") + '" data-cd-nf="' + key + '">' + label + '</button>';
    }

    var filtered = state.newsItems.filter(function (it) {
      if (state.newsFilter === "siena") return it.bucket === "siena" || /siena/i.test(it.title);
      if (state.newsFilter === "maac") return it.bucket === "maac" || !/siena/i.test(it.title);
      return true;
    });

    var listHtml = !state.newsLoaded
      ? '<div class="cd-loading">Loading betting picks, spreads &amp; line-move headlines...</div>'
      : filtered.length
      ? filtered.slice(0, 14).map(function (it) {
          return (
            '<a class="cd-news-card" href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' +
            '  <div class="cd-news-meta"><span>' + esc(it.source || "Betting Intel") + '</span><span>' + esc(fmtDateShort(it.publishedAt)) + '</span></div>' +
            '  <div class="cd-news-title">' + esc(it.title) + '</div>' +
            '</a>'
          );
        }).join("")
      : '<div class="cd-loading">No recent betting articles matched this filter yet. Use the direct research links to the right.</div>';

    card.innerHTML =
      '<div class="cd-sec-head">' +
      '  <div><h2 class="cd-sec-title">SIENA &amp; MAAC GAMBLING NEWS</h2><div class="cd-sec-sub">Odds previews, picks, betting splits &amp; line coverage</div></div>' +
      '  <div class="cd-btn-group">' + fBtn("all", "All") + fBtn("siena", "Siena") + fBtn("maac", "MAAC") + '</div>' +
      '</div>' +
      '<div class="cd-news-list">' + listHtml + '</div>';

    Array.prototype.forEach.call(card.querySelectorAll("[data-cd-nf]"), function (b) {
      b.addEventListener("click", function () {
        state.newsFilter = b.getAttribute("data-cd-nf") || "all";
        renderNews();
      });
    });
  }

  function renderLinks() {
    var card = document.getElementById("cd-links-card");
    if (!card) return;

    var links = [
      { title: "ESPN Siena Odds & Schedule", desc: "Live Saints spreads, totals & matchups", url: "https://www.espn.com/mens-college-basketball/team/_/id/2561/siena-saints" },
      { title: "DraftKings NCAAB Odds", desc: "Live MAAC & Siena betting markets", url: "https://sportsbook.draftkings.com/leagues/basketball/ncaab" },
      { title: "Action Network — Siena", desc: "Public betting %, sharp money & picks", url: "https://www.actionnetwork.com/ncaab/teams/siena-saints" },
      { title: "Covers — Siena ATS & Totals", desc: "Historical ATS trends & consensus", url: "https://www.covers.com/sport/basketball/ncaab/teams/main/siena-saints" },
      { title: "TeamRankings — Siena Trends", desc: "Situational ATS, Rest & O/U splits", url: "https://www.teamrankings.com/ncaa-basketball/team/siena-saints/betting-trends" },
      { title: "BartTorvik — Siena & MAAC", desc: "T-Rank projections & tempo margins", url: "https://barttorvik.com/team.php?team=Siena" },
      { title: "KenPom Ratings", desc: "Adjusted efficiency & tempo matchups", url: "https://kenpom.com/" },
      { title: "ESPN MAAC Scoreboard", desc: "Full conference slate & live lines", url: "https://www.espn.com/mens-college-basketball/scoreboard/_/group/13" },
      { title: "SienaHoop Main Board", desc: "Discuss picks & live lines with Saints fans", url: "https://sienahoop.proboards.com/board/2/sienahoop-men-basketball" }
    ];

    card.innerHTML =
      '<div class="cd-sec-head">' +
      '  <div><h2 class="cd-sec-title">SIENA &amp; MAAC BETTING LINKS</h2><div class="cd-sec-sub">Direct sportsbook, consensus &amp; analytics research links</div></div>' +
      '</div>' +
      '<div class="cd-links-grid">' +
      links.map(function (l) {
        return (
          '<a class="cd-link-tile" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' +
          '  <strong>' + esc(l.title) + ' &nearr;</strong>' +
          '  <span>' + esc(l.desc) + '</span>' +
          '</a>'
        );
      }).join("") +
      '</div>';
  }

  function refreshAll() {
    return buildTrackerAndSlate().then(function () {
      state.lastUpdatedAt = Date.now();
      renderPaceStrip();
      renderSienaSection();
      renderSlateSection();
      renderTrackerSection();
    });
  }

  function boot() {
    state.root = ensureRoot();
    if (!state.root) return;
    renderShell();
    refreshAll();
    loadGamblingNews();

    window.setInterval(function () {
      var prevSt = currentSpotlightState();
      if (prevSt === "in") {
        refreshSienaSpotlight().then(function () {
          var nextSt = currentSpotlightState();
          if (nextSt === "post") {
            refreshAll();
          } else {
            renderPaceStrip();
          }
        });
      } else if (hasLiveOrImminentSienaGame()) {
        refreshSienaScheduleAndSpotlight().then(function () {
          var nextSt = currentSpotlightState();
          if (nextSt === "in") {
            state.sienaSpotlightMode = "auto";
            renderPaceStrip();
          } else if (prevSt === "pre" && nextSt === "post") {
            refreshAll();
          } else {
            renderPaceStrip();
          }
        });
      }
    }, 25000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
