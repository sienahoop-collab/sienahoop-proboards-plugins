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
      window.SienaHoopPregameSuite.version === "2.0.7") return;
  
  if (window.SienaHoopPregameSuite &&
      window.SienaHoopPregameSuite.version === "2.0.6") return;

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

async function getRecentTeam(id) {
    var schedule = await cacheFetch("schedule:"+id, scheduleUrl(id));
    var allCompleted = getRecordFromSchedule(schedule, id);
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

    return {
      teamId:String(id),
      games:detailed,
      completedGames:allCompleted.length,

      seasonPpg:avg(allCompleted.map(function (g) { return g.score; })),
      seasonPapg:avg(allCompleted.map(function (g) { return g.against; })),
      seasonMargin:avg(allCompleted.map(function (g) { return g.margin; })),
      seasonGames:allCompleted.length,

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
  function currentSeasonMetrics(summary, sienaId, opponentId) {
    var s = statsFromSummary(summary, sienaId);
    var o = statsFromSummary(summary, opponentId);
    var dom = seasonStatsFromDom();
    function domPick(part) {
      var keys = Object.keys(dom);
      var row = keys.find(function (k) { return part.test(k); });
      return row ? dom[row] : null;
    }
    var ppg = domPick(/points per game/), papg = domPick(/points allowed/), reb = domPick(/rebounds per game/), to = domPick(/turnovers per game/), fg = domPick(/field goal/), three = domPick(/three.point/);
    if (ppg) { s.ppg = ppg.siena; o.ppg = ppg.opponent; }
    if (papg) { s.papg = papg.siena; o.papg = papg.opponent; }
    if (reb) { s.rebounds = reb.siena; o.rebounds = reb.opponent; }
    if (to) { s.turnovers = to.siena; o.turnovers = to.opponent; }
    if (fg) { s.fg = fg.siena; o.fg = fg.opponent; }
    if (three) { s.three = three.siena; o.three = three.opponent; }
    return { siena:s, opponent:o };
  }
  function sampleConfidence(games) { return Math.max(0.35, Math.min(1, (games || 0) / 12)); }
  function makeFactor(name, category, edge, scale, weight, explanation, sienaAction, opponentCounter, recentSignal, sample) {
    if (!Number.isFinite(edge)) return null;
    var confidence = sampleConfidence(sample);
    var recentMultiplier = Number.isFinite(recentSignal) ? Math.max(0.75, Math.min(1.25, 1 + recentSignal / 20)) : 1;
    var impact = Math.min(3, Math.abs(edge) / scale) * weight * confidence * recentMultiplier;
    return {
      name:name, category:category, edge:edge, side:edge >= 0 ? "Siena" : "Opponent",
      impact:impact, level:impact >= 0.9 ? "High impact" : impact >= 0.48 ? "Moderate impact" : "Supporting factor",
      explanation:explanation, action:sienaAction, counter:opponentCounter
    };
  }
  function buildFactors(metrics, recent) {
    var s=metrics.siena, o=metrics.opponent, rs=recent.siena, ro=recent.opponent;
    var factors=[];
    var sienaOffenseVsDefense = s.ppg != null && o.papg != null ? s.ppg-o.papg : null;
    var opponentOffenseVsDefense = o.ppg != null && s.papg != null ? o.ppg-s.papg : null;
    var offenseEdge = sienaOffenseVsDefense != null && opponentOffenseVsDefense != null
      ? sienaOffenseVsDefense-opponentOffenseVsDefense : null;
    if (Number.isFinite(offenseEdge)) factors.push(makeFactor("Offensive execution","offense",offenseEdge,10,1.05,"The scoring-versus-defense matchup indicates which team is more likely to create efficient scoring opportunities.","Get into the preferred offensive action early and avoid empty possessions.","Make the opponent score over a set defense and limit transition chances.",rs.margin != null && ro.margin != null ? rs.margin-ro.margin : null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    var rebS = rs.rebounds != null ? rs.rebounds : s.rebounds;
    var rebO = ro.rebounds != null ? ro.rebounds : o.rebounds;
    if (rebS != null && rebO != null) factors.push(makeFactor("Rebounding and second chances","rebounding",rebS-rebO,5,1.0,"The stronger rebounding profile can create extra possessions and end the opponent's trips.","Establish inside position, pursue offensive boards selectively and finish defensive rebounds.","Box out as a unit and prevent second-chance possessions.",rs.rebounds != null && ro.rebounds != null ? rs.rebounds-ro.rebounds : null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    var toS = rs.turnovers != null ? rs.turnovers : s.turnovers;
    var toO = ro.turnovers != null ? ro.turnovers : o.turnovers;
    if (toS != null && toO != null) factors.push(makeFactor("Ball security","turnovers",toO-toS,3,0.95,"The team that protects the ball better can preserve possessions and reduce opponent transition chances.","Use strong spacing, clear passing angles and controlled early possessions.","Pressure the ball without sacrificing defensive position.",rs.turnovers != null && ro.turnovers != null ? ro.turnovers-rs.turnovers : null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    if (s.three != null && o.three != null) factors.push(makeFactor("Perimeter shooting","perimeter",s.three-o.three,5,0.9,"Three-point accuracy can change scoring efficiency, especially when paired with reliable perimeter defense.","Create clean catch-and-shoot opportunities and close possessions with defensive rebounds.","Run shooters off the line and contest without giving up straight-line drives.",rs.three != null && ro.three != null ? rs.three-ro.three : null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    if (s.fg != null && o.fg != null) factors.push(makeFactor("Overall shooting efficiency","shooting",s.fg-o.fg,5,0.85,"A shooting-efficiency edge can indicate more productive possessions across the game.","Prioritize quality attempts and avoid settling for contested shots.","Contest the paint and perimeter while limiting fouls.",null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    if (s.ortg != null && o.drtg != null && o.ortg != null && s.drtg != null) {
      var effEdge=(s.ortg-o.drtg)-(o.ortg-s.drtg);
      factors.push(makeFactor("Offensive and defensive efficiency","efficiency",effEdge,8,1.1,"The efficiency matchup compares each offense with the opposing defense rather than relying on scoring totals alone.","Create efficient half-court possessions and defend without fouling.","Force difficult attempts and disrupt the opponent's preferred actions.",null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    }
    if (rs.margin != null && ro.margin != null) factors.push(makeFactor("Recent team form","form",rs.margin-ro.margin,8,0.7,"Last-five scoring margins show whether recent results differ from each team's season identity.","Carry forward the habits that have produced recent positive possessions.","Make the opponent prove its recent form against a new matchup.",null,Math.min(recent.siena.completedGames,recent.opponent.completedGames)));
    var scheduleStrengthDifference = rs.opponentStrength != null && ro.opponentStrength != null
      ? rs.opponentStrength-ro.opponentStrength : null;
    if (scheduleStrengthDifference != null) {
      factors.forEach(function(f){
        var directional = (f.edge >= 0 ? 1 : -1) * scheduleStrengthDifference;
        f.impact *= Math.max(0.9,Math.min(1.1,1+directional*0.2));
        f.scheduleStrengthAdjusted = true;
      });
    }
    return factors.filter(Boolean).sort(function(a,b){return b.impact-a.impact;});
  }
  function factorText(f) {
    if (!f) return "The available statistics do not establish a clear deciding factor.";
    var side = f.side === "Siena" ? "Siena" : "the opponent";
    var base = f.name === "Rebounding and second chances" ? side + " has the stronger rebounding profile, which can create extra possessions and limit second chances." :
      f.name === "Ball security" ? side + " has the ball-security edge, making possession control an important part of the matchup." :
      f.name === "Perimeter shooting" ? side + " has the stronger perimeter shooting profile, making three-point shot quality and coverage important." :
      f.name === "Offensive and defensive efficiency" ? side + " has the more favorable offensive-versus-defensive efficiency matchup." :
      side + " has the more favorable " + f.name.toLowerCase() + " profile in the available data.";
    return base.charAt(0).toUpperCase() + base.slice(1);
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
      var home=r.home||[], away=r.away||[];
      var homeAwayText=(home.length>=2||away.length>=2)?('Home '+home.filter(function(g){return g.won;}).length+'-'+home.filter(function(g){return !g.won;}).length+' across '+home.length+' games; away '+away.filter(function(g){return g.won;}).length+'-'+away.filter(function(g){return !g.won;}).length+' across '+away.length+' games.') : '';
      return {label:label,record:r.record,ppg:r.ppg,papg:r.papg,margin:r.margin,games:games,seasonPpg:seasonPpg,seasonPapg:seasonPapg,rebounds:r.rebounds,turnovers:r.turnovers,homeAwayText:homeAwayText,opponentStrength:r.opponentStrength};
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
      html+='<article class="sh-pi-trend-team"><h4>'+esc(t.label)+'</h4><div class="sh-pi-trend-record">'+(t.record.wins+'-'+t.record.losses)+' <span>LAST FIVE</span></div><div class="sh-pi-trend-stats"><div><b>'+fmt(t.ppg)+'</b><span>PPG</span></div><div><b>'+fmt(t.papg)+'</b><span>POINTS ALLOWED</span></div><div><b>'+signed(t.margin)+'</b><span>SCORING MARGIN</span></div></div>';
      if(delta!=null) html+='<p class="sh-pi-trend-note">Recent scoring is '+(Math.abs(delta)<1.5?'close to':delta>0?'above':'below')+' this team’s season baseline by '+fmt(Math.abs(delta))+' points per game.</p>';
      if(t.seasonPapg!=null && t.papg!=null) html+='<p class="sh-pi-trend-note">Recent points allowed: '+fmt(t.papg)+' per game versus a season baseline of '+fmt(t.seasonPapg)+'.</p>';
      if(t.rebounds!=null || t.turnovers!=null) html+='<div class="sh-pi-trend-extra">'+(t.rebounds!=null?'<span>Recent rebounds: <b>'+fmt(t.rebounds)+'</b></span>':'')+(t.turnovers!=null?'<span>Recent turnovers: <b>'+fmt(t.turnovers)+'</b></span>':'')+'</div>';
      if(t.homeAwayText) html+='<p class="sh-pi-trend-note">'+esc(t.homeAwayText)+'</p>';
      html+='</article>';
    });
    html+='</div><p class="sh-pi-analysis-note">Recent averages are calculated from completed game scores. Rebounding and turnover trends are shown only when ESPN game summaries provide those statistics.</p></div>';
    host.insertAdjacentHTML("beforeend",html);
  }
  function renderFactors(data) {
    var cards=data.factors.slice(0,3).map(function(f,i){
      return '<article class="sh-pi-factor"><div class="sh-pi-factor-rank">'+(i+1)+'</div><div class="sh-pi-factor-body"><div class="sh-pi-factor-top"><h4>'+esc(f.name)+'</h4><span>'+esc(f.level)+'</span></div><p>'+esc(factorText(f))+'</p><div class="sh-pi-factor-edge">Advantage: <b>'+esc(f.side)+'</b></div></div></article>';
    }).join("");
    return '<div class="sh-pi-analysis-kicker">WHAT COULD DECIDE THIS GAME?</div>'+(cards||'<p class="sh-pi-analysis-note">Not enough comparable statistics are available to rank matchup factors yet.</p>');
  }
  function renderVerdict(data) {
    var f=data.factors[0];
    if(!f) return '<div class="sh-pi-analysis-kicker">THE DECIDING FACTOR</div><p class="sh-pi-analysis-note">A deciding factor will appear when comparable team statistics are available.</p>';
    var headline=f.category==="rebounding"?"Control the glass":f.category==="turnovers"?"Win the possession battle":f.category==="perimeter"?"Manage the perimeter":f.category==="efficiency"?"Win the efficiency matchup":f.category==="offense"?"Make possessions count":f.category==="form"?"Sustain recent form":"Create efficient shots";
    var sienaMust=f.side==="Siena"?f.action:"Siena must limit the opponent's advantage by executing sound team defense and avoiding preventable mistakes.";
    return '<div class="sh-pi-analysis-kicker">THE DECIDING FACTOR</div><h3>'+esc(headline)+'</h3><p>'+esc(factorText(f))+'</p><div class="sh-pi-verdict-columns"><div><b>WHAT SIENA MUST DO</b><p>'+esc(sienaMust)+'</p></div><div><b>WHAT COULD CHANGE THE MATCHUP</b><p>'+esc(f.counter)+'</p></div></div>';
  }
  function buildThreeKeys(data) {
    var s=data.metrics && data.metrics.siena || {};
    var o=data.metrics && data.metrics.opponent || {};
    var factors=data.factors || [];
    var factor=function(category){return factors.find(function(f){return f.category===category;})||null;};
    var offense=factor("offense")||factor("efficiency")||factor("shooting");
    var perimeter=factor("perimeter");
    var rebounding=factor("rebounding");
    var turnovers=factor("turnovers");
    var recentS=data.recent && data.recent.siena || {};
    var recentO=data.recent && data.recent.opponent || {};

    // These are tactical assignments, not a second rendering of the ranked factors.
    // Each key addresses a different phase of the game: offense, defense, and
    // possession/transition. Statistical edges shape the instruction, not its title.
    var attackTitle="Create advantages before taking the shot";
    var attackText="Use spacing and purposeful ball movement to make the defense shift. Attack the first clear advantage, then keep the possession alive with a second action rather than forcing a contested attempt.";
    if(offense && offense.side==="Siena") {
      attackText="Use Siena's more favorable scoring matchup to apply pressure early in possessions. Attack a clear lane or mismatch, and make the defense rotate before settling for a perimeter attempt.";
    } else if(offense && offense.side==="Opponent") {
      attackText="Make the opponent defend multiple actions. Use patient spacing, touch the paint when available and move the ball out of pressure instead of accepting a difficult first look.";
    }
    if(s.fg!=null && o.fg!=null && s.fg>o.fg+3) {
      attackText+=" Keep prioritizing high-quality attempts; the available shooting numbers support avoiding low-value, rushed shots.";
    }

    var defenseTitle="Make the opponent earn clean looks";
    var defenseText="Protect the lane first, communicate through screens and close out under control. Stay between the ball and the basket without giving up easy drives or unnecessary fouls.";
    if(perimeter && perimeter.side==="Opponent") {
      defenseText="Shrink the space for the opponent's perimeter shooters: identify threats early, close out under control and take away clean catch-and-shoot looks without surrendering straight-line drives.";
    } else if(perimeter && perimeter.side==="Siena") {
      defenseText="Use disciplined perimeter coverage to turn Siena's shooting profile into defensive pressure too: contest without fouling, then finish the stop with a rebound.";
    } else if(o.three!=null && s.three!=null && o.three>s.three) {
      defenseText="Prioritize communication on the perimeter, run shooters off clean catch-and-shoot opportunities and force the opponent to create points inside the arc.";
    }
    if(o.ppg!=null && s.papg!=null && o.ppg>s.papg+5) {
      defenseText+=" Avoid giving the opponent easy early-clock chances; get organized in transition before matching up.";
    }

    var possessionTitle="Turn stops into complete possessions";
    var possessionText="Sprint back after shots, locate a body and finish defensive trips with a rebound. On offense, send players to the glass selectively and keep enough balance to prevent transition chances.";
    if(rebounding && rebounding.side==="Siena") {
      possessionText="Use Siena's rebounding edge to end defensive trips decisively. Send the right players to the offensive glass, but keep floor balance so second-chance attempts do not create opponent fast breaks.";
    } else if(rebounding && rebounding.side==="Opponent") {
      possessionText="Commit all five players to defensive rebounding responsibilities. Make contact early, pursue the ball as a group and limit the opponent to one shot whenever possible.";
    }
    if(turnovers && turnovers.side==="Opponent") {
      possessionText+=" When the opportunity is there, pressure passing lanes selectively and turn a clean stop into controlled transition offense.";
    } else if(turnovers && turnovers.side==="Siena") {
      possessionText+=" Keep outlets and passes simple under pressure; value each possession and do not trade a live-ball turnover for a low-percentage chance.";
    }
    if(recentS.margin!=null && recentO.margin!=null && recentS.margin<recentO.margin-4) {
      possessionText+=" A strong response in the game's effort possessions—getting back, securing loose balls and finishing rebounds—will be especially important.";
    }

    return [
      {title:attackTitle,body:attackText},
      {title:defenseTitle,body:defenseText},
      {title:possessionTitle,body:possessionText}
    ];
  }

  function renderKeysAndFirstFive(data) {
    var keys=el("sh-pregame-keys");
    if(keys){
      keys.innerHTML='<div class="sh-pi-redesign-heading">THREE KEYS TO VICTORY</div><p class="sh-pi-redesign-subtitle">THE GAME-LONG PLAN</p>'+buildThreeKeys(data).map(function(key,i){
        return '<article class="sh-pi-key-card"><span>KEY '+(i+1)+'</span><h4>'+esc(key.title)+'</h4><p>'+esc(key.body)+'</p></article>';
      }).join("");
    }
    var opening=el("sh-pregame-first-five");
    if(opening){
      var top=data.factors;
      var perimeter=top.find(function(f){return f.category==="perimeter";});
      var glass=top.find(function(f){return f.category==="rebounding";});
      var ball=top.find(function(f){return f.category==="turnovers";});
      var off=top.find(function(f){return f.category==="offense"||f.category==="efficiency";});
      var offense=off?(off.side==="Siena"?"Use the opening possessions to reach Siena's efficient scoring actions; avoid settling for a rushed first shot.":"Start with spacing and a clean first action. Make the opponent defend multiple options before forcing a shot."):"Establish spacing, identify the first good shot and avoid a rushed opening possession.";
      var defense=perimeter?"Locate the opponent's perimeter threats before the first shot and close out under control.":"Set the defensive matchups early, communicate through screens and make the opponent execute in the half court.";
      var possession=glass?"On the first defensive trip, finish the possession with five players rebounding; on offense, pursue only controlled second chances.":ball?"Use secure outlets and strong passing angles on the first few possessions; make the opponent earn turnovers.":"Prioritize clean defensive rebounds and safe outlet passes to establish possession control.";
      var indicators=["Does Siena get a quality attempt on its first two offensive trips?","Are the opponent's first perimeter attempts contested?","Does Siena finish its first defensive possessions without giving up second chances?"];
      var sienaLeader=data.playerLeaders.find(function(p){return p.teamId===String(data.sienaId);});
      var opponentLeader=data.playerLeaders.find(function(p){return p.teamId===String(data.opponentId);});
      var playerNote=sienaLeader&&opponentLeader?'<div class="sh-pi-player-matchup"><b>AVAILABLE SCORING LEADERS</b><p>'+esc(sienaLeader.player)+' ('+esc(data.sienaName)+', '+sienaLeader.points+' PTS in available summary) · '+esc(opponentLeader.player)+' ('+esc(data.opponentName)+', '+opponentLeader.points+' PTS in available summary).</p></div>':'';
      opening.innerHTML='<div class="sh-pi-redesign-heading">FIRST FIVE MINUTES</div><p class="sh-pi-redesign-subtitle">OPENING EXECUTION — NOT THE FULL-GAME PLAN</p><div class="sh-pi-opening-grid"><article><span>FIRST OFFENSIVE PRIORITY</span><p>'+esc(offense)+'</p></article><article><span>FIRST DEFENSIVE PRIORITY</span><p>'+esc(defense)+'</p></article><article><span>EARLY POSSESSION PRIORITY</span><p>'+esc(possession)+'</p></article></div>'+playerNote+'<div class="sh-pi-early-indicators"><b>EARLY INDICATORS TO WATCH</b><ul>'+indicators.map(function(x){return '<li>'+esc(x)+'</li>';}).join("")+'</ul></div>';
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



function renderPredictor(data) {
    var s = data.recent && data.recent.siena || {};
    var o = data.recent && data.recent.opponent || {};
    var sm = data.metrics && data.metrics.siena || {};
    var om = data.metrics && data.metrics.opponent || {};

    function available(primary, fallback) {
      if (Number.isFinite(num(primary))) return num(primary);
      if (Number.isFinite(num(fallback))) return num(fallback);
      return null;
    }

    function displayAvg(value) {
      var n = Number(value);
      return value != null && value !== "" && Number.isFinite(n)
        ? n.toFixed(1)
        : "—";
    }
function displaySOS(value) {
  return value !== null && Number.isFinite(value)
    ? (value * 100).toFixed(1) + "%"
    : "Unavailable";
}
    var sOff = available(s.seasonPpg, sm.ppg);
    var sDef = available(s.seasonPapg, sm.papg);
    var oOff = available(o.seasonPpg, om.ppg);
    var oDef = available(o.seasonPapg, om.papg);

    var location = data.homeAway === "home"
      ? data.sienaName + " is at home"
      : data.homeAway === "away"
        ? data.sienaName + " is on the road"
        : "Home-court status is not confirmed";

    var h2hText = data.headToHead && data.headToHead.length
      ? " Recent head-to-head results are available as secondary context."
      : " No meaningful recent head-to-head sample is available.";

    var factors = data.factors || [];
    var factorNames = factors.map(function(f) {
      return f.name;
    }).join(", ");

    if (sOff == null || sDef == null || oOff == null || oDef == null) {
      return '<div class="sh-pi-analysis-kicker">GAME-WINNING PREDICTOR</div>' +
        '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>AWAITING COMPARABLE SEASON DATA</b></div>' +
        '<p class="sh-pi-analysis-note">A projected score cannot yet be calculated because one or more season scoring or defensive averages are unavailable. The model will not substitute invented values.</p>' +
        '<p class="sh-pi-analysis-note">Current matchup inputs: ' + esc(factorNames || "Waiting for comparable statistics") + '.</p>';
    }

    // Regulation projection: blend each offense with the opposing defense.
    var sBase = (sOff + oDef) / 2;
    var oBase = (oOff + sDef) / 2;

    // Last-five form contributes 20% of the difference from season averages.
    var sRecentAdjustment = 0;
    var oRecentAdjustment = 0;

    if (Number.isFinite(num(s.ppg))) {
      sRecentAdjustment += 0.20 * (num(s.ppg) - sOff);
    }
    if (Number.isFinite(num(o.papg))) {
      sRecentAdjustment += 0.20 * (num(o.papg) - oDef);
    }
    if (Number.isFinite(num(o.ppg))) {
      oRecentAdjustment += 0.20 * (num(o.ppg) - oOff);
    }
    if (Number.isFinite(num(s.papg))) {
      oRecentAdjustment += 0.20 * (num(s.papg) - sDef);
    }

var sSOS = data.seasonSOS && Number.isFinite(data.seasonSOS.siena)
  ? data.seasonSOS.siena : null;

var oSOS = data.seasonSOS && Number.isFinite(data.seasonSOS.opponent)
  ? data.seasonSOS.opponent : null;

var strengthDifference = sSOS !== null && oSOS !== null
  ? sSOS - oSOS : 0;

var strengthAdjustment = strengthDifference * 6;

var sProjection = Math.max(0,
  sBase + sRecentAdjustment + strengthAdjustment
);

var oProjection = Math.max(0,
  oBase + oRecentAdjustment - strengthAdjustment
);

    var sScore = Math.round(sProjection);
    var oScore = Math.round(oProjection);
    var margin = sScore - oScore;

    var sRecentCount = Array.isArray(s.games) ? s.games.length : 0;
    var oRecentCount = Array.isArray(o.games) ? o.games.length : 0;

    var lean = Math.abs(margin) <= 2
      ? "PROJECTED CLOSE GAME"
      : margin > 0
        ? data.sienaName + " PROJECTED TO WIN"
        : data.opponentName + " PROJECTED TO WIN";

    var marginText = margin === 0
      ? "Regulation is projected to finish tied"
      : margin > 0
        ? data.sienaName + " by " + Math.abs(margin) + " points"
        : data.opponentName + " by " + Math.abs(margin) + " points";

    // Overtime is projected only when regulation rounds to a tie.
    // Men's college basketball overtime periods are five minutes.
    var overtimeHtml = "";

    if (margin === 0) {
      var sOTRaw = sProjection / 8;
      var oOTRaw = oProjection / 8;

      var sOT = Math.round(sOTRaw);
      var oOT = Math.round(oOTRaw);

      // If rounded overtime scores tie, use the unrounded model edge.
      // Do not invent a winner when the underlying projections are equal.
      if (sOT === oOT && sOTRaw !== oOTRaw) {
        if (sOTRaw > oOTRaw) {
          sOT += 1;
        } else {
          oOT += 1;
        }
      }

      var sFinal = sScore + sOT;
      var oFinal = oScore + oOT;
      var otWinnerText = "";

      if (sFinal > oFinal) {
        otWinnerText = data.sienaName + " PROJECTED TO WIN";
      } else if (oFinal > sFinal) {
        otWinnerText = data.opponentName + " PROJECTED TO WIN";
      } else {
        otWinnerText = "NO CLEAR PROJECTED WINNER";
      }

      overtimeHtml =
        '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>PROJECTED OVERTIME</b></div>' +
        '<p class="sh-pi-analysis-note">Regulation is projected to end in a tie. The model adds a separate five-minute overtime estimate.</p>' +
        '<div class="sh-pi-predictor-grid">' +
          '<div><b>' + esc(data.sienaName) + '</b><strong>+' + sOT + '</strong><span>Projected overtime points</span></div>' +
          '<div><b>' + esc(data.opponentName) + '</b><strong>+' + oOT + '</strong><span>Projected overtime points</span></div>' +
        '</div>' +
        '<h3>' + esc(otWinnerText) + '</h3>' +
        '<div class="sh-pi-predictor-grid">' +
          '<div><b>' + esc(data.sienaName) + '</b><strong>' + sFinal + '</strong><span>Projected final score</span></div>' +
          '<div><b>' + esc(data.opponentName) + '</b><strong>' + oFinal + '</strong><span>Projected final score</span></div>' +
        '</div>' +
        '<p class="sh-pi-analysis-note">Overtime scoring is an experimental five-minute rate estimate based on the regulation projections. It is not yet calibrated against historical overtime results.</p>';
    }

    return '<div class="sh-pi-analysis-kicker">GAME-WINNING PREDICTOR</div>' +
      '<div class="sh-pi-predictor-status"><span class="sh-pi-status-dot"></span><b>PRELIMINARY SCORE ESTIMATE</b></div>' +
      '<h3>' + esc(margin === 0 ? "REGULATION PROJECTED TO END TIED" : lean) + '</h3>' +
      '<div class="sh-pi-predictor-grid">' +
        '<div><b>' + esc(data.sienaName) + '</b><strong>' + sScore + '</strong><span>Regulation points</span></div>' +
        '<div><b>' + esc(data.opponentName) + '</b><strong>' + oScore + '</strong><span>Regulation points</span></div>' +
      '</div>' +
      '<p class="sh-pi-analysis-note"><b>' + esc(marginText) + '.</b> ' +
      esc(location) + '. Recent head-to-head results are secondary context.</p>' +
      overtimeHtml +
      '<div class="sh-pi-analysis-note">' +
        '<b>MODEL INPUTS</b><br>' +
        '<b>' + esc(data.sienaName) + ':</b> Season ' +
        displayAvg(s.seasonPpg) + ' PPG / ' +
        displayAvg(s.seasonPapg) + ' PAPG; last ' +
        sRecentCount + ' games: ' +
        displayAvg(s.ppg) + ' PPG / ' +
        displayAvg(s.papg) + ' PAPG.<br>' +
        '<b>' + esc(data.opponentName) + ':</b> Season ' +
        displayAvg(o.seasonPpg) + ' PPG / ' +
        displayAvg(o.seasonPapg) + ' PAPG; last ' +
        oRecentCount + ' games: ' +
displayAvg(o.ppg) + ' PPG / ' +
displayAvg(o.papg) + ' PAPG.<br>' +
        '<b>Schedule strength:</b> ' +
        esc(data.sienaName) + ' ' + displaySOS(sSOS) +
        ' / ' + esc(data.opponentName) + ' ' + displaySOS(oSOS) +
        '<br><b>Factor 6 adjustment:</b> ' +
        (strengthAdjustment >= 0 ? '+' : '') +
        strengthAdjustment.toFixed(2) + ' points to ' +
        esc(data.sienaName) + '; ' +
        (strengthAdjustment <= 0 ? '+' : '-') +
        Math.abs(strengthAdjustment).toFixed(2) + ' to ' +
        esc(data.opponentName) + '.' +
      '</div>' +
      '<p class="sh-pi-analysis-note">Projection method: season scoring and points-allowed averages are combined for each matchup. Last-five scoring and defensive trends contribute a 20% adjustment to the season baseline. Factor 6 applies an additional schedule-strength adjustment based on each team’s opponents’ pregame winning percentages. No home-court bonus or win probability is applied.</p>' +
      '<p class="sh-pi-analysis-note">This is an experimental statistical estimate, not a calibrated forecast. Its accuracy must be measured against completed games before the model is tuned or probabilities are published. ' +
      esc(h2hText) + '</p>';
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
    existing.innerHTML=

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
    existing.innerHTML='<div class="sh-pi-suite-header"><div>SIENAHOOP PREGAME INTELLIGENCE</div><p>ADVANCED MATCHUP ANALYSIS</p></div><div class="sh-pi-suite-grid"><section class="sh-pi-suite-card sh-pi-factor-panel">'+renderFactors(data)+'</section><section class="sh-pi-suite-card sh-pi-verdict-panel">'+renderVerdict(data)+'</section><section class="sh-pi-suite-card sh-pi-predictor-panel">'+renderPredictor(data)+'</section></div><div class="sh-pi-suite-footer">Analysis uses available season statistics and completed-game results. Schedule strength adjusts the projected score using opponents’ pregame winning percentages. If the required schedule data is unavailable, the model omits this adjustment rather than inventing values. Missing data is not estimated or invented.</div>';
    renderRecent(data);
    renderKeysAndFirstFive(data);
    renderRematch(data);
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
    var currentSummary=await cacheFetch("summary:"+game.id,summaryUrl(game.id));
    var schedules=await Promise.all([
      getRecentTeam(sienaId), getRecentTeam(opponentId),
      cacheFetch("schedule:"+sienaId,scheduleUrl(sienaId,SEASON)),
      cacheFetch("schedule:"+sienaId+":"+(SEASON-1),scheduleUrl(sienaId,SEASON-1)).catch(function(){return null;})
    ]);
var recent={siena:schedules[0],opponent:schedules[1],opponentName:teamName(opponent)};

var seasonSOS=await Promise.all([
  getPregameScheduleStrength(sienaId,game.date).catch(function(){return null;}),
  getPregameScheduleStrength(opponentId,game.date).catch(function(){return null;})
]);

var metrics=currentSeasonMetrics(currentSummary,sienaId,opponentId);
    var factors=buildFactors(metrics,recent);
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
      if(best) playerLeaders.push({teamId:teamIdValue,team:teamLabel,player:best.name,points:best.points});
    });
return {
  game:game, sienaId:sienaId, opponentId:opponentId, sienaName:teamName(siena), opponentName:teamName(opponent),
  homeAway:siena.homeAway||"unknown", metrics:metrics,recent:recent,recentSummary:buildRecentSummary(recent,metrics),
  seasonSOS:{siena:seasonSOS[0],opponent:seasonSOS[1]},
  factors:factors,headToHead:h2h,playerLeaders:playerLeaders,
  status:stateOf(game)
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
    if(state!=="pre"){
      attempts=0;
      setSuiteVisibility(false);
      return DATA;
    }
    running=true;
    try {
      var data=await collect();
      var latestGame=cc&&cc.getCurrentGame?cc.getCurrentGame():game;
      var latestState=(stateOf(latestGame)||"pre").toLowerCase();
      if(latestState!=="pre"){
        setSuiteVisibility(false);
        attempts=0;
        return DATA;
      }
      if(data){DATA=data;mount(data);setSuiteVisibility(true);attempts=0;}
      else if(attempts++<20){setTimeout(refresh,1500);}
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
  window.SienaHoopPregameSuite={version:"2.0.6",refresh:refresh,getData:function(){return DATA;},collect:collect,isMounted:function(){return !!el("sh-pregame-intelligence-suite");}};

  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
})();

