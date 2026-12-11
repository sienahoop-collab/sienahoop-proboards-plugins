/*
 * SIENAHOOP — PREGAME INTELLIGENCE: ADVANCED MATCHUP ANALYSIS
 * Version 2.0.6
 *
 * Replace the existing Pregame Intelligence analysis-engine/suite component
 * with this file. Do NOT replace the Command Center / ESPN schedule plugin.
 * This module consumes SienaHoopCommandCenter.getCurrentGame() and
 * getSeasonResults(), and retrieves opponent recent schedules/game summaries
 * directly from ESPN without changing the Command Center schedule engine.
 *
 * Existing panel IDs supported:
 *   sh-pregame-keys, sh-pregame-series,
 *   sh-pregame-last-five, sh-pregame-first-five
 *
 * The Predictor intentionally withholds win percentages until a properly
 * time-ordered historical backtest and calibration dataset is available.
 */
(function () {
  "use strict";

  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

if (window.SienaHoopPregameSuite &&
      window.SienaHoopPregameSuite.version === "2.0.8") return;
  
  var ROOT = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";
  var SIENA_ID = "2561";
  var SEASON = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);
  var CACHE = Object.create(null);
  var DATA = null;
  var timer = null;
  var running = false;
  var attempts = 0;
  var REFRESH_MS = 5 * 60 * 1000;

  function el(id) { return document.getElementById(id); }
  function text(v) { return String(v == null ? "" : v); }
  function esc(v) {
    return text(v).replace(/[&<>"']/g, function (c) {
      return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c];
    });
  }
  function num(v) {
    if (v == null || v === "") return null;
    var n = Number(String(v).replace(/%|,/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  function avg(values) {
    var clean = values.filter(function (v) { return Number.isFinite(v); });
    return clean.length ? clean.reduce(function (a, b) { return a + b; }, 0) / clean.length : null;
  }
  function fmt(v, digits) { return Number.isFinite(v) ? v.toFixed(digits == null ? 1 : digits) : "—"; }
  function signed(v) { return Number.isFinite(v) ? (v > 0 ? "+" : "") + fmt(v, 1) : "—"; }
  function dateText(value) {
    if (!value) return "";
    var d = new Date(value);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month:"long", day:"numeric", year:"numeric", timeZone:"America/New_York" });
  }
  function stateOf(game) {
    // ESPN team schedules commonly place status under competitions[0],
    // while scoreboard/event payloads may place it at the event root.
    var competition = game && game.competitions && game.competitions[0];
    var status = game && game.status || competition && competition.status || null;
    var type = status && status.type || {};
    if (type.state) return type.state;
    if (type.completed === true || status && status.completed === true) return "post";
    if (type.name && /final|completed/i.test(type.name)) return "post";
    if (type.name && /in.?progress|halftime/i.test(type.name)) return "in";
    return "";
  }
  function getTeams(game) {
    return game && game.competitions && game.competitions[0] && game.competitions[0].competitors || [];
  }
  function isSiena(t) {
    var team = t && (t.team || t);
    return String(team && team.id || "") === SIENA_ID || /siena/i.test(text(team && (team.displayName || team.name)));
  }
  function teamId(t) { return String(t && t.team && t.team.id || t && t.id || ""); }
  function teamName(t) {
    var x = t && (t.team || t);
    return x && (x.shortDisplayName || x.displayName || x.name) || "Opponent";
  }
  function cacheFetch(key, url) {
    if (CACHE[key]) return CACHE[key];
    CACHE[key] = fetch(url, { credentials:"omit", cache:"no-store" }).then(function (r) {
      if (!r.ok) throw new Error("ESPN request failed: " + r.status);
      return r.json();
    }).catch(function (e) { delete CACHE[key]; throw e; });
    return CACHE[key];
  }
  function scheduleUrl(id, season) {
    return ROOT + "teams/" + encodeURIComponent(id) + "/schedule?season=" + (season || SEASON);
  }
  function summaryUrl(id) { return ROOT + "summary?event=" + encodeURIComponent(id); }
  function eventCompetitors(event) {
    return event && event.competitions && event.competitions[0] && event.competitions[0].competitors || [];
  }
  function parseEvent(event, id) {
    var competitors = eventCompetitors(event);
    var own = competitors.find(function (t) { return teamId(t) === String(id); });
    var other = competitors.find(function (t) { return teamId(t) !== String(id); });
    if (!own || !other || stateOf(event) !== "post") return null;
    // ESPN schedule competitors return scores as objects, e.g. {value:75, displayValue:"75"}.
    // Accept both that shape and scalar scores from other ESPN payloads.
    var ownScore = own.score && typeof own.score === "object"
      ? (own.score.value != null ? own.score.value : own.score.displayValue)
      : own.score;
    var otherScore = other.score && typeof other.score === "object"
      ? (other.score.value != null ? other.score.value : other.score.displayValue)
      : other.score;
    var score = num(ownScore), against = num(otherScore);
    if (score == null || against == null) return null;
    var records = other.records || [];
    var overall = records.find(function(r){return r.type === "total" || /overall/i.test(text(r.name));}) || records[0];
    var summary = text(overall && overall.summary || "");
    var match = summary.match(/(\d+)\s*-\s*(\d+)/);
    var opponentWinPct = match ? Number(match[1]) / Math.max(1, Number(match[1]) + Number(match[2])) : null;
    return {
      id:String(event.id), date:event.date || "", opponentId:teamId(other),
      opponent:teamName(other), score:score, against:against,
      margin:score-against, won:score>against,
      homeAway:own.homeAway || "unknown", opponentWinPct:opponentWinPct, event:event
    };
  }
  function statValue(team, aliases) {
    var stats = team && team.statistics || [];
    for (var i=0; i<stats.length; i++) {
      var s = stats[i] || {};
      var keys = [s.name, s.abbreviation, s.displayName, s.label].map(function (x) { return text(x).toLowerCase(); });
      for (var j=0; j<aliases.length; j++) {
        if (keys.indexOf(text(aliases[j]).toLowerCase()) !== -1) {
          var v = num(s.displayValue != null ? s.displayValue : s.value);
          if (v != null) return v;
        }
      }
    }
    return null;
  }
  function findTeamStats(summary, id) {
    var teams = summary && summary.boxscore && summary.boxscore.teams || [];
    return teams.find(function (t) { return teamId(t) === String(id); }) || null;
  }
  function statsFromSummary(summary, id) {
    var team = findTeamStats(summary, id);
    if (!team) return {};
    return {
      ppg:statValue(team,["avgPoints","pointsPerGame","points"]),
      papg:statValue(team,["avgPointsAgainst","pointsAllowed","opponentPointsPerGame"]),
      rebounds:statValue(team,["avgRebounds","totalRebounds","rebounds"]),
      offensiveRebounds:statValue(team,["avgOffensiveRebounds","offensiveRebounds"]),
      turnovers:statValue(team,["avgTotalTurnovers","totalTurnovers","turnovers"]),
      steals:statValue(team,["avgSteals","steals"]),
      assists:statValue(team,["avgAssists","assists"]),
      fg:statValue(team,["fieldGoalPct","fieldGoalPercentage","fgPct"]),
      three:statValue(team,["threePointFieldGoalPct","threePointFieldGoalPercentage","threePointPct"]),
      ft:statValue(team,["freeThrowPct","freeThrowPercentage"]),
      ortg:statValue(team,["offensiveEfficiency","offensiveRating","avgOffensiveRating"]),
      drtg:statValue(team,["defensiveEfficiency","defensiveRating","avgDefensiveRating"]),
      tempo:statValue(team,["tempo","pace","avgPossessions"])
    };
  }
  function getRecordFromSchedule(schedule, id) {
    var events = schedule && (schedule.events || schedule.items) || [];
    return events.map(function (e) { return parseEvent(e, id); }).filter(Boolean)
      .sort(function (a,b) { return new Date(b.date)-new Date(a.date); });
  }

function summarizeSiteSplit(list) {
    var arr = Array.isArray(list) ? list : [];
    var wins = arr.filter(function (g) { return g.won; }).length;
    return {
      games: arr.length,
      wins: wins,
      losses: arr.length - wins,
      ppg: avg(arr.map(function (g) { return g.score; })),
      papg: avg(arr.map(function (g) { return g.against; })),
      margin: avg(arr.map(function (g) { return g.margin; }))
    };
  }

  function computeStreak(allCompleted) {
    if (!allCompleted || !allCompleted.length) return "";
    var firstWon = allCompleted[0].won;
    var count = 0;
    for (var i = 0; i < allCompleted.length; i++) {
      if (allCompleted[i].won === firstWon) count++;
      else break;
    }
    return (firstWon ? "W" : "L") + count;
  }

async function getRecentTeam(id, cutoffDate) {
    var schedule = await cacheFetch("schedule:"+id, scheduleUrl(id));
    var cutoff = easternDateKey(cutoffDate);
    var allCompleted = getRecordFromSchedule(schedule, id).filter(function (g) {
      return !cutoff || easternDateKey(g.date) < cutoff;
    });
    var games = allCompleted.slice(0,5);

    var detailed = await Promise.all(games.map(async function (g) {
      try {
        var summary = await cacheFetch("summary:"+g.id, summaryUrl(g.id));
        var t = statsFromSummary(summary, id);
        return Object.assign({}, g, { gameStats:t });
      } catch (e) {
        return Object.assign({}, g, { gameStats:{} });
      }
    }));

    var ownStats = detailed.map(function (g) { return g.gameStats; });
    var seasonHomeList = allCompleted.filter(function (g) { return g.homeAway === "home"; });
    var seasonAwayList = allCompleted.filter(function (g) { return g.homeAway === "away"; });

    return {
      teamId:String(id),
      games:detailed,
      allGames:allCompleted.map(function (g) {
        return {
          id: g.id, date: g.date, opponentId: g.opponentId, opponent: g.opponent,
          score: g.score, against: g.against, margin: g.margin, won: g.won, homeAway: g.homeAway
        };
      }),
      completedGames:allCompleted.length,
      streak:computeStreak(allCompleted),

      seasonPpg:avg(allCompleted.map(function (g) { return g.score; })),
      seasonPapg:avg(allCompleted.map(function (g) { return g.against; })),
      seasonMargin:avg(allCompleted.map(function (g) { return g.margin; })),
      seasonGames:allCompleted.length,
      seasonHome:summarizeSiteSplit(seasonHomeList),
      seasonAway:summarizeSiteSplit(seasonAwayList),

      record:{
        wins:detailed.filter(function (g) { return g.won; }).length,
        losses:detailed.filter(function (g) { return !g.won; }).length
      },
      ppg:avg(detailed.map(function (g) { return g.score; })),
      papg:avg(detailed.map(function (g) { return g.against; })),
      margin:avg(detailed.map(function (g) { return g.margin; })),
      rebounds:avg(ownStats.map(function (s) { return s.rebounds; })),
      turnovers:avg(ownStats.map(function (s) { return s.turnovers; })),
      fg:avg(ownStats.map(function (s) { return s.fg; })),
      three:avg(ownStats.map(function (s) { return s.three; })),
      home:detailed.filter(function (g) { return g.homeAway === "home"; }),
      away:detailed.filter(function (g) { return g.homeAway === "away"; }),
      opponentStrength:avg(detailed.map(function(g){return g.opponentWinPct;}))
    };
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

async function getPregameScheduleStrength(teamIdValue, targetDate) {
  var cutoff = easternDateKey(targetDate);
  if (!cutoff) return null;

  var schedule = await cacheFetch(
    "schedule:" + teamIdValue,
    scheduleUrl(teamIdValue)
  );

  var teamGames = getRecordFromSchedule(schedule, teamIdValue)
    .filter(function (g) {
      return easternDateKey(g.date) < cutoff;
    });

  var opponentIds = [];
  teamGames.forEach(function (g) {
    if (g.opponentId && opponentIds.indexOf(g.opponentId) === -1) {
      opponentIds.push(g.opponentId);
    }
  });

  var opponentSchedules = Object.create(null);

  await Promise.all(opponentIds.map(async function (id) {
    try {
      var data = await cacheFetch(
        "schedule:" + id,
        scheduleUrl(id)
      );
      opponentSchedules[id] = getRecordFromSchedule(data, id);
    } catch (e) {
      opponentSchedules[id] = [];
    }
  }));

  var strengths = [];

  teamGames.forEach(function (game) {
    var gameDate = easternDateKey(game.date);
    var opponentGames = opponentSchedules[game.opponentId] || [];

    var priorOpponentGames = opponentGames.filter(function (g) {
      return easternDateKey(g.date) < gameDate;
    });

    if (!priorOpponentGames.length) return;

    var wins = priorOpponentGames.filter(function (g) {
      return g.won;
    }).length;

    strengths.push(wins / priorOpponentGames.length);
  });

  if (!strengths.length) return null;

  return strengths.reduce(function (sum, value) {
    return sum + value;
  }, 0) / strengths.length;
}


  
  function getSeasonResults() {
    var list = window.SienaHoopCommandCenter && window.SienaHoopCommandCenter.getSeasonResults
      ? window.SienaHoopCommandCenter.getSeasonResults() : window.sienaSeasonResults || [];
    return Array.isArray(list) ? list.slice() : [];
  }
  function seasonStatsFromDom() {
    var rows = Array.prototype.slice.call(document.querySelectorAll("#sh-command-stat-comparison .sh-stat-row"));
    var out = {};
    rows.forEach(function (row) {
      var label = row.querySelector(".sh-stat-label");
      var vals = row.querySelectorAll(".sh-stat-value");
      if (!label || vals.length < 2) return;
      var key = text(label.textContent).toLowerCase();
      out[key] = { siena:num(vals[0].textContent), opponent:num(vals[1].textContent) };
    });
    return out;
}

  function readDomPlayersToWatch(sienaName, opponentName) {
    var panel = el("sh-command-players-to-watch");
    if (!panel) return [];
    var teams = panel.querySelectorAll(".sh-pw-team");
    var out = [];
    Array.prototype.forEach.call(teams, function (teamEl) {
      var tName = text(teamEl.querySelector(".sh-pw-team-name"));
      var isSienaTeam = /siena/i.test(tName);
      var rows = teamEl.querySelectorAll(".sh-pw-player");
      Array.prototype.forEach.call(rows, function (playerEl) {
        var pName = text(playerEl.querySelector(".sh-pw-player-name"));
        if (!pName) return;
        var posEl = playerEl.querySelector(".sh-pw-position");
        var statsText = text(playerEl.querySelector(".sh-pw-stats"));
        var ppgM = statsText.match(/PPG:\s*([0-9.]+)/i);
        var rpgM = statsText.match(/RPG:\s*([0-9.]+)/i);
        var apgM = statsText.match(/APG:\s*([0-9.]+)/i);
        out.push({
          isSiena: isSienaTeam,
          team: tName || (isSienaTeam ? sienaName : opponentName),
          player: pName,
          position: posEl ? text(posEl) : "",
          points: ppgM ? Number(ppgM[1]) : null,
          rebounds: rpgM ? Number(rpgM[1]) : null,
          assists: apgM ? Number(apgM[1]) : null
        });
      });
    });
    return out;
  }

  function buildScoutingRoles(playerLeaders, sienaId) {
    var sienaPlayers = [];
    var oppPlayers = [];
    (playerLeaders || []).forEach(function (p) {
      if (p.isSiena || String(p.teamId || "") === String(sienaId)) sienaPlayers.push(p);
      else oppPlayers.push(p);
    });
    function pickRoles(list) {
      if (!list.length) return { scorer: null, rebounder: null, playmaker: null };
      var byPts = list.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0); });
      var scorer = byPts[0] || null;
      var byReb = list.slice().sort(function (a, b) { return (b.rebounds || 0) - (a.rebounds || 0); });
      var altReb = byReb.find(function (p) { return scorer && p.player !== scorer.player && (p.rebounds || 0) >= 3.5; });
      var rebounder = altReb || ((byReb[0] && byReb[0].rebounds != null) ? byReb[0] : null);
      var byAst = list.slice().sort(function (a, b) { return (b.assists || 0) - (a.assists || 0); });
      var altAst = byAst.find(function (p) { return scorer && p.player !== scorer.player && (p.assists || 0) >= 2.0; });
      var playmaker = altAst || ((byAst[0] && byAst[0].assists != null) ? byAst[0] : null);
      return { scorer: scorer, rebounder: rebounder, playmaker: playmaker };
    }
    return { siena: pickRoles(sienaPlayers), opponent: pickRoles(oppPlayers) };
  }

  function readDomFourFactors() {
    var tbl = document.querySelector("#sh-command-stat-comparison .sh-stat-ff-table");
    if (!tbl) return null;
    var rows = tbl.querySelectorAll("tbody tr");
    var s = {}, o = {};
    Array.prototype.forEach.call(rows, function (tr) {
      var cells = tr.querySelectorAll("td");
      if (cells.length < 3) return;
      var label = text(cells[0]).toLowerCase();
      var sv = num(cells[1].textContent);
      var ov = num(cells[2].textContent);
      if (/efg/.test(label)) { s.efg = sv; o.efg = ov; }
      else if (/tov/.test(label)) { s.tovPct = sv; o.tovPct = ov; }
      else if (/off\. rebounds/.test(label)) { s.orebAvg = sv; o.orebAvg = ov; }
      else if (/free throw rate/.test(label)) { s.ftr = sv; o.ftr = ov; }
      else if (/3pt shot rate/.test(label)) { s.threeRate = sv; o.threeRate = ov; }
      else if (/2-point/.test(label)) { s.twoPct = sv; o.twoPct = ov; }
    });
    return (Object.keys(s).length || Object.keys(o).length) ? { siena: s, opponent: o } : null;
  }

  function classifyStyle(m, ff, teamNameLabel) {
    m = m || {};
    ff = ff || {};
    var threeRate = ff.threeRate;
    var ftr = ff.ftr;
    var oreb = ff.orebAvg != null ? ff.orebAvg : m.offensiveRebounds;
    var tempo = m.tempo;
    var traits = [];
    var primary = "balanced";
    var tag = "Balanced Half-Court";
    var attackHeader = "ATTACK " + String(teamNameLabel || "OPPONENT").toUpperCase() + "'S DEFENSE";
    var defendHeader = "STOP " + String(teamNameLabel || "OPPONENT").toUpperCase() + "'S PRIMARY ACTION";

    if ((threeRate != null && threeRate >= 37) || (m.three != null && m.three >= 35.5)) {
      primary = "perimeter";
      tag = "Perimeter-Oriented (" + (threeRate != null ? fmt(threeRate) + "% 3PA rate" : fmt(m.three) + "% 3PT") + ")";
      defendHeader = "RUN " + String(teamNameLabel || "OPPONENT").toUpperCase() + " OFF THE 3PT ARC";
      traits.push("lives from deep (" + (threeRate != null ? fmt(threeRate) + "% of shots are 3s, " : "") + fmt(m.three) + "% 3PT)");
    }
    if (ftr != null && ftr >= 34) {
      if (primary === "balanced") {
        primary = "foul";
        tag = "Rim & Free-Throw Attack (" + fmt(ftr) + "% FTR)";
        defendHeader = "PROTECT THE PAINT WITHOUT FOULING";
      }
      traits.push("pressures the rim and foul line (" + fmt(ftr) + " FTA per 100 FGA)");
    }
    if ((oreb != null && oreb >= 10.5) || (m.rebounds != null && m.rebounds >= 37)) {
      if (primary === "balanced") {
        primary = "glass";
        tag = "Glass & Second-Chance Team (" + fmt(oreb != null ? oreb : m.rebounds) + (oreb != null ? " OREB/G" : " RPG") + ")";
        defendHeader = "SEAL THE DEFENSIVE GLASS FIRST";
      }
      traits.push("crashes the offensive glass (" + (oreb != null ? fmt(oreb) + " OREB/G" : fmt(m.rebounds) + " RPG") + ")");
    }
    if (m.steals != null && m.steals >= 7.5) {
      if (primary === "balanced") {
        primary = "pressure";
        tag = "Ball-Pressure Defense (" + fmt(m.steals) + " STL/G)";
      }
      traits.push("forces live-ball takeaways (" + fmt(m.steals) + " STL/G)");
    }
    if (tempo != null && tempo >= 70.5) {
      traits.push("pushes an up-tempo pace (" + fmt(tempo) + " poss/40)");
      if (primary === "balanced") tag = "Up-Tempo Transition (" + fmt(tempo) + " poss/40)";
    } else if (tempo != null && tempo <= 65.5) {
      traits.push("grinds possessions in the half court (" + fmt(tempo) + " poss/40)");
      if (primary === "balanced") tag = "Half-Court Grinder (" + fmt(tempo) + " poss/40)";
    }
    if (m.papg != null && m.papg >= 74) {
      attackHeader = "EXPLOIT " + String(teamNameLabel || "OPPONENT").toUpperCase() + "'S " + fmt(m.papg) + " PAPG DEFENSE";
    } else if (m.papg != null && m.papg <= 67) {
      attackHeader = "EXECUTE AGAINST " + String(teamNameLabel || "OPPONENT").toUpperCase() + "'S HALF-COURT WALL";
    }
    return {
      primary: primary,
      tag: tag,
      traits: traits,
      attackHeader: attackHeader,
      defendHeader: defendHeader
    };
  }

  function buildCommonOpponents(sGames, oGames) {
    var sMap = Object.create(null);
    (sGames || []).forEach(function (g) {
      if (!g || !g.opponentId) return;
      if (!sMap[g.opponentId]) sMap[g.opponentId] = [];
      sMap[g.opponentId].push(g);
    });
    var shared = [];
    var seen = Object.create(null);
    (oGames || []).forEach(function (og) {
      if (!og || !og.opponentId || !sMap[og.opponentId] || seen[og.opponentId]) return;
      seen[og.opponentId] = true;
      var sg = sMap[og.opponentId][0];
      shared.push({
        opponentId: og.opponentId,
        opponent: sg.opponent || og.opponent || "Common Opponent",
        sienaGame: sg,
        oppGame: og,
        netDiff: sg.margin - og.margin
      });
    });
    return shared.slice(0, 3);
  }

  function buildVenueAngle(homeAway, recent, sName, oName) {
    var rs = (recent && recent.siena) || {};
    var ro = (recent && recent.opponent) || {};
    var sSite = homeAway === "home" ? rs.seasonHome : (homeAway === "away" ? rs.seasonAway : null);
    var oSite = homeAway === "home" ? ro.seasonAway : (homeAway === "away" ? ro.seasonHome : null);
    var sSiteLabel = homeAway === "home" ? "at home" : "on the road";
    var oSiteLabel = homeAway === "home" ? "on the road" : "at home";
    if (!sSite || !oSite || sSite.games < 2 || oSite.games < 2) return null;
    var edge = (sSite.margin != null && oSite.margin != null) ? (sSite.margin - oSite.margin) : null;
    return {
      edge: edge,
      sSite: sSite,
      oSite: oSite,
      sSiteLabel: sSiteLabel,
      oSiteLabel: oSiteLabel,
      summary: sName + " is " + sSite.wins + "-" + sSite.losses + " " + sSiteLabel + " (" + fmt(sSite.ppg) + " PPG / " + fmt(sSite.papg) + " PAPG), while " + oName + " is " + oSite.wins + "-" + oSite.losses + " " + oSiteLabel + " (" + fmt(oSite.ppg) + " PPG / " + fmt(oSite.papg) + " PAPG)."
    };
  }

  function currentSeasonMetrics(summary, sienaId, opponentId, isPregame) {
    var s = statsFromSummary(summary, sienaId);
    var o = statsFromSummary(summary, opponentId);
    var dom = isPregame ? seasonStatsFromDom() : {};
    function domPick(part) {
      var keys = Object.keys(dom);
      var row = keys.find(function (k) { return part.test(k); });
      return row ? dom[row] : null;
    }
    var ppg = domPick(/points per game/), papg = domPick(/points allowed/), reb = domPick(/rebounds per game/),
      to = domPick(/turnovers per game/), fg = domPick(/field goal/), three = domPick(/three.point/),
      ft = domPick(/free.throw/), ast = domPick(/assists/), stl = domPick(/steals/), blk = domPick(/blocks/),
      ortg = domPick(/offensive efficiency|ortg/), drtg = domPick(/defensive efficiency|drtg/),
      tempo = domPick(/pace|tempo/);
    if (ppg) { s.ppg = ppg.siena; o.ppg = ppg.opponent; }
    if (papg) { s.papg = papg.siena; o.papg = papg.opponent; }
    if (reb) { s.rebounds = reb.siena; o.rebounds = reb.opponent; }
    if (to) { s.turnovers = to.siena; o.turnovers = to.opponent; }
    if (fg) { s.fg = fg.siena; o.fg = fg.opponent; }
    if (three) { s.three = three.siena; o.three = three.opponent; }
    if (ft) { s.ft = ft.siena; o.ft = ft.opponent; }
    if (ast) { s.assists = ast.siena; o.assists = ast.opponent; }
    if (stl) { s.steals = stl.siena; o.steals = stl.opponent; }
    if (blk) { s.blocks = blk.siena; o.blocks = blk.opponent; }
    if (ortg) { s.ortg = ortg.siena; o.ortg = ortg.opponent; }
    if (drtg) { s.drtg = drtg.siena; o.drtg = drtg.opponent; }
    if (tempo) { s.tempo = tempo.siena; o.tempo = tempo.opponent; }
    return { siena: s, opponent: o };
  }

  function sampleConfidence(games) { return Math.max(0.35, Math.min(1, (games || 0) / 12)); }

  function makeFactor(name, category, edge, scale, weight, detail, sienaAction, opponentCounter, recentSignal, sample) {
    if (!Number.isFinite(edge)) return null;
    var confidence = sampleConfidence(sample);
    var recentMultiplier = Number.isFinite(recentSignal) ? Math.max(0.75, Math.min(1.25, 1 + recentSignal / 20)) : 1;
    var impact = Math.min(3, Math.abs(edge) / scale) * weight * confidence * recentMultiplier;
    return {
      name: name, category: category, edge: edge, side: edge >= 0 ? "Siena" : "Opponent",
      impact: impact, level: impact >= 0.9 ? "High impact" : impact >= 0.48 ? "Moderate impact" : "Supporting factor",
      detail: detail, action: sienaAction, counter: opponentCounter
    };
  }

  function buildFactors(metrics, recent, names, fourFactors, venueAngle) {
    var sName = (names && names.siena) || "Siena";
    var oName = (names && names.opponent) || "Opponent";
    var s = metrics.siena || {}, o = metrics.opponent || {}, rs = recent.siena || {}, ro = recent.opponent || {};
    var ffS = (fourFactors && fourFactors.siena) || {}, ffO = (fourFactors && fourFactors.opponent) || {};
    var factors = [];
    var sample = Math.min(rs.completedGames || 0, ro.completedGames || 0);

    var sienaOffVsDef = s.ppg != null && o.papg != null ? s.ppg - o.papg : null;
    var oppOffVsDef = o.ppg != null && s.papg != null ? o.ppg - s.papg : null;
    if (sienaOffVsDef != null && oppOffVsDef != null) {
      var netOffDef = sienaOffVsDef - oppOffVsDef;
      var scoringDetail = sName + " (" + fmt(s.ppg) + " PPG vs. " + oName + "'s " + fmt(o.papg) + " PAPG defense) against " + oName + " (" + fmt(o.ppg) + " PPG vs. " + sName + "'s " + fmt(s.papg) + " PAPG).";
      factors.push(makeFactor(
        "Scoring vs. opposing defense", "offense", netOffDef, 8, 1.05, scoringDetail,
        netOffDef >= 0
          ? "Attack " + oName + "'s " + fmt(o.papg) + " PAPG defense early before its half-court shell settles."
          : "Slow " + oName + "'s " + fmt(o.ppg) + " PPG attack and force late-clock contested shots against " + sName + "'s " + fmt(s.papg) + " PAPG defense.",
        netOffDef >= 0
          ? oName + " drags the tempo down and turns possessions into tough contested jumpers."
          : "Transition buckets or early foul trouble open up " + oName + "'s scoring rhythm.",
        (rs.ppg != null && ro.papg != null ? rs.ppg - ro.papg : 0), sample
      ));
    }

    if (s.rebounds != null && o.rebounds != null) {
      var rebEdge = s.rebounds - o.rebounds;
      var orebNote = ffS.orebAvg != null && ffO.orebAvg != null ? " (offensive glass: " + fmt(ffS.orebAvg) + " vs. " + fmt(ffO.orebAvg) + " OREB/G)" : "";
      factors.push(makeFactor(
        "Rebounding & second-chance control", "rebounding", rebEdge, 4.5, 1.0,
        sName + " averages " + fmt(s.rebounds) + " RPG vs. " + oName + "'s " + fmt(o.rebounds) + " RPG" + orebNote + ".",
        rebEdge >= 0
          ? "Press the +" + fmt(rebEdge) + " RPG glass edge and convert extra offensive boards into putbacks."
          : "Put five bodies on the defensive glass to offset " + oName + "'s " + fmt(o.rebounds) + " RPG advantage.",
        rebEdge >= 0
          ? "Long three-point rebounds or early foul trouble on the frontline erase the glass edge."
          : oName + " turns second-chance tips into back-breaking momentum runs.",
        rs.rebounds != null && ro.rebounds != null ? rs.rebounds - ro.rebounds : null, sample
      ));
    }

    var toS = s.turnovers != null ? s.turnovers : rs.turnovers;
    var toO = o.turnovers != null ? o.turnovers : ro.turnovers;
    if (toS != null && toO != null) {
      var toEdge = toO - toS;
      var toPctNote = ffS.tovPct != null && ffO.tovPct != null ? " (" + fmt(ffS.tovPct) + "% vs. " + fmt(ffO.tovPct) + "% TOV rate)" : "";
      var toDetail = (toEdge >= 0 ? sName : oName) + " protects the ball better (" + sName + " " + fmt(toS) + " TO/G vs. " + oName + " " + fmt(toO) + " TO/G" + toPctNote + ").";
      factors.push(makeFactor(
        "Ball security & turnover battle", "turnovers", toEdge, 3, 0.95, toDetail,
        toEdge >= 0
          ? "Press " + oName + "'s " + fmt(toO) + " TO/G ball-handlers into live-ball mistakes while keeping " + sName + " near " + fmt(toS) + " turnovers."
          : "Keep spacing clean and outlets simple against " + oName + "'s pressure—trimming turnovers below " + fmt(toS) + " is critical.",
        toEdge >= 0
          ? "Careless perimeter passes hand " + oName + " easy runouts."
          : "Early ball pressure disrupts entry passes and stalls half-court sets.",
        rs.turnovers != null && ro.turnovers != null ? ro.turnovers - rs.turnovers : null, sample
      ));
    }

    if (s.three != null && o.three != null) {
      var threeEdge = s.three - o.three;
      var rateNote = ffS.threeRate != null && ffO.threeRate != null ? " (3PT volume: " + fmt(ffS.threeRate) + "% vs. " + fmt(ffO.threeRate) + "% of FGA)" : "";
      factors.push(makeFactor(
        "Three-point shooting & perimeter arc", "perimeter", threeEdge, 4.5, 0.95,
        sName + " shoots " + fmt(s.three) + "% from three vs. " + oName + "'s " + fmt(o.three) + "%" + rateNote + ".",
        threeEdge >= 0
          ? "Create kickout threes to maximize Siena's " + fmt(s.three) + "% perimeter edge while staying home on shooters."
          : "Run " + oName + " (" + fmt(o.three) + "% 3PT) off the arc and force contested mid-range pull-ups.",
        "Hot perimeter shooting swings a 9–12 point stretch quickly if closeouts arrive late.",
        null, sample
      ));
    }

    if (ffS.ftr != null && ffO.ftr != null && Math.abs(ffS.ftr - ffO.ftr) >= 4) {
      var ftrEdge = ffS.ftr - ffO.ftr;
      factors.push(makeFactor(
        "Free-throw rate & whistle discipline", "foul", ftrEdge, 7, 0.85,
        sName + " draws fouls at " + fmt(ffS.ftr) + "% FTR (" + fmt(s.ft) + "% FT) vs. " + oName + "'s " + fmt(ffO.ftr) + "% FTR (" + fmt(o.ft) + "% FT).",
        ftrEdge >= 0
          ? "Attack downhill to put " + oName + " in early bonus trouble and cash in at the stripe."
          : "Wall up vertically in the paint—keep " + oName + " (" + fmt(ffO.ftr) + "% FTR) off the free-throw line.",
        "Early whistles on primary defenders force bench lineups before the second media timeout.",
        null, sample
      ));
    }

    if (s.fg != null && o.fg != null) {
      var fgEdge = s.fg - o.fg;
      factors.push(makeFactor(
        "Overall shooting efficiency", "shooting", fgEdge, 5, 0.85,
        sName + " shoots " + fmt(s.fg) + "% FG vs. " + oName + "'s " + fmt(o.fg) + "% FG (" + signed(fgEdge) + "% difference).",
        fgEdge >= 0
          ? "Lean into high-percentage paint touches (" + fmt(s.fg) + "% FG) rather than settling early."
          : "Contest in the lane to pull " + oName + " down from its " + fmt(o.fg) + "% FG mark without fouling.",
        "Shot-making variance or early foul trouble flips the shooting efficiency gap.",
        null, sample
      ));
    }

    if (s.ortg != null && o.drtg != null && o.ortg != null && s.drtg != null) {
      var effEdge = (s.ortg - o.drtg) - (o.ortg - s.drtg);
      var effDetail = sName + " efficiency (" + fmt(s.ortg) + " ORtg / " + fmt(s.drtg) + " DRtg) vs. " + oName + " (" + fmt(o.ortg) + " ORtg / " + fmt(o.drtg) + " DRtg).";
      factors.push(makeFactor(
        "Offensive & defensive efficiency", "efficiency", effEdge, 8, 1.1, effDetail,
        effEdge >= 0
          ? "Play to " + sName + "'s " + fmt(s.ortg) + " ORtg efficiency against " + oName + "'s " + fmt(o.drtg) + " DRtg defense."
          : "Disrupt " + oName + "'s " + fmt(o.ortg) + " ORtg half-court actions and protect the rim without fouling.",
        "Whichever side holds the opposing offense under 1.00 point per possession controls the second half.",
        null, sample
      ));
    }

    if (venueAngle && venueAngle.edge != null && Math.abs(venueAngle.edge) >= 3.5) {
      factors.push(makeFactor(
        "Home / road performance split", "venue", venueAngle.edge, 9, 0.88,
        venueAngle.summary,
        venueAngle.edge >= 0
          ? "Carry " + sName + "'s " + venueAngle.sSite.wins + "-" + venueAngle.sSite.losses + " " + venueAngle.sSiteLabel + " form directly into the opening stretch."
          : "Weather the early atmosphere against an " + oName + " squad that is " + venueAngle.oSite.wins + "-" + venueAngle.oSite.losses + " " + venueAngle.oSiteLabel + ".",
        "Venue shooting splits regress if either team controls the pace early.",
        null, sample
      ));
    }

    if (rs.margin != null && ro.margin != null) {
      var formEdge = rs.margin - ro.margin;
      var formDetail = "Last 5 games: " + sName + " is " + (rs.record ? rs.record.wins + "-" + rs.record.losses : "") + (rs.streak ? " (" + rs.streak + " streak, " : " (") + signed(rs.margin) + " avg margin, " + fmt(rs.ppg) + " PPG) vs. " + oName + " " + (ro.record ? ro.record.wins + "-" + ro.record.losses : "") + (ro.streak ? " (" + ro.streak + " streak, " : " (") + signed(ro.margin) + " margin, " + fmt(ro.ppg) + " PPG).";
      factors.push(makeFactor(
        "Last-5 momentum & form", "form", formEdge, 8, 0.78, formDetail,
        formEdge >= 0
          ? "Carry " + sName + "'s recent " + signed(rs.margin) + " scoring margin into the opening 10 minutes."
          : "Settle the game early against an " + oName + " squad averaging " + fmt(ro.ppg) + " PPG over its last five.",
        "Recent five-game shooting or defensive stretches regress toward season baselines.",
        null, sample
      ));
    }

    var sosDiff = rs.opponentStrength != null && ro.opponentStrength != null ? rs.opponentStrength - ro.opponentStrength : null;
    if (sosDiff != null) {
      factors.forEach(function (f) {
        var directional = (f.edge >= 0 ? 1 : -1) * sosDiff;
        f.impact *= Math.max(0.9, Math.min(1.1, 1 + directional * 0.2));
        f.scheduleStrengthAdjusted = true;
      });
    }
    return factors.filter(Boolean).sort(function (a, b) { return b.impact - a.impact; });
  }

  function factorText(f) {
    if (!f) return "The available statistics do not establish a clear deciding factor.";
    return f.detail || "Matchup comparison is pending.";
  }
  function buildRecentSummary(recent, metrics) {
    function one(label,r,season) {
      var games=r.games||[];
      var seasonPpg=season && season.ppg != null ? season.ppg : null;
      var seasonPapg=season && season.papg != null ? season.papg : null;
      var all=getSeasonResults();
      if (label === "Siena" && all.length) {
        seasonPpg=seasonPpg != null ? seasonPpg : avg(all.map(function(g){return num(g.sienaScore);}));
        seasonPapg=seasonPapg != null ? seasonPapg : avg(all.map(function(g){return num(g.opponentScore);}));
      }
      var sH = r.seasonHome, sA = r.seasonAway;
      var homeAwayText = "";
      if (sH && sA && (sH.games >= 1 || sA.games >= 1)) {
        homeAwayText =
          "Season splits: Home " + sH.wins + "-" + sH.losses + (sH.games ? " (" + fmt(sH.ppg) + " PPG / " + fmt(sH.papg) + " PAPG)" : "") +
          "; Away " + sA.wins + "-" + sA.losses + (sA.games ? " (" + fmt(sA.ppg) + " PPG / " + fmt(sA.papg) + " PAPG)" : "") + ".";
      } else {
        var home=r.home||[], away=r.away||[];
        homeAwayText=(home.length>=2||away.length>=2)?('Home '+home.filter(function(g){return g.won;}).length+'-'+home.filter(function(g){return !g.won;}).length+' across '+home.length+' games; away '+away.filter(function(g){return g.won;}).length+'-'+away.filter(function(g){return !g.won;}).length+' across '+away.length+' games.') : '';
      }
      return {label:label,record:r.record,streak:r.streak,ppg:r.ppg,papg:r.papg,margin:r.margin,games:games,seasonPpg:seasonPpg,seasonPapg:seasonPapg,rebounds:r.rebounds,turnovers:r.turnovers,homeAwayText:homeAwayText,opponentStrength:r.opponentStrength};
    }
    return [one("Siena",recent.siena,metrics.siena),one(recent.opponentName,recent.opponent,metrics.opponent)];
  }
  function renderRecent(data) {
    var host=el("sh-pregame-last-five");
    if (!host) return;
    var old=host.querySelector(".sh-pi-recent-tendencies"); if(old) old.remove();
    var html='<div class="sh-pi-recent-tendencies"><div class="sh-pi-redesign-heading">RECENT TEAM TENDENCIES</div><div class="sh-pi-trend-grid">';
    data.recentSummary.forEach(function(t){
      var delta=t.seasonPpg!=null && t.ppg!=null ? t.ppg-t.seasonPpg : null;
      var streakTag = t.streak ? (' · ' + esc(t.streak)) : '';
      html+='<article class="sh-pi-trend-team"><h4>'+esc(t.label)+'</h4><div class="sh-pi-trend-record">'+(t.record.wins+'-'+t.record.losses)+' <span>LAST FIVE'+streakTag+'</span></div><div class="sh-pi-trend-stats"><div><b>'+fmt(t.ppg)+'</b><span>PPG</span></div><div><b>'+fmt(t.papg)+'</b><span>POINTS ALLOWED</span></div><div><b>'+signed(t.margin)+'</b><span>SCORING MARGIN</span></div></div>';
      if(delta!=null) html+='<p class="sh-pi-trend-note">Recent scoring is '+(Math.abs(delta)<1.5?'close to':delta>0?'above':'below')+' this team’s season baseline by '+fmt(Math.abs(delta))+' points per game.</p>';
      if(t.seasonPapg!=null && t.papg!=null) html+='<p class="sh-pi-trend-note">Recent points allowed: '+fmt(t.papg)+' per game versus a season baseline of '+fmt(t.seasonPapg)+'.</p>';
      if(t.rebounds!=null || t.turnovers!=null) html+='<div class="sh-pi-trend-extra">'+(t.rebounds!=null?'<span>Recent rebounds: <b>'+fmt(t.rebounds)+'</b></span>':'')+(t.turnovers!=null?'<span>Recent turnovers: <b>'+fmt(t.turnovers)+'</b></span>':'')+'</div>';
      if(t.homeAwayText) html+='<p class="sh-pi-trend-note">'+esc(t.homeAwayText)+'</p>';
      html+='</article>';
    });
    if (data.commonOpponents && data.commonOpponents.length) {
      var coLines = data.commonOpponents.map(function (c) {
        return c.opponent + " (" + data.sienaName + " " + (c.sienaGame.won ? "W " : "L ") + c.sienaGame.score + "–" + c.sienaGame.against + " vs. " + data.opponentName + " " + (c.oppGame.won ? "W " : "L ") + c.oppGame.score + "–" + c.oppGame.against + ")";
      });
      html += '<p class="sh-pi-trend-note" style="margin-top:10px;"><b>Common opponents:</b> ' + esc(coLines.join("; ")) + '.</p>';
    }
    html+='</div><p class="sh-pi-analysis-note">Recent averages and season home/road splits are calculated from completed game results. Rebounding and turnover trends appear when ESPN game summaries provide those statistics.</p></div>';
    host.insertAdjacentHTML("beforeend",html);
  }
