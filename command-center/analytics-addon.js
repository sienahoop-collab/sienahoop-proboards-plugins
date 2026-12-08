/* ============================================================
   SIENAHOOP — ANALYTICS & UX ADD-ON (4TH STANDALONE PLUGIN)
   Paste into JS Component #1 of your new 4th ProBoards plugin.
   Leaves Command Center JS1/JS2, Live Situation & Pregame Suite
   100% untouched. Zero extra ESPN calls for Live/Post-Game!
   ============================================================ */
(function () {
  "use strict";

  if (window.SienaHoopAnalyticsAddon) return;
  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

  var ROOT = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";
  var BYATHLETE_API =
    "https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byathlete?region=us&lang=en&seasontype=2&isqualified=true&limit=50&conference=13&sort=offensive.avgPoints%3Adesc";
  var SIENA_ID = "2561";

  var summaryCache = Object.create(null);
  var teamStatsCache = Object.create(null);
  var scheduleCache = Object.create(null);
  var inFlight = Object.create(null);
  var byAthleteDefs = null;
  var byAthleteMap = Object.create(null);
  var byAthleteCount = 0;

  var latestGameId = "";
  var latestSummary = null;
  var lastRefreshAt = Date.now();
  var timelineUserOpened = Object.create(null);
  var enhanceQueued = false;
  var observerAttached = false;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function normName(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function toNum(v) {
    if (v == null || v === "") return null;
    var n = Number(String(v).replace(/[^0-9.-]/g, ""));
    return isFinite(n) ? n : null;
  }

  function fetchOnce(key, url) {
    if (inFlight[key]) return inFlight[key];
    inFlight[key] = fetch(url, { credentials: "omit", cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .finally(function () {
        delete inFlight[key];
      });
    return inFlight[key];
  }

  function ingestByAthletePayload(data) {
    if (!data || !Array.isArray(data.athletes)) return;
    if (Array.isArray(data.categories) && data.categories.length) {
      byAthleteDefs = data.categories;
    }
    data.athletes.forEach(function (entry) {
      var ath = entry && entry.athlete;
      if (!ath || !ath.displayName) return;
      byAthleteMap[normName(ath.displayName)] = entry;
      if (ath.shortName) byAthleteMap[normName(ath.shortName)] = entry;
      byAthleteCount++;
    });
  }

  /* Passive fetch interceptor: captures ESPN JSON already requested by Plugins 1-3 */
  if (typeof window.fetch === "function") {
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var promise = origFetch(input, init);
      if (url.indexOf("espn.com") !== -1) {
        promise.then(function (res) {
          if (!res || !res.ok || typeof res.clone !== "function") return;
          if (url.indexOf("/summary?event=") !== -1) {
            var m = url.match(/event=([^&]+)/);
            var eid = m ? decodeURIComponent(m[1]) : "";
            res.clone().json().then(function (data) {
              if (!data || !data.header) return;
              if (eid) summaryCache[eid] = data;
              var cur = getCurrentGame();
              if (cur && String(cur.id) === String(eid)) {
                latestGameId = String(eid);
                latestSummary = data;
                lastRefreshAt = Date.now();
              }
              scheduleEnhance();
            }).catch(function () {});
          } else if (url.indexOf("/statistics/byathlete") !== -1) {
            res.clone().json().then(function (data) {
              ingestByAthletePayload(data);
              scheduleEnhance();
            }).catch(function () {});
          } else if (url.indexOf("/teams/") !== -1 && url.indexOf("/schedule") !== -1) {
            var sm = url.match(/\/teams\/(\d+)\/schedule/);
            var tid = sm ? sm[1] : "";
            if (tid) {
              res.clone().json().then(function (data) {
                scheduleCache[tid] = data;
                scheduleEnhance();
              }).catch(function () {});
            }
          }
        }).catch(function () {});
      }
      return promise;
    };
  }

  function getCurrentGame() {
    try {
      return window.SienaHoopCommandCenter &&
        window.SienaHoopCommandCenter.getCurrentGame &&
        window.SienaHoopCommandCenter.getCurrentGame();
    } catch (_) {
      return null;
    }
  }

  function gameStateOf(game) {
    var comp = game && game.competitions && game.competitions[0];
    var st = (game && game.status) || (comp && comp.status) || {};
    var type = st.type || {};
    if (type.state) return type.state;
    if (type.completed) return "post";
    return "pre";
  }

  function teamIsSiena(t) {
    var team = (t && t.team) || t || {};
    return String(team.id || "") === SIENA_ID ||
      /siena/i.test((team.displayName || "") + " " + (team.name || ""));
  }

  function findSienaAndOpp(list) {
    var siena = (list || []).find(teamIsSiena);
    var opp = (list || []).find(function (t) { return t !== siena; });
    return { siena: siena, opponent: opp };
  }

  /* ============================================================
     1. STICKY QUICK-JUMP BAR + LIVE 30s COUNTDOWN & REFRESH
     ============================================================ */
  function ensureJumpBar(game, state) {
    var root = document.getElementById("sh-command-center");
    var scoreboard = document.getElementById("sh-command-scoreboard");
    if (!root || !scoreboard) return;

    var bar = document.getElementById("sh-command-jump-bar");
    if (!bar) {
      bar = document.createElement("nav");
      bar.id = "sh-command-jump-bar";
      bar.className = "sh-cc-jump-bar";
      bar.setAttribute("aria-label", "Command Center quick navigation");
      scoreboard.insertAdjacentElement("afterend", bar);
    }

    var candidates = state === "pre"
      ? [
          { id: "sh-command-stat-comparison", label: "Stats" },
          { id: "sh-command-players-to-watch", label: "Players" },
          { id: "sh-command-pregame-rotation", label: "Rotation" },
          { id: "sh-pregame-intelligence-suite", label: "Intel" },
          { id: "sh-pregame-keys", label: "Keys" },
          { id: "sh-command-season-results", label: "Season" }
        ]
     : state === "in"
      ? [
          { id: "sh-live-situation-panel", label: "Sit" },
          { id: "sh-command-game-leaders", label: "Leaders" },
          { id: "sh-command-player-stats", label: "Box" },
          { id: "sh-command-team-stats", label: "Team" },
          { id: "sh-command-game-flow", label: "Flow" }
        ]
      : [
          { id: "sh-command-team-stats", label: "Team" },
          { id: "sh-command-period-stats", label: "Scoring" },
          { id: "sh-command-game-flow", label: "Flow" },
          { id: "sh-command-game-leaders", label: "Leaders" },
          { id: "sh-command-player-stats", label: "Box" },
          { id: "sh-command-season-results", label: "Season" }
        ];

    var links = candidates.filter(function (c) {
      var el = document.getElementById(c.id);
      return el && el.style.display !== "none";
    });

    var sig = state + ":" + links.map(function (l) { return l.id; }).join(",");
    if (bar.getAttribute("data-sh-sig") !== sig) {
      bar.setAttribute("data-sh-sig", sig);
      var linksHtml = links.map(function (l) {
        return '<button type="button" class="sh-cc-jump-link" data-jump-target="' +
          esc(l.id) + '">' + esc(l.label) + '</button>';
      }).join("");

      var timerClass = state === "in" ? "sh-cc-jump-timer" : "sh-cc-jump-timer sh-cc-jump-timer-muted";
      var timerText = state === "in" ? "NEXT 30s" : (state === "post" ? "FINAL" : "PRE-GAME");

      bar.innerHTML =
        '<div class="sh-cc-jump-links">' + linksHtml + '</div>' +
        '<div class="sh-cc-jump-controls">' +
          '<span id="sh-jump-countdown" class="' + timerClass + '">' + timerText + '</span>' +
          '<button type="button" id="sh-jump-refresh-btn" class="sh-cc-jump-btn">Refresh Now</button>' +
        '</div>';

      Array.prototype.forEach.call(bar.querySelectorAll(".sh-cc-jump-link"), function (btn) {
        btn.onclick = function () {
          var target = document.getElementById(btn.getAttribute("data-jump-target"));
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        };
      });

      var refreshBtn = document.getElementById("sh-jump-refresh-btn");
      if (refreshBtn) {
        refreshBtn.onclick = function () {
          refreshBtn.textContent = "Updating...";
          lastRefreshAt = Date.now();
          Promise.resolve(
            window.SienaHoopCommandCenter && window.SienaHoopCommandCenter.refresh &&
            window.SienaHoopCommandCenter.refresh()
          ).finally(function () {
            if (window.SienaHoopLiveSituation && window.SienaHoopLiveSituation.refresh) {
              window.SienaHoopLiveSituation.refresh();
            }
            setTimeout(function () {
              var b = document.getElementById("sh-jump-refresh-btn");
              if (b) b.textContent = "Refresh Now";
            }, 900);
          });
        };
      }
    }
  }

  setInterval(function () {
    var timerEl = document.getElementById("sh-jump-countdown");
    if (!timerEl) return;
    var game = getCurrentGame();
    if (!game) return;
    var state = gameStateOf(game);
    if (state === "in") {
      var rem = Math.max(0, 30 - Math.floor((Date.now() - lastRefreshAt) / 1000));
      timerEl.className = "sh-cc-jump-timer";
      timerEl.textContent = "LIVE · " + rem + "s";
    } else {
      timerEl.className = "sh-cc-jump-timer sh-cc-jump-timer-muted";
      timerEl.textContent = state === "post" ? "FINAL" : "PRE-GAME";
    }
  }, 1000);

  /* ============================================================
     2. LIVE & POST-GAME: FOUR FACTORS, EFFICIENCY & SCORING MIX
     ============================================================ */
  function parseBoxSplit(team, name) {
    var stat = (team.statistics || []).find(function (s) { return s.name === name; });
    var raw = String((stat && (stat.displayValue || stat.value)) || "");
    var m = raw.match(/(\d+)\s*[-/]\s*(\d+)/);
    return m ? { made: Number(m[1]), att: Number(m[2]) } : null;
  }

  function parseBoxNum(team, names) {
    for (var i = 0; i < names.length; i++) {
      var stat = (team.statistics || []).find(function (s) { return s.name === names[i]; });
      if (stat) {
        var v = toNum(stat.displayValue != null ? stat.displayValue : stat.value);
        if (v != null) return v;
      }
    }
    return null;
  }

  function computeTeamAnalytics(own, opp) {
    var fg = parseBoxSplit(own, "fieldGoalsMade-fieldGoalsAttempted");
    var tp = parseBoxSplit(own, "threePointFieldGoalsMade-threePointFieldGoalsAttempted");
    var ft = parseBoxSplit(own, "freeThrowsMade-freeThrowsAttempted");
    var oreb = parseBoxNum(own, ["offensiveRebounds"]);
    var oppDreb = parseBoxNum(opp, ["defensiveRebounds"]);
    var to = parseBoxNum(own, ["turnovers", "totalTurnovers"]);
    var ast = parseBoxNum(own, ["assists"]);

    var pts = fg && tp && ft ? 2 * fg.made + tp.made + ft.made : null;
    var twoPts = fg && tp ? Math.max(0, fg.made - tp.made) * 2 : null;
    var threePts = tp ? tp.made * 3 : null;
    var ftPts = ft ? ft.made : null;

    var tovDenom = fg && ft && to != null ? fg.att + 0.44 * ft.att + to : 0;
    var orbDenom = oreb != null && oppDreb != null ? oreb + oppDreb : 0;
    var poss = fg && ft && oreb != null && to != null
      ? Math.max(0, fg.att - oreb + to + 0.475 * ft.att)
      : null;
    var tsDenom = fg && ft ? 2 * (fg.att + 0.44 * ft.att) : 0;

    return {
      efg: fg && tp && fg.att > 0 ? ((fg.made + 0.5 * tp.made) / fg.att) * 100 : null,
      tov: tovDenom > 0 ? (to / tovDenom) * 100 : null,
      orb: orbDenom > 0 ? (oreb / orbDenom) * 100 : null,
      ftr: fg && ft && fg.att > 0 ? (ft.att / fg.att) * 100 : null,
      poss: poss,
      ppp: pts != null && poss > 0 ? pts / poss : null,
      ortg: pts != null && poss > 0 ? (pts / poss) * 100 : null,
      ts: pts != null && tsDenom > 0 ? (pts / tsDenom) * 100 : null,
      astTo: ast != null && to != null ? (to > 0 ? ast / to : null) : null,
      astRaw: ast,
      toRaw: to,
      twoPct: pts > 0 && twoPts != null ? (twoPts / pts) * 100 : null,
      threePct: pts > 0 && threePts != null ? (threePts / pts) * 100 : null,
      ftPct: pts > 0 && ftPts != null ? (ftPts / pts) * 100 : null,
      twoPts: twoPts,
      threePts: threePts,
      ftPts: ftPts
    };
  }

  function renderComparisonCard(title, colHeader, rows, cardClass, sName, oName, note, extra) {
    var body = rows.map(function (row) {
      var sWin = false;
      var oWin = false;
      if (row.compare && row.sv != null && row.ov != null && Math.abs(row.sv - row.ov) >= (row.eps || 0.05)) {
        sWin = row.lowerWins ? row.sv < row.ov : row.sv > row.ov;
        oWin = !sWin;
      }
      return '<tr><td>' + esc(row.label) + '</td>' +
        '<td class="' + (sWin ? "sh-cc-factor-win" : "") + '">' + esc(row.sText) + '</td>' +
        '<td class="' + (oWin ? "sh-cc-factor-win" : "") + '">' + esc(row.oText) + '</td></tr>';
    }).join("");

    return '<div class="sh-cc-stat-category ' + cardClass + '">' +
      '<div class="sh-cc-stat-category-title">' + title + '</div>' +
      '<table class="sh-cc-category-table"><thead><tr><th>' + esc(colHeader) + '</th>' +
      '<th>' + esc(sName) + '</th><th>' + esc(oName) + '</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table>' +
      (extra || "") +
      (note ? '<div class="sh-cc-factor-note">' + esc(note) + '</div>' : "") +
      '</div>';
  }

  function enhanceTeamStats(summary) {
    var section = document.getElementById("sh-command-team-stats");
    if (!section || !summary || !summary.boxscore || !summary.boxscore.teams) return;
    var comp = section.querySelector(".sh-cc-team-comparison");
    if (!comp || comp.querySelector(".sh-cc-four-factors-card")) return;

    var pair = findSienaAndOpp(summary.boxscore.teams);
    if (!pair.siena || !pair.opponent) return;

    var sName = pair.siena.team.shortDisplayName || pair.siena.team.displayName || "Siena";
    var oName = pair.opponent.team.shortDisplayName || pair.opponent.team.displayName || "Opponent";
    var sA = computeTeamAnalytics(pair.siena, pair.opponent);
    var oA = computeTeamAnalytics(pair.opponent, pair.siena);

    var fDefs = [
      { key: "efg", label: "EFFECTIVE FG% (eFG%)", lowerWins: false },
      { key: "tov", label: "TURNOVER RATE (TOV%)", lowerWins: true },
      { key: "orb", label: "OFF. REBOUND % (ORB%)", lowerWins: false },
      { key: "ftr", label: "FREE THROW RATE (FTA/FGA)", lowerWins: false }
    ];
    var sEdges = 0, oEdges = 0;
    var fRows = fDefs.map(function (d) {
      var sv = sA[d.key], ov = oA[d.key];
      if (sv != null && ov != null && Math.abs(sv - ov) >= 0.05) {
        if (d.lowerWins ? sv < ov : sv > ov) sEdges++; else oEdges++;
      }
      return {
        label: d.label, compare: true, lowerWins: d.lowerWins, sv: sv, ov: ov,
        sText: sv != null ? sv.toFixed(1) + "%" : "—",
        oText: ov != null ? ov.toFixed(1) + "%" : "—"
      };
    });
    var edgeStr = (sEdges + oEdges) > 0
      ? (sEdges > oEdges ? esc(sName) + " " + sEdges + "–" + oEdges
        : oEdges > sEdges ? esc(oName) + " " + oEdges + "–" + sEdges
        : "TIED " + sEdges + "–" + oEdges) : "";

    var ffHtml = renderComparisonCard(
      "FOUR FACTORS" + (edgeStr ? " · " + edgeStr : ""), "FACTOR", fRows,
      "sh-cc-four-factors-card", sName, oName,
      "Higher is better for eFG%, ORB%, and FT Rate (FTA/FGA). Lower is better for TOV%."
    );

    function fmtAstTo(a) {
      if (a.astTo != null) return a.astTo.toFixed(2);
      if (a.astRaw > 0 && a.toRaw === 0) return a.astRaw + ":0";
      return "—";
    }
    var estPoss = sA.poss > 0 && oA.poss > 0 ? ((sA.poss + oA.poss) / 2).toFixed(1) : (sA.poss > 0 ? sA.poss.toFixed(1) : "—");
    var effRows = [
      { label: "OFF. EFFICIENCY (PTS / 100)", compare: true, sv: sA.ortg, ov: oA.ortg, sText: sA.ortg != null ? sA.ortg.toFixed(1) : "—", oText: oA.ortg != null ? oA.ortg.toFixed(1) : "—" },
      { label: "POINTS PER POSSESSION (PPP)", compare: true, eps: 0.005, sv: sA.ppp, ov: oA.ppp, sText: sA.ppp != null ? sA.ppp.toFixed(2) : "—", oText: oA.ppp != null ? oA.ppp.toFixed(2) : "—" },
      { label: "TRUE SHOOTING % (TS%)", compare: true, sv: sA.ts, ov: oA.ts, sText: sA.ts != null ? sA.ts.toFixed(1) + "%" : "—", oText: oA.ts != null ? oA.ts.toFixed(1) + "%" : "—" },
      { label: "ASSIST / TURNOVER RATIO", compare: true, eps: 0.01, sv: sA.astTo, ov: oA.astTo, sText: fmtAstTo(sA), oText: fmtAstTo(oA) },
      { label: "EST. TEAM POSSESSIONS", compare: false, sText: sA.poss > 0 ? sA.poss.toFixed(1) : "—", oText: oA.poss > 0 ? oA.poss.toFixed(1) : "—" }
    ];
    var effHtml = renderComparisonCard(
      "POSSESSION EFFICIENCY" + (estPoss !== "—" ? " · ~" + esc(estPoss) + " POSS" : ""), "METRIC", effRows,
      "sh-cc-analytics-card", sName, oName,
      "Possessions estimated via FGA − OREB + TO + 0.475 × FTA."
    );

    function mixRowHtml(name, a) {
      if (a.twoPct == null) return "";
      return '<div class="sh-cc-mix-row"><span>' + esc(name) + '</span>' +
        '<div class="sh-cc-mix-track">' +
        '<div class="sh-cc-mix-2pt" style="width:' + a.twoPct.toFixed(1) + '%"></div>' +
        '<div class="sh-cc-mix-3pt" style="width:' + a.threePct.toFixed(1) + '%"></div>' +
        '<div class="sh-cc-mix-ft" style="width:' + a.ftPct.toFixed(1) + '%"></div>' +
        '</div></div>';
    }
    var mixExtra = (sA.twoPct != null || oA.twoPct != null)
      ? '<div class="sh-cc-mix-bars">' + mixRowHtml(sName, sA) + mixRowHtml(oName, oA) +
        '<div class="sh-cc-mix-legend"><span><i class="sh-cc-mix-2pt"></i>2PT</span>' +
        '<span><i class="sh-cc-mix-3pt"></i>3PT</span><span><i class="sh-cc-mix-ft"></i>FT</span></div></div>'
      : "";
    var mixRows = [
      { label: "2-POINT FIELD GOALS", sText: sA.twoPct != null ? sA.twoPct.toFixed(1) + "% (" + sA.twoPts + ")" : "—", oText: oA.twoPct != null ? oA.twoPct.toFixed(1) + "% (" + oA.twoPts + ")" : "—" },
      { label: "3-POINT FIELD GOALS", sText: sA.threePct != null ? sA.threePct.toFixed(1) + "% (" + sA.threePts + ")" : "—", oText: oA.threePct != null ? oA.threePct.toFixed(1) + "% (" + oA.threePts + ")" : "—" },
      { label: "FREE THROWS", sText: sA.ftPct != null ? sA.ftPct.toFixed(1) + "% (" + sA.ftPts + ")" : "—", oText: oA.ftPct != null ? oA.ftPct.toFixed(1) + "% (" + oA.ftPts + ")" : "—" }
    ];
    var mixHtml = renderComparisonCard("SCORING SOURCE MIX (% OF PTS)", "SOURCE", mixRows, "sh-cc-analytics-card", sName, oName, "", mixExtra);

    comp.insertAdjacentHTML("afterbegin", ffHtml + effHtml + mixHtml);
  }

  /* ============================================================
     3. LIVE & POST-GAME: ACTIVE RUN, FG DROUGHT, KILL SHOTS + COLLAPSE
     ============================================================ */
  function enhanceGameFlow(summary, game) {
    var section = document.getElementById("sh-command-game-flow");
    if (!section) return;

    /* Collapse SCORING TIMELINE by default without snapping shut if user opened it */
    var gid = String((game && game.id) || "");
    Array.prototype.forEach.call(section.querySelectorAll("details.sh-cc-flow-details"), function (det) {
      var sum = det.querySelector("summary");
      if (!sum || sum.textContent.toUpperCase().indexOf("SCORING TIMELINE") === -1) return;
      if (!det.getAttribute("data-sh-init")) {
        det.setAttribute("data-sh-init", "1");
        if (timelineUserOpened[gid]) det.setAttribute("open", "");
        else det.removeAttribute("open");
        det.addEventListener("toggle", function () {
          timelineUserOpened[gid] = det.open;
        });
      }
    });

    var flowSummary = section.querySelector(".sh-cc-flow-summary");
    if (!flowSummary || section.querySelector(".sh-cc-flow-momentum") || !summary || !summary.plays || !summary.plays.length) return;

    var comps = (summary.header && summary.header.competitions && summary.header.competitions[0] && summary.header.competitions[0].competitors) || [];
    var pair = findSienaAndOpp(comps);
    if (!pair.siena || !pair.opponent) return;

    var sId = String(pair.siena.team.id), oId = String(pair.opponent.team.id);
    var sName = pair.siena.team.shortDisplayName || pair.siena.team.displayName || "Siena";
    var oName = pair.opponent.team.shortDisplayName || pair.opponent.team.displayName || "Opponent";
    var state = gameStateOf(game || summary.header && summary.header.competitions && summary.header.competitions[0]);

    function tName(id) { return id === sId ? sName : oName; }
    function pLabel(n) { return n === 1 ? "1ST HALF" : n === 2 ? "2ND HALF" : (n === 3 ? "OT" : "OT" + (n - 2)); }
    function toElapsed(periodNum, clockStr) {
      var p = Number(periodNum) || 1;
      var raw = String(clockStr || "").trim();
      if (!raw) return null;
      var parts = raw.split(":");
      var rem = parts.length === 2 ? Number(parts[0]) * 60 + parseFloat(parts[1]) : parseFloat(parts[0]);
      if (!isFinite(rem)) return null;
      if (p === 1) return Math.max(0, 1200 - rem);
      if (p === 2) return 1200 + Math.max(0, 1200 - rem);
      return 2400 + (p - 3) * 300 + Math.max(0, 300 - rem);
    }
    function fmtDur(sec) {
      var s = Math.max(0, Math.round(sec));
      return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
    }

    var plays = summary.plays.slice().sort(function (a, b) {
      return Number(a.sequenceNumber || 0) - Number(b.sequenceNumber || 0);
    });
    var lastFg = {}; lastFg[sId] = 0; lastFg[oId] = 0;
    var misses = {}; misses[sId] = 0; misses[oId] = 0;
    var latestEl = 0, runTeam = "", runPts = 0, runPeriod = 1, runStart = 0, lastScoreEl = 0;
    var kills = [];

    plays.forEach(function (pl) {
      var tid = String((pl.team && pl.team.id) || "");
      var per = Number(pl.period && pl.period.number) || 1;
      var clk = (pl.clock && pl.clock.displayValue) || "";
      var el = toElapsed(per, clk);
      if (el != null && el > latestEl) latestEl = el;

      if (pl.shootingPlay && Number(pl.pointsAttempted) !== 1 && (tid === sId || tid === oId)) {
        var made = Boolean(pl.scoringPlay) || /\bmakes\b/i.test(pl.text || "");
        if (made) { if (el != null) lastFg[tid] = el; misses[tid] = 0; }
        else { misses[tid] += 1; }
      }
      if (!pl.scoringPlay) return;
      var pts = Number(pl.scoreValue || 0);
      if ((tid !== sId && tid !== oId) || pts <= 0) return;
      if (tid === runTeam) { runPts += pts; runPeriod = per; }
      else {
        if (runTeam && runPts >= 10) kills.push({ team: runTeam, points: runPts, period: runPeriod });
        runTeam = tid; runPts = pts; runPeriod = per; runStart = lastScoreEl;
      }
      if (el != null) lastScoreEl = el;
    });
    if (runTeam && runPts >= 10) kills.push({ team: runTeam, points: runPts, period: runPeriod });

    var runSec = Math.max(0, latestEl - runStart);
    var sDrought = Math.max(0, latestEl - lastFg[sId]);
    var oDrought = Math.max(0, latestEl - lastFg[oId]);
    var dId = oDrought >= sDrought ? oId : sId;
    var dSec = dId === oId ? oDrought : sDrought;
    var dMiss = misses[dId] || 0;

    var sKills = kills.filter(function (k) { return k.team === sId; }).length;
    var oKills = kills.filter(function (k) { return k.team === oId; }).length;
    var bestKill = kills.slice().sort(function (a, b) { return b.points - a.points; })[0];

    var html = '<div class="sh-cc-flow-momentum">' +
      '<div class="sh-cc-flow-stat"><span>' + (state === "post" ? "CLOSING RUN" : "ACTIVE RUN") + '</span>' +
      '<strong>' + (runTeam ? esc(tName(runTeam)) + " " + runPts + "–0" : "—") + '</strong>' +
      '<small>' + esc(runTeam && runSec > 0 ? "Over last " + fmtDur(runSec) : "Waiting for scoring") + '</small></div>' +
      '<div class="sh-cc-flow-stat"><span>FG DROUGHT</span>' +
      '<strong>' + (dMiss > 0 || dSec >= 90 ? esc(tName(dId)) + " 0-for-" + dMiss + " FG" : "No active drought") + '</strong>' +
      '<small>' + esc(dSec > 0 ? fmtDur(dSec) + " without a FG" : "Both teams scoring") + '</small></div>' +
      '<div class="sh-cc-flow-stat"><span>KILL SHOTS (10–0+)</span>' +
      '<strong>' + (kills.length ? esc(sName) + " " + sKills + " · " + esc(oName) + " " + oKills : "None (0)") + '</strong>' +
      '<small>' + esc(bestKill ? "Best: " + tName(bestKill.team) + " +" + bestKill.points + " (" + pLabel(bestKill.period) + ")" : "10–0+ unanswered runs") + '</small></div>' +
      '</div>';

    flowSummary.insertAdjacentHTML("afterend", html);
  }

  /* ============================================================
     4. LIVE & POST-GAME: STARTERS VS BENCH BOX SCORE + TS% + HIGHS
     ============================================================ */
  function calcPlusMinus(summary) {
    var groups = (summary.boxscore && summary.boxscore.players) || [];
    var comps = (summary.header && summary.header.competitions && summary.header.competitions[0] && summary.header.competitions[0].competitors) || [];
    var home = comps.find(function (t) { return t.homeAway === "home"; });
    var away = comps.find(function (t) { return t.homeAway === "away"; });
    if (!home || !away) return {};
    var homeId = String(home.team.id), awayId = String(away.team.id);
    var lineups = {}, pm = {};
    groups.forEach(function (g) {
      var tid = String(g.team.id); lineups[tid] = [];
      (g.statistics || []).forEach(function (cat) {
        (cat.athletes || []).forEach(function (r) {
          var pid = String(r.athlete.id); pm[pid] = 0;
          if (r.starter) lineups[tid].push(pid);
        });
      });
    });
    if (!lineups[homeId] || !lineups[awayId]) return {};
    var plays = (summary.plays || []).slice().sort(function (a, b) {
      return Number(a.sequenceNumber) - Number(b.sequenceNumber);
    });
    var pHome = 0, pAway = 0;
    plays.forEach(function (pl) {
      var hs = Number(pl.homeScore), as = Number(pl.awayScore);
      if (isFinite(hs) && isFinite(as)) {
        var diff = (hs - pHome) - (as - pAway);
        if (diff !== 0) {
          lineups[homeId].forEach(function (id) { pm[id] += diff; });
          lineups[awayId].forEach(function (id) { pm[id] -= diff; });
        }
        pHome = hs; pAway = as;
      }
      if (pl.type && pl.type.text === "Substitution") {
        var tid = String((pl.team && pl.team.id) || "");
        var aid = pl.participants && pl.participants[0] && pl.participants[0].athlete && String(pl.participants[0].athlete.id);
        if (!lineups[tid] || !aid) return;
        if (/subbing out/i.test(pl.text || "")) {
          lineups[tid] = lineups[tid].filter(function (id) { return id !== aid; });
        } else if (/subbing in/i.test(pl.text || "") && lineups[tid].indexOf(aid) === -1) {
          lineups[tid].push(aid);
        }
      }
    });
    return pm;
  }

  function enhancePlayerBoxScore(summary) {
    var section = document.getElementById("sh-command-player-stats");
    if (!section || !summary || !summary.boxscore || !summary.boxscore.players) return;
    var content = section.querySelector(".sh-cc-section-content") || section;
    if (!content.querySelector(".sh-cc-table") || content.querySelector(".sh-cc-box-header")) return;

    function parsePair(val) {
      var p = String(val || "").split("-");
      var m = Number(p[0]), a = Number(p[1]);
      return p.length === 2 && isFinite(m) && isFinite(a) ? { made: m, att: a, valid: true } : { made: 0, att: 0, valid: false };
    }
    function pct(val) {
      var p = parsePair(val);
      return p.valid && p.att > 0 ? (p.made / p.att * 100).toFixed(1) + "%" : "—";
    }
    function tsPct(pts, fg, ft) {
      var d = 2 * (fg.att + 0.44 * ft.att);
      return isFinite(pts) && d > 0 ? (pts / d * 100).toFixed(1) + "%" : "—";
    }
    function n0(v) { var x = Number(v); return isFinite(x) ? x : 0; }

var pmMap = calcPlusMinus(summary) || {};
    var html = "";
    var playerGroups = summary.boxscore.players.slice().sort(function (a, b) {
      return Number(teamIsSiena(b)) - Number(teamIsSiena(a));
    });

    playerGroups.forEach(function (group) {
      var team = (group.team && (group.team.displayName || group.team.name)) || "Team";
      (group.statistics || []).forEach(function (cat) {
        var active = (cat.athletes || []).filter(function (a) {
          if (a.didNotPlay) return false;
          return (a.stats || []).some(function (val) {
            var txt = String(val == null ? "" : val).trim();
            if (!txt || /^(--|-|—|dnp|n\/a)$/i.test(txt)) return false;
            var nums = txt.match(/-?\d+(?:\.\d+)?/g);
            return !nums || nums.some(function (x) { return Number(x) !== 0; });
          });
        });
        if (!active.length) return;

        var highs = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, pm: 0 };
        active.forEach(function (a) {
          var s = a.stats || [];
          var pid = String((a.athlete && a.athlete.id) || "");
          highs.pts = Math.max(highs.pts, n0(s[1]));
          highs.reb = Math.max(highs.reb, n0(s[5]));
          highs.ast = Math.max(highs.ast, n0(s[6]));
          highs.stl = Math.max(highs.stl, n0(s[8]));
          highs.blk = Math.max(highs.blk, n0(s[9]));
          if (typeof pmMap[pid] === "number") highs.pm = Math.max(highs.pm, pmMap[pid]);
        });

        function rowHtml(a) {
          var s = a.stats || [], pl = a.athlete || {}, pid = String(pl.id || "");
          var pmVal = pmMap[pid];
          var pmStr = typeof pmVal === "number" ? (pmVal > 0 ? "+" : "") + pmVal : "—";
          var pts = n0(s[1]), reb = n0(s[5]), ast = n0(s[6]), stl = n0(s[8]), blk = n0(s[9]);
          var fg = parsePair(s[2]), ft = parsePair(s[4]);
          var jersey = pl.jersey ? "#" + pl.jersey + " " : "";
          var pos = (pl.position && (pl.position.abbreviation || pl.position.displayName)) || "";
          return '<tr>' +
            '<td>' + esc(jersey + (pl.displayName || pl.fullName || "Player")) + (pos ? " (" + esc(pos) + ")" : "") + '</td>' +
            '<td>' + esc(s[0] || "—") + '</td>' +
            '<td class="' + (highs.pts > 0 && pts === highs.pts ? "sh-cc-box-high" : "") + '">' + esc(s[1] || "—") + '</td>' +
            '<td>' + esc(s[2] || "—") + '</td><td>' + esc(pct(s[2])) + '</td>' +
            '<td>' + esc(s[3] || "—") + '</td><td>' + esc(pct(s[3])) + '</td>' +
            '<td>' + esc(s[4] || "—") + '</td><td>' + esc(pct(s[4])) + '</td>' +
            '<td>' + esc(tsPct(pts, fg, ft)) + '</td>' +
            '<td>' + esc(s[10] || "—") + '</td><td>' + esc(s[11] || "—") + '</td>' +
            '<td class="' + (highs.reb > 0 && reb === highs.reb ? "sh-cc-box-high" : "") + '">' + esc(s[5] || "—") + '</td>' +
            '<td>' + esc(s[12] || "—") + '</td>' +
            '<td class="' + (highs.ast > 0 && ast === highs.ast ? "sh-cc-box-high" : "") + '">' + esc(s[6] || "—") + '</td>' +
            '<td>' + esc(s[7] || "—") + '</td>' +
            '<td class="' + (highs.stl > 0 && stl === highs.stl ? "sh-cc-box-high" : "") + '">' + esc(s[8] || "—") + '</td>' +
            '<td class="' + (highs.blk > 0 && blk === highs.blk ? "sh-cc-box-high" : "") + '">' + esc(s[9] || "—") + '</td>' +
            '<td class="sh-cc-plus-minus' + (highs.pm > 0 && pmVal === highs.pm ? " sh-cc-box-high" : "") + '">' + esc(pmStr) + '</td></tr>';
        }

        function totals(list) {
          var t = { min: 0, pts: 0, fgM: 0, fgA: 0, tpM: 0, tpA: 0, ftM: 0, ftA: 0, oreb: 0, dreb: 0, reb: 0, pf: 0, ast: 0, to: 0, stl: 0, blk: 0 };
          list.forEach(function (a) {
            var s = a.stats || [], fg = parsePair(s[2]), tp = parsePair(s[3]), ft = parsePair(s[4]);
            t.min += n0(s[0]); t.pts += n0(s[1]);
            t.fgM += fg.made; t.fgA += fg.att; t.tpM += tp.made; t.tpA += tp.att; t.ftM += ft.made; t.ftA += ft.att;
            t.oreb += n0(s[10]); t.dreb += n0(s[11]); t.reb += n0(s[5]); t.pf += n0(s[12]);
            t.ast += n0(s[6]); t.to += n0(s[7]); t.stl += n0(s[8]); t.blk += n0(s[9]);
          });
          return t;
        }

        function subRow(label, list) {
          var t = totals(list);
          var fgS = t.fgM + "-" + t.fgA, tpS = t.tpM + "-" + t.tpA, ftS = t.ftM + "-" + t.ftA;
          return '<tr class="sh-cc-box-subtotal"><td>' + esc(label) + '</td><td>' + t.min + '</td><td>' + t.pts + '</td>' +
            '<td>' + fgS + '</td><td>' + pct(fgS) + '</td><td>' + tpS + '</td><td>' + pct(tpS) + '</td>' +
            '<td>' + ftS + '</td><td>' + pct(ftS) + '</td>' +
            '<td>' + tsPct(t.pts, { made: t.fgM, att: t.fgA }, { made: t.ftM, att: t.ftA }) + '</td>' +
            '<td>' + t.oreb + '</td><td>' + t.dreb + '</td><td>' + t.reb + '</td><td>' + t.pf + '</td>' +
            '<td>' + t.ast + '</td><td>' + t.to + '</td><td>' + t.stl + '</td><td>' + t.blk + '</td><td>—</td></tr>';
        }

        var starters = active.filter(function (a) { return Boolean(a.starter); });
        var bench = active.filter(function (a) { return !a.starter; });
        var hasSplit = starters.length > 0;
        var pill = hasSplit ? '<span class="sh-cc-box-split-pill">STARTERS ' + totals(starters).pts + ' PTS · BENCH ' + totals(bench).pts + ' PTS</span>' : "";
        var tbody = hasSplit
          ? '<tr class="sh-cc-box-divider"><td colspan="19">STARTERS</td></tr>' +
            starters.map(rowHtml).join("") + subRow("STARTERS TOTAL", starters) +
            (bench.length ? '<tr class="sh-cc-box-divider"><td colspan="19">BENCH</td></tr>' + bench.map(rowHtml).join("") + subRow("BENCH TOTAL", bench) : "")
          : active.map(rowHtml).join("");

        html += '<div class="sh-cc-player-group">' +
          '<div class="sh-cc-subtitle sh-cc-box-header"><span>' + esc(team) + '</span>' + pill + '</div>' +
          '<div class="sh-cc-table-wrap"><table class="sh-cc-table"><thead><tr>' +
          '<th>PLAYER</th><th>MIN</th><th>PTS</th><th>FG</th><th>FG%</th><th>3PT</th><th>3P%</th>' +
          '<th>FT</th><th>FT%</th><th>TS%</th><th>OREB</th><th>DREB</th><th>REB</th><th>PF</th>' +
          '<th>AST</th><th>TO</th><th>STL</th><th>BLK</th><th>+/-</th></tr></thead>' +
          '<tbody>' + tbody + '</tbody></table></div></div>';
      });
    });

    if (html) content.innerHTML = html;
  }

  /* ============================================================
     5. PRE-GAME: SHOOTING SPLITS IN PLAYERS TO WATCH
     ============================================================ */
  function getAthStat(entry, catName, statName) {
    var defs = byAthleteDefs || window.__shPlayerStatDefinitions || [];
    var cat = (entry.categories || []).find(function (c) { return c.name === catName; });
    var def = defs.find(function (d) { return d.name === catName; });
    if (!cat || !def) return null;
    var idx = (def.names || []).indexOf(statName);
    if (idx < 0) return null;
    return toNum(cat.values && cat.values[idx]);
  }

  function ensureByAthleteLoaded() {
    if (byAthleteCount > 0 || inFlight.byAthleteAll) return;
    inFlight.byAthleteAll = fetch(BYATHLETE_API, { credentials: "omit" })
      .then(function (r) { return r.json(); })
      .then(function (first) {
        ingestByAthletePayload(first);
        var pages = Number((first.pagination && first.pagination.pages) || 1);
        var rest = [];
        for (var p = 2; p <= pages; p++) {
          rest.push(fetch(BYATHLETE_API + "&page=" + p, { credentials: "omit" }).then(function (r) { return r.json(); }));
        }
        return Promise.all(rest).then(function (arr) {
          arr.forEach(ingestByAthletePayload);
          scheduleEnhance();
        });
      })
      .catch(function () {})
      .finally(function () { delete inFlight.byAthleteAll; });
  }

  function enhancePlayersToWatch() {
    var panel = document.getElementById("sh-command-players-to-watch");
    if (!panel) return;
    var cards = panel.querySelectorAll(".sh-pw-player");
    if (!cards.length) return;
    if (byAthleteCount === 0) {
      ensureByAthleteLoaded();
      return;
    }

    var sub = panel.querySelector(".sh-pw-subtitle");
    if (sub && sub.textContent.indexOf("SHOOTING SPLITS") === -1) {
      sub.textContent = "SEASON SCORING LEADERS · PPG · RPG · APG · SHOOTING SPLITS";
    }

    Array.prototype.forEach.call(cards, function (card) {
      if (card.querySelector(".sh-pw-splits")) return;
      var nameEl = card.querySelector(".sh-pw-player-name");
      var infoEl = card.querySelector(".sh-pw-player-info");
      if (!nameEl || !infoEl) return;

      var entry = byAthleteMap[normName(nameEl.textContent)];
      if (!entry) return;

      var fg = getAthStat(entry, "offensive", "fieldGoalPct");
      var tp = getAthStat(entry, "offensive", "threePointFieldGoalPct");
      var ft = getAthStat(entry, "offensive", "freeThrowPct");
      var tpm = getAthStat(entry, "offensive", "avgThreePointFieldGoalsMade");
      if (tpm == null) {
        var tot3 = getAthStat(entry, "offensive", "threePointFieldGoalsMade");
        var gp = getAthStat(entry, "general", "gamesPlayed");
        if (tot3 != null && gp > 0) tpm = tot3 / gp;
      }

      var html = '<div class="sh-pw-splits">' +
        '<span>FG: ' + (fg != null ? fg.toFixed(1) + "%" : "—") + '</span>' +
        '<span>3P: ' + (tp != null ? tp.toFixed(1) + "%" : "—") + '</span>' +
        '<span>FT: ' + (ft != null ? ft.toFixed(1) + "%" : "—") + '</span>' +
        '<span>3PM/G: ' + (tpm != null ? tpm.toFixed(1) : "—") + '</span>' +
        '</div>';
      infoEl.insertAdjacentHTML("beforeend", html);
    });
  }

  /* ============================================================
     6. PRE-GAME: SEASON FOUR FACTORS & SHOT PROFILE
     ============================================================ */
  function getSeasonTeamStats(teamId) {
    var key = String(teamId || "");
    if (!key) return Promise.resolve(null);
    if (teamStatsCache[key]) return Promise.resolve(teamStatsCache[key]);
    return fetchOnce("tstats:" + key, ROOT + "teams/" + encodeURIComponent(key) + "/statistics")
      .then(function (data) {
        teamStatsCache[key] = data;
        return data;
      })
      .catch(function () { return null; });
  }

  function extractSeasonFactorMetrics(teamStatsJson) {
    var cats = teamStatsJson && teamStatsJson.results && teamStatsJson.results.stats && teamStatsJson.results.stats.categories;
    if (!Array.isArray(cats)) return null;
    var map = {};
    cats.forEach(function (c) {
      (c.stats || []).forEach(function (s) {
        if (s && s.name && s.value != null) map[s.name] = Number(s.value);
      });
    });
    var fgm = map.fieldGoalsMade, fga = map.fieldGoalsAttempted;
    var tpm = map.threePointFieldGoalsMade, tpa = map.threePointFieldGoalsAttempted;
    var fta = map.freeThrowsAttempted, tov = map.turnovers;
    var orebAvg = map.avgOffensiveRebounds;
    var twoPct = map.twoPointFieldGoalPct;
    var efg = fga > 0 && fgm != null && tpm != null ? ((fgm + 0.5 * tpm) / fga) * 100 : null;
    var tovDen = fga != null && fta != null && tov != null ? fga + 0.44 * fta + tov : 0;
    return {
      efg: efg,
      tovPct: tovDen > 0 ? (tov / tovDen) * 100 : null,
      ftr: fga > 0 && fta != null ? (fta / fga) * 100 : null,
      threeRate: fga > 0 && tpa != null ? (tpa / fga) * 100 : null,
      twoPct: twoPct != null ? twoPct : null,
      orebAvg: orebAvg != null ? orebAvg : null
    };
  }

  function enhancePregameFourFactors(game) {
    var panel = document.getElementById("sh-command-stat-comparison");
    if (!panel || panel.style.display === "none" || panel.querySelector(".sh-stat-ff-wrap")) return;
    var anchor = panel.querySelector(".sh-breakdown");
    if (!anchor) return;

    var comps = (game && game.competitions && game.competitions[0] && game.competitions[0].competitors) || [];
    var pair = findSienaAndOpp(comps);
    if (!pair.siena || !pair.opponent) return;

    var sId = String(pair.siena.team.id), oId = String(pair.opponent.team.id);
    var sName = pair.siena.team.shortDisplayName || pair.siena.team.displayName || "Siena";
    var oName = pair.opponent.team.shortDisplayName || pair.opponent.team.displayName || "Opponent";

    Promise.all([getSeasonTeamStats(sId), getSeasonTeamStats(oId)]).then(function (res) {
      if (panel.querySelector(".sh-stat-ff-wrap") || !document.body.contains(anchor)) return;
      var sM = extractSeasonFactorMetrics(res[0]);
      var oM = extractSeasonFactorMetrics(res[1]);
      if (!sM || !oM) return;

      var rows = [
        { label: "EFFECTIVE FG% (eFG%)", sv: sM.efg, ov: oM.efg, unit: "%", compare: true, lowerWins: false },
        { label: "TURNOVER RATE (TOV%)", sv: sM.tovPct, ov: oM.tovPct, unit: "%", compare: true, lowerWins: true },
        { label: "OFF. REBOUNDS / GAME", sv: sM.orebAvg, ov: oM.orebAvg, unit: "", compare: true, lowerWins: false },
        { label: "FREE THROW RATE (FTA/FGA)", sv: sM.ftr, ov: oM.ftr, unit: "%", compare: true, lowerWins: false },
        { label: "3PT SHOT RATE (% OF FGA)", sv: sM.threeRate, ov: oM.threeRate, unit: "%", compare: false },
        { label: "2-POINT FG%", sv: sM.twoPct, ov: oM.twoPct, unit: "%", compare: true, lowerWins: false }
      ];

      var tbody = rows.map(function (r) {
        var sWin = false, oWin = false;
        if (r.compare && r.sv != null && r.ov != null && Math.abs(r.sv - r.ov) >= 0.05) {
          sWin = r.lowerWins ? r.sv < r.ov : r.sv > r.ov;
          oWin = !sWin;
        }
        return '<tr><td>' + esc(r.label) + '</td>' +
          '<td class="' + (sWin ? "sh-cc-factor-win" : "") + '">' + (r.sv != null ? r.sv.toFixed(1) + r.unit : "—") + '</td>' +
          '<td class="' + (oWin ? "sh-cc-factor-win" : "") + '">' + (r.ov != null ? r.ov.toFixed(1) + r.unit : "—") + '</td></tr>';
      }).join("");

      var card = '<div class="sh-stat-ff-wrap">' +
        '<div class="sh-stat-title">PRE-GAME FOUR FACTORS & SHOT PROFILE</div>' +
        '<div class="sh-stat-subtitle">SEASON EFFICIENCY & SHOT SELECTION</div>' +
        '<table class="sh-stat-ff-table"><thead><tr><th>FACTOR</th><th>' + esc(sName) + '</th><th>' + esc(oName) + '</th></tr></thead>' +
        '<tbody>' + tbody + '</tbody></table>' +
        '<div class="sh-cc-factor-note">Season totals supplied by ESPN. Gold marks the statistical edge (TOV% lower is better; 3PT Shot Rate is style context).</div>' +
        '</div>';

      anchor.insertAdjacentHTML("beforebegin", card);
    });
  }

  /* ============================================================
     7. PRE-GAME: LAST GAME ROTATION & STARTERS SNAPSHOT
     ============================================================ */
  function getTeamSchedule(teamId) {
    var key = String(teamId || "");
    if (!key) return Promise.resolve(null);
    if (scheduleCache[key]) return Promise.resolve(scheduleCache[key]);
    var season = new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0);
    return fetchOnce("sched:" + key, ROOT + "teams/" + encodeURIComponent(key) + "/schedule?season=" + season)
      .then(function (data) {
        scheduleCache[key] = data;
        return data;
      })
      .catch(function () { return null; });
  }

  function getLastCompletedEvent(scheduleJson) {
    var events = (scheduleJson && (scheduleJson.events || scheduleJson.items)) || [];
    var completed = events.filter(function (ev) {
      var st = (ev && ev.competitions && ev.competitions[0] && ev.competitions[0].status) || ev.status || {};
      var t = st.type || {};
      return t.state === "post" || t.completed === true || /final|completed/i.test(t.name || "");
    }).sort(function (a, b) {
      return new Date(b.date) - new Date(a.date);
    });
    return completed[0] || null;
  }

  function getGameSummaryCached(eventId) {
    var key = String(eventId || "");
    if (!key) return Promise.resolve(null);
    if (summaryCache[key]) return Promise.resolve(summaryCache[key]);
    return fetchOnce("sum:" + key, ROOT + "summary?event=" + encodeURIComponent(key))
      .then(function (data) {
        summaryCache[key] = data;
        return data;
      })
      .catch(function () { return null; });
  }

  function parseMinutesNum(v) {
    var s = String(v || "").trim();
    if (!s) return 0;
    if (s.indexOf(":") !== -1) {
      var parts = s.split(":");
      return (Number(parts[0]) || 0) + (Number(parts[1]) || 0) / 60;
    }
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function formatRotationCard(teamId, teamName, lastEv, sum, isSienaCard) {
    if (!lastEv || !sum || !sum.boxscore || !sum.boxscore.players) {
      return '<div class="sh-rot-card' + (isSienaCard ? " sh-rot-card-siena" : "") + '">' +
        '<div class="sh-rot-team-head"><strong>' + esc(teamName) + '</strong></div>' +
        '<div class="sh-cc-empty">Recent rotation data is unavailable.</div></div>';
    }

    var comp = (lastEv.competitions && lastEv.competitions[0]) || {};
    var comps = comp.competitors || [];
    var own = comps.find(function (c) { return String((c.team && c.team.id) || c.id || "") === String(teamId); });
    var opp = comps.find(function (c) { return c !== own; });
    var s1 = own && own.score && (own.score.displayValue != null ? own.score.displayValue : own.score);
    var s2 = opp && opp.score && (opp.score.displayValue != null ? opp.score.displayValue : opp.score);
    var won = Number(s1) > Number(s2);
    var prefix = own && own.homeAway === "away" ? "@ " : "vs ";
    var oppName = (opp && opp.team && (opp.team.shortDisplayName || opp.team.displayName)) || "Opponent";
    var dateStr = lastEv.date ? new Date(lastEv.date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }) : "";
    var metaLine = prefix + oppName + (s1 != null && s2 != null ? " · " + (won ? "W " : "L ") + s1 + "–" + s2 : "") + (dateStr ? " · " + dateStr : "");

    var group = sum.boxscore.players.find(function (g) { return String((g.team && g.team.id) || "") === String(teamId); });
    var athletes = (group && group.statistics && group.statistics[0] && group.statistics[0].athletes) || [];
    var played = athletes.filter(function (a) {
      return !a.didNotPlay && parseMinutesNum((a.stats || [])[0]) > 0;
    }).map(function (a) {
      var st = a.stats || [];
      var p = a.athlete || {};
      return {
        name: p.shortName || p.displayName || "Player",
        pos: (p.position && p.position.abbreviation) || "",
        min: Math.round(parseMinutesNum(st[0])),
        pts: Number(st[1]) || 0,
        starter: Boolean(a.starter)
      };
    });

    var starters = played.filter(function (p) { return p.starter; }).sort(function (a, b) { return b.min - a.min; });
    var bench = played.filter(function (p) { return !p.starter; }).sort(function (a, b) { return b.min - a.min; });
    var benchMin = bench.reduce(function (acc, p) { return acc + p.min; }, 0);
    var benchPts = bench.reduce(function (acc, p) { return acc + p.pts; }, 0);
    var coreRotCount = played.filter(function (p) { return p.min >= 5; }).length;
    var depthLabel = coreRotCount > 0 ? coreRotCount + "-MAN ROTATION" + (coreRotCount <= 7 ? " (SHORT)" : "") : "ROTATION";

    function renderPlayers(list) {
      if (!list.length) return '<div class="sh-cc-empty">None logged</div>';
      return '<div class="sh-rot-list">' + list.map(function (p) {
        return '<div class="sh-rot-row"><span class="sh-rot-row-name">' + esc(p.name) + (p.pos ? " (" + esc(p.pos) + ")" : "") + '</span>' +
          '<span class="sh-rot-row-line">' + p.min + 'm · ' + p.pts + 'p</span></div>';
      }).join("") + '</div>';
    }

    return '<div class="sh-rot-card' + (isSienaCard ? " sh-rot-card-siena" : "") + '">' +
      '<div class="sh-rot-team-head"><strong>' + esc(teamName) + '</strong><span class="sh-rot-depth-badge">' + esc(depthLabel) + '</span></div>' +
      '<div class="sh-rot-game-meta">Last Game: ' + esc(metaLine) + '</div>' +
      '<div class="sh-rot-subhead">LAST GAME STARTING 5</div>' + renderPlayers(starters) +
      '<div class="sh-rot-subhead">BENCH MINUTES & CONTRIBUTION</div>' +
      '<div class="sh-rot-bench-summary">' + bench.length + ' bench players · ' + benchMin + ' MIN · ' + benchPts + ' PTS</div>' +
      renderPlayers(bench) + '</div>';
  }

  function enhancePregameRotation(game, state) {
    var existing = document.getElementById("sh-command-pregame-rotation");
    if (state !== "pre") {
      if (existing) existing.style.display = "none";
      return;
    }

    var root = document.getElementById("sh-command-center");
    if (!root) return;
 if (!existing) {
      existing = document.createElement("section");
      existing.id = "sh-command-pregame-rotation";
    }
    var anchor = document.getElementById("sh-command-players-to-watch") || document.getElementById("sh-command-stat-comparison");
    if (anchor && anchor.parentNode) {
      if (anchor.nextElementSibling !== existing) {
        anchor.insertAdjacentElement("afterend", existing);
      }
    } else if (!existing.parentNode) {
      root.appendChild(existing);
    }
     existing.style.display = "";

    var gid = String((game && game.id) || "");
    if (!gid || existing.getAttribute("data-sh-rot-game") === gid || existing.getAttribute("data-sh-rot-loading") === gid) return;

    var comps = (game.competitions && game.competitions[0] && game.competitions[0].competitors) || [];
    var pair = findSienaAndOpp(comps);
    if (!pair.siena || !pair.opponent) return;

    var sId = String(pair.siena.team.id), oId = String(pair.opponent.team.id);
    var sName = pair.siena.team.shortDisplayName || pair.siena.team.displayName || "Siena";
    var oName = pair.opponent.team.shortDisplayName || pair.opponent.team.displayName || "Opponent";

    existing.setAttribute("data-sh-rot-loading", gid);
    existing.innerHTML =
      '<div class="sh-pi-heading">LAST GAME ROTATION & STARTERS</div>' +
      '<div class="sh-pi-subtitle">MOST RECENT COMPLETED LINEUPS & BENCH MINUTES</div>' +
      '<div class="sh-cc-empty">Loading recent game lineups...</div>';

    Promise.all([getTeamSchedule(sId), getTeamSchedule(oId)]).then(function (scheds) {
      var sLast = getLastCompletedEvent(scheds[0]);
      var oLast = getLastCompletedEvent(scheds[1]);
      return Promise.all([
        sLast ? getGameSummaryCached(sLast.id) : Promise.resolve(null),
        oLast ? getGameSummaryCached(oLast.id) : Promise.resolve(null)
      ]).then(function (sums) {
        if (String((getCurrentGame() && getCurrentGame().id) || "") !== gid) return;
        existing.removeAttribute("data-sh-rot-loading");
        existing.setAttribute("data-sh-rot-game", gid);
        existing.innerHTML =
          '<div class="sh-pi-heading">LAST GAME ROTATION & STARTERS</div>' +
          '<div class="sh-pi-subtitle">MOST RECENT COMPLETED LINEUPS & BENCH MINUTES</div>' +
          '<div class="sh-rot-grid">' +
            formatRotationCard(sId, sName, sLast, sums[0], true) +
            formatRotationCard(oId, oName, oLast, sums[1], false) +
          '</div>';
      });
    }).catch(function () {
      existing.removeAttribute("data-sh-rot-loading");
    });
  }

  /* ============================================================
     8. COORDINATOR & OBSERVER
     ============================================================ */
  function runEnhancements() {
    var root = document.getElementById("sh-command-center");
    var game = getCurrentGame();
    if (!root || !game || !game.id) return;

    var gid = String(game.id);
    var state = gameStateOf(game);
    ensureJumpBar(game, state);
    enhancePregameRotation(game, state);

    if (state === "pre") {
      enhancePlayersToWatch();
      enhancePregameFourFactors(game);
      return;
    }

    var sum = latestGameId === gid && latestSummary ? latestSummary : summaryCache[gid];
    if (!sum) {
      getGameSummaryCached(gid).then(function (fetched) {
        if (fetched) {
          latestGameId = gid;
          latestSummary = fetched;
          scheduleEnhance();
        }
      });
      return;
    }

    enhanceTeamStats(sum);
    enhanceGameFlow(sum, game);
    enhancePlayerBoxScore(sum);
  }

  function scheduleEnhance() {
    if (enhanceQueued) return;
    enhanceQueued = true;
    setTimeout(function () {
      enhanceQueued = false;
      runEnhancements();
    }, 60);
  }

  function boot() {
    var root = document.getElementById("sh-command-center");
    if (root && !observerAttached) {
      observerAttached = true;
      var obs = new MutationObserver(scheduleEnhance);
      obs.observe(root, { childList: true, subtree: true });
    }
    scheduleEnhance();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  setInterval(function () {
    if (!observerAttached) boot();
    else scheduleEnhance();
  }, 1500);

  window.SienaHoopAnalyticsAddon = { refresh: runEnhancements };
})();
