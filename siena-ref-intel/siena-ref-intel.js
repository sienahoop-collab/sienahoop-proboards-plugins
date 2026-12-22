/* =====================================================================
   SIENAHOOP — THE WHISTLE REPORT (SIENA REFEREE & CREW INTEL)
   Version 1.0.0
   Tracks Siena & MAAC referees, fouls, technicals, foul-outs,
   1H/2H/Crunch-time whistle pace, home bias, O/U & Siena win %.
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
  var DIGEST_CACHE_KEY = "sh_ref_intel_digests_v1_" + SEASON;

  var FALLBACK_MAAC = [
    { id: "2561", name: "Siena", abbr: "SIE" },
    { id: "2514", name: "Quinnipiac", abbr: "QUIN" },
    { id: "2368", name: "Marist", abbr: "MRST" },
    { id: "2771", name: "Merrimack", abbr: "MRMK" },
    { id: "314", name: "Iona", abbr: "IONA" },
    { id: "2363", name: "Manhattan", abbr: "MAN" },
    { id: "2217", name: "Fairfield", abbr: "FAIR" },
    { id: "2529", name: "Sacred Heart", abbr: "SHU" },
    { id: "116", name: "Mount St Marys", abbr: "MSM" },
    { id: "2612", name: "Saint Peter's", abbr: "SPU" },
    { id: "2520", name: "Rider", abbr: "RID" },
    { id: "315", name: "Niagara", abbr: "NIA" },
    { id: "2099", name: "Canisius", abbr: "CAN" }
  ];

  var state = {
    root: null,
    digestsByEvent: {},
    sienaGameDigests: [],
    allDigests: [],
    nextSienaGame: null,
    nextCrew: [],
    maacAvgFouls40: 36.5,
    maacAvgFta40: 39.0,
    maacAvgSecPerFoul: 65.8,
    refRowsSiena: [],
    refRowsAll: [],
    scope: "siena", // "siena" | "all"
    styleFilter: "all", // "all" | "tight" | "balanced" | "loose"
    guideOpen: (function () {
      try { return localStorage.getItem("sh_ref_guide_v2") !== "closed"; } catch (_) { return true; }
    })(),
    sortBy: "sienaGames",
    sortDir: "desc",
    search: "",
    selectedRef: "",
    simRefs: ["", "", ""],
    simUserEdited: false,
    sienaEventsDebug: [],
    loadingFullMaac: true
  };

  function isTargetPage() {
    if (document.getElementById("sh-ref-intel")) return true;
    var path = ((window.location && window.location.pathname) || "").replace(/\/+$/, "").toLowerCase();
    return path === "/page/referee-intel" || path === "/page/ref-intel" || path === "/siena-ref-intel.html";
  }

  function ensureRoot() {
    if (!isTargetPage()) return null;
    var root = document.getElementById("sh-ref-intel");
    if (!root) {
      var host =
        document.querySelector(".page-content") ||
        document.querySelector("#content") ||
        document.body;
      root = document.createElement("div");
      root.id = "sh-ref-intel";
      host.appendChild(root);
    }
    return root;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function normName(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  }

  function num(v, fallback) {
    if (v == null || v === "") return fallback !== undefined ? fallback : 0;
    var n = Number(String(v).replace(/[^0-9.\-+]/g, ""));
    return isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store", credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function loadDigestCache() {
    try {
      var raw = localStorage.getItem(DIGEST_CACHE_KEY);
      return raw ? JSON.parse(raw) || {} : {};
    } catch (_) {
      return {};
    }
  }

  function saveDigestCache(cache) {
    try {
      localStorage.setItem(DIGEST_CACHE_KEY, JSON.stringify(cache));
    } catch (_) {}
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

  function parsePair(str) {
    var parts = String(str || "").split("-");
    return { made: num(parts[0], 0), att: num(parts[1], 0) };
  }

  function findTeamStat(teamBox, names) {
    var stats = (teamBox && teamBox.statistics) || [];
    for (var i = 0; i < names.length; i++) {
      for (var j = 0; j < stats.length; j++) {
        if (stats[j].name === names[i]) return stats[j].displayValue;
      }
    }
    return "";
  }

  function clockRemSec(displayClock) {
    var parts = String(displayClock || "").trim().split(":");
    if (parts.length === 2) return num(parts[0], 0) * 60 + num(parts[1], 0);
    return num(parts[0], 0);
  }

  function extractDigest(summary, eventId) {
    var comp = summary && summary.header && summary.header.competitions && summary.header.competitions[0];
    if (!comp || !comp.status || !comp.status.type || comp.status.type.state !== "post") return null;

    var offs = ((summary.gameInfo && summary.gameInfo.officials) || [])
      .map(function (o, idx) {
        return {
          name: normName(o.displayName || o.fullName || ""),
          order: Number(o.order) || idx + 1
        };
      })
      .filter(function (o) { return Boolean(o.name); });

    if (!offs.length) return null;

    var comps = comp.competitors || [];
    var homeComp = comps.find(function (c) { return c.homeAway === "home"; }) || comps[0];
    var awayComp = comps.find(function (c) { return c.homeAway === "away"; }) || comps[1];
    if (!homeComp || !awayComp) return null;

    var hId = String(homeComp.id || (homeComp.team && homeComp.team.id) || "");
    var aId = String(awayComp.id || (awayComp.team && awayComp.team.id) || "");
    var hName = (homeComp.team && (homeComp.team.shortDisplayName || homeComp.team.displayName)) || "Home";
    var aName = (awayComp.team && (awayComp.team.shortDisplayName || awayComp.team.displayName)) || "Away";
    var hScore = num(homeComp.score, 0);
    var aScore = num(awayComp.score, 0);

    var boxTeams = (summary.boxscore && summary.boxscore.teams) || [];
    var hBox = boxTeams.find(function (t) { return String(t.team && t.team.id) === hId; }) || boxTeams[0];
    var aBox = boxTeams.find(function (t) { return String(t.team && t.team.id) === aId; }) || boxTeams[1];

    var hFouls = num(findTeamStat(hBox, ["fouls"]), 0);
    var aFouls = num(findTeamStat(aBox, ["fouls"]), 0);
    var hTech = num(findTeamStat(hBox, ["totalTechnicalFouls", "technicalFouls"]), 0);
    var aTech = num(findTeamStat(aBox, ["totalTechnicalFouls", "technicalFouls"]), 0);
    var hFlag = num(findTeamStat(hBox, ["flagrantFouls"]), 0);
    var aFlag = num(findTeamStat(aBox, ["flagrantFouls"]), 0);

    var hFt = parsePair(findTeamStat(hBox, ["freeThrowsMade-freeThrowsAttempted"]));
    var aFt = parsePair(findTeamStat(aBox, ["freeThrowsMade-freeThrowsAttempted"]));
    var hFg = parsePair(findTeamStat(hBox, ["fieldGoalsMade-fieldGoalsAttempted"]));
    var aFg = parsePair(findTeamStat(aBox, ["fieldGoalsMade-fieldGoalsAttempted"]));
    var hOrb = num(findTeamStat(hBox, ["offensiveRebounds"]), 0);
    var aOrb = num(findTeamStat(aBox, ["offensiveRebounds"]), 0);
    var hTo = num(findTeamStat(hBox, ["totalTurnovers", "turnovers"]), 0);
    var aTo = num(findTeamStat(aBox, ["totalTurnovers", "turnovers"]), 0);

    // Estimate possessions (NCAA formula)
    var hPoss = Math.max(1, hFg.att - hOrb + hTo + 0.44 * hFt.att);
    var aPoss = Math.max(1, aFg.att - aOrb + aTo + 0.44 * aFt.att);
    var avgPoss = (hPoss + aPoss) / 2;

    var periods = Number(comp.status && comp.status.period) || 2;
    var gameMins = periods <= 2 ? 40 : 40 + (periods - 2) * 5;

    // Player Foul-outs (5+) & Foul Trouble (4+)
    var foulOuts = [];
    var foulTroubleCount = 0;
    var boxPlayers = (summary.boxscore && summary.boxscore.players) || [];
    boxPlayers.forEach(function (tp) {
      var tName = (tp.team && (tp.team.shortDisplayName || tp.team.abbreviation)) || "";
      var grp = tp.statistics && tp.statistics[0];
      if (!grp || !Array.isArray(grp.keys)) return;
      var pfIdx = grp.keys.indexOf("fouls");
      if (pfIdx === -1) return;
      (grp.athletes || []).forEach(function (ath) {
        var pf = num(ath.stats && ath.stats[pfIdx], 0);
        if (pf >= 4) foulTroubleCount++;
        if (pf >= 5) {
          foulOuts.push(((ath.athlete && ath.athlete.shortName) || "Player") + " (" + tName + ")");
        }
      });
    });

    // Play-by-play 1H / 2H / OT / Crunch <=5:00 fouls + tech/flagrant details
    var f1h = 0, f2h = 0, fOt = 0, fCrunch = 0;
    var techNotes = [];
    var plays = summary.plays || [];
    plays.forEach(function (p) {
      var pType = (p.type && p.type.text) || "";
      var pTxt = String(p.text || "");
      var isTech = /technical/i.test(pType) || /technical\s+foul/i.test(pTxt);
      var isFlag = /flagrant/i.test(pType) || /flagrant\s+foul/i.test(pTxt);
      var isFoul = /foul/i.test(pType) || /^foul\s+on/i.test(pTxt);

      if (isTech || isFlag) {
        techNotes.push(pTxt.replace(/\.$/, ""));
      }
      if (isFoul) {
        var per = Number(p.period && p.period.number) || 1;
        var rem = clockRemSec(p.clock && p.clock.displayValue);
        if (per === 1) f1h++;
        else if (per === 2) {
          f2h++;
          if (rem <= 300) fCrunch++;
        } else {
          fOt++;
          fCrunch++;
        }
      }
    });

    // Fallback tech count if play-by-play didn't log a bench tech separately
    var totalTech = Math.max(hTech + aTech, techNotes.length);
    var totalFlag = hFlag + aFlag;

    // Closing line for O/U & ATS if present in pickcenter
    var pick = summary.pickcenter && summary.pickcenter[0];
    var ouClose = null;
    var homeSpread = null;
    if (pick) {
      var totObj = pick.total && pick.total.over && pick.total.over.close;
      ouClose = totObj ? num(String(totObj.line || "").replace(/^o/i, ""), null) : (pick.overUnder != null ? num(pick.overUnder, null) : null);
      var psObj = pick.pointSpread && pick.pointSpread.home && pick.pointSpread.home.close;
      homeSpread = psObj ? num(psObj.line, null) : (pick.spread != null ? num(pick.spread, null) : null);
    }

    var totalPoints = hScore + aScore;
    var ouRes = ouClose != null ? (totalPoints > ouClose ? "O" : totalPoints < ouClose ? "U" : "P") : null;

    return {
      id: String(eventId || comp.id),
      date: comp.date || "",
      otCount: Math.max(0, periods - 2),
      gameMins: gameMins,
      neutral: Boolean(comp.neutralSite),
      hId: hId,
      aId: aId,
      hName: hName,
      aName: aName,
      hScore: hScore,
      aScore: aScore,
      hFouls: hFouls,
      aFouls: aFouls,
      hFta: hFt.att,
      aFta: aFt.att,
      hFga: hFg.att,
      aFga: aFg.att,
      poss: Math.round(avgPoss * 10) / 10,
      f1h: f1h,
      f2h: f2h,
      fOt: fOt,
      fCrunch: fCrunch,
      techs: totalTech,
      flagrants: totalFlag,
      techNotes: techNotes,
      foulOuts: foulOuts,
      foulTroubleCount: foulTroubleCount,
      ouLine: ouClose,
      ouRes: ouRes,
      homeSpread: homeSpread,
      offs: offs
    };
  }

  /* =====================================================================
     DATA LOADER (2-PHASE: SIENA FIRST, THEN ALL MAAC)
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
          return { id: String(t.id), name: t.shortDisplayName || t.displayName || "Team", abbr: t.abbreviation || "" };
        });
      })
      .catch(function () { return FALLBACK_MAAC.slice(); });
  }

  function loadAllData() {
    var cache = loadDigestCache();
    state.digestsByEvent = cache;
    state.loadingFullMaac = true;

    return loadMaacTeams().then(function (teams) {
      return Promise.all(
        teams.map(function (tm) {
          return fetchJson(SCHED_BASE + encodeURIComponent(tm.id) + "/schedule")
            .then(function (sc) { return { id: tm.id, events: (sc && sc.events) || [] }; })
            .catch(function () { return { id: tm.id, events: [] }; });
        })
      );
    }).then(function (schedArr) {
      var sienaEntry = schedArr.find(function (x) { return x.id === SIENA_ID; }) || { events: [] };
      var sienaPostIds = [];
      var liveEv = null;
      var upcomingCandidates = [];
      var now = Date.now();

      state.sienaEventsDebug = sienaEntry.events.slice(-4).map(function (ev) {
        var c = ev.competitions && ev.competitions[0];
        var t = c && c.status && c.status.type;
        return { id: ev.id, name: ev.shortName, date: ev.date, state: t && t.state, completed: Boolean(t && t.completed) };
      });

      sienaEntry.events.forEach(function (ev) {
        var comp = ev.competitions && ev.competitions[0];
        var stType = comp && comp.status && comp.status.type;
        var st = String((stType && stType.state) || "").toLowerCase();
        var completed = Boolean(stType && stType.completed);
        var ts = Date.parse(ev.date || "");

        if (st === "post" || completed) {
          sienaPostIds.push(ev.id);
        } else if (st === "in") {
          liveEv = ev;
        } else if (!isFinite(ts) || ts >= now - 6 * 3600000) {
          upcomingCandidates.push({ ev: ev, ts: isFinite(ts) ? ts : Number.MAX_SAFE_INTEGER });
        }
      });

      upcomingCandidates.sort(function (a, b) { return a.ts - b.ts; });
      state.nextSienaGame = liveEv || (upcomingCandidates[0] && upcomingCandidates[0].ev) || null;

      var allPostIdsMap = {};
      schedArr.forEach(function (entry) {
        entry.events.forEach(function (ev) {
          var st = ev.competitions && ev.competitions[0] && ev.competitions[0].status && ev.competitions[0].status.type && ev.competitions[0].status.type.state;
          if (st === "post") allPostIdsMap[ev.id] = true;
        });
      });

      // Phase 1: Siena missing summaries + next/live game crew
      var missingSienaIds = sienaPostIds.filter(function (id) { return !cache[id]; });
      var phase1Promises = missingSienaIds.map(function (id) {
        return fetchJson(SUMMARY_BASE + encodeURIComponent(id))
          .then(function (sum) {
            var d = extractDigest(sum, id);
            if (d) cache[id] = d;
          })
          .catch(function () {});
      });

      if (state.nextSienaGame) {
        phase1Promises.push(
          fetchJson(SUMMARY_BASE + encodeURIComponent(state.nextSienaGame.id))
            .then(function (sum) {
              var offs = (sum && sum.gameInfo && sum.gameInfo.officials) || [];
              state.nextCrew = offs.map(function (o, idx) {
                return { name: normName(o.displayName || o.fullName || ""), order: Number(o.order) || idx + 1 };
              }).filter(function (o) { return Boolean(o.name); });
            })
            .catch(function () { state.nextCrew = []; })
        );
      }

      return Promise.all(phase1Promises).then(function () {
        if (missingSienaIds.length) saveDigestCache(cache);
        recomputeAll(sienaPostIds);
        renderAll();

        // Phase 2: remaining MAAC completed games in parallel batches of 20
        var remainingIds = Object.keys(allPostIdsMap).filter(function (id) { return !cache[id]; });
        if (!remainingIds.length) {
          state.loadingFullMaac = false;
          recomputeAll(sienaPostIds);
          renderAll();
          return;
        }

        var idx = 0;
        function nextBatch() {
          if (idx >= remainingIds.length) {
            state.loadingFullMaac = false;
            saveDigestCache(cache);
            recomputeAll(sienaPostIds);
            renderAll();
            return Promise.resolve();
          }
          var slice = remainingIds.slice(idx, idx + 20);
          idx += 20;
          return Promise.all(
            slice.map(function (id) {
              return fetchJson(SUMMARY_BASE + encodeURIComponent(id))
                .then(function (sum) {
                  var d = extractDigest(sum, id);
                  if (d) cache[id] = d;
                })
                .catch(function () {});
            })
          ).then(nextBatch);
        }
        return nextBatch();
      });
    });
  }

  /* =====================================================================
     AGGREGATION ENGINE
     ===================================================================== */
  function buildRefTable(digests, maacByName) {
    var map = {};

    digests.forEach(function (g) {
      var isSiena = g.hId === SIENA_ID || g.aId === SIENA_ID;
      var sIsHome = g.hId === SIENA_ID;
      var totalF = g.hFouls + g.aFouls;
      var totalFta = g.hFta + g.aFta;
      var totalFga = g.hFga + g.aFga;
      var scale40 = 40 / Math.max(40, g.gameMins);
      var f40 = totalF * scale40;
      var fta40 = totalFta * scale40;
      var poss40 = g.poss * scale40;

      g.offs.forEach(function (o) {
        if (!map[o.name]) {
          map[o.name] = {
            name: o.name,
            games: 0,
            leadGames: 0,
            sienaGames: 0,
            sienaW: 0,
            sienaL: 0,
            sienaPtsDiff: 0,
            fouls40Sum: 0,
            fta40Sum: 0,
            fgaSum: 0,
            ftaSum: 0,
            poss40Sum: 0,
            f1hSum: 0,
            f2hSum: 0,
            fCrunchSum: 0,
            techs: 0,
            flagrants: 0,
            foulOuts: 0,
            foulTrouble: 0,
            sienaFoulEdgeSum: 0,
            sienaFtaEdgeSum: 0,
            homeFoulDiffSum: 0,
            homeFtaDiffSum: 0,
            nonNeutralGames: 0,
            overW: 0,
            underW: 0,
            ouP: 0,
            sienaAtsW: 0,
            sienaAtsL: 0,
            coRefs: {},
            techNotes: [],
            foulOutList: [],
            gameLogs: []
          };
        }

        var r = map[o.name];
        r.games++;
        if (o.order === 1) r.leadGames++;
        r.fouls40Sum += f40;
        r.fta40Sum += fta40;
        r.fgaSum += totalFga;
        r.ftaSum += totalFta;
        r.poss40Sum += poss40;
        r.f1hSum += g.f1h;
        r.f2hSum += g.f2h;
        r.fCrunchSum += g.fCrunch;
        r.techs += g.techs;
        r.flagrants += g.flagrants;
        r.foulOuts += g.foulOuts.length;
        r.foulTrouble += g.foulTroubleCount;

        if (!g.neutral) {
          r.nonNeutralGames++;
          r.homeFoulDiffSum += (g.aFouls - g.hFouls);
          r.homeFtaDiffSum += (g.hFta - g.aFta);
        }

        if (g.ouRes === "O") r.overW++;
        else if (g.ouRes === "U") r.underW++;
        else if (g.ouRes === "P") r.ouP++;

        if (isSiena) {
          r.sienaGames++;
          var sScore = sIsHome ? g.hScore : g.aScore;
          var oScore = sIsHome ? g.aScore : g.hScore;
          var sFouls = sIsHome ? g.hFouls : g.aFouls;
          var oFouls = sIsHome ? g.aFouls : g.hFouls;
          var sFta = sIsHome ? g.hFta : g.aFta;
          var oFta = sIsHome ? g.aFta : g.hFta;

          if (sScore > oScore) r.sienaW++;
          else r.sienaL++;
          r.sienaPtsDiff += (sScore - oScore);
          r.sienaFoulEdgeSum += (oFouls - sFouls);
          r.sienaFtaEdgeSum += (sFta - oFta);

          if (g.homeSpread != null) {
            var sSpread = sIsHome ? g.homeSpread : -g.homeSpread;
            var cov = (sScore - oScore) + sSpread;
            if (cov > 0) r.sienaAtsW++;
            else if (cov < 0) r.sienaAtsL++;
          }
        }

        g.offs.forEach(function (co) {
          if (co.name !== o.name) {
            r.coRefs[co.name] = (r.coRefs[co.name] || 0) + 1;
          }
        });

        var tag = g.aName + " @ " + g.hName + " (" + fmtDateShort(g.date) + ")";
        g.techNotes.forEach(function (tn) { r.techNotes.push(tn + " — " + tag); });
        g.foulOuts.forEach(function (fo) { r.foulOutList.push(fo + " — " + tag); });

        r.gameLogs.push(g);
      });
    });

    return Object.keys(map).map(function (name) {
      var r = map[name];
      var g = Math.max(1, r.games);
      var sg = r.sienaGames;
      var nn = Math.max(1, r.nonNeutralGames);
      var ouDec = r.overW + r.underW;
      var maacRef = maacByName ? maacByName[name] : null;

      r.gameLogs.sort(function (a, b) {
        return (Date.parse(b.date || "") || 0) - (Date.parse(a.date || "") || 0);
      });

      var coList = Object.keys(r.coRefs)
        .map(function (k) { return { name: k, count: r.coRefs[k] }; })
        .sort(function (a, b) { return b.count - a.count; });

      return {
        name: r.name,
        games: r.games,
        maacTotalGames: maacRef ? maacRef.games : r.games,
        leadGames: r.leadGames,
        sienaGames: sg,
        sienaW: r.sienaW,
        sienaL: r.sienaL,
        sienaWinPct: sg > 0 ? (r.sienaW / sg) * 100 : -1,
        sienaAvgMargin: sg > 0 ? r.sienaPtsDiff / sg : null,
        foulsPer40: r.fouls40Sum / g,
        maacBaselineFouls40: maacRef ? maacRef.foulsPer40 : r.fouls40Sum / g,
        ftaPer40: r.fta40Sum / g,
        ftRate: r.fgaSum > 0 ? (r.ftaSum / r.fgaSum) * 100 : 0,
        possPer40: r.poss40Sum / g,
        secPerFoul: r.fouls40Sum > 0 ? (2400 * g) / r.fouls40Sum : 999,
        f1hAvg: r.f1hSum / g,
        f2hAvg: r.f2hSum / g,
        fCrunchAvg: r.fCrunchSum / g,
        techs: r.techs,
        techsPerGame: r.techs / g,
        flagrants: r.flagrants,
        foulOuts: r.foulOuts,
        foulTroublePerG: r.foulTrouble / g,
        sienaFoulEdge: sg > 0 ? r.sienaFoulEdgeSum / sg : null,
        sienaFtaEdge: sg > 0 ? r.sienaFtaEdgeSum / sg : null,
        homeFoulBias: r.nonNeutralGames > 0 ? r.homeFoulDiffSum / nn : 0,
        homeFtaBias: r.nonNeutralGames > 0 ? r.homeFtaDiffSum / nn : 0,
        overW: r.overW,
        underW: r.underW,
        ouP: r.ouP,
        overPct: ouDec > 0 ? (r.overW / ouDec) * 100 : -1,
        sienaAtsW: r.sienaAtsW,
        sienaAtsL: r.sienaAtsL,
        coList: coList,
        techNotes: r.techNotes,
        foulOutList: r.foulOutList,
        gameLogs: r.gameLogs
      };
    });
  }

  function recomputeAll(sienaPostIds) {
    var allDigests = Object.keys(state.digestsByEvent).map(function (id) {
      return state.digestsByEvent[id];
    }).filter(Boolean);

    allDigests.sort(function (a, b) {
      return (Date.parse(b.date || "") || 0) - (Date.parse(a.date || "") || 0);
    });

    var sienaDigests = allDigests.filter(function (g) {
      return g.hId === SIENA_ID || g.aId === SIENA_ID || (sienaPostIds && sienaPostIds.indexOf(g.id) !== -1);
    });

    state.allDigests = allDigests;
    state.sienaGameDigests = sienaDigests;

    // Compute MAAC League Averages
    if (allDigests.length) {
      var totF40 = 0, totFta40 = 0;
      allDigests.forEach(function (g) {
        var sc = 40 / Math.max(40, g.gameMins);
        totF40 += (g.hFouls + g.aFouls) * sc;
        totFta40 += (g.hFta + g.aFta) * sc;
      });
      state.maacAvgFouls40 = totF40 / allDigests.length;
      state.maacAvgFta40 = totFta40 / allDigests.length;
      state.maacAvgSecPerFoul = state.maacAvgFouls40 > 0 ? 2400 / state.maacAvgFouls40 : 65;
    }

    var allRefsRaw = buildRefTable(allDigests, null);
    var maacByName = {};
    allRefsRaw.forEach(function (r) { maacByName[r.name] = r; });

    state.refRowsAll = allRefsRaw;
    state.refRowsSiena = buildRefTable(sienaDigests, maacByName);

    // Pre-populate Crew Simulator with Tonight's Crew or Last Game Crew
    if (!state.simRefs[0]) {
      if (state.nextCrew.length) {
        state.simRefs = [
          (state.nextCrew[0] && state.nextCrew[0].name) || "",
          (state.nextCrew[1] && state.nextCrew[1].name) || "",
          (state.nextCrew[2] && state.nextCrew[2].name) || ""
        ];
      } else if (sienaDigests[0] && sienaDigests[0].offs.length) {
        state.simRefs = [
          (sienaDigests[0].offs[0] && sienaDigests[0].offs[0].name) || "",
          (sienaDigests[0].offs[1] && sienaDigests[0].offs[1].name) || "",
          (sienaDigests[0].offs[2] && sienaDigests[0].offs[2].name) || ""
        ];
      }
    }

    if (!state.selectedRef && state.refRowsSiena.length) {
      var sortedByGames = state.refRowsSiena.slice().sort(function (a, b) { return b.games - a.games; });
      state.selectedRef = sortedByGames[0].name;
    }
  }

  /* =====================================================================
     RENDERERS
     ===================================================================== */
  function renderShell() {
    state.root.innerHTML =
      '<header class="ri-header">' +
      '  <div class="ri-brand">' +
      '    <div class="ri-kicker">SIENAHOOP &middot; THE WHISTLE REPORT</div>' +
      '    <h1 class="ri-title">SIENA <span>REFEREE</span> &amp; CREW INTEL</h1>' +
      '    <p class="ri-sub">Plain-English crew scouting for Siena fans &mdash; instant Tight / Balanced / Let \'Em Play read plus full boxscore detail</p>' +
      '  </div>' +
      '  <nav class="ri-nav">' +
      '    <a class="ri-nav-link" href="/page/live-game-center">Live Game Center</a>' +
      '    <a class="ri-nav-link" href="/page/metro-center">Metro Center</a>' +
      '    <a class="ri-nav-link" href="/page/the-chalk-and-the-dog">The Chalk &amp; The Dog</a>' +
      '    <a class="ri-nav-link" href="/board/2/sienahoop-men-basketball">MBB Board</a>' +
      '    <button type="button" class="ri-btn-primary" id="ri-refresh-btn">&#8635; Refresh</button>' +
      '  </nav>' +
      '</header>' +
      '<div class="ri-body">' +
      '  <section id="ri-next-crew"></section>' +
      '  <section id="ri-guide"></section>' +
      '  <section id="ri-kpis"></section>' +
      '  <section class="ri-panel" id="ri-simulator"></section>' +
      '  <section class="ri-panel" id="ri-master"></section>' +
      '  <section class="ri-panel" id="ri-games"></section>' +
      '</div>' +
      '<footer class="ri-footer">' +
      '  <span><strong>SienaHoop.proboards.com</strong> &middot; Created by Timothy Rogers &middot; Official Boxscore &amp; Play-by-Play Data</span>' +
      '  <span id="ri-db-status" class="ri-num">Loading MAAC official database...</span>' +
      '</footer>';

    document.getElementById("ri-refresh-btn").addEventListener("click", function () {
      try { localStorage.removeItem(DIGEST_CACHE_KEY); } catch (_) {}
      state.simRefs = ["", "", ""];
      state.simUserEdited = false;
      loadAllData();
    });
  }

  function findRefInfo(name) {
    return state.refRowsAll.find(function (r) { return r.name === name; }) ||
      state.refRowsSiena.find(function (r) { return r.name === name; }) ||
      null;
  }

  function selectRefAndScroll(name) {
    state.selectedRef = name;
    renderMasterTable();
    var dos = document.getElementById("ri-dossier-anchor");
    if (dos && typeof dos.scrollIntoView === "function") {
      dos.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function whistleTier(fouls40) {
    var diff = fouls40 - state.maacAvgFouls40;
    var pct = Math.max(4, Math.min(96, 50 + (diff / 6.5) * 46));
    if (diff >= 2.2) return { key: "tight", label: "Tight Whistle", diff: diff, cls: "ri-neg", meterPct: pct };
    if (diff <= -2.2) return { key: "loose", label: "Let 'Em Play", diff: diff, cls: "ri-pos", meterPct: pct };
    return { key: "balanced", label: "Balanced", diff: diff, cls: "ri-warn", meterPct: pct };
  }

  function whistleLabel(fouls40) {
    var t = whistleTier(fouls40);
    return { txt: t.label + " (" + (t.diff >= 0 ? "+" : "") + t.diff.toFixed(1) + ")", cls: t.cls };
  }

  function styleTagHtml(fouls40) {
    var t = whistleTier(fouls40);
    return '<span class="ri-style-tag is-' + t.key + '">' + esc(t.label) + '</span>';
  }

  function sampleConfidence(games) {
    if (games >= 10) return { text: "Solid sample (" + games + " games)", isLow: false };
    if (games >= 5) return { text: "Moderate sample (" + games + " games)", isLow: false };
    return { text: "Early read (" + games + " game" + (games === 1 ? "" : "s") + " — blowouts can skew small samples)", isLow: true };
  }

  function homeBiasPlain(hb) {
    if (hb >= 2.0) return "Noticeable home-team edge";
    if (hb >= 0.8) return "Slight edge to home team";
    if (hb <= -2.0) return "Tough on home teams";
    if (hb <= -0.8) return "Slight edge to road team";
    return "Even home/road whistle";
  }

  function ftaPlain(fta40) {
    var diff = fta40 - state.maacAvgFta40;
    if (diff >= 4.0) return "Heavy free-throw game";
    if (diff <= -4.0) return "Fewer trips to the stripe";
    return "Typical free-throw volume";
  }

  function buildTakeawayText(opts) {
    var t = whistleTier(opts.fouls40);
    var parts = [];
    if (t.key === "tight") {
      parts.push("Expect a whistle-heavy, stop-and-start game (" + opts.fouls40.toFixed(1) + " fouls/40 vs. " + state.maacAvgFouls40.toFixed(1) + " MAAC avg) with earlier bonuses and extra foul-trouble risk for Siena's bigs.");
    } else if (t.key === "loose") {
      parts.push("Expect a physical, faster-flowing game (" + opts.fouls40.toFixed(1) + " fouls/40 vs. " + state.maacAvgFouls40.toFixed(1) + " MAAC avg) where officials let contact go and free throws are harder to come by.");
    } else {
      parts.push("Expect a standard MAAC whistle (" + opts.fouls40.toFixed(1) + " fouls/40 vs. " + state.maacAvgFouls40.toFixed(1) + " MAAC avg) — neither overly choppy nor unusually physical.");
    }

    if (opts.homeBias >= 1.5) {
      parts.push("Home teams have drawn more favorable calls with this group.");
    } else if (opts.homeBias <= -1.5) {
      parts.push("This group has actually been tougher on home teams than average.");
    }

    if (opts.crunchAvg >= 7.5) {
      parts.push("They stay active in the final 5 minutes (" + opts.crunchAvg.toFixed(1) + " crunch fouls/G).");
    } else if (opts.crunchAvg > 0 && opts.crunchAvg <= 4.0) {
      parts.push("They tend to swallow the whistle late (" + opts.crunchAvg.toFixed(1) + " fouls in the final 5 min).");
    }
    return parts.join(" ");
  }

  function buildWhistleMeterHtml(opts) {
    var t = whistleTier(opts.fouls40);
    var conf = sampleConfidence(opts.sampleGames || 0);
    var diffTxt = (t.diff >= 0 ? "+" : "") + t.diff.toFixed(1) + " vs. MAAC avg (" + state.maacAvgFouls40.toFixed(1) + ")";
    return (
      '<div class="ri-meter-card is-' + t.key + '">' +
      '  <div class="ri-meter-top">' +
      '    <div class="ri-meter-title-row">' +
      '      <span class="ri-meter-kicker">' + esc(opts.kicker || "WHISTLE STYLE READ") + '</span>' +
      '      <span class="ri-meter-verdict is-' + t.key + '">' + esc(t.label) + '</span>' +
      '      <span class="ri-num" style="font-size:12px;color:#cfe0d6;">' + esc(diffTxt) + '</span>' +
      '    </div>' +
      '    <span class="ri-confidence' + (conf.isLow ? " is-low" : "") + '">' + esc(conf.text) + '</span>' +
      '  </div>' +
      '  <div class="ri-meter-track" role="img" aria-label="Whistle meter: ' + esc(t.label) + '">' +
      '    <div class="ri-meter-zone is-loose"></div>' +
      '    <div class="ri-meter-zone is-balanced"></div>' +
      '    <div class="ri-meter-zone is-tight"></div>' +
      '    <div class="ri-meter-pin" style="left:' + t.meterPct.toFixed(1) + '%;"></div>' +
      '  </div>' +
      '  <div class="ri-meter-axis">' +
      '    <span>Let \'Em Play (Fewer whistles)</span>' +
      '    <span>MAAC Avg (' + state.maacAvgFouls40.toFixed(1) + ')</span>' +
      '    <span>Tight Whistle (More fouls)</span>' +
      '  </div>' +
      '  <p class="ri-meter-takeaway">' + esc(buildTakeawayText(opts)) + '</p>' +
      '</div>'
    );
  }

  function renderFanGuide() {
    var wrap = document.getElementById("ri-guide");
    if (!wrap) return;
    wrap.innerHTML =
      '<div class="ri-guide-panel">' +
      '  <div class="ri-guide-head">' +
      '    <div>' +
      '      <h2 class="ri-guide-title">Why This Matters to Siena Fans (30-Second Guide)</h2>' +
      '      <div class="ri-guide-sub">Plain-English translation of the numbers below &mdash; every hoop-junkie stat is still right underneath.</div>' +
      '    </div>' +
      '    <button type="button" class="ri-btn" id="ri-toggle-guide">' + (state.guideOpen ? "Hide Guide" : "Show Guide") + '</button>' +
      '  </div>' +
      (state.guideOpen
        ? '<div class="ri-guide-grid">' +
          '  <div class="ri-guide-card">' +
          '    <h3>1. Whistle Style (Fouls / 40)</h3>' +
          '    <p><strong>Tight</strong> crews stop the clock often, reach the bonus early, and put big men in foul trouble. <strong>Let \'Em Play</strong> crews allow physical defense, faster flow, and fewer free throws.</p>' +
          '  </div>' +
          '  <div class="ri-guide-card">' +
          '    <h3>2. Final 5 Minutes (&le;5m)</h3>' +
          '    <p>Shows how refs handle crunch time. A higher number means late games are more likely to be decided at the free-throw line; a lower number means they swallow the whistle late.</p>' +
          '  </div>' +
          '  <div class="ri-guide-card">' +
          '    <h3>3. Home Edge &amp; Siena Fit</h3>' +
          '    <p><strong>Home Bias</strong> measures whether the home crowd gets extra calls. <strong>Siena Foul +/-</strong> is opponents\' fouls minus Siena\'s — positive means Siena gets to the bonus more often.</p>' +
          '  </div>' +
          '</div>' +
          '<p class="ri-guide-note"><strong>Quick guardrail:</strong> Treat 1&ndash;2 game samples as an early snapshot only &mdash; a single blowout or intentional-foul ending can swing foul totals sharply. Crews with 5+ MAAC games give the most reliable read.</p>'
        : '') +
      '</div>';

    var btn = document.getElementById("ri-toggle-guide");
    if (btn) {
      btn.addEventListener("click", function () {
        state.guideOpen = !state.guideOpen;
        try { localStorage.setItem("sh_ref_guide_v2", state.guideOpen ? "open" : "closed"); } catch (_) {}
        renderFanGuide();
      });
    }
  }

  function renderNextCrewBanner() {
    var wrap = document.getElementById("ri-next-crew");
    if (!wrap) return;

    var ng = state.nextSienaGame;
    if (!ng) {
      wrap.innerHTML =
        '<div class="ri-panel is-highlight">' +
        '  <div class="ri-sec-head" style="margin-bottom:0;padding-bottom:0;border-bottom:none;">' +
        '    <div>' +
        '      <div class="ri-banner-eyebrow">PREGAME CREW WATCH</div>' +
        '      <h2 class="ri-sec-title">' + (state.loadingFullMaac ? "Checking ESPN for Siena's next game &amp; officiating crew..." : "No upcoming Siena game currently posted by ESPN") + '</h2>' +
        '      <div class="ri-sec-sub">ESPN typically publishes the 3-man officiating crew 30&ndash;60 minutes before tipoff. Use the 3-Man Crew Simulator below anytime to scout any trio.</div>' +
        '    </div>' +
        '  </div>' +
        '</div>';
      return;
    }

    var comp = ng.competitions && ng.competitions[0];
    var comps = (comp && comp.competitors) || [];
    var sSide = comps.find(function (c) { return String(c.id || (c.team && c.team.id)) === SIENA_ID; });
    var oSide = comps.find(function (c) { return c !== sSide; });
    var isHome = sSide && sSide.homeAway === "home";
    var oppName = (oSide && oSide.team && (oSide.team.shortDisplayName || oSide.team.displayName)) || "Opponent";
    var st = (comp && comp.status && comp.status.type && comp.status.type.state) || "pre";
    var tipDesc = (comp && comp.status && comp.status.type && comp.status.type.shortDetail) || fmtTipTime(ng.date);

    if (state.nextCrew.length) {
      var knownCrew = state.nextCrew.map(function (o) { return findRefInfo(o.name); }).filter(Boolean);
      var bannerMeterHtml = "";
      if (knownCrew.length) {
        var km = knownCrew.length;
        var kF40 = knownCrew.reduce(function (s, r) { return s + r.foulsPer40; }, 0) / km;
        var kHB = knownCrew.reduce(function (s, r) { return s + r.homeFoulBias; }, 0) / km;
        var kCr = knownCrew.reduce(function (s, r) { return s + r.fCrunchAvg; }, 0) / km;
        var kG = knownCrew.reduce(function (s, r) { return s + r.games; }, 0);
        bannerMeterHtml = buildWhistleMeterHtml({
          kicker: "TONIGHT'S CREW READ",
          fouls40: kF40,
          homeBias: kHB,
          crunchAvg: kCr,
          sampleGames: kG
        });
      }

      var slotsHtml = state.nextCrew.map(function (o, idx) {
        var info = findRefInfo(o.name);
        var roleLabel = o.order === 1 ? "LEAD REFEREE (R1)" : "UMPIRE " + idx;
        var styleRow = info ? '<div class="ri-crew-style-row">' + styleTagHtml(info.foulsPer40).replace('margin-left:6px;', 'margin-left:0;') + '</div>' : '';
        var statsLine = info
          ? 'Siena: <strong class="ri-num">' + info.sienaW + '-' + info.sienaL + '</strong> &middot; ' +
            'MAAC G: <strong class="ri-num">' + info.games + '</strong> &middot; ' +
            'Fouls/40: <strong class="ri-num">' + info.foulsPer40.toFixed(1) + '</strong> &middot; ' +
            'FTA/40: <strong class="ri-num">' + info.ftaPer40.toFixed(1) + '</strong> &middot; ' +
            'Techs: <strong class="ri-num">' + info.techs + '</strong>'
          : "First tracked appearance in MAAC database this season.";

        return (
          '<div class="ri-crew-slot is-clickable" data-ri-pick-ref="' + esc(o.name) + '">' +
          '  <div class="ri-crew-role">' + esc(roleLabel) + '</div>' +
          '  <div class="ri-crew-name">' + esc(o.name) + '</div>' +
          styleRow +
          '  <div class="ri-crew-stats">' + statsLine + '</div>' +
          '</div>'
        );
      }).join("");

      wrap.innerHTML =
        '<div class="ri-panel is-highlight">' +
        '  <div class="ri-sec-head">' +
        '    <div>' +
        '      <h2 class="ri-sec-title">' + (st === "in" ? "LIVE GAME" : "UPCOMING GAME") + ' ASSIGNED CREW: SIENA ' + (isHome ? "vs " : "@ ") + esc(oppName) + '</h2>' +
        '      <div class="ri-sec-sub">' + esc(tipDesc) + ' &middot; Click any assigned official to open their scouting dossier</div>' +
        '    </div>' +
        '    <button type="button" class="ri-btn" id="ri-load-assigned">Load Crew in Simulator</button>' +
        '  </div>' +
        bannerMeterHtml +
        '  <div class="ri-crew-banner-grid">' + slotsHtml + '</div>' +
        '</div>';

      Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-pick-ref]"), function (el) {
        el.addEventListener("click", function () {
          selectRefAndScroll(el.getAttribute("data-ri-pick-ref"));
        });
      });

      var loadBtn = document.getElementById("ri-load-assigned");
      if (loadBtn) {
        loadBtn.addEventListener("click", function () {
          state.simRefs = [
            (state.nextCrew[0] && state.nextCrew[0].name) || "",
            (state.nextCrew[1] && state.nextCrew[1].name) || "",
            (state.nextCrew[2] && state.nextCrew[2].name) || ""
          ];
          renderSimulator();
        });
      }
    } else {
      wrap.innerHTML =
        '<div class="ri-panel is-highlight">' +
        '  <div class="ri-sec-head" style="margin-bottom:0;padding-bottom:0;border-bottom:none;">' +
        '    <div>' +
        '      <div class="ri-banner-eyebrow">PREGAME CREW WATCH &middot; AUTO-CHECKS 90 MIN BEFORE TIP</div>' +
        '      <h2 class="ri-sec-title">NEXT GAME: SIENA ' + (isHome ? "vs " : "@ ") + esc(oppName) + ' &mdash; CREW PENDING</h2>' +
        '      <div class="ri-sec-sub">' + esc(tipDesc) + ' &middot; ESPN typically posts the 3-man officiating crew 30&ndash;60 minutes before tipoff. When posted, their names &amp; Tight/Balanced/Let \'Em Play read appear right here automatically.</div>' +
        '    </div>' +
        '    <button type="button" class="ri-btn" id="ri-jump-sim">Scout in Simulator &darr;</button>' +
        '  </div>' +
        '</div>';

      var jumpBtn = document.getElementById("ri-jump-sim");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", function () {
          var sim = document.getElementById("ri-simulator");
          if (sim && typeof sim.scrollIntoView === "function") {
            sim.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      }
    }
  }

  function renderKpis() {
    var wrap = document.getElementById("ri-kpis");
    if (!wrap) return;

    var sg = state.sienaGameDigests;
    if (!sg.length) {
      wrap.innerHTML = '<div class="ri-loading">Loading Siena game boxscores and official crews...</div>';
      return;
    }

    var n = sg.length;
    var sW = 0, sL = 0, totF = 0, totF40 = 0, totFta = 0, totFta40 = 0;
    var totTech = 0, totFlag = 0, totFo = 0, tot1h = 0, tot2h = 0, totCr = 0;
    var foulEdge = 0, ftaEdge = 0;

    sg.forEach(function (g) {
      var sIsHome = g.hId === SIENA_ID;
      var sPts = sIsHome ? g.hScore : g.aScore;
      var oPts = sIsHome ? g.aScore : g.hScore;
      var sF = sIsHome ? g.hFouls : g.aFouls;
      var oF = sIsHome ? g.aFouls : g.hFouls;
      var sFta = sIsHome ? g.hFta : g.aFta;
      var oFta = sIsHome ? g.aFta : g.hFta;
      var sc = 40 / Math.max(40, g.gameMins);

      if (sPts > oPts) sW++; else sL++;
      totF += (sF + oF);
      totF40 += (sF + oF) * sc;
      totFta += (sFta + oFta);
      totFta40 += (sFta + oFta) * sc;
      totTech += g.techs;
      totFlag += g.flagrants;
      totFo += g.foulOuts.length;
      tot1h += g.f1h;
      tot2h += g.f2h;
      totCr += g.fCrunch;
      foulEdge += (oF - sF);
      ftaEdge += (sFta - oFta);
    });

    var avgF40 = totF40 / n;
    var avgFta40 = totFta40 / n;
    var fDiffMaac = avgF40 - state.maacAvgFouls40;
    var secPerFoul = avgF40 > 0 ? 2400 / avgF40 : 65;
    var avgFoulEdge = foulEdge / n;
    var avgFtaEdge = ftaEdge / n;
    var repeatCount = state.refRowsSiena.filter(function (r) { return r.games >= 2; }).length;

    var sienaWhistle = whistleTier(avgF40);

    wrap.innerHTML =
      '<div class="ri-kpi-grid">' +
      '  <div class="ri-kpi">' +
      '    <div class="ri-kpi-label">SIENA GAMES &amp; OFFICIALS</div>' +
      '    <div class="ri-kpi-val ri-num is-gold">' + n + ' G &middot; ' + state.refRowsSiena.length + ' Refs</div>' +
      '    <div class="ri-kpi-meta">Siena ' + sW + '-' + sL + ' &middot; ' + repeatCount + ' repeat officials seen 2+ times</div>' +
      '    <div class="ri-kpi-explain">Familiar refs matter &mdash; you\'ll see the same MAAC crews all winter.</div>' +
      '  </div>' +
      '  <div class="ri-kpi">' +
      '    <div class="ri-kpi-label">SIENA GAME WHISTLE PACE</div>' +
      '    <div class="ri-kpi-val ri-num">' + avgF40.toFixed(1) + ' <small style="font-size:13px;font-weight:600;color:#98b3a4;">fouls/40</small></div>' +
      '    <div class="ri-kpi-meta">' + styleTagHtml(avgF40).replace('margin-left:6px;', 'margin-left:0;') + ' &middot; 1 every ' + secPerFoul.toFixed(0) + 's (' + (fDiffMaac >= 0 ? "+" : "") + fDiffMaac.toFixed(1) + ' vs MAAC)</div>' +
      '    <div class="ri-kpi-explain">' + (sienaWhistle.key === "tight" ? "Siena games have been called tighter than league average." : sienaWhistle.key === "loose" ? "Siena games have flowed with fewer whistles than average." : "Siena games sit right near the MAAC average whistle pace.") + '</div>' +
      '  </div>' +
      '  <div class="ri-kpi">' +
      '    <div class="ri-kpi-label">HALF &amp; CRUNCH SPLIT (1H / 2H / &le;5m)</div>' +
      '    <div class="ri-kpi-val ri-num">' + (tot1h / n).toFixed(1) + ' / ' + (tot2h / n).toFixed(1) + ' / ' + (totCr / n).toFixed(1) + '</div>' +
      '    <div class="ri-kpi-meta">Combined ' + avgFta40.toFixed(1) + ' FTA/40 &middot; ' + totFo + ' player foul-outs</div>' +
      '    <div class="ri-kpi-explain">Average fouls in 1st half, 2nd half, and final 5 minutes.</div>' +
      '  </div>' +
      '  <div class="ri-kpi">' +
      '    <div class="ri-kpi-label">SIENA FOUL EDGE &amp; DISCIPLINE</div>' +
      '    <div class="ri-kpi-val ri-num ' + (avgFtaEdge >= 0 ? "is-green" : "is-red") + '">' + (avgFoulEdge >= 0 ? "+" : "") + avgFoulEdge.toFixed(1) + ' Fouls/G</div>' +
      '    <div class="ri-kpi-meta">FTA Edge: ' + (avgFtaEdge >= 0 ? "+" : "") + avgFtaEdge.toFixed(1) + '/G &middot; ' + totTech + ' Techs &middot; ' + totFlag + ' Flagrants</div>' +
      '    <div class="ri-kpi-explain">' + (avgFoulEdge >= 0 ? "Positive = opponents committed more fouls than Siena." : "Negative = Siena committed more fouls than opponents.") + '</div>' +
      '  </div>' +
      '</div>';
  }

  function renderSimulator() {
    var wrap = document.getElementById("ri-simulator");
    if (!wrap) return;

    var pool = (state.refRowsAll.length ? state.refRowsAll : state.refRowsSiena)
      .slice()
      .sort(function (a, b) {
        if (b.sienaGames !== a.sienaGames) return b.sienaGames - a.sienaGames;
        if (b.games !== a.games) return b.games - a.games;
        return a.name.localeCompare(b.name);
      });

    function buildOptions(selectedVal) {
      var opts = '<option value="">— Select Official —</option>';
      pool.forEach(function (r) {
        var tag = r.sienaGames > 0 ? " [SIE " + r.sienaW + "-" + r.sienaL + ", " + r.games + "G]" : " [" + r.games + "G MAAC]";
        opts += '<option value="' + esc(r.name) + '"' + (r.name === selectedVal ? " selected" : "") + '>' + esc(r.name + tag) + '</option>';
      });
      return opts;
    }

    var selectedObjs = state.simRefs
      .map(function (name) { return findRefInfo(name); })
      .filter(Boolean);

    var outHtml = '<div class="ri-loading" style="padding:10px;">Pick 1 to 3 referees above to project game flow and Siena splits.</div>';
    if (selectedObjs.length) {
      var m = selectedObjs.length;
      var projF40 = selectedObjs.reduce(function (s, r) { return s + r.foulsPer40; }, 0) / m;
      var projFta40 = selectedObjs.reduce(function (s, r) { return s + r.ftaPer40; }, 0) / m;
      var projCrunch = selectedObjs.reduce(function (s, r) { return s + r.fCrunchAvg; }, 0) / m;
      var projTech = selectedObjs.reduce(function (s, r) { return s + r.techsPerGame; }, 0) / m;
      var projHomeBias = selectedObjs.reduce(function (s, r) { return s + r.homeFoulBias; }, 0) / m;
      var projSec = projF40 > 0 ? 2400 / projF40 : 65;

      // Deduplicated game union for Siena W-L & O/U across selected crew
      var sienaEvSeen = {}, maacEvSeen = {};
      var crewSW = 0, crewSL = 0, crewOver = 0, crewUnder = 0, crewFoulEdge = 0, crewSG = 0;
      selectedObjs.forEach(function (r) {
        r.gameLogs.forEach(function (g) {
          if (!maacEvSeen[g.id]) {
            maacEvSeen[g.id] = true;
            if (g.ouRes === "O") crewOver++;
            else if (g.ouRes === "U") crewUnder++;
          }
          if ((g.hId === SIENA_ID || g.aId === SIENA_ID) && !sienaEvSeen[g.id]) {
            sienaEvSeen[g.id] = true;
            crewSG++;
            var sHome = g.hId === SIENA_ID;
            var sPts = sHome ? g.hScore : g.aScore;
            var oPts = sHome ? g.aScore : g.hScore;
            var sF = sHome ? g.hFouls : g.aFouls;
            var oF = sHome ? g.aFouls : g.hFouls;
            if (sPts > oPts) crewSW++; else crewSL++;
            crewFoulEdge += (oF - sF);
          }
        });
      });

      var wLbl = whistleLabel(projF40);
      var ouDec = crewOver + crewUnder;
      var totalCrewGames = Object.keys(maacEvSeen).length;

      outHtml =
        buildWhistleMeterHtml({
          kicker: "PROJECTED CREW STYLE",
          fouls40: projF40,
          homeBias: projHomeBias,
          crunchAvg: projCrunch,
          sampleGames: totalCrewGames
        }) +
        '<div class="ri-sim-out">' +
        '  <div class="ri-sim-stat">' +
        '    <span>PROJECTED FOULS / 40</span>' +
        '    <strong class="ri-num">' + projF40.toFixed(1) + '</strong>' +
        '    <small class="' + wLbl.cls + '">' + esc(wLbl.txt) + '</small>' +
        '  </div>' +
        '  <div class="ri-sim-stat">' +
        '    <span>FREE THROWS &amp; TEMPO</span>' +
        '    <strong class="ri-num">' + projFta40.toFixed(1) + ' FTA</strong>' +
        '    <small>' + esc(ftaPlain(projFta40)) + ' &middot; 1 foul / ' + projSec.toFixed(0) + 's</small>' +
        '  </div>' +
        '  <div class="ri-sim-stat">' +
        '    <span>SIENA W-L UNDER CREW</span>' +
        '    <strong class="ri-num">' + (crewSG ? crewSW + '-' + crewSL + ' (' + ((crewSW / crewSG) * 100).toFixed(0) + '%)' : 'No Siena G') + '</strong>' +
        '    <small>' + (crewSG ? 'Siena Foul Edge: ' + (crewFoulEdge / crewSG >= 0 ? '+' : '') + (crewFoulEdge / crewSG).toFixed(1) + '/G' : 'No Siena games yet with this trio') + '</small>' +
        '  </div>' +
        '  <div class="ri-sim-stat">' +
        '    <span>HOME EDGE &amp; TECH RISK</span>' +
        '    <strong class="ri-num">' + (projHomeBias >= 0 ? '+' : '') + projHomeBias.toFixed(1) + ' Home</strong>' +
        '    <small>' + esc(homeBiasPlain(projHomeBias)) + ' &middot; ' + (projTech * 100).toFixed(0) + '% Tech risk</small>' +
        '  </div>' +
        '  <div class="ri-sim-stat">' +
        '    <span>SCORING VS. VEGAS (O/U)</span>' +
        '    <strong class="ri-num">' + (ouDec ? crewOver + '-' + crewUnder + ' (' + ((crewOver / ouDec) * 100).toFixed(0) + '% O)' : '—') + '</strong>' +
        '    <small>' + (ouDec ? 'Over = higher scoring than expected' : 'Across ' + totalCrewGames + ' unique MAAC games') + '</small>' +
        '  </div>' +
        '</div>';
    }

    wrap.innerHTML =
      '<div class="ri-sec-head">' +
      '  <div>' +
      '    <h2 class="ri-sec-title">3-MAN CREW SIMULATOR &amp; PREGAME SCOUT</h2>' +
      '    <div class="ri-sec-sub">Combine any 3 officials to project foul rate, whistle tempo, crunch-time calls, home bias &amp; Siena win rate</div>' +
      '  </div>' +
      '  <div class="ri-nav" style="gap:8px;">' +
      '    <button type="button" class="ri-btn" data-ri-preset="last">Last Siena Crew</button>' +
      '    <button type="button" class="ri-btn" data-ri-preset="tight">Tightest Whistle Trio</button>' +
      '    <button type="button" class="ri-btn" data-ri-preset="loose">Lowest-Foul Trio</button>' +
      '  </div>' +
      '</div>' +
      '<div class="ri-sim-controls">' +
      '  <div class="ri-field"><label for="ri-sim-0">Official 1 (Lead / R1)</label><select id="ri-sim-0" class="ri-select">' + buildOptions(state.simRefs[0]) + '</select></div>' +
      '  <div class="ri-field"><label for="ri-sim-1">Official 2 (U1)</label><select id="ri-sim-1" class="ri-select">' + buildOptions(state.simRefs[1]) + '</select></div>' +
      '  <div class="ri-field"><label for="ri-sim-2">Official 3 (U2)</label><select id="ri-sim-2" class="ri-select">' + buildOptions(state.simRefs[2]) + '</select></div>' +
      '</div>' +
      outHtml;

    [0, 1, 2].forEach(function (i) {
      var sel = document.getElementById("ri-sim-" + i);
      if (sel) {
        sel.addEventListener("change", function () {
          state.simRefs[i] = sel.value;
          state.simUserEdited = true;
          renderSimulator();
        });
      }
    });

    Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-preset]"), function (b) {
      b.addEventListener("click", function () {
        var mode = b.getAttribute("data-ri-preset");
        if (mode === "last" && state.sienaGameDigests[0]) {
          var offs = state.sienaGameDigests[0].offs;
          state.simRefs = [(offs[0] && offs[0].name) || "", (offs[1] && offs[1].name) || "", (offs[2] && offs[2].name) || ""];
        } else {
          var eligible = pool.filter(function (r) { return r.games >= 2; });
          var src = eligible.length >= 3 ? eligible : pool;
          var sorted = src.slice().sort(function (a, b) {
            return mode === "tight" ? b.foulsPer40 - a.foulsPer40 : a.foulsPer40 - b.foulsPer40;
          });
          state.simRefs = [
            (sorted[0] && sorted[0].name) || "",
            (sorted[1] && sorted[1].name) || "",
            (sorted[2] && sorted[2].name) || ""
          ];
        }
        renderSimulator();
      });
    });
  }

  function sortVal(r, key) {
    if (key === "name") return r.name;
    if (key === "games") return r.games;
    if (key === "sienaGames") return r.sienaGames;
    if (key === "sienaWinPct") return r.sienaWinPct;
    if (key === "foulsPer40") return r.foulsPer40;
    if (key === "fCrunchAvg") return r.fCrunchAvg;
    if (key === "ftaPer40") return r.ftaPer40;
    if (key === "sienaFoulEdge") return r.sienaFoulEdge != null ? r.sienaFoulEdge : -999;
    if (key === "homeFoulBias") return r.homeFoulBias;
    if (key === "techs") return r.techs;
    if (key === "foulOuts") return r.foulOuts;
    if (key === "overPct") return r.overPct;
    return r.games;
  }

  function exportCsv(rows) {
    var cols = [
      "Referee", "Games", "MAAC Total G", "Lead R1", "Siena W", "Siena L", "Siena Win %",
      "Fouls/40", "1H Fouls", "2H Fouls", "Crunch <=5m", "FTA/40", "FT Rate %", "Sec/Foul",
      "Siena Foul Edge", "Siena FTA Edge", "Home Foul Bias", "Techs", "Flagrants", "Foul-Outs (5PF)", "Over", "Under"
    ];
    var lines = [cols.join(",")];
    rows.forEach(function (r) {
      lines.push([
        '"' + r.name.replace(/"/g, '""') + '"',
        r.games,
        r.maacTotalGames,
        r.leadGames,
        r.sienaW,
        r.sienaL,
        r.sienaWinPct >= 0 ? r.sienaWinPct.toFixed(1) : "",
        r.foulsPer40.toFixed(1),
        r.f1hAvg.toFixed(1),
        r.f2hAvg.toFixed(1),
        r.fCrunchAvg.toFixed(1),
        r.ftaPer40.toFixed(1),
        r.ftRate.toFixed(1),
        r.secPerFoul.toFixed(0),
        r.sienaFoulEdge != null ? r.sienaFoulEdge.toFixed(1) : "",
        r.sienaFtaEdge != null ? r.sienaFtaEdge.toFixed(1) : "",
        r.homeFoulBias.toFixed(1),
        r.techs,
        r.flagrants,
        r.foulOuts,
        r.overW,
        r.underW
      ].join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "sienahoop-referee-intel-" + state.scope + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderMasterTable() {
    var wrap = document.getElementById("ri-master");
    if (!wrap) return;

    var baseList = state.scope === "siena" ? state.refRowsSiena : state.refRowsAll;
    var q = state.search.trim().toLowerCase();
    var filtered = baseList.filter(function (r) {
      if (state.styleFilter !== "all" && whistleTier(r.foulsPer40).key !== state.styleFilter) {
        return false;
      }
      if (!q) return true;
      if (r.name.toLowerCase().indexOf(q) !== -1) return true;
      return r.gameLogs.some(function (g) {
        return g.hName.toLowerCase().indexOf(q) !== -1 || g.aName.toLowerCase().indexOf(q) !== -1;
      });
    });

    filtered.sort(function (a, b) {
      var av = sortVal(a, state.sortBy);
      var bv = sortVal(b, state.sortBy);
      if (state.sortBy === "name") {
        return state.sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      }
      if (av !== bv) return state.sortDir === "asc" ? av - bv : bv - av;
      if (b.games !== a.games) return b.games - a.games;
      return b.foulsPer40 - a.foulsPer40;
    });

    function th(key, label, right, tip, sub) {
      var active = state.sortBy === key;
      var arrow = active ? (state.sortDir === "desc" ? " &#9662;" : " &#9652;") : "";
      var titleAttr = tip ? ' title="' + esc(tip) + '"' : '';
      var subHtml = sub ? '<span class="ri-th-sub">' + esc(sub) + '</span>' : '';
      return '<th class="' + (right ? "is-right " : "") + (active ? "is-sorted" : "") + '" data-ri-sort="' + key + '"' + titleAttr + '>' + label + arrow + subHtml + '</th>';
    }

    var rowsHtml = filtered.map(function (r) {
      var isSel = r.name === state.selectedRef;
      var wLbl = whistleLabel(r.foulsPer40);
      var sieWinTxt = r.sienaGames > 0 ? r.sienaW + "-" + r.sienaL + " (" + r.sienaWinPct.toFixed(0) + "%)" : "—";
      var sieWinCls = r.sienaWinPct >= 60 ? "ri-pos" : (r.sienaWinPct >= 0 && r.sienaWinPct < 45 ? "ri-neg" : "");
      var fEdgeTxt = r.sienaFoulEdge != null ? (r.sienaFoulEdge >= 0 ? "+" : "") + r.sienaFoulEdge.toFixed(1) : "—";
      var fEdgeCls = r.sienaFoulEdge == null ? "ri-muted" : (r.sienaFoulEdge >= 1 ? "ri-pos" : (r.sienaFoulEdge <= -1 ? "ri-neg" : ""));
      var hbTxt = (r.homeFoulBias >= 0 ? "+" : "") + r.homeFoulBias.toFixed(1);
      var hbCls = r.homeFoulBias >= 1.5 ? "ri-pos" : (r.homeFoulBias <= -1.5 ? "ri-neg" : "ri-muted");
      var ouDec = r.overW + r.underW;
      var ouTxt = ouDec ? r.overW + "-" + r.underW + " (" + r.overPct.toFixed(0) + "% O)" : "—";

      var subLine = state.scope === "siena" && r.maacTotalGames > r.games
        ? 'Lead ' + r.leadGames + 'x &middot; ' + r.maacTotalGames + 'G MAAC (' + r.maacBaselineFouls40.toFixed(1) + ' F/40)'
        : 'Lead R1 ' + r.leadGames + 'x &middot; ' + r.secPerFoul.toFixed(0) + 's/foul';

      return (
        '<tr class="is-clickable ' + (isSel ? "is-selected" : "") + '" data-ri-ref="' + esc(r.name) + '">' +
        '  <td><span class="ri-ref-main">' + esc(r.name) + styleTagHtml(r.foulsPer40) + '</span><span class="ri-ref-sub">' + subLine + '</span></td>' +
        '  <td class="is-right ri-num">' + r.games + '</td>' +
        '  <td class="is-right ri-num ' + sieWinCls + '">' + sieWinTxt + '</td>' +
        '  <td class="is-right ri-num">' + r.foulsPer40.toFixed(1) + '<span class="ri-ref-sub ' + wLbl.cls + '">' + esc((wLbl.txt.match(/\([^)]+\)/) || [""])[0]) + ' vs MAAC</span></td>' +
        '  <td class="is-right ri-num">' + r.f1hAvg.toFixed(1) + ' / ' + r.f2hAvg.toFixed(1) + ' / <strong>' + r.fCrunchAvg.toFixed(1) + '</strong></td>' +
        '  <td class="is-right ri-num">' + r.ftaPer40.toFixed(1) + '<span class="ri-ref-sub">' + r.ftRate.toFixed(0) + '% FTR</span></td>' +
        '  <td class="is-right ri-num ' + fEdgeCls + '">' + fEdgeTxt + (r.sienaFtaEdge != null ? '<span class="ri-ref-sub">' + (r.sienaFtaEdge >= 0 ? "+" : "") + r.sienaFtaEdge.toFixed(1) + ' FTA</span>' : '') + '</td>' +
        '  <td class="is-right ri-num ' + hbCls + '">' + hbTxt + '</td>' +
        '  <td class="is-right ri-num">' + (r.techs > 0 ? '<span class="ri-warn">' + r.techs + 'T</span>' : '0T') + ' / ' + r.flagrants + 'F</td>' +
        '  <td class="is-right ri-num">' + r.foulOuts + ' <span class="ri-muted">(' + r.foulTroublePerG.toFixed(1) + 'x 4PF)</span></td>' +
        '  <td class="is-right ri-num">' + ouTxt + '</td>' +
        '</tr>'
      );
    }).join("");

    // Dossier Drilldown for selectedRef
    var selObj = state.selectedRef
      ? (baseList.find(function (r) { return r.name === state.selectedRef; }) || findRefInfo(state.selectedRef))
      : null;

    var dossierHtml = "";
    if (selObj) {
      var fullObj = findRefInfo(selObj.name) || selObj;
      var logRows = fullObj.gameLogs.map(function (g) {
        var isSie = g.hId === SIENA_ID || g.aId === SIENA_ID;
        var sHome = g.hId === SIENA_ID;
        var sc = 40 / Math.max(40, g.gameMins);
        var totF40 = ((g.hFouls + g.aFouls) * sc).toFixed(1);
        var crewStr = g.offs.map(function (o) {
          return o.name === fullObj.name ? '<strong>' + esc(o.name) + '</strong>' : '<button type="button" class="ri-ref-link" data-ri-ref-jump="' + esc(o.name) + '">' + esc(o.name) + '</button>';
        }).join(" &middot; ");

        var fTxt = isSie
          ? (sHome ? g.hFouls + "-" + g.aFouls : g.aFouls + "-" + g.hFouls) + ' (' + totF40 + '/40)'
          : g.aFouls + "-" + g.hFouls + ' (' + totF40 + '/40)';

        var ftaTxt = isSie
          ? (sHome ? g.hFta + "-" + g.aFta : g.aFta + "-" + g.hFta)
          : g.aFta + "-" + g.hFta;

        return (
          '<tr class="' + (isSie ? "is-selected" : "") + '">' +
          '  <td class="ri-num">' + esc(fmtDateShort(g.date)) + '</td>' +
          '  <td><strong>' + esc(g.aName) + ' @ ' + esc(g.hName) + '</strong>' + (isSie ? ' &middot; <span class="ri-warn">SIENA</span>' : '') + '</td>' +
          '  <td class="ri-num">' + g.aScore + '-' + g.hScore + (g.otCount ? ' OT' : '') + '</td>' +
          '  <td class="ri-num">' + fTxt + '</td>' +
          '  <td class="ri-num">' + ftaTxt + '</td>' +
          '  <td class="ri-num">' + g.f1h + ' / ' + g.f2h + ' / ' + g.fCrunch + '</td>' +
          '  <td class="ri-num">' + g.techs + 'T / ' + g.flagrants + 'F / ' + g.foulOuts.length + ' FO</td>' +
          '  <td>' + crewStr + '</td>' +
          '</tr>'
        );
      }).join("");

      var coText = fullObj.coList.slice(0, 6).map(function (c) {
        return '<li><button type="button" class="ri-ref-link" data-ri-ref-jump="' + esc(c.name) + '">' + esc(c.name) + '</button> &middot; <span class="ri-num">' + c.count + '</span> game(s) together</li>';
      }).join("");

      var discItems = []
        .concat(fullObj.techNotes.map(function (t) { return "Tech/Flagrant: " + t; }))
        .concat(fullObj.foulOutList.map(function (f) { return "Fouled Out (5 PF): " + f; }));

      var refTier = whistleTier(fullObj.foulsPer40);
      var refScoutingSentence =
        "<strong>What to expect:</strong> " +
        buildTakeawayText({
          fouls40: fullObj.foulsPer40,
          homeBias: fullObj.homeFoulBias,
          crunchAvg: fullObj.fCrunchAvg,
          sampleGames: fullObj.games
        }) +
        (fullObj.sienaGames > 0
          ? " Siena is <strong>" + fullObj.sienaW + "-" + fullObj.sienaL + "</strong> in " + fullObj.sienaGames + " tracked game" + (fullObj.sienaGames === 1 ? "" : "s") + " with this official."
          : " Has not worked a Siena game yet this season.");

      dossierHtml =
        '<div class="ri-dossier" id="ri-dossier-anchor">' +
        '  <div class="ri-sec-head">' +
        '    <div>' +
        '      <h3 class="ri-sec-title">WHISTLE DOSSIER: ' + esc(fullObj.name.toUpperCase()) + styleTagHtml(fullObj.foulsPer40) + '</h3>' +
        '      <div class="ri-sec-sub">Full ' + SEASON + ' MAAC database profile &middot; ' + fullObj.games + ' games (' + fullObj.sienaGames + ' Siena) &middot; ' + fullObj.possPer40.toFixed(1) + ' avg possessions/40</div>' +
        '    </div>' +
        '  </div>' +
        buildWhistleMeterHtml({
          kicker: refTier.label.toUpperCase() + " PROFILE",
          fouls40: fullObj.foulsPer40,
          homeBias: fullObj.homeFoulBias,
          crunchAvg: fullObj.fCrunchAvg,
          sampleGames: fullObj.games
        }) +
        '  <div class="ri-scouting-blurb">' + refScoutingSentence + '</div>' +
        '  <div class="ri-dossier-meta ri-num">' +
        '    <span>Lead R1: ' + fullObj.leadGames + 'x</span><span>&middot;</span>' +
        '    <span>Fouls/40: ' + fullObj.foulsPer40.toFixed(1) + ' (MAAC ' + state.maacAvgFouls40.toFixed(1) + ')</span><span>&middot;</span>' +
        '    <span>Whistle Pace: 1 every ' + fullObj.secPerFoul.toFixed(0) + 's</span><span>&middot;</span>' +
        '    <span>Home Foul Bias: ' + (fullObj.homeFoulBias >= 0 ? "+" : "") + fullObj.homeFoulBias.toFixed(1) + ' (' + esc(homeBiasPlain(fullObj.homeFoulBias)) + ')</span><span>&middot;</span>' +
        '    <span>Home FTA Bias: ' + (fullObj.homeFtaBias >= 0 ? "+" : "") + fullObj.homeFtaBias.toFixed(1) + '</span>' +
        '  </div>' +
        '  <div class="ri-dossier-notes">' +
        '    <div class="ri-note-box">' +
        '      <h4>TECHNICALS, FLAGRANTS &amp; FOUL-OUTS LOG</h4>' +
        '      ' + (discItems.length ? '<ul class="ri-note-list">' + discItems.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join("") + '</ul>' : '<div class="ri-muted">Zero technicals, flagrants, or 5-foul disqualifications across ' + fullObj.games + ' tracked games.</div>') +
        '    </div>' +
        '    <div class="ri-note-box">' +
        '      <h4>MOST FREQUENT CO-OFFICIALS &amp; CREW PAIRINGS</h4>' +
        '      ' + (coText ? '<ul class="ri-note-list">' + coText + '</ul>' : '<div class="ri-muted">No repeat co-officials yet.</div>') +
        '    </div>' +
        '  </div>' +
        '  <div class="ri-table-wrap"><table class="ri-table">' +
        '    <thead><tr><th>DATE</th><th>MATCHUP</th><th>SCORE</th><th>FOULS (TOT/40)</th><th>FTA</th><th title="Fouls in 1st half, 2nd half, and final 5 minutes">1H / 2H / &le;5m</th><th title="Technicals, Flagrants, and 5-foul disqualifications">TECH / FLAG / FO</th><th>CREW</th></tr></thead>' +
        '    <tbody>' + logRows + '</tbody>' +
        '  </table></div>' +
        '</div>';
    }

    wrap.innerHTML =
      '<div class="ri-sec-head">' +
      '  <div>' +
      '    <h2 class="ri-sec-title">REFEREE WHISTLE LEADERBOARD &amp; SCOUTING MATRIX</h2>' +
      '    <div class="ri-sec-sub">' + (state.scope === "siena" ? "Showing " + filtered.length + " of " + state.refRowsSiena.length + " officials who worked Siena games" : "Full MAAC database: " + filtered.length + " of " + state.refRowsAll.length + " officials across " + state.allDigests.length + " games") + ' &middot; Hover dotted headers for plain-English definitions &middot; Click any row for dossier</div>' +
      '  </div>' +
      '  <button type="button" class="ri-btn" id="ri-export-csv">Download CSV</button>' +
      '</div>' +
      '<div class="ri-toolbar">' +
      '  <div class="ri-toolbar-left">' +
      '    <div class="ri-seg">' +
      '      <button type="button" class="ri-tab ' + (state.scope === "siena" ? "is-active" : "") + '" data-ri-scope="siena">Siena Refs (' + state.refRowsSiena.length + ')</button>' +
      '      <button type="button" class="ri-tab ' + (state.scope === "all" ? "is-active" : "") + '" data-ri-scope="all">All MAAC Refs (' + state.refRowsAll.length + ')</button>' +
      '    </div>' +
      '    <div class="ri-seg">' +
      '      <button type="button" class="ri-tab ' + (state.styleFilter === "all" ? "is-active" : "") + '" data-ri-style="all">All Styles</button>' +
      '      <button type="button" class="ri-tab ' + (state.styleFilter === "tight" ? "is-active" : "") + '" data-ri-style="tight">Tight</button>' +
      '      <button type="button" class="ri-tab ' + (state.styleFilter === "balanced" ? "is-active" : "") + '" data-ri-style="balanced">Balanced</button>' +
      '      <button type="button" class="ri-tab ' + (state.styleFilter === "loose" ? "is-active" : "") + '" data-ri-style="loose">Let \'Em Play</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="ri-search-wrap">' +
      '    <input type="search" id="ri-search-input" class="ri-input" placeholder="Search referee or opponent..." value="' + esc(state.search) + '" />' +
      '  </div>' +
      '</div>' +
      '<div class="ri-table-wrap"><table class="ri-table">' +
      '  <thead><tr>' +
      th("name", "REFEREE", false, "Click any referee to open their full plain-English scouting report & game log", "With whistle style tag") +
      th("games", "G", true, "Games tracked in this view") +
      th("sienaWinPct", "SIENA W-L", true, "Siena's win-loss record with this official") +
      th("foulsPer40", "FOULS / 40", true, "Combined fouls per 40 regulation minutes (adjusts for overtime)", "Whistle pace") +
      th("fCrunchAvg", "1H / 2H / &le;5m", true, "Average fouls called in 1st half, 2nd half, and final 5 minutes", "Final 5 min bold") +
      th("ftaPer40", "FTA / 40", true, "Combined free-throw attempts per 40 minutes and % of FG attempts", "Free throws") +
      th("sienaFoulEdge", "SIE FOUL +/-", true, "Opponent fouls minus Siena fouls. Positive = Siena got fewer fouls called on them", "Siena edge") +
      th("homeFoulBias", "HOME BIAS", true, "Positive = fewer fouls called on home team vs. road team (home advantage)", "+ Home / - Road") +
      th("techs", "TECH / FLAG", true, "Technical fouls (T) and flagrant fouls (F) called") +
      th("foulOuts", "FOUL-OUTS", true, "Players disqualified with 5 fouls, plus players reaching 4 fouls per game", "5 PF (4 PF/G)") +
      th("overPct", "O / U", true, "Game scoring total vs. Vegas Over/Under closing line", "Over %") +
      '  </tr></thead>' +
      '  <tbody>' + (rowsHtml || '<tr><td colspan="11" class="ri-loading">No officials match your current filters.</td></tr>') + '</tbody>' +
      '</table></div>' +
      dossierHtml;

    Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-scope]"), function (b) {
      b.addEventListener("click", function () {
        state.scope = b.getAttribute("data-ri-scope") || "siena";
        state.sortBy = state.scope === "siena" ? "sienaGames" : "games";
        renderMasterTable();
      });
    });

    Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-style]"), function (b) {
      b.addEventListener("click", function () {
        state.styleFilter = b.getAttribute("data-ri-style") || "all";
        renderMasterTable();
      });
    });

    var sInput = document.getElementById("ri-search-input");
    if (sInput) {
      sInput.addEventListener("input", function () {
        state.search = sInput.value;
        renderMasterTable();
        var reInput = document.getElementById("ri-search-input");
        if (reInput) {
          reInput.focus();
          reInput.setSelectionRange(reInput.value.length, reInput.value.length);
        }
      });
    }

    Array.prototype.forEach.call(wrap.querySelectorAll("th[data-ri-sort]"), function (thEl) {
      thEl.addEventListener("click", function () {
        var k = thEl.getAttribute("data-ri-sort");
        if (state.sortBy === k) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
        else {
          state.sortBy = k;
          state.sortDir = k === "name" ? "asc" : "desc";
        }
        renderMasterTable();
      });
    });

    Array.prototype.forEach.call(wrap.querySelectorAll("tr[data-ri-ref]"), function (trEl) {
      trEl.addEventListener("click", function () {
        state.selectedRef = trEl.getAttribute("data-ri-ref");
        renderMasterTable();
      });
    });

    Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-ref-jump]"), function (btnEl) {
      btnEl.addEventListener("click", function (ev) {
        ev.stopPropagation();
        state.selectedRef = btnEl.getAttribute("data-ri-ref-jump");
        renderMasterTable();
      });
    });

    var expBtn = document.getElementById("ri-export-csv");
    if (expBtn) {
      expBtn.addEventListener("click", function () {
        exportCsv(filtered);
      });
    }
  }

  function renderSienaGamesLog() {
    var wrap = document.getElementById("ri-games");
    if (!wrap) return;

    var sg = state.sienaGameDigests;
    if (!sg.length) {
      wrap.innerHTML = '<div class="ri-loading">Loading Siena game flow log...</div>';
      return;
    }

    var rowsHtml = sg.map(function (g) {
      var sHome = g.hId === SIENA_ID;
      var sScore = sHome ? g.hScore : g.aScore;
      var oScore = sHome ? g.aScore : g.hScore;
      var opp = sHome ? g.aName : g.hName;
      var sF = sHome ? g.hFouls : g.aFouls;
      var oF = sHome ? g.aFouls : g.hFouls;
      var sFta = sHome ? g.hFta : g.aFta;
      var oFta = sHome ? g.aFta : g.hFta;
      var fDiff = oF - sF;
      var win = sScore > oScore;
      var sc = 40 / Math.max(40, g.gameMins);
      var poss40 = (g.poss * sc).toFixed(1);

      var crewHtml = g.offs.map(function (o, idx) {
        return (idx === 0 ? "R1: " : "") + '<button type="button" class="ri-ref-link" data-ri-game-ref="' + esc(o.name) + '">' + esc(o.name) + '</button>';
      }).join("<br/>");

      var ouStr = g.ouLine != null
        ? (g.hScore + g.aScore) + " (" + g.ouRes + " vs " + g.ouLine.toFixed(1) + ")"
        : String(g.hScore + g.aScore);

      var gF40 = (sF + oF) * sc;
      return (
        '<tr>' +
        '  <td class="ri-num">' + esc(fmtDateShort(g.date)) + '</td>' +
        '  <td><strong>' + (sHome ? "vs " : "@ ") + esc(opp) + '</strong><span class="ri-ref-sub ri-num ' + (win ? "ri-pos" : "ri-neg") + '">' + (win ? "W " : "L ") + sScore + '-' + oScore + (g.otCount ? ' OT' : '') + '</span></td>' +
        '  <td>' + crewHtml + '</td>' +
        '  <td class="is-right ri-num">' + (sF + oF) + styleTagHtml(gF40) + '<span class="ri-ref-sub ' + (fDiff >= 0 ? "ri-pos" : "ri-neg") + '">SIE ' + sF + ' / Opp ' + oF + ' (' + (fDiff >= 0 ? "+" : "") + fDiff + ')</span></td>' +
        '  <td class="is-right ri-num">' + (sFta + oFta) + '<span class="ri-ref-sub">SIE ' + sFta + ' / Opp ' + oFta + '</span></td>' +
        '  <td class="is-right ri-num">' + g.f1h + ' / ' + g.f2h + ' / <strong>' + g.fCrunch + '</strong></td>' +
        '  <td class="is-right ri-num">' + poss40 + '</td>' +
        '  <td class="is-right ri-num">' + (g.techs ? '<span class="ri-warn">' + g.techs + 'T</span>' : '0T') + ' / ' + g.flagrants + 'F / ' + g.foulOuts.length + ' FO' +
          (g.techNotes.length ? '<span class="ri-ref-sub">' + esc(g.techNotes[0]) + '</span>' : '') + '</td>' +
        '  <td class="is-right ri-num">' + esc(ouStr) + '</td>' +
        '</tr>'
      );
    }).join("");

    wrap.innerHTML =
      '<div class="ri-sec-head">' +
      '  <div>' +
      '    <h2 class="ri-sec-title">SIENA CREW-BY-CREW GAME FLOW LOG (' + sg.length + ' GAMES)</h2>' +
      '    <div class="ri-sec-sub">Every Siena officiating crew tagged by game style (Tight / Balanced / Let \'Em Play) with full splits</div>' +
      '  </div>' +
      '</div>' +
      '<div class="ri-table-wrap"><table class="ri-table">' +
      '  <thead><tr>' +
      '    <th>DATE</th><th>MATCHUP &amp; SCORE</th><th>CREW (R1 / U1 / U2)</th>' +
      '    <th class="is-right" title="Total fouls and game whistle style (normalized to 40 min)">FOULS &amp; STYLE</th><th class="is-right" title="Combined free-throw attempts">FTA</th>' +
      '    <th class="is-right" title="Fouls in 1st half, 2nd half, and final 5 minutes">1H / 2H / &le;5m</th><th class="is-right" title="Estimated pace: possessions per 40 minutes">POSS/40</th>' +
      '    <th class="is-right" title="Technicals (T), Flagrants (F), and 5-foul disqualifications (FO)">TECH / FLAG / FO</th><th class="is-right" title="Combined points vs. Vegas Over/Under total">TOTAL (O/U)</th>' +
      '  </tr></thead>' +
      '  <tbody>' + rowsHtml + '</tbody>' +
      '</table></div>';

    Array.prototype.forEach.call(wrap.querySelectorAll("[data-ri-game-ref]"), function (b) {
      b.addEventListener("click", function () {
        selectRefAndScroll(b.getAttribute("data-ri-game-ref"));
      });
    });
  }

  function updateFooterStatus() {
    var el = document.getElementById("ri-db-status");
    if (!el) return;
    if (state.loadingFullMaac) {
      el.textContent = "Loaded " + state.sienaGameDigests.length + " Siena games · Expanding full MAAC database...";
    } else {
      el.textContent = "Database ready · " + state.allDigests.length + " MAAC games · " + state.refRowsAll.length + " officials tracked";
    }
  }

  function renderAll() {
    renderNextCrewBanner();
    renderFanGuide();
    renderKpis();
    renderSimulator();
    renderMasterTable();
    renderSienaGamesLog();
    updateFooterStatus();
  }

  function boot() {
    state.root = ensureRoot();
    if (!state.root) return;
    renderShell();
    renderNextCrewBanner();
    renderFanGuide();
    loadAllData();

    window.SHRefIntel = {
      getStatus: function () {
        return {
          hasNextGame: Boolean(state.nextSienaGame),
          nextGame: state.nextSienaGame ? {
            id: state.nextSienaGame.id,
            name: state.nextSienaGame.shortName,
            date: state.nextSienaGame.date
          } : null,
          nextCrewCount: state.nextCrew.length,
          sienaGames: state.sienaGameDigests.length,
          maacGames: state.allDigests.length,
          officials: state.refRowsAll.length,
          loadingFullMaac: state.loadingFullMaac,
          tailEvents: state.sienaEventsDebug
        };
      }
    };

    // Auto-check live/upcoming crew every 45s near tipoff
    window.setInterval(function () {
      if (!state.nextSienaGame || state.nextCrew.length) return;
      var ts = Date.parse(state.nextSienaGame.date || "");
      var now = Date.now();
      if (isFinite(ts) && now >= ts - 90 * 60000 && now <= ts + 4 * 3600000) {
        fetchJson(SUMMARY_BASE + encodeURIComponent(state.nextSienaGame.id))
          .then(function (sum) {
            var offs = (sum && sum.gameInfo && sum.gameInfo.officials) || [];
            if (offs.length) {
              state.nextCrew = offs.map(function (o, idx) {
                return { name: normName(o.displayName || o.fullName || ""), order: Number(o.order) || idx + 1 };
              }).filter(function (o) { return Boolean(o.name); });
              if (!state.simUserEdited) {
                state.simRefs = [
                  (state.nextCrew[0] && state.nextCrew[0].name) || "",
                  (state.nextCrew[1] && state.nextCrew[1].name) || "",
                  (state.nextCrew[2] && state.nextCrew[2].name) || ""
                ];
                renderSimulator();
              }
              renderNextCrewBanner();
            }
          })
          .catch(function () {});
      }
    }, 45000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