function renderFactors(data) {
    var cards = data.factors.slice(0, 3).map(function (f, i) {
      var advLabel = f.side === "Siena" ? data.sienaName : data.opponentName;
      return '<article class="sh-pi-factor"><div class="sh-pi-factor-rank">' + (i + 1) + '</div><div class="sh-pi-factor-body"><div class="sh-pi-factor-top"><h4>' + esc(f.name) + '</h4><span>' + esc(f.level) + '</span></div><p>' + esc(factorText(f)) + '</p><div class="sh-pi-factor-edge">Advantage: <b>' + esc(advLabel) + '</b></div></div></article>';
    }).join("");
    return '<div class="sh-pi-analysis-kicker">WHAT COULD DECIDE THIS GAME?</div>' + (cards || '<p class="sh-pi-analysis-note">Not enough comparable statistics are available to rank matchup factors yet.</p>');
  }

  function renderVerdict(data) {
    var f = data.factors[0];
    if (!f) return '<div class="sh-pi-analysis-kicker">THE DECIDING FACTOR</div><p class="sh-pi-analysis-note">A deciding factor will appear when comparable team statistics are available.</p>';
    var s = data.metrics.siena || {}, o = data.metrics.opponent || {};
    var oppScout = (data.scouting && data.scouting.opponent) || {};
    var oppLeader = oppScout.scorer || (data.playerLeaders || []).find(function (p) { return !p.isSiena && String(p.teamId || "") !== String(data.sienaId); });
    var oppStyle = data.styles && data.styles.opponent;
    var headline =
      f.category === "rebounding" ? (f.side === "Siena" ? "Press Siena's " + fmt(s.rebounds) + " RPG glass edge" : "Survive " + data.opponentName + "'s " + fmt(o.rebounds) + " RPG rebounding") :
      f.category === "turnovers" ? (f.side === "Siena" ? "Win possession count vs. " + data.opponentName + " (" + fmt(o.turnovers) + " TO/G)" : "Protect the ball vs. " + data.opponentName) :
      f.category === "perimeter" ? (f.side === "Siena" ? "Leverage Siena's " + fmt(s.three) + "% 3PT edge" : "Run " + data.opponentName + " (" + fmt(o.three) + "% 3PT) off the arc") :
      f.category === "foul" ? (f.side === "Siena" ? "Attack the rim and get to the stripe" : "Stay disciplined against " + data.opponentName + "'s whistle rate") :
      f.category === "venue" ? (f.side === "Siena" ? "Leverage Siena's venue split edge" : "Handle " + data.opponentName + "'s strong site split") :
      f.category === "efficiency" ? (f.side === "Siena" ? "Siena's " + fmt(s.ortg) + " ORtg vs. " + data.opponentName + " defense" : "Solve " + data.opponentName + "'s " + fmt(o.ortg) + " ORtg efficiency") :
      f.category === "offense" ? (f.side === "Siena" ? "Attack " + data.opponentName + "'s " + fmt(o.papg) + " PAPG defense" : "Slow " + data.opponentName + "'s " + fmt(o.ppg) + " PPG attack") :
      f.category === "form" ? "Momentum clash: last-5 form edge" : "Win the efficiency & shot-quality battle";

    var extras = [];
    if (oppStyle && oppStyle.tag) extras.push(data.opponentName + " profile: " + oppStyle.tag + ".");
    if (oppLeader && oppLeader.points != null) {
      var scoutBits = [oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)"];
      if (oppScout.rebounder && oppScout.rebounder.player !== oppLeader.player && oppScout.rebounder.rebounds != null) {
        scoutBits.push(oppScout.rebounder.player + " (" + fmt(oppScout.rebounder.rebounds) + " RPG)");
      }
      if (oppScout.playmaker && oppScout.playmaker.player !== oppLeader.player && oppScout.playmaker.assists != null) {
        scoutBits.push(oppScout.playmaker.player + " (" + fmt(oppScout.playmaker.assists) + " APG)");
      }
      extras.push("Scouting focus: " + scoutBits.join(", ") + ".");
    }
    if (data.commonOpponents && data.commonOpponents.length) {
      var c0 = data.commonOpponents[0];
      extras.push("Common-opponent benchmark vs. " + c0.opponent + ": " + data.sienaName + " " + (c0.sienaGame.won ? "W " : "L ") + c0.sienaGame.score + "–" + c0.sienaGame.against + ", " + data.opponentName + " " + (c0.oppGame.won ? "W " : "L ") + c0.oppGame.score + "–" + c0.oppGame.against + ".");
    }
    return '<div class="sh-pi-analysis-kicker">THE DECIDING FACTOR</div><h3>' + esc(headline) + '</h3><p>' + esc(factorText(f) + (extras.length ? " " + extras.join(" ") : "")) + '</p><div class="sh-pi-verdict-columns"><div><b>WHAT SIENA MUST DO</b><p>' + esc(f.action) + '</p></div><div><b>WHAT COULD CHANGE THE MATCHUP</b><p>' + esc(f.counter) + '</p></div></div>';
  }

  function buildThreeKeys(data) {
    var s = data.metrics && data.metrics.siena || {};
    var o = data.metrics && data.metrics.opponent || {};
    var ro = data.recent && data.recent.opponent || {};
    var ffO = data.fourFactors && data.fourFactors.opponent || {};
    var sName = data.sienaName || "Siena";
    var oName = data.opponentName || "Opponent";
    var sScout = (data.scouting && data.scouting.siena) || {};
    var oScout = (data.scouting && data.scouting.opponent) || {};
    var sienaLeader = sScout.scorer || (data.playerLeaders || []).find(function (p) { return p.isSiena || String(p.teamId || "") === String(data.sienaId); });
    var oppLeader = oScout.scorer || (data.playerLeaders || []).find(function (p) { return !p.isSiena && String(p.teamId || "") !== String(data.sienaId); });
    var oppStyle = data.styles && data.styles.opponent;

    var k1Title, k1Body;
    if (s.ppg != null && o.papg != null) {
      var oRecentDef = ro.papg != null ? " (" + fmt(ro.papg) + " PAPG over its last 5)" : "";
      var venueExtra = data.venueAngle && data.venueAngle.oSite ? " " + oName + " is " + data.venueAngle.oSite.wins + "-" + data.venueAngle.oSite.losses + " " + data.venueAngle.oSiteLabel + " allowing " + fmt(data.venueAngle.oSite.papg) + " PPG." : "";
      if (o.papg >= 73) {
        k1Title = "Attack " + oName + "'s " + fmt(o.papg) + " PAPG defense";
        k1Body = oName + " enters allowing " + fmt(o.papg) + " PPG" + oRecentDef + "." + venueExtra + " " + sName + " (" + fmt(s.ppg) + " PPG, " + fmt(s.fg) + "% FG) should push inside early" + (sienaLeader && sienaLeader.points != null ? " through " + sienaLeader.player + " (" + fmt(sienaLeader.points) + " PPG)" : "") + " before " + oName + "'s half-court shell sets.";
      } else {
        k1Title = "Solve " + oName + "'s " + fmt(o.papg) + " PAPG half-court defense";
        k1Body = oName + " holds opponents to " + fmt(o.papg) + " PPG" + oRecentDef + "." + venueExtra + " " + sName + " (" + fmt(s.fg) + "% FG" + (s.assists != null ? ", " + fmt(s.assists) + " APG" : "") + ") needs second-side ball movement" + (sScout.playmaker && sScout.playmaker.assists != null ? " led by " + sScout.playmaker.player + " (" + fmt(sScout.playmaker.assists) + " APG)" : "") + (sienaLeader && sienaLeader.points != null ? " to free " + sienaLeader.player + " (" + fmt(sienaLeader.points) + " PPG)" : "") + ".";
      }
    } else {
      k1Title = "Execute efficiently against " + oName;
      k1Body = sName + " (" + fmt(s.ppg) + " PPG) must get quality paint and perimeter looks against " + oName + "'s defense.";
    }

    var k2Title, k2Body;
    var playmakerBit = (oScout.playmaker && (!oppLeader || oScout.playmaker.player !== oppLeader.player) && oScout.playmaker.assists != null)
      ? " while cutting off " + oScout.playmaker.player + "'s playmaking (" + fmt(oScout.playmaker.assists) + " APG)"
      : "";
    if (oppStyle && oppStyle.primary === "perimeter") {
      k2Title = "Run " + oName + " (" + fmt(o.three) + "% 3PT) off the arc";
      k2Body = oName + " leans on the perimeter" + (ffO.threeRate != null ? " (" + fmt(ffO.threeRate) + "% of FGA from three, " + fmt(o.three) + "% 3PT)" : " (" + fmt(o.three) + "% 3PT)") + (oppLeader && oppLeader.points != null ? " behind " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + ". Run shooters off the line" + playmakerBit + ".";
    } else if (oppStyle && oppStyle.primary === "foul") {
      k2Title = "Wall up without fouling (" + fmt(ffO.ftr) + "% FTR)";
      k2Body = oName + " lives at the foul line (" + fmt(ffO.ftr) + "% FTA/FGA, " + fmt(o.ft) + "% FT)" + (oppLeader && oppLeader.points != null ? ", led by " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + ". Keep chest in front of drives" + playmakerBit + ".";
    } else if (ro.ppg != null && o.ppg != null && ro.ppg - o.ppg >= 3) {
      k2Title = "Cool off " + oName + "'s " + fmt(ro.ppg) + " PPG last-5 surge";
      k2Body = oName + " has jumped +" + fmt(ro.ppg - o.ppg) + " PPG over its last five games" + (ro.streak ? " (" + ro.streak + " streak)" : "") + (oppLeader && oppLeader.points != null ? ", led by " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + ". Set the half-court shell early" + playmakerBit + ".";
    } else {
      k2Title = "Contain " + oName + " below its " + fmt(o.ppg) + " PPG average";
      k2Body = oName + " averages " + fmt(o.ppg) + " PPG on " + fmt(o.fg) + "% FG" + (oppLeader && oppLeader.points != null ? ", paced by " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + ". Force tough contested twos against " + sName + "'s " + fmt(s.papg) + " PAPG defense" + playmakerBit + ".";
    }

    var k3Title, k3Body;
    var rebGap = s.rebounds != null && o.rebounds != null ? s.rebounds - o.rebounds : null;
    var toEdge = s.turnovers != null && o.turnovers != null ? o.turnovers - s.turnovers : null;
    if (toEdge != null && Math.abs(toEdge) >= Math.abs(rebGap || 0) * 0.6) {
      k3Title = toEdge >= 0 ? "Cash in the turnover edge (" + fmt(s.turnovers) + " vs. " + fmt(o.turnovers) + " TO/G)" : "Value the ball against " + oName + " pressure";
      k3Body = sName + " averages " + fmt(s.turnovers) + " turnovers per game compared with " + oName + "'s " + fmt(o.turnovers) + (s.steals != null && o.steals != null ? " (steals: " + fmt(s.steals) + " vs. " + fmt(o.steals) + ")" : "") + ". Turning extra possessions into clean transition points swings this matchup.";
    } else if (rebGap != null) {
      var glassNote = oScout.rebounder && oScout.rebounder.rebounds != null ? " Watch " + oScout.rebounder.player + " (" + fmt(oScout.rebounder.rebounds) + " RPG) on the glass." : "";
      k3Title = rebGap >= 0 ? "Convert the +" + fmt(rebGap) + " RPG glass edge" : "Match " + oName + "'s " + fmt(o.rebounds) + " RPG on the boards";
      k3Body = sName + " pulls down " + fmt(s.rebounds) + " rebounds/G vs. " + oName + "'s " + fmt(o.rebounds) + (s.tempo != null && o.tempo != null ? " in a projected ~" + (((s.tempo + o.tempo) / 2).toFixed(1)) + "-possession game." : ".") + glassNote + " Finishing defensive possessions denies cheap second chances.";
    } else {
      k3Title = "Control pace & late-game free throws";
      k3Body = (data.homeAway === "away" ? "On the road at " + oName + ", " : "On home court, ") + sName + " (" + fmt(s.ft != null ? s.ft : 72) + "% FT) must limit live-ball giveaways and close possessions cleanly.";
    }

    return [
      { title: k1Title, body: k1Body },
      { title: k2Title, body: k2Body },
      { title: k3Title, body: k3Body }
    ];
  }

  function renderKeysAndFirstFive(data) {
    var keys = el("sh-pregame-keys");
    if (keys) {
      keys.innerHTML = '<div class="sh-pi-redesign-heading">THREE KEYS TO VICTORY</div><p class="sh-pi-redesign-subtitle">' + esc(data.sienaName.toUpperCase() + " VS. " + data.opponentName.toUpperCase() + " — MATCHUP PLAN") + '</p>' + buildThreeKeys(data).map(function (key, i) {
        return '<article class="sh-pi-key-card"><span>KEY ' + (i + 1) + '</span><h4>' + esc(key.title) + '</h4><p>' + esc(key.body) + '</p></article>';
      }).join("");
    }
    var opening = el("sh-pregame-first-five");
    if (opening) {
      var s = data.metrics && data.metrics.siena || {};
      var o = data.metrics && data.metrics.opponent || {};
      var rs = data.recent && data.recent.siena || {};
      var ro = data.recent && data.recent.opponent || {};
      var sName = data.sienaName || "Siena";
      var oName = data.opponentName || "Opponent";
      var sScout = (data.scouting && data.scouting.siena) || {};
      var oScout = (data.scouting && data.scouting.opponent) || {};
      var sienaLeader = sScout.scorer || (data.playerLeaders || []).find(function (p) { return p.isSiena || String(p.teamId || "") === String(data.sienaId); });
      var oppLeader = oScout.scorer || (data.playerLeaders || []).find(function (p) { return !p.isSiena && String(p.teamId || "") !== String(data.sienaId); });
      var oppStyle = data.styles && data.styles.opponent;

      var avgTempo = s.tempo != null && o.tempo != null ? (s.tempo + o.tempo) / 2 : (s.tempo || o.tempo || null);
      var offLabel = oppStyle ? oppStyle.attackHeader : ("ATTACK " + oName.toUpperCase() + "'S DEFENSE");
      var defLabel = oppStyle ? oppStyle.defendHeader : ("CONTAIN " + oName.toUpperCase() + "'S PRIMARY ACTION");
      var tempoLabel = avgTempo != null
        ? (avgTempo >= 70 ? "MATCH THE UP-TEMPO PACE (~" + fmt(avgTempo) + " POSS)" : "CONTROL HALF-COURT TEMPO (~" + fmt(avgTempo) + " POSS)")
        : "EARLY TEMPO & POSSESSIONS";

      var offense = (s.ppg != null && o.papg != null)
        ? (sienaLeader && sienaLeader.points != null
            ? "Get " + sienaLeader.player + " (" + fmt(sienaLeader.points) + " PPG) involved in the opening three sets against an " + oName + " defense yielding " + fmt(o.papg) + " PPG" + (ro.papg != null ? " (" + fmt(ro.papg) + " PAPG in its last 5)" : "") + (data.venueAngle && data.venueAngle.oSite ? " and " + fmt(data.venueAngle.oSite.papg) + " PAPG " + data.venueAngle.oSiteLabel : "") + "."
            : "Test " + oName + "'s " + fmt(o.papg) + " PAPG defense early—Siena's " + fmt(s.ppg) + " PPG attack (" + fmt(s.fg) + "% FG) should hunt paint touches before the first media timeout.")
        : "Use crisp opening spacing to get Siena's top scorers clean early touches against " + oName + ".";

      var defense = (oppStyle && oppStyle.primary === "perimeter")
        ? "Tag " + oName + "'s shooters right from the tip—" + oName + " knocks down " + fmt(o.three) + "% from three" + (oppLeader && oppLeader.points != null ? " with " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + "."
        : (oppStyle && oppStyle.primary === "foul")
          ? "Play vertical in the paint early—" + oName + " attacks the rim for fouls" + (oppLeader && oppLeader.points != null ? " through " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)" : "") + "."
          : (oppLeader && oppLeader.points != null
              ? "Set the tone on " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG) from possession one—force " + oName + " (" + fmt(o.fg) + "% FG) into contested half-court shots."
              : "Force " + oName + " (" + fmt(o.ppg) + " PPG, " + fmt(o.fg) + "% FG) to beat Siena's " + fmt(s.papg) + " PAPG defense late in the shot clock.");

      var venueNote = data.homeAway === "away"
        ? "On the road at " + oName + (data.venueAngle && data.venueAngle.oSite ? " (" + data.venueAngle.oSite.wins + "-" + data.venueAngle.oSite.losses + " at home)" : "") + ", quiet the opening crowd with clean ball security"
        : (data.homeAway === "home" ? "Feed off the home energy while staying disciplined" : "Establish early half-court control");
      var possession = venueNote + (s.turnovers != null && o.turnovers != null
        ? " (" + sName + " " + fmt(s.turnovers) + " TO/G vs. " + oName + " " + fmt(o.turnovers) + " TO/G" + (s.rebounds != null && o.rebounds != null ? "; glass " + fmt(s.rebounds) + "–" + fmt(o.rebounds) + " RPG" : "") + ")."
        : ".") + (avgTempo != null ? " Projected tempo sits near " + fmt(avgTempo) + " poss/40 (~8–9 trips before the first U16 media timeout)." : "");

      var indicators = [];
      if (oppLeader && oppLeader.points != null) {
        indicators.push("Can " + sName + " hold " + oppLeader.player + " (" + fmt(oppLeader.points) + " PPG) under 4 points before the U16 timeout?");
      } else if (o.three != null && o.three >= 33) {
        indicators.push("Is " + sName + " running " + oName + " (" + fmt(o.three) + "% 3PT) off the three-point line on its first three trips?");
      } else {
        indicators.push("Does " + sName + " hold " + oName + " (" + fmt(o.fg) + "% FG) to one contested shot on its opening possessions?");
      }
      if (s.turnovers != null && o.turnovers != null && o.turnovers - s.turnovers >= 1.5) {
        indicators.push("Can " + sName + " turn " + oName + "'s " + fmt(o.turnovers) + " TO/G average into early transition points?");
      } else if (rs.ppg != null && s.ppg != null) {
        indicators.push("Does " + sName + " hit its early scoring rhythm (" + fmt(rs.ppg) + " PPG over its last 5 vs. " + fmt(o.papg) + " " + oName + " PAPG)?");
      } else {
        indicators.push("Does " + sName + " score efficiently on its opening four possessions?");
      }
      if (oScout.rebounder && oScout.rebounder.rebounds != null) {
        indicators.push("Is " + sName + " boxing out " + oScout.rebounder.player + " (" + fmt(oScout.rebounder.rebounds) + " RPG) to finish opening defensive possessions?");
      } else if (s.rebounds != null && o.rebounds != null) {
        indicators.push("Who controls the early glass—can " + sName + " (" + fmt(s.rebounds) + " RPG) out-rebound " + oName + " (" + fmt(o.rebounds) + " RPG) to start?");
      } else {
        indicators.push("Does " + sName + " finish defensive possessions without fouling or giving up second chances?");
      }

      var sBits = [];
      if (sienaLeader && sienaLeader.points != null) sBits.push(sienaLeader.player + " (" + fmt(sienaLeader.points) + " PPG)");
      if (sScout.playmaker && (!sienaLeader || sScout.playmaker.player !== sienaLeader.player) && sScout.playmaker.assists != null) sBits.push(sScout.playmaker.player + " (" + fmt(sScout.playmaker.assists) + " APG)");
      var oBits = [];
      if (oppLeader && oppLeader.points != null) oBits.push(oppLeader.player + " (" + fmt(oppLeader.points) + " PPG)");
      if (oScout.rebounder && (!oppLeader || oScout.rebounder.player !== oppLeader.player) && oScout.rebounder.rebounds != null) oBits.push(oScout.rebounder.player + " (" + fmt(oScout.rebounder.rebounds) + " RPG)");

      var playerNote = (sBits.length || oBits.length)
        ? '<div class="sh-pi-player-matchup"><b>KEY OPENING PERSONNEL</b><p>' +
          esc(sName + ": " + (sBits.length ? sBits.join(" · ") : "balanced rotation")) +
          ' vs. ' +
          esc(oName + ": " + (oBits.length ? oBits.join(" · ") : "balanced rotation")) +
          '.</p></div>'
        : "";

      opening.innerHTML = '<div class="sh-pi-redesign-heading">FIRST FIVE MINUTES</div><p class="sh-pi-redesign-subtitle">' + esc("OPENING U16 CHECKLIST · " + sName.toUpperCase() + " VS. " + oName.toUpperCase() + (oppStyle ? " · VS. " + oppStyle.tag.toUpperCase() : "")) + '</p><div class="sh-pi-opening-grid"><article><span>' + esc(offLabel) + '</span><p>' + esc(offense) + '</p></article><article><span>' + esc(defLabel) + '</span><p>' + esc(defense) + '</p></article><article><span>' + esc(tempoLabel) + '</span><p>' + esc(possession) + '</p></article></div>' + playerNote + '<div class="sh-pi-early-indicators"><b>U16 MEDIA TIMEOUT CHECKPOINTS</b><ul>' + indicators.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul></div>';
    }
  }

function renderRematch(data) {
    var host = el("sh-pregame-series");
    if (!host) return;

    var old = host.querySelector(".sh-pi-rematch-insight");
    if (old) old.remove();

    var h = data.headToHead;
    var html =
      '<div class="sh-pi-rematch-insight">' +
        '<div class="sh-pi-analysis-kicker">THE REMATCH FACTOR</div>';

    if (!h || !h.length) {
      html +=
        '<p>No significant recent rematch angle: the available recent schedule does not show a meaningful recent meeting between these teams.</p>';
    } else {
      var last = h[0];
      var close = Math.abs(last.margin) <= 8;
      var wins = h.filter(function(g) { return g.won; }).length;

      html +=
        '<div class="sh-pi-rematch-subtitle">' +
          (close
            ? 'A CLOSE RESULT TO REVISIT'
            : 'A RECENT RESULT TO MEASURE AGAINST') +
        '</div>' +

        '<div class="sh-pi-rematch-date">LAST MEETING · ' +
          esc(dateText(last.date)) +
        '</div>' +

        '<div class="sh-pi-rematch-score">' +
          '<div class="sh-pi-rematch-team">' +
            '<span>SIENA</span>' +
            '<strong>' + esc(last.won ? last.score : last.against) + '</strong>' +
            (last.won ? '<small>WIN</small>' : '<small>FINAL</small>') +
          '</div>' +
          '<div class="sh-pi-rematch-team">' +
            '<span>' + esc(data.opponentName).toUpperCase() + '</span>' +
            '<strong>' + esc(last.won ? last.against : last.score) + '</strong>' +
            (last.won ? '<small>FINAL</small>' : '<small>WIN</small>') +
          '</div>' +
        '</div>' +

        '<p class="sh-pi-rematch-summary">' +
          'Siena ' + (last.won ? 'won' : 'lost') +
          ' by ' + Math.abs(last.margin) + ' points. ' +
          (close
            ? 'The result was decided by eight points or fewer.'
            : 'The result was decided by more than one possession.') +
        '</p>';

      if (h.length >= 3) {
        html +=
          '<div class="sh-pi-rematch-record">' +
            '<span>LAST ' + h.length + ' MEETINGS</span>' +
            '<strong>' + wins + '–' + (h.length - wins) + '</strong>' +
            '<small>SIENA WINS–LOSSES</small>' +
          '</div>';
      }
    }

    html += '</div>';
    host.insertAdjacentHTML("beforeend", html);
  }



var HOME_COURT_EDGE = 1.75; // +1.75 home / -1.75 away = 3.5-point D1 home-court advantage

  function predictionStorageKey(gameId) {
    return "sh_pi_locked_pred_v3_" + String(gameId || "");
  }

  function loadLockedPrediction(gameId) {
    if (!gameId) return null;
    try {
      var raw = localStorage.getItem(predictionStorageKey(gameId));
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.version === 3 ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveLockedPrediction(gameId, model) {
    if (!gameId || !model || !model.ready) return;
    try {
      localStorage.setItem(
        predictionStorageKey(gameId),
        JSON.stringify(Object.assign({ version: 3, gameId: String(gameId), lockedAt: Date.now() }, model))
      );
    } catch (_) {}
  }

  function computePredictorModel(data) {
    var s = data.recent && data.recent.siena || {};
    var o = data.recent && data.recent.opponent || {};
    var sm = data.metrics && data.metrics.siena || {};
    var om = data.metrics && data.metrics.opponent || {};

    function available(primary, fallback) {
      if (Number.isFinite(num(primary))) return num(primary);
      if (Number.isFinite(num(fallback))) return num(fallback);
      return null;
    }

    var sOff = available(s.seasonPpg, sm.ppg);
    var sDef = available(s.seasonPapg, sm.papg);
    var oOff = available(o.seasonPpg, om.ppg);
    var oDef = available(o.seasonPapg, om.papg);

    if (sOff == null || sDef == null || oOff == null || oDef == null) {
      return { ready: false };
    }

    var sBase = (sOff + oDef) / 2;
    var oBase = (oOff + sDef) / 2;

    var sRecentAdjustment = 0;
    var oRecentAdjustment = 0;
    if (Number.isFinite(num(s.ppg))) sRecentAdjustment += 0.20 * (num(s.ppg) - sOff);
    if (Number.isFinite(num(o.papg))) sRecentAdjustment += 0.20 * (num(o.papg) - oDef);
    if (Number.isFinite(num(o.ppg))) oRecentAdjustment += 0.20 * (num(o.ppg) - oOff);
    if (Number.isFinite(num(s.papg))) oRecentAdjustment += 0.20 * (num(s.papg) - sDef);

    var sSOS = data.seasonSOS && Number.isFinite(data.seasonSOS.siena) ? data.seasonSOS.siena : null;
    var oSOS = data.seasonSOS && Number.isFinite(data.seasonSOS.opponent) ? data.seasonSOS.opponent : null;
    var strengthDifference = sSOS !== null && oSOS !== null ? sSOS - oSOS : 0;
    var strengthAdjustment = strengthDifference * 6;

    var comp = data.game && data.game.competitions && data.game.competitions[0];
    var isNeutral = Boolean(comp && comp.neutralSite);
    var sHomeAdj = 0;
    var oHomeAdj = 0;
    if (!isNeutral) {
      if (data.homeAway === "home") {
        sHomeAdj = HOME_COURT_EDGE;
        oHomeAdj = -HOME_COURT_EDGE;
      } else if (data.homeAway === "away") {
        sHomeAdj = -HOME_COURT_EDGE;
        oHomeAdj = HOME_COURT_EDGE;
      }
    }

    var sProjection = Math.max(0, sBase + sRecentAdjustment + strengthAdjustment + sHomeAdj);
    var oProjection = Math.max(0, oBase + oRecentAdjustment - strengthAdjustment + oHomeAdj);
    var sScore = Math.round(sProjection);
    var oScore = Math.round(oProjection);
    var margin = sScore - oScore;

    var sOT = 0, oOT = 0, sFinal = sScore, oFinal = oScore;
    if (margin === 0) {
      var sOTRaw = sProjection / 8;
      var oOTRaw = oProjection / 8;
      sOT = Math.round(sOTRaw);
      oOT = Math.round(oOTRaw);
      if (sOT === oOT && sOTRaw !== oOTRaw) {
        if (sOTRaw > oOTRaw) sOT += 1;
        else oOT += 1;
      }
      sFinal = sScore + sOT;
      oFinal = oScore + oOT;
    }

    return {
      ready: true,
      sOff: sOff,
      sDef: sDef,
      oOff: oOff,
      oDef: oDef,
      sRecentPpg: num(s.ppg),
      sRecentPapg: num(s.papg),
      oRecentPpg: num(o.ppg),
      oRecentPapg: num(o.papg),
      sRecentCount: Array.isArray(s.games) ? s.games.length : 0,
      oRecentCount: Array.isArray(o.games) ? o.games.length : 0,
      sSOS: sSOS,
      oSOS: oSOS,
      strengthAdjustment: strengthAdjustment,
      sHomeAdj: sHomeAdj,
      oHomeAdj: oHomeAdj,
      isNeutral: isNeutral,
      homeAway: data.homeAway || "unknown",
      sProjection: sProjection,
      oProjection: oProjection,
      sScore: sScore,
      oScore: oScore,
      margin: margin,
      sOT: sOT,
      oOT: oOT,
      sFinal: sFinal,
      oFinal: oFinal,
      sBaselineFg: num(s.fg),
      oBaselineFg: num(o.fg),
      sBaselineThree: num(s.three),
      oBaselineThree: num(o.three)
    };
  }

  function renderPredictor(data) {
    function displayAvg(value) {
      var n = Number(value);
      return value != null && value !== "" && Number.isFinite(n) ? n.toFixed(1) : "—";
    }
    function displaySOS(value) {
      return value !== null && Number.isFinite(value) ? (value * 100).toFixed(1) + "%" : "Unavailable";
    }

    var factors = data.factors || [];
    var factorNames = factors.map(function(f) { return f.name; }).join(", ");
    var model = computePredictorModel(data);

    if (!model.ready) {
      return '<div class="sh-pi-analysis-kicker">GAME-WINNING PREDICTOR</div>' +
        '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>AWAITING COMPARABLE SEASON DATA</b></div>' +
        '<p class="sh-pi-analysis-note">A projected score cannot yet be calculated because one or more season scoring or defensive averages are unavailable. The model will not substitute invented values.</p>' +
        '<p class="sh-pi-analysis-note">Current matchup inputs: ' + esc(factorNames || "Waiting for comparable statistics") + '.</p>';
    }

    if ((stateOf(data.game) || "pre").toLowerCase() === "pre") {
      saveLockedPrediction(data.game && data.game.id, model);
    }

    var location = model.isNeutral
      ? "Neutral site (no home-court adjustment)"
      : data.homeAway === "home"
        ? data.sienaName + " has home-court advantage (+3.5 net swing)"
        : data.homeAway === "away"
          ? data.opponentName + " has home-court advantage (+3.5 net swing)"
          : "Home-court status is not confirmed";

    var h2hText = data.headToHead && data.headToHead.length
      ? " Recent head-to-head results are available as secondary context."
      : "";

    var lean = Math.abs(model.margin) <= 2
      ? "PROJECTED CLOSE GAME"
      : model.margin > 0
        ? data.sienaName + " PROJECTED TO WIN"
        : data.opponentName + " PROJECTED TO WIN";

    var marginText = model.margin === 0
      ? "Regulation is projected to finish tied"
      : model.margin > 0
        ? data.sienaName + " by " + Math.abs(model.margin) + " points"
        : data.opponentName + " by " + Math.abs(model.margin) + " points";

    var overtimeHtml = "";
    if (model.margin === 0) {
      var otWinnerText = model.sFinal > model.oFinal
        ? data.sienaName + " PROJECTED TO WIN"
        : model.oFinal > model.sFinal
          ? data.opponentName + " PROJECTED TO WIN"
          : "NO CLEAR PROJECTED WINNER";

      overtimeHtml =
        '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>PROJECTED OVERTIME</b></div>' +
        '<p class="sh-pi-analysis-note">Regulation is projected to end in a tie. The model adds a separate five-minute overtime estimate.</p>' +
        '<div class="sh-pi-predictor-grid">' +
          '<div><b>' + esc(data.sienaName) + '</b><strong>+' + model.sOT + '</strong><span>Projected overtime points</span></div>' +
          '<div><b>' + esc(data.opponentName) + '</b><strong>+' + model.oOT + '</strong><span>Projected overtime points</span></div>' +
        '</div>' +
        '<h3>' + esc(otWinnerText) + '</h3>' +
        '<div class="sh-pi-predictor-grid">' +
          '<div><b>' + esc(data.sienaName) + '</b><strong>' + model.sFinal + '</strong><span>Projected final score</span></div>' +
          '<div><b>' + esc(data.opponentName) + '</b><strong>' + model.oFinal + '</strong><span>Projected final score</span></div>' +
        '</div>';
    }

    var hcaNote = model.sHomeAdj === 0
      ? "Neutral / unconfirmed (0.00 pts)."
      : (model.sHomeAdj > 0 ? "+" : "") + model.sHomeAdj.toFixed(2) + " to " + data.sienaName + "; " + (model.oHomeAdj > 0 ? "+" : "") + model.oHomeAdj.toFixed(2) + " to " + data.opponentName + ".";

    return '<div class="sh-pi-analysis-kicker">GAME-WINNING PREDICTOR</div>' +
      '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>LOCKED PRE-GAME PROJECTION</b></div>' +
      '<h3>' + esc(model.margin === 0 ? "REGULATION PROJECTED TO END TIED" : lean) + '</h3>' +
      '<div class="sh-pi-predictor-grid">' +
        '<div><b>' + esc(data.sienaName) + '</b><strong>' + model.sScore + '</strong><span>Projected points</span></div>' +
        '<div><b>' + esc(data.opponentName) + '</b><strong>' + model.oScore + '</strong><span>Projected points</span></div>' +
      '</div>' +
      '<p class="sh-pi-analysis-note"><b>' + esc(marginText) + '.</b> ' + esc(location) + '. Total: ' + (model.sScore + model.oScore) + ' pts.</p>' +
      overtimeHtml +
      '<div class="sh-pi-analysis-note">' +
        '<b>MODEL INPUTS</b><br>' +
        '<b>' + esc(data.sienaName) + ':</b> Season ' + displayAvg(model.sOff) + ' PPG / ' + displayAvg(model.sDef) + ' PAPG; last ' + model.sRecentCount + ' games: ' + displayAvg(model.sRecentPpg) + ' PPG / ' + displayAvg(model.sRecentPapg) + ' PAPG.<br>' +
        '<b>' + esc(data.opponentName) + ':</b> Season ' + displayAvg(model.oOff) + ' PPG / ' + displayAvg(model.oDef) + ' PAPG; last ' + model.oRecentCount + ' games: ' + displayAvg(model.oRecentPpg) + ' PPG / ' + displayAvg(model.oRecentPapg) + ' PAPG.<br>' +
        '<b>Schedule strength:</b> ' + esc(data.sienaName) + ' ' + displaySOS(model.sSOS) + ' / ' + esc(data.opponentName) + ' ' + displaySOS(model.oSOS) +
        '<br><b>SOS adjustment:</b> ' + (model.strengthAdjustment >= 0 ? "+" : "") + model.strengthAdjustment.toFixed(2) + ' to ' + esc(data.sienaName) + '; ' + (model.strengthAdjustment <= 0 ? "+" : "-") + Math.abs(model.strengthAdjustment).toFixed(2) + ' to ' + esc(data.opponentName) + '.' +
        '<br><b>Home-court adjustment:</b> ' + esc(hcaNote) +
      '</div>' +
      '<p class="sh-pi-analysis-note">Projection method: blends each team’s season scoring with opponent points allowed, adjusts 20% for last-five trends, weights schedule strength by pre-game opponent win %, and applies NCAA D-I home-court advantage (±1.75 pts / 3.5-pt swing, 0 neutral). Locked automatically before tipoff for post-game comparison.' + esc(h2hText) + '</p>';
  }

  function parseMadeAtt(team, name) {
    var stats = team && team.statistics || [];
    var s = stats.find(function (x) { return x && x.name === name; });
    var raw = String((s && (s.displayValue || s.value)) || "");
    var m = raw.match(/(\d+)\s*[-/]\s*(\d+)/);
    return m ? { made: Number(m[1]), att: Number(m[2]) } : null;
  }

  function renderPostgamePredictorRecap(data) {
    var gameId = data.game && data.game.id;
    var locked = loadLockedPrediction(gameId);
    var sourceLabel = locked ? "LOCKED PRE-GAME SNAPSHOT" : "PRE-TIPOFF BASELINE PROJECTION";
    var pred = locked || computePredictorModel(data);

    if (!pred || !pred.ready) {
      return '<div class="sh-pi-analysis-kicker">PREDICTOR POST-GAME RECAP</div>' +
        '<p class="sh-pi-analysis-note">Pre-game baseline data was unavailable to score this matchup.</p>';
    }
    if (!locked) saveLockedPrediction(gameId, pred);

    var headerComp = data.summary && data.summary.header && data.summary.header.competitions && data.summary.header.competitions[0];
    var comps = (headerComp && headerComp.competitors) || getTeams(data.game);
    var sComp = comps.find(isSiena);
    var oComp = comps.find(function (c) { return c !== sComp; });
    var actualS = num(sComp && (sComp.score && typeof sComp.score === "object" ? (sComp.score.value != null ? sComp.score.value : sComp.score.displayValue) : sComp.score));
    var actualO = num(oComp && (oComp.score && typeof oComp.score === "object" ? (oComp.score.value != null ? oComp.score.value : oComp.score.displayValue) : oComp.score));

    if (actualS == null || actualO == null) {
      return '<div class="sh-pi-analysis-kicker">PREDICTOR POST-GAME RECAP</div>' +
        '<p class="sh-pi-analysis-note">Final score is not available yet.</p>';
    }

    var predS = pred.sFinal != null ? pred.sFinal : pred.sScore;
    var predO = pred.oFinal != null ? pred.oFinal : pred.oScore;
    var predMargin = predS - predO;
    var actualMargin = actualS - actualO;
    var spreadErr = Math.abs(actualMargin - predMargin);
    var avgErr = (Math.abs(actualS - predS) + Math.abs(actualO - predO)) / 2;
    var totalDiff = (actualS + actualO) - (predS + predO);
    var winnerCorrect = (predMargin > 0 && actualMargin > 0) || (predMargin < 0 && actualMargin < 0);

    var verdictBadge = "";
    var verdictClass = "";
    if (winnerCorrect && avgErr <= 4.5 && spreadErr <= 5) {
      verdictBadge = "SPOT-ON PROJECTION";
      verdictClass = "is-hit";
    } else if (winnerCorrect && avgErr <= 8.5) {
      verdictBadge = "SOLID CALL";
      verdictClass = "is-hit";
    } else if (winnerCorrect) {
      verdictBadge = "RIGHT WINNER · WIDE SCORE";
      verdictClass = "is-mixed";
    } else if (spreadErr <= 5) {
      verdictBadge = "CLOSE CALL · WRONG WINNER";
      verdictClass = "is-mixed";
    } else {
      verdictBadge = "WENT OFF THE RAILS";
      verdictClass = "is-miss";
    }

    var sBox = findTeamStats(data.summary, data.sienaId);
    var oBox = findTeamStats(data.summary, data.opponentId);
    var reasons = [];

    var periodCount = Number((headerComp && headerComp.status && headerComp.status.period) || (sComp && Array.isArray(sComp.linescores) && sComp.linescores.length) || 2);
    if (periodCount > 2) {
      reasons.push("Game went " + (periodCount === 3 ? "to overtime" : "to " + (periodCount - 2) + "OT") + ", pushing final scoring beyond the 40-minute regulation projection.");
    }

    if (sBox && oBox) {
      var sFgPct = statValue(sBox, ["fieldGoalPct"]);
      var oFgPct = statValue(oBox, ["fieldGoalPct"]);
      var s3Pct = statValue(sBox, ["threePointFieldGoalPct"]);
      var o3Pct = statValue(oBox, ["threePointFieldGoalPct"]);
      var s3 = parseMadeAtt(sBox, "threePointFieldGoalsMade-threePointFieldGoalsAttempted");
      var o3 = parseMadeAtt(oBox, "threePointFieldGoalsMade-threePointFieldGoalsAttempted");
      var sFt = parseMadeAtt(sBox, "freeThrowsMade-freeThrowsAttempted");
      var oFt = parseMadeAtt(oBox, "freeThrowsMade-freeThrowsAttempted");
      var sTo = statValue(sBox, ["totalTurnovers", "turnovers"]);
      var oTo = statValue(oBox, ["totalTurnovers", "turnovers"]);
      var sToPts = statValue(sBox, ["turnoverPoints"]);
      var oToPts = statValue(oBox, ["turnoverPoints"]);
      var sReb = statValue(sBox, ["totalRebounds"]);
      var oReb = statValue(sBox, ["totalRebounds"]);
      var sOreb = statValue(sBox, ["offensiveRebounds"]);
      var oOreb = statValue(oBox, ["offensiveRebounds"]);

      if (sFgPct != null && pred.sBaselineFg != null && Math.abs(sFgPct - pred.sBaselineFg) >= 4.5) {
        reasons.push(data.sienaName + " shot " + sFgPct.toFixed(1) + "% FG" + (s3Pct != null ? " (" + s3Pct.toFixed(1) + "% from 3" + (s3 ? ", " + s3.made + "-" + s3.att : "") + ")" : "") + " vs. its " + pred.sBaselineFg.toFixed(1) + "% pre-game recent baseline, directly shifting its " + actualS + " pts vs. " + predS + " projected.");
      } else if (sFgPct != null && sFgPct >= 50) {
        reasons.push(data.sienaName + " shot an efficient " + sFgPct.toFixed(1) + "% FG" + (s3 ? " and " + s3.made + "-" + s3.att + " from three" : "") + " to finish at " + actualS + " pts (" + (actualS - predS >= 0 ? "+" : "") + (actualS - predS) + " vs. model).");
      }

      if (oFgPct != null && pred.oBaselineFg != null && Math.abs(oFgPct - pred.oBaselineFg) >= 4.5) {
        reasons.push(data.opponentName + " shot " + oFgPct.toFixed(1) + "% FG" + (o3Pct != null ? " (" + o3Pct.toFixed(1) + "% from 3" + (o3 ? ", " + o3.made + "-" + o3.att : "") + ")" : "") + " vs. its " + pred.oBaselineFg.toFixed(1) + "% pre-game recent baseline (" + actualO + " actual vs. " + predO + " projected).");
      }

      if (s3 && o3 && Math.abs(s3.made - o3.made) >= 4) {
        var edge3 = Math.abs(s3.made - o3.made) * 3;
        reasons.push("Three-point volume created a " + edge3 + "-point gap (" + data.sienaName + " " + s3.made + "-" + s3.att + " vs. " + data.opponentName + " " + o3.made + "-" + o3.att + ").");
      }

      if (sTo != null && oTo != null && (Math.abs(sTo - oTo) >= 4 || (sToPts != null && oToPts != null && Math.abs(sToPts - oToPts) >= 8))) {
        var toLine = "Turnovers favored " + (sTo < oTo ? data.sienaName : data.opponentName) + " (" + sTo + " to " + oTo + ")";
        if (sToPts != null && oToPts != null) {
          toLine += " with points off turnovers " + sToPts + "–" + oToPts;
        }
        reasons.push(toLine + ".");
      }

      if (sFt && oFt && Math.abs(sFt.made - oFt.made) >= 7) {
        reasons.push("Free-throw disparity swung " + Math.abs(sFt.made - oFt.made) + " points (" + data.sienaName + " " + sFt.made + "-" + sFt.att + " vs. " + data.opponentName + " " + oFt.made + "-" + oFt.att + ").");
      }

      if (sReb != null && oReb != null && Math.abs(sReb - oReb) >= 8) {
        reasons.push("Rebounding margin was " + (sReb > oReb ? data.sienaName + " +" + (sReb - oReb) : data.opponentName + " +" + (oReb - sReb)) + " (" + sReb + "–" + oReb + (sOreb != null && oOreb != null ? ", OREB " + sOreb + "–" + oOreb : "") + ").");
      }
    }

    if (!reasons.length) {
      reasons.push("Both teams stayed close to their season scoring and defensive profiles (average error of " + avgErr.toFixed(1) + " pts per team).");
    }

    var predLine = data.sienaName + " " + predS + " – " + data.opponentName + " " + predO;
    var actualLine = data.sienaName + " " + actualS + " – " + data.opponentName + " " + actualO;

    return '<div class="sh-pi-analysis-kicker">PREGAME PREDICTOR VS. FINAL SCORE</div>' +
      '<div class="sh-pi-recap-badges">' +
        '<span class="sh-pi-recap-badge ' + verdictClass + '">' + esc(verdictBadge) + '</span>' +
        '<span class="sh-pi-recap-source">' + esc(sourceLabel) + '</span>' +
      '</div>' +
      '<div class="sh-pi-recap-compare">' +
        '<div class="sh-pi-recap-box">' +
          '<span>PRE-GAME PREDICTION</span>' +
          '<strong>' + predS + ' – ' + predO + '</strong>' +
          '<small>' + esc(predLine) + '</small>' +
        '</div>' +
        '<div class="sh-pi-recap-box is-actual">' +
          '<span>ACTUAL FINAL SCORE</span>' +
          '<strong>' + actualS + ' – ' + actualO + '</strong>' +
          '<small>' + esc(actualLine) + '</small>' +
        '</div>' +
      '</div>' +
      '<div class="sh-pi-recap-metrics">' +
        '<div><span>WINNER PICK</span><b>' + (winnerCorrect ? "CORRECT" : "MISSED") + '</b></div>' +
        '<div><span>SPREAD ERROR</span><b>' + spreadErr + ' pts</b></div>' +
        '<div><span>AVG TEAM ERROR</span><b>' + avgErr.toFixed(1) + ' pts</b></div>' +
        '<div><span>TOTAL VS. PROJ</span><b>' + (totalDiff > 0 ? "+" : "") + totalDiff + ' pts</b></div>' +
      '</div>' +
      '<div class="sh-pi-recap-why">' +
        '<b>WHAT DROVE THE DIFFERENCE</b>' +
        '<ul>' + reasons.slice(0, 4).map(function (r) { return '<li>' + esc(r) + '</li>'; }).join("") + '</ul>' +
      '</div>';
  }

function setSuiteVisibility(visible) {
    var host=el("sh-pregame-intelligence-suite");
    if(host) host.style.display=visible?"":"none";
  }

  function mount(data) {
    var existing=el("sh-pregame-intelligence-suite");
    if(!existing){
      existing=document.createElement("section");
      existing.id="sh-pregame-intelligence-suite";
      var last=el("sh-pregame-last-five");
      var keys=el("sh-pregame-keys");
      var anchor=el("sh-command-pregame")||el("sh-pregame-overview")||keys||last;
      if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(existing,anchor.nextSibling);
      else {
        var root=el("sh-command-center")||document.body;
        root.appendChild(existing);
      }
    }
    existing.style.display="";
    existing.innerHTML='<div class="sh-pi-suite-header"><div>SIENAHOOP PREGAME INTELLIGENCE</div><p>ADVANCED MATCHUP ANALYSIS</p></div><div class="sh-pi-suite-grid"><section class="sh-pi-suite-card sh-pi-factor-panel">'+renderFactors(data)+'</section><section class="sh-pi-suite-card sh-pi-verdict-panel">'+renderVerdict(data)+'</section><section class="sh-pi-suite-card sh-pi-predictor-panel">'+renderPredictor(data)+'</section></div><div class="sh-pi-suite-footer">Analysis uses available season statistics and completed-game results. Schedule strength adjusts the projected score using opponents’ pregame winning percentages. If the required schedule data is unavailable, the model omits this adjustment rather than inventing values. Missing data is not estimated or invented.</div>';
    renderRecent(data);
    renderKeysAndFirstFive(data);
existing.classList.remove("sh-pi-is-postgame");
    renderRematch(data);
  }
  function mountPostgame(data) {
    var existing = el("sh-pregame-intelligence-suite");
    if (!existing) {
      existing = document.createElement("section");
      existing.id = "sh-pregame-intelligence-suite";
      var anchor = el("sh-command-pregame") || el("sh-command-scoreboard");
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(existing, anchor.nextSibling);
      else {
        var root = el("sh-command-center") || document.body;
        root.appendChild(existing);
      }
    }
    existing.style.display = "";
    existing.classList.add("sh-pi-is-postgame");
    existing.innerHTML =
      '<div class="sh-pi-suite-header"><div>SIENAHOOP PREDICTOR RECAP</div><p>LOCKED PRE-GAME PROJECTION VS. FINAL SCORE</p></div>' +
      '<div class="sh-pi-suite-grid"><section class="sh-pi-suite-card sh-pi-predictor-panel">' +
      renderPostgamePredictorRecap(data) +
      '</section></div>';
  }
  function extractHeadToHead(schedule, opponentId) {
    var events=schedule && (schedule.events||schedule.items)||[];
    return events.map(function(e){return parseEvent(e,SIENA_ID);}).filter(function(g){return g&&g.opponentId===String(opponentId);})
      .sort(function(a,b){return new Date(b.date)-new Date(a.date);}).slice(0,5);
  }
  async function collect() {
    var cc=window.SienaHoopCommandCenter;
    var game=cc&&cc.getCurrentGame?cc.getCurrentGame():null;
    if(!game||!game.id) return null;
    var competitors=getTeams(game);
    var siena=competitors.find(isSiena);
    var opponent=competitors.find(function(t){return !isSiena(t);});
    if(!siena||!opponent) return null;
    var sienaId=teamId(siena), opponentId=teamId(opponent);
   var st = (stateOf(game) || "pre").toLowerCase();
    var currentSummary = await cacheFetch("summary:" + game.id + ":" + st, summaryUrl(game.id));
    var schedules = await Promise.all([
      getRecentTeam(sienaId, game.date), getRecentTeam(opponentId, game.date),
      cacheFetch("schedule:" + sienaId, scheduleUrl(sienaId, SEASON)),
      cacheFetch("schedule:" + sienaId + ":" + (SEASON - 1), scheduleUrl(sienaId, SEASON - 1)).catch(function () { return null; })
    ]);
    var recent = { siena: schedules[0], opponent: schedules[1], opponentName: teamName(opponent) };

    var seasonSOS = await Promise.all([
      getPregameScheduleStrength(sienaId, game.date).catch(function () { return null; }),
      getPregameScheduleStrength(opponentId, game.date).catch(function () { return null; })
    ]);

   var metrics = currentSeasonMetrics(currentSummary, sienaId, opponentId, st === "pre");
    var fourFactors = st === "pre" ? readDomFourFactors() : null;
    var venueAngle = buildVenueAngle(siena.homeAway || "unknown", recent, teamName(siena), teamName(opponent));
    var commonOpponents = buildCommonOpponents(recent.siena && recent.siena.allGames, recent.opponent && recent.opponent.allGames);
    var styles = {
      siena: classifyStyle(metrics.siena, fourFactors && fourFactors.siena, teamName(siena)),
      opponent: classifyStyle(metrics.opponent, fourFactors && fourFactors.opponent, teamName(opponent))
    };
    var factors = buildFactors(metrics, recent, { siena: teamName(siena), opponent: teamName(opponent) }, fourFactors, venueAngle);
    var h2h=extractHeadToHead(schedules[2],opponentId).concat(extractHeadToHead(schedules[3],opponentId))
      .sort(function(a,b){return new Date(b.date)-new Date(a.date);}).slice(0,5);
    var players=currentSummary.boxscore && currentSummary.boxscore.players || [];
    var playerLeaders=[];
    players.forEach(function(group){
      var teamIdValue=teamId(group);
      var teamLabel=teamName(group);
      var best=null;
      (group.statistics||[]).forEach(function(category){
        (category.athletes||[]).forEach(function(row){
          if(row.didNotPlay) return;
          var athlete=row.athlete||{};
          var points=num((row.stats||[])[1]);
          if(points!=null && (!best || points>best.points)) best={name:athlete.displayName||athlete.fullName||"Player",points:points};
        });
      });
if(best) playerLeaders.push({isSiena:teamIdValue===String(sienaId),teamId:teamIdValue,team:teamLabel,player:best.name,points:best.points});
    });
    if (!playerLeaders.length) {
      playerLeaders = readDomPlayersToWatch(teamName(siena), teamName(opponent));
    }
    var scouting = buildScoutingRoles(playerLeaders, sienaId);
return {
  game:game, sienaId:sienaId, opponentId:opponentId, sienaName:teamName(siena), opponentName:teamName(opponent),
  homeAway:siena.homeAway||"unknown", metrics:metrics,fourFactors:fourFactors,styles:styles,
  venueAngle:venueAngle,commonOpponents:commonOpponents,scouting:scouting,
  recent:recent,recentSummary:buildRecentSummary(recent,metrics),
  seasonSOS:{siena:seasonSOS[0],opponent:seasonSOS[1]},
  factors:factors,headToHead:h2h,playerLeaders:playerLeaders,
  gameId:String(game.id), summary:currentSummary, status:(stateOf(game)||"pre").toLowerCase()
};
  }
async function refresh() {
    if(running) return DATA;
    if(!el("sh-command-center") && !el("sh-pregame-last-five") && !el("sh-pregame-keys")) return null;
    var cc=window.SienaHoopCommandCenter;
    var game=cc&&cc.getCurrentGame?cc.getCurrentGame():null;
    if(!game||!game.id){
      if(attempts++<20){setTimeout(refresh,1500);}
      return DATA;
    }
var state=(stateOf(game)||"pre").toLowerCase();
    if(state!=="pre" && state!=="post"){
      attempts=0;
      setSuiteVisibility(false);
      return DATA;
    }
    var gid = String(game.id);
    if (DATA && DATA.gameId === gid && DATA.status === state && state === "post") {
      mountPostgame(DATA);
      setSuiteVisibility(true);
      return DATA;
    }
    running=true;
    try {
      var data=await collect();
      var latestGame=cc&&cc.getCurrentGame?cc.getCurrentGame():game;
      var latestState=(stateOf(latestGame)||"pre").toLowerCase();
      if(latestState!=="pre" && latestState!=="post"){
        setSuiteVisibility(false);
        attempts=0;
        return DATA;
      }
      if(data){
        DATA=data;
        if(latestState==="post"){
          mountPostgame(data);
        } else {
          mount(data);
        }
        setSuiteVisibility(true);
        attempts=0;
      }
      else if(attempts++<20){setTimeout(refresh,1500);}
      if (data && latestState === "pre" && (!data.playerLeaders.length || !data.fourFactors || data.metrics.siena.ppg == null) && attempts++ < 6) {
        setTimeout(refresh, 1600);
      }
      return DATA;
    } catch(e) {
      console.warn("SienaHoop Pregame Intelligence update:",e);
      var host=el("sh-pregame-intelligence-suite");
      if(host && !DATA && (stateOf(cc&&cc.getCurrentGame?cc.getCurrentGame():null)||"pre").toLowerCase()==="pre") {
        host.innerHTML='<div class="sh-pi-analysis-note">Pregame analysis is waiting for complete ESPN matchup data. Existing Command Center panels are unaffected.</div>';
      }
      return DATA;
    } finally { running=false; }
  }
    
  function start() {
    if(timer) clearInterval(timer);
    refresh();
    timer=setInterval(function(){
      var game=window.SienaHoopCommandCenter&&window.SienaHoopCommandCenter.getCurrentGame?window.SienaHoopCommandCenter.getCurrentGame():null;
      if(game && stateOf(game)==="pre") refresh();
    },REFRESH_MS);
  }
  var MANUAL_DATA = null;
  function publicRecent(games) {
    var last=(games||[]).slice(-5);
    return {wins:last.filter(function(g){return g.won;}).length,losses:last.filter(function(g){return !g.won;}).length,ppg:avg(last.map(function(g){return num(g.score!=null?g.score:g.sienaScore);})),papg:avg(last.map(function(g){return num(g.against!=null?g.against:g.opponentScore);})),margin:avg(last.map(function(g){return num(g.margin!=null?g.margin:(g.score!=null?g.score-g.against:g.sienaScore-g.opponentScore));}))};
  }
  window.SienaHoopPregameEngine={
    version:"2.0.6",
    num:num,
    average:avg,
    difference:function(a,b){return Number.isFinite(num(a))&&Number.isFinite(num(b))?num(a)-num(b):null;},
    recentTrends:publicRecent,
    compareFactors:function(factors){return (factors||[]).slice().sort(function(a,b){return Math.abs(num(b.impact)||0)-Math.abs(num(a.impact)||0);});},
    rankFactors:function(factors,count){return window.SienaHoopPregameEngine.compareFactors(factors).slice(0,count||3);},
    setData:function(data){MANUAL_DATA=data;},
    getData:function(){return DATA||MANUAL_DATA;},
    refresh:refresh
  };
  window.SienaHoopTwoTeamTrends={
    read:function(){
      if(!DATA) return null;
      var out={};
      out.Siena={games:DATA.recent.siena.games,record:DATA.recent.siena.record,ppg:DATA.recent.siena.ppg,papg:DATA.recent.siena.papg,margin:DATA.recent.siena.margin};
      out[DATA.opponentName]={games:DATA.recent.opponent.games,record:DATA.recent.opponent.record,ppg:DATA.recent.opponent.ppg,papg:DATA.recent.opponent.papg,margin:DATA.recent.opponent.margin};
      return out;
    }
  };
  window.SienaHoopFormComparison={
    compare:function(){
      if(!DATA) return null;
      return {Siena:{recent:DATA.recent.siena,season:DATA.metrics.siena},Opponent:{recent:DATA.recent.opponent,season:DATA.metrics.opponent}};
    }
  };
  window.SienaHoopPregameSuite={version:"2.0.8",refresh:refresh,getData:function(){return DATA;},collect:collect,isMounted:function(){return !!el("sh-pregame-intelligence-suite");}};

  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
})();

