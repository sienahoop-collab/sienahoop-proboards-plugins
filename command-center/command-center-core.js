/*new code added 12/2/2026*/
/* ============================================================
   SIENAHOOP — STAFF DEV OVERRIDE, TOOLBAR & EVENT REPLAYER
   1) Paste THIS block at line 1 of your Command Center JS Component
      (right ABOVE "(function () { ... if (window.SienaHoopCommandCenter)").
   2) Inside refresh(), right after "var game = await findCurrentGame();", add:
      if (window.__shApplyDevOverride) game = await window.__shApplyDevOverride(game);

   URL Params (Staff Only — or click the buttons in the Staff Bar):
     ?sh_mode=pre | in | post | auto
     ?sh_event=401744102 | auto   (replay any Siena ESPN event ID)
   ============================================================ */
(function () {
  "use strict";

  var DEV_USER_IDS = [1]; // Add your ProBoards admin user ID(s)

  function isStaffDev() {
    try {
      var user = window.pb && pb.data && pb.data("user");
      if (!user || !user.is_logged_in) return false;
      return Boolean(user.is_staff) || DEV_USER_IDS.indexOf(Number(user.id)) !== -1;
    } catch (_) {
      return false;
    }
  }

  if (!isStaffDev()) return; // Regular forum members never see the bar or overrides

  var params = new URLSearchParams(window.location.search);

  function syncParam(paramKey, storageKey, validList) {
    var val = params.get(paramKey);
    if (val === "auto") {
      localStorage.removeItem(storageKey);
      return "";
    }
    if (val && (!validList || validList.indexOf(val) !== -1)) {
      localStorage.setItem(storageKey, val);
      return val;
    }
    return localStorage.getItem(storageKey) || "";
  }

  var forcedMode = syncParam("sh_mode", "sh_override_mode", ["pre", "in", "post"]);
  var forcedEventId = syncParam("sh_event", "sh_override_event", null);
  var replayGameCache = null;

  function applyStateOverride(game) {
    if (!game || !forcedMode) return game;
    var cloned = JSON.parse(JSON.stringify(game));
    var comp = cloned.competitions && cloned.competitions[0];
    var status = cloned.status || (comp && comp.status) || {};
    status.type = status.type || {};
    status.type.state = forcedMode;
    status.type.completed = forcedMode === "post";
    cloned.status = status;
    if (comp) comp.status = status;
    return cloned;
  }

  function fetchReplayGame(eventId) {
    if (replayGameCache && String(replayGameCache.id) === String(eventId)) {
      return Promise.resolve(replayGameCache);
    }
    var url =
      "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=" +
      encodeURIComponent(eventId);
    return fetch(url, { cache: "no-store", credentials: "omit" })
      .then(function (r) { return r.json(); })
      .then(function (summary) {
        var headerComp =
          summary && summary.header && summary.header.competitions && summary.header.competitions[0];
        if (!headerComp) return null;
        replayGameCache = {
          id: String(eventId),
          date: headerComp.date,
          competitions: [headerComp],
          status: headerComp.status
        };
        return replayGameCache;
      });
  }

  function navigateWithParams(updates) {
    var next = new URLSearchParams(window.location.search);
    Object.keys(updates).forEach(function (k) {
      if (updates[k] === "auto") {
        if (k === "sh_mode") localStorage.removeItem("sh_override_mode");
        if (k === "sh_event") localStorage.removeItem("sh_override_event");
        if (k === "sh_situation") localStorage.removeItem("sh_override_situation");
        next.delete(k);
      } else {
        next.set(k, updates[k]);
      }
    });
    var qs = next.toString();
    window.location.href = window.location.pathname + (qs ? "?" + qs : "");
  }

  function renderStaffBar(rawState, gameId) {
    var root = document.getElementById("sh-command-center");
    if (!root) return;
    var bar = document.getElementById("sh-staff-dev-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "sh-staff-dev-bar";
      bar.style.cssText =
        "margin:0 0 14px;padding:10px 14px;border:1px solid #d97706;border-radius:8px;background:#fffbeb;color:#1e293b;font-size:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;";
      var scoreboard = document.getElementById("sh-command-scoreboard");
      root.insertBefore(bar, scoreboard || root.firstChild);
    }

    var active = forcedMode || "auto";
    var activeSit = localStorage.getItem("sh_override_situation") || "";
    var modes = [
      { id: "auto", label: "Reset to Auto (" + (rawState || "none") + ")" },
      { id: "pre", label: "Pre-Game" },
      { id: "in", label: "Live-Game" },
      { id: "post", label: "Post-Game" }
    ];

    bar.innerHTML =
      '<div style="font-weight:700;">Staff Dev Mode' +
      (forcedMode ? ' · FORCED: ' + forcedMode.toUpperCase() : ' · Live Auto') +
      (activeSit ? ' · SIT: ' + activeSit.toUpperCase() : '') +
      (gameId ? ' · Event #' + gameId : '') +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
      modes.map(function (m) {
        var on = active === m.id;
        return '<button type="button" data-sh-mode="' + m.id + '" style="padding:4px 10px;border-radius:5px;border:1px solid #cbd5e1;cursor:pointer;font-weight:600;background:' +
          (on ? '#0f172a' : '#ffffff') + ';color:' + (on ? '#ffffff' : '#0f172a') + ';">' +
          m.label + '</button>';
      }).join("") +
      '<button type="button" id="sh-dev-sit-toggle" style="padding:4px 10px;border-radius:5px;border:1px solid #cbd5e1;cursor:pointer;font-weight:600;background:' +
        (activeSit ? '#b45309' : '#ffffff') + ';color:' + (activeSit ? '#ffffff' : '#0f172a') + ';">' +
        (activeSit ? 'Mock Sit: ON' : 'Mock Sit: OFF') + '</button>' +
      '<input id="sh-dev-event-input" type="text" placeholder="Event ID (optional)" value="' + (forcedEventId || "") + '" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:5px;width:140px;background:#fff;color:#0f172a;" />' +
      '<button type="button" id="sh-dev-event-apply" style="padding:4px 10px;border-radius:5px;border:1px solid #006747;background:#006747;color:#fff;cursor:pointer;font-weight:600;">Load Event</button>' +
      (forcedEventId ? '<button type="button" id="sh-dev-event-clear" style="padding:4px 8px;border-radius:5px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;">Clear Event</button>' : '') +
      '</div>';

    Array.prototype.forEach.call(bar.querySelectorAll("[data-sh-mode]"), function (btn) {
      btn.onclick = function () {
        var nextMode = btn.getAttribute("data-sh-mode");
        if (nextMode === "auto") {
          navigateWithParams({ sh_mode: "auto", sh_situation: "auto" });
        } else {
          navigateWithParams({ sh_mode: nextMode });
        }
      };
    });

    var sitBtn = document.getElementById("sh-dev-sit-toggle");
    if (sitBtn) {
      sitBtn.onclick = function () {
        navigateWithParams({ sh_situation: activeSit ? "auto" : "mock" });
      };
    }

    var applyBtn = document.getElementById("sh-dev-event-apply");
    if (applyBtn) {
      applyBtn.onclick = function () {
        var val = (document.getElementById("sh-dev-event-input").value || "").trim();
        navigateWithParams({ sh_event: val || "auto" });
      };
    }

    var clearBtn = document.getElementById("sh-dev-event-clear");
    if (clearBtn) {
      clearBtn.onclick = function () {
        navigateWithParams({ sh_event: "auto" });
      };
    }
  }

  window.__shApplyDevOverride = async function (game) {
    var targetGame = game;
    if (forcedEventId) {
      var replayed = await fetchReplayGame(forcedEventId);
      if (replayed) targetGame = replayed;
    }
    var rawState = targetGame && targetGame.status && targetGame.status.type && targetGame.status.type.state;
    var overridden = applyStateOverride(targetGame);
    renderStaffBar(rawState, overridden && overridden.id);
    return overridden;
  };
})();
/*end of new code*/
(function () {
  "use strict";

  if (window.SienaHoopCommandCenter) return;

  var ROOT = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";
  var refreshTimer = null;
  var STATE_URL = "https://script.google.com/macros/s/AKfycbz3c8ibVGr6-Y4xeQbdndWQ3ETGaClaTncHjk7X9ZakE4J5j35Ap5OP44Q6aFzUd2TqXQ/exec?action=state";
  var sharedPostgameState = null;
  var refreshDelay = 300000;
  var lastResultsUpdate = 0;
  var currentGame = null;

  var $ = function (id) {
    return document.getElementById(id);
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#39;"
      }[c];
    });
  }

  function dateKey(date) {
    var p = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(date);

    var v = {};
    p.forEach(function (x) { v[x.type] = x.value; });
    return v.year + v.month + v.day;
  }

  function formatDate(value) {
    return new Date(value).toLocaleString("en-US", {
      timeZone: "America/New_York",
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short"
    });
  }

  function teamName(team) {
    return team && team.team
      ? team.team.displayName || team.team.name || "Team"
      : "Team";
  }

  function isSiena(team) {
    return teamName(team).toLowerCase().includes("siena");
  }

  function panel(id, content) {
    var el = $(id);
    if (!el) return;

    var contentArea = el.querySelector(".sh-cc-section-content");

    if (contentArea) {
      contentArea.innerHTML = content;
    } else {
      el.innerHTML = content;
    }
  }

  function section(title, id, content) {
    return `
      <section class="sh-cc-section" id="${id}">
        <div class="sh-pw-title">${title}</div>
        <div class="sh-cc-section-content">
          ${content}
        </div>
      </section>
    `;
  }

  function emptyMessage(message) {
    return `<div class="sh-cc-empty">${esc(message)}</div>`;
  }

  function teamMarkup(team) {
    var name = teamName(team);
    var logo = team.team && team.team.logo ? team.team.logo : "";
    var score = team.score;

    return `
      <div class="sh-cc-team">
        ${logo ? `<img src="${esc(logo)}" alt="${esc(name)} logo">` : ""}
        <div class="sh-cc-team-name">${esc(name)}</div>
        <div class="sh-cc-score">${score == null ? "—" : esc(score)}</div>
      </div>
    `;
  }

  function applyGameCenterMode(game) {
    var state = game && game.status &&
      game.status.type && game.status.type.state || "pre";

    var mode = state === "in" ? "live" :
      state === "post" ? "postgame" : "pregame";

    var visibleSections = {
      "sh-command-team-stats": mode !== "pregame",
      "sh-command-period-stats": mode !== "pregame",
      "sh-command-game-flow": mode !== "pregame",
      "sh-command-game-leaders": mode !== "pregame",
      "sh-command-player-stats": mode !== "pregame",
      "sh-command-season-results": true,
      "sh-home-away": mode === "pregame",
      "sh-scoring-trend": false,
      "sh-command-pregame": false,
      "sh-command-stat-comparison": mode === "pregame"
    };

    Object.keys(visibleSections).forEach(function (id) {
      var element = document.getElementById(id);

      if (element) {
        element.style.display = visibleSections[id] ? "" : "none";
      }
    });
  }

  function renderScoreboard(game) {
    var competition = game.competitions[0];
    var teams = competition.competitors || [];

    var first = teams.find(isSiena);
    var second = teams.find(function(t) {
      return !isSiena(t);
    });

    if (!first || !second) return;

    var status = game.status || {};
    var type = status.type || {};
    var state = type.state || "pre";
    var heading = "NEXT GAME";
    var detail = formatDate(game.date);
    var statusText = "SCHEDULED";

    if (state === "in") {
      heading = "LIVE GAME";
      statusText = type.shortDetail || type.description || "IN PROGRESS";
      detail = status.displayClock || "";

      if (status.period) {
        detail += (detail ? " · " : "") + "Period " + status.period;
      }
    } else if (state === "post") {
      heading = "FINAL SCORE";
      statusText = "FINAL";
      detail = type.shortDetail || "FINAL";
    }

 panel("sh-command-scoreboard", `
      <div class="sh-cc-scorecard sh-cc-state-${esc(state)}">
        <div class="sh-cc-kicker-row">
          <div class="sh-cc-kicker">${heading}</div>
          <span class="sh-cc-state-badge sh-cc-state-badge-${esc(state)}">
            <i></i> ${state === "in" ? "LIVE" : state === "post" ? "FINAL" : "UPCOMING"}
          </span>
        </div>

        <div class="sh-cc-matchup">
          ${teamMarkup(first)}
          <div class="sh-cc-versus">
            ${first.homeAway === "home" ? "VS" : "@"}
          </div>
          ${teamMarkup(second)}
        </div>

        <div class="sh-cc-status">${esc(statusText)}</div>
        <div class="sh-cc-detail">${esc(detail)}</div>

${state === "pre" || !game.gameInfo ? `
          <div class="sh-cc-venue">
            ${esc(game.gameInfo && game.gameInfo.venue &&
              game.gameInfo.venue.fullName ||
              competition.venue && competition.venue.fullName || "")}
          </div>
        ` : ""}

        ${(state === "in" || state === "post") && game.gameInfo ? `
          <div class="sh-cc-game-details">
            <div>
              <span>ATTENDANCE</span>
              <strong>${game.gameInfo.attendance ?
                Number(game.gameInfo.attendance).toLocaleString() : "—"}</strong>
            </div>

            <div>
              <span>VENUE</span>
              <strong>${esc(game.gameInfo.venue &&
                game.gameInfo.venue.fullName || "—")}</strong>
            </div>

            <div class="sh-cc-officials">
              <span>OFFICIALS</span>
              <strong>${(game.gameInfo.officials || []).map(function(official) {
                return esc(official.displayName || official.fullName || "");
              }).filter(Boolean).join(" · ") || "—"}</strong>
            </div>
          </div>
        ` : ""}
      </div>
    `);

    refreshDelay = state === "in" ? 30000 : 300000;
  }

  async function getScoreboard(date) {
    var url = ROOT + "scoreboard?dates=" + date + "&groups=50&limit=500";
    var response = await fetch(url);
    if (!response.ok) throw new Error("ESPN scoreboard HTTP " + response.status);
    return response.json();
  }

  async function findCurrentGame() {
    var today = new Date();
    var dates = [];

    for (var i = -1; i <= 14; i++) {
      var d = new Date(today);
      d.setDate(today.getDate() + i);
      dates.push(dateKey(d));
    }

    var responses = await Promise.all(dates.map(async function(date) {
      try {
        return await getScoreboard(date);
      } catch (error) {
        console.warn("Scoreboard date unavailable:", date, error);
        return null;
      }
    }));

    var allGames = [];

    responses.forEach(function(data) {
      (data && data.events || []).forEach(function(event) {
        if (event.competitions && event.competitions[0]) {
          allGames.push(event);
        }
      });
    });

    var games = allGames.filter(function(game) {
      return (game.competitions[0].competitors || []).some(isSiena);
    });

    if (!games.length) return null;

    var live = games.find(function(game) {
      return game.status && game.status.type &&
        game.status.type.state === "in";
    });

    if (live) return live;

    var postgame = null;

    if (
      sharedPostgameState &&
      sharedPostgameState.success &&
      sharedPostgameState.mode === "postgame" &&
      new Date(sharedPostgameState.expiresAt).getTime() > Date.now()
    ) {
      postgame = games.find(function(game) {
        return String(game.id) === String(sharedPostgameState.gameId);
      });
    }

    if (postgame) return postgame;

    var upcoming = games.filter(function(game) {
      return game.status && game.status.type &&
        game.status.type.state === "pre";
    }).sort(function(a, b) {
      return new Date(a.date) - new Date(b.date);
    });

    if (upcoming.length) return upcoming[0];

    return games.sort(function(a, b) {
      return new Date(b.date) - new Date(a.date);
    })[0];
  }
    function statRows(stats) {
    if (!Array.isArray(stats)) return "";
    return stats.map(function (stat) {
      return `
        <div class="sh-cc-stat-row">
          <span>${esc(stat.label || stat.displayName || stat.name || "")}</span>
          <strong>${esc(stat.displayValue || stat.value || "—")}</strong>
        </div>
      `;
    }).join("");
  }

  function renderTeamStats(summary) {
    var box = summary.boxscore || {};
    var teams = box.teams || [];

    if (!teams.length) {
      panel("sh-command-team-stats",
        emptyMessage("Team statistics will appear when ESPN publishes game statistics."));
      return;
    }

    var siena = teams.find(isSiena);
    var opponent = teams.find(function(team) {
      return !isSiena(team);
    });

    if (!siena || !opponent) return;

    var sienaName = siena.team.shortDisplayName ||
      siena.team.displayName || "Team";

    var opponentName = opponent.team.shortDisplayName ||
      opponent.team.displayName || "Opponent";

    var statGroups = [
      {
        title: "SHOOTING",
        stats: [
          ["fieldGoalsMade-fieldGoalsAttempted", "FG"],
          ["fieldGoalPct", "FG%"],
          ["threePointFieldGoalsMade-threePointFieldGoalsAttempted", "3PT"],
          ["threePointFieldGoalPct", "3P%"],
          ["freeThrowsMade-freeThrowsAttempted", "FT"],
          ["freeThrowPct", "FT%"]
        ]
      },
      {
        title: "REBOUNDING",
        stats: [
          ["totalRebounds", "TOTAL REBOUNDS"],
          ["offensiveRebounds", "OFFENSIVE REBOUNDS"],
          ["defensiveRebounds", "DEFENSIVE REBOUNDS"]
        ]
      },
      {
        title: "GAME PERFORMANCE",
        stats: [
          ["assists", "ASSISTS"],
          ["turnovers", "TURNOVERS"],
          ["steals", "STEALS"],
          ["blocks", "BLOCKS"],
          ["fouls", "FOULS"]
        ]
      },
      {
        title: "GAME BREAKDOWN",
        stats: [
          ["turnoverPoints", "POINTS OFF TURNOVERS"],
          ["fastBreakPoints", "FAST BREAK POINTS"],
          ["pointsInPaint", "POINTS IN THE PAINT"],
          ["secondChancePoints", "SECOND-CHANCE POINTS"],
          ["benchPoints", "BENCH POINTS"],
          ["largestLead", "LARGEST LEAD"],
          ["leadChanges", "LEAD CHANGES"],
          ["leadPercentage", "PERCENT OF GAME LED"]
        ]
      }
    ];

    function getBenchPoints(team) {
      var playerGroups = box.players || [];
      var teamGroup = playerGroups.find(function(group) {
        return String(group.team && group.team.id) ===
          String(team.team && team.team.id);
      });

      if (!teamGroup) return "—";

      var total = 0;

      (teamGroup.statistics || []).forEach(function(category) {
        (category.athletes || []).forEach(function(athlete) {
          if (athlete.didNotPlay || athlete.starter) return;

          var points = Number((athlete.stats || [])[1]);

          if (isFinite(points)) {
            total += points;
          }
        });
      });

      return total;
    }

    function getSecondChancePoints(team) {
      var plays = (summary.plays || []).slice().sort(function(a, b) {
        return Number(a.sequenceNumber || 0) -
          Number(b.sequenceNumber || 0);
      });

      if (!plays.length) return "—";

      var totals = {};
      teams.forEach(function(t) {
        totals[String(t.team && t.team.id)] = 0;
      });

      var active = null;

      function closePossession() {
        if (active) {
          totals[active.teamId] =
            (totals[active.teamId] || 0) + active.points;
          active = null;
        }
      }

      plays.forEach(function(play) {
        var teamId = String(play.team && play.team.id || "");
        var type = (play.type && play.type.text || "").toLowerCase();
        var text = (play.text || "").toLowerCase();
        var event = type + " " + text;

        var offensiveRebound = /offensive rebound/.test(event);
        var defensiveRebound = /defensive rebound/.test(event);
        var turnover = /turnover/.test(event);
        var steal = /steal/.test(event);
        var personalFoul = /personal foul/.test(event);
        var periodEnd =
          /end of period|period end|end of regulation|game over/.test(event);

        if (!active) {
          if (offensiveRebound && totals.hasOwnProperty(teamId)) {
            active = {
              teamId: teamId,
              rebounds: 1,
              points: 0,
              pendingMadeFG: false
            };
          }
          return;
        }

        if (active.pendingMadeFG) {
          var continuation =
            (personalFoul && teamId !== active.teamId) ||
            (/free throw/.test(event) && teamId === active.teamId);

          if (continuation) {
            active.pendingMadeFG = false;
          } else {
            closePossession();
            return;
          }
        }

        if (offensiveRebound) {
          if (teamId === active.teamId) {
            active.rebounds++;
          } else if (totals.hasOwnProperty(teamId)) {
            closePossession();
            active = {
              teamId: teamId,
              rebounds: 1,
              points: 0,
              pendingMadeFG: false
            };
          }
          return;
        }

        if (periodEnd) {
          closePossession();
          return;
        }

        if (defensiveRebound && teamId !== active.teamId) {
          closePossession();
          return;
        }

        if (turnover && teamId === active.teamId) {
          closePossession();
          return;
        }

        if (steal && teamId !== active.teamId) {
          closePossession();
          return;
        }

        if (play.scoringPlay) {
          if (teamId !== active.teamId) {
            closePossession();
            return;
          }

          active.points += Number(play.scoreValue || 0);

          var freeThrow = text.match(/free throw\s+(\d+)\s+of\s+(\d+)/i);

          if (freeThrow) {
            var madeFreeThrow = /\bmakes\b/.test(text);
            var finalFreeThrow =
              Number(freeThrow[1]) === Number(freeThrow[2]);

            if (madeFreeThrow && finalFreeThrow) {
              closePossession();
            }
          } else if (/\bmakes\b/.test(text)) {
            active.pendingMadeFG = true;
          }
        }
      });

      closePossession();

      return totals[String(team.team && team.team.id)] || 0;
    }

    function getStat(team, name) {
      var stat = (team.statistics || []).find(function(item) {
        return item.name === name;
      });

      if (name === "benchPoints") {
        return getBenchPoints(team);
      }

      if (name === "secondChancePoints") {
        return getSecondChancePoints(team);
      }

      if (!stat) return "—";

      var value = stat.displayValue || stat.value || "—";

      if (
        ["fieldGoalPct", "threePointFieldGoalPct",
         "freeThrowPct", "leadPercentage"].indexOf(name) !== -1 &&
        value !== "—"
      ) {
        value += "%";
      }

      return value;
    }
  
/*        DEAN OLIVER FOUR FACTORS + TEAM COMPARISON TABLE */

    function parseSplitStat(team, name) {
      var stat = (team.statistics || []).find(function (item) {
        return item.name === name;
      });
      var raw = String((stat && (stat.displayValue || stat.value)) || "");
      var m = raw.match(/(\d+)\s*[-/]\s*(\d+)/);
      return m ? { made: Number(m[1]), att: Number(m[2]) } : null;
    }

    function parseNumStat(team, names) {
      for (var i = 0; i < names.length; i++) {
        var stat = (team.statistics || []).find(function (item) {
          return item.name === names[i];
        });
        if (stat) {
          var v = Number(String(stat.displayValue != null ? stat.displayValue : stat.value).replace(/[^0-9.-]/g, ""));
          if (isFinite(v)) return v;
        }
      }
      return null;
    }

    function computeFourFactors(own, opp) {
      var fg = parseSplitStat(own, "fieldGoalsMade-fieldGoalsAttempted");
      var tp = parseSplitStat(own, "threePointFieldGoalsMade-threePointFieldGoalsAttempted");
      var ft = parseSplitStat(own, "freeThrowsMade-freeThrowsAttempted");
      var oreb = parseNumStat(own, ["offensiveRebounds"]);
      var oppDreb = parseNumStat(opp, ["defensiveRebounds"]);
      var to = parseNumStat(own, ["turnovers", "totalTurnovers"]);

      var tovDenom = fg && ft && to != null ? fg.att + 0.44 * ft.att + to : 0;
      var orbDenom = oreb != null && oppDreb != null ? oreb + oppDreb : 0;

      return {
        efg: fg && tp && fg.att > 0 ? ((fg.made + 0.5 * tp.made) / fg.att) * 100 : null,
        tov: tovDenom > 0 ? (to / tovDenom) * 100 : null,
        orb: orbDenom > 0 ? (oreb / orbDenom) * 100 : null,
        ftr: fg && ft && fg.att > 0 ? (ft.att / fg.att) * 100 : null
      };
    }

    var sFactors = computeFourFactors(siena, opponent);
    var oFactors = computeFourFactors(opponent, siena);

    var factorRows = [
      { key: "efg", label: "EFFECTIVE FG% (eFG%)", lowerWins: false },
      { key: "tov", label: "TURNOVER RATE (TOV%)", lowerWins: true },
      { key: "orb", label: "OFF. REBOUND % (ORB%)", lowerWins: false },
      { key: "ftr", label: "FREE THROW RATE (FTA/FGA)", lowerWins: false }
    ];

    var sEdges = 0;
    var oEdges = 0;
    var factorBodyHtml = factorRows.map(function (row) {
      var sv = sFactors[row.key];
      var ov = oFactors[row.key];
      var sWin = false;
      var oWin = false;

      if (sv != null && ov != null && Math.abs(sv - ov) >= 0.05) {
        sWin = row.lowerWins ? sv < ov : sv > ov;
        oWin = !sWin;
        if (sWin) sEdges++;
        if (oWin) oEdges++;
      }

      return `
        <tr>
          <td>${esc(row.label)}</td>
          <td class="${sWin ? "sh-cc-factor-win" : ""}">${sv != null ? sv.toFixed(1) + "%" : "—"}</td>
          <td class="${oWin ? "sh-cc-factor-win" : ""}">${ov != null ? ov.toFixed(1) + "%" : "—"}</td>
        </tr>
      `;
    }).join("");

    var edgeSummary = (sEdges + oEdges) > 0
      ? (sEdges > oEdges ? esc(sienaName) + " " + sEdges + "–" + oEdges
        : oEdges > sEdges ? esc(opponentName) + " " + oEdges + "–" + sEdges
        : "TIED " + sEdges + "–" + oEdges)
      : "";

    var fourFactorsHtml = `
      <div class="sh-cc-stat-category sh-cc-four-factors-card">
        <div class="sh-cc-stat-category-title">
          FOUR FACTORS${edgeSummary ? " · " + edgeSummary : ""}
        </div>
        <table class="sh-cc-category-table">
          <thead>
            <tr>
              <th>FACTOR</th>
              <th>${esc(sienaName)}</th>
              <th>${esc(opponentName)}</th>
            </tr>
          </thead>
          <tbody>${factorBodyHtml}</tbody>
        </table>
        <div class="sh-cc-factor-note">
          Higher is better for eFG%, ORB%, and FT Rate (FTA/FGA). Lower is better for TOV%.
        </div>
      </div>
    `;

    var html = `
      <div class="sh-cc-team-comparison">
        ${fourFactorsHtml}
        ${statGroups.map(function(group) {
          return `
            <div class="sh-cc-stat-category">
              <div class="sh-cc-stat-category-title">
                ${esc(group.title)}
              </div>

              <table class="sh-cc-category-table">
                <thead>
                  <tr>
                    <th>STATISTIC</th>
                    <th>${esc(sienaName)}</th>
                    <th>${esc(opponentName)}</th>
                  </tr>
                </thead>
                <tbody>
                  ${group.stats.map(function(stat) {
                    return `
                      <tr>
                        <td>${esc(stat[1])}</td>
                        <td>${esc(getStat(siena, stat[0]))}</td>
                        <td>${esc(getStat(opponent, stat[0]))}</td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          `;
        }).join("")}
      </div>
    `;

    panel("sh-command-team-stats", html);     
  }

  function calculatePlayerPlusMinus(summary) {
    var groups = summary.boxscore && summary.boxscore.players || [];
    var competitors = summary.header &&
      summary.header.competitions &&
      summary.header.competitions[0] &&
      summary.header.competitions[0].competitors || [];

    var home = competitors.find(function(team) {
      return team.homeAway === "home";
    });

    var away = competitors.find(function(team) {
      return team.homeAway === "away";
    });

    if (!home || !away) return {};

    var homeId = String(home.team.id);
    var awayId = String(away.team.id);

    var lineups = {};
    var plusMinus = {};

    groups.forEach(function(group) {
      var teamId = String(group.team.id);
      lineups[teamId] = [];

      (group.statistics || []).forEach(function(category) {
        (category.athletes || []).forEach(function(row) {
          var playerId = String(row.athlete.id);

          plusMinus[playerId] = 0;

          if (row.starter) {
            lineups[teamId].push(playerId);
          }
        });
      });
    });

    if (!lineups[homeId] || !lineups[awayId]) return {};

    var plays = (summary.plays || []).slice().sort(function(a, b) {
      return Number(a.sequenceNumber) - Number(b.sequenceNumber);
    });

    var previousHome = 0;
    var previousAway = 0;

    plays.forEach(function(play) {
      var homeScore = Number(play.homeScore);
      var awayScore = Number(play.awayScore);

      if (isFinite(homeScore) && isFinite(awayScore)) {
        var homeChange = homeScore - previousHome;
        var awayChange = awayScore - previousAway;

        if (homeChange !== 0 || awayChange !== 0) {
          var difference = homeChange - awayChange;

          lineups[homeId].forEach(function(id) {
            plusMinus[id] += difference;
          });

          lineups[awayId].forEach(function(id) {
            plusMinus[id] -= difference;
          });
        }

        previousHome = homeScore;
        previousAway = awayScore;
      }

      if (play.type && play.type.text === "Substitution") {
        var teamId = String(play.team && play.team.id || "");
        var athleteId = play.participants &&
          play.participants[0] &&
          play.participants[0].athlete &&
          String(play.participants[0].athlete.id);

        if (!lineups[teamId] || !athleteId) return;

        if (/subbing out/i.test(play.text || "")) {
          lineups[teamId] = lineups[teamId].filter(function(id) {
            return id !== athleteId;
          });
        } else if (/subbing in/i.test(play.text || "")) {
          if (lineups[teamId].indexOf(athleteId) === -1) {
            lineups[teamId].push(athleteId);
          }
        }
      }
    });

    return plusMinus;
  }

  function renderScoringShootingByPeriod(summary) {
    var competitors = summary.header &&
      summary.header.competitions &&
      summary.header.competitions[0] &&
      summary.header.competitions[0].competitors || [];

    var plays = summary.plays || [];

    if (competitors.length < 2 || !plays.length) {
      panel("sh-command-period-stats",
        emptyMessage("Period scoring and shooting statistics are not available yet."));
      return;
    }

    var teams = competitors.map(function(c) {
      return {
        id: String(c.team.id),
        name: c.team.shortDisplayName || c.team.displayName || "Team",
        isSiena: /siena/i.test(
          (c.team.displayName || "") + " " +
          (c.team.shortDisplayName || "")
        )
      };
    });

    teams.sort(function(a, b) {
      return Number(b.isSiena) - Number(a.isSiena);
    });

    var stats = {};

    teams.forEach(function(team) {
      stats[team.id] = {
        periods: {},
        shooting: {
          first: { fgM: 0, fgA: 0, threeM: 0, threeA: 0, ftM: 0, ftA: 0 },
          second: { fgM: 0, fgA: 0, threeM: 0, threeA: 0, ftM: 0, ftA: 0 },
          game: { fgM: 0, fgA: 0, threeM: 0, threeA: 0, ftM: 0, ftA: 0 }
        }
      };
    });

    plays.forEach(function(play) {
      var teamId = String(play.team && play.team.id || "");
      var period = Number(play.period && play.period.number);

      if (!stats[teamId] || !period) return;

      var text = play.text || "";

      if (!stats[teamId].periods[period]) {
        stats[teamId].periods[period] = 0;
      }

      if (play.scoringPlay) {
        stats[teamId].periods[period] += Number(play.scoreValue || 0);
      }

      if (!play.shootingPlay) return;

      var made = /\bmakes\b/i.test(text);
      var attempt = Number(play.pointsAttempted);

      var buckets = [stats[teamId].shooting.game];

      if (period === 1) {
        buckets.push(stats[teamId].shooting.first);
      } else if (period === 2) {
        buckets.push(stats[teamId].shooting.second);
      }

      buckets.forEach(function(bucket) {
        if (attempt === 1) {
          bucket.ftA++;
          if (made) bucket.ftM++;
        } else {
          bucket.fgA++;
          if (made) bucket.fgM++;

          if (attempt === 3) {
            bucket.threeA++;
            if (made) bucket.threeM++;
          }
        }
      });
    });

    var periods = [];

    plays.forEach(function(play) {
      var number = Number(play.period && play.period.number);
      if (number && periods.indexOf(number) === -1) {
        periods.push(number);
      }
    });

    periods.sort(function(a, b) {
      return a - b;
    });

    function periodLabel(number) {
      if (number === 1) return "1ST HALF";
      if (number === 2) return "2ND HALF";
      return number === 3 ? "OT" : "OT" + (number - 2);
    }

    function shootingValue(made, attempted) {
      if (!attempted) return "—";
      return made + "-" + attempted + " (" +
        (made / attempted * 100).toFixed(1) + "%)";
    }

    function shootingRows(team) {
      var s = stats[team.id].shooting;

      return [
        ["FIELD GOALS", "fgM", "fgA"],
        ["THREE-POINTERS", "threeM", "threeA"],
        ["FREE THROWS", "ftM", "ftA"]
      ].map(function(row) {
        return `
          <tr>
            <td>${row[0]}</td>
            <td>${shootingValue(s.first[row[1]], s.first[row[2]])}</td>
            <td>${shootingValue(s.second[row[1]], s.second[row[2]])}</td>
            <td>${shootingValue(s.game[row[1]], s.game[row[2]])}</td>
          </tr>
        `;
      }).join("");
    }

    var scoringHtml = `
      <div class="sh-cc-period-card">
        <div class="sh-cc-period-heading">SCORING BY PERIOD</div>
        <div class="sh-cc-period-table-wrap">
          <table class="sh-cc-period-table">
            <thead>
              <tr>
                <th>TEAM</th>
                ${periods.map(function(p) {
                  return `<th>${periodLabel(p)}</th>`;
                }).join("")}
                <th>FINAL</th>
              </tr>
            </thead>
            <tbody>
              ${teams.map(function(team) {
                var finalScore = periods.reduce(function(total, p) {
                  return total + (stats[team.id].periods[p] || 0);
                }, 0);

                return `
                  <tr>
                    <td>${esc(team.name)}</td>
                    ${periods.map(function(p) {
                      return `<td>${stats[team.id].periods[p] || 0}</td>`;
                    }).join("")}
                    <td class="sh-cc-period-final">${finalScore}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    var shootingHtml = teams.map(function(team) {
      return `
        <div class="sh-cc-period-card">
          <div class="sh-cc-period-heading">${esc(team.name)} SHOOTING</div>
          <div class="sh-cc-period-table-wrap">
            <table class="sh-cc-period-table">
              <thead>
                <tr>
                  <th>STATISTIC</th>
                  <th>1ST HALF</th>
                  <th>2ND HALF</th>
                  <th>GAME</th>
                </tr>
              </thead>
              <tbody>
                ${shootingRows(team)}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join("");

    panel("sh-command-period-stats",
      `
        <details class="sh-cc-scoring-collapse" open>
          <summary>SCORING SUMMARY</summary>
          <div class="sh-cc-scoring-content">
            ${scoringHtml}
            ${shootingHtml}
          </div>
        </details>
      `
    );
  }

  function renderGameFlow(summary) {
    var competitors = summary.header &&
      summary.header.competitions &&
      summary.header.competitions[0] &&
      summary.header.competitions[0].competitors || [];

    var plays = (summary.plays || []).slice().sort(function(a, b) {
      return Number(a.sequenceNumber || 0) - Number(b.sequenceNumber || 0);
    });

    if (competitors.length < 2 || !plays.length) {
      panel("sh-command-game-flow",
        emptyMessage("Game flow data is not available yet."));
      return;
    }

    var teams = competitors.map(function(c) {
      return {
        id: String(c.team.id),
        name: c.team.shortDisplayName || c.team.displayName || "Team",
        isSiena: /siena/i.test(
          (c.team.displayName || "") + " " +
          (c.team.shortDisplayName || "")
        )
      };
    });

    var siena = teams.find(function(team) {
      return team.isSiena;
    });

    var opponent = teams.find(function(team) {
      return !team.isSiena;
    });

    if (!siena || !opponent) {
      panel("sh-command-game-flow",
        emptyMessage("Team information is not available."));
      return;
    }

    var primaryLabel = "Siena";
    var secondaryLabel = "Opponent";

    var scores = {};
    scores[siena.id] = 0;
    scores[opponent.id] = 0;

    var leadChanges = 0;
    var previousLeader = "";
    var largestSienaLead = 0;
    var largestOpponentLead = 0;

    var currentRunTeam = "";
    var currentRunPoints = 0;
    var biggestRunTeam = "";
    var biggestRunPoints = 0;

    var scoringPlays = [];

    plays.forEach(function(play) {
      if (!play.scoringPlay) return;

      var teamId = String(play.team && play.team.id || "");
      var points = Number(play.scoreValue || 0);

      if (!scores.hasOwnProperty(teamId) || points <= 0) return;

      scores[teamId] += points;

      if (teamId === currentRunTeam) {
        currentRunPoints += points;
      } else {
        currentRunTeam = teamId;
        currentRunPoints = points;
      }

      if (currentRunPoints > biggestRunPoints) {
        biggestRunPoints = currentRunPoints;
        biggestRunTeam = teamId;
      }

      var difference = scores[siena.id] - scores[opponent.id];
      var leader = difference > 0 ? siena.id :
        difference < 0 ? opponent.id : "";

      if (leader && previousLeader && leader !== previousLeader) {
        leadChanges++;
      }

      if (leader) previousLeader = leader;

      largestSienaLead = Math.max(largestSienaLead, difference);
      largestOpponentLead = Math.max(largestOpponentLead, -difference);

      var period = Number(play.period && play.period.number) || 1;
      var clock = play.clock &&
        (play.clock.displayValue || play.clock.displayValue === "") ?
        play.clock.displayValue : "";

      scoringPlays.push({
        team: teamId,
        points: points,
        score: scores[siena.id] + "-" + scores[opponent.id],
        period: period,
        clock: clock,
        text: play.text || "Scoring play"
      });
    });

    function periodLabel(number) {
      if (number === 1) return "1ST HALF";
      if (number === 2) return "2ND HALF";
      return number === 3 ? "OT" : "OT" + (number - 2);
    }

    function teamName(id) {
      return id === siena.id ? siena.name : opponent.name;
    }

    var timelineHtml = scoringPlays.length ?
      scoringPlays.map(function(play) {
        return `
          <div class="sh-cc-flow-play">
            <div class="sh-cc-flow-time">
              ${periodLabel(play.period)}
              ${play.clock ? " · " + esc(play.clock) : ""}
            </div>
            <div class="sh-cc-flow-detail">
              <strong>${esc(teamName(play.team))}</strong>
              <span class="sh-cc-flow-points">+${play.points}</span>
              <div>${esc(play.text)}</div>
            </div>
            <div class="sh-cc-flow-score">${play.score}</div>
          </div>
        `;
      }).join("") :
      emptyMessage("Scoring plays will appear here.");

    var playByPlayHtml = plays.filter(function(play) {
      return play.text;
    }).map(function(play) {
      var teamId = String(play.team && play.team.id || "");
      var period = Number(play.period && play.period.number) || 1;
      var clock = play.clock && play.clock.displayValue || "";

      return `
        <div class="sh-cc-flow-play">
          <div class="sh-cc-flow-time">
            ${periodLabel(period)}
            ${clock ? " · " + esc(clock) : ""}
          </div>
          <div class="sh-cc-flow-detail">
            ${teamId && (teamId === siena.id || teamId === opponent.id) ?
              "<strong>" + esc(teamName(teamId)) + "</strong>" : ""}
            <div>${esc(play.text)}</div>
          </div>
        </div>
      `;
    }).join("");

    var chartHtml = "";

    if (scoringPlays.length) {
      var maxAbsLead = 5;

      scoringPlays.forEach(function(play) {
        var parts = play.score.split("-");
        var difference = Number(parts[0]) - Number(parts[1]);
        maxAbsLead = Math.max(maxAbsLead, Math.abs(difference));
      });

      maxAbsLead = Math.ceil(maxAbsLead / 5) * 5;

      var chartPoints = scoringPlays.map(function(play, index) {
        var parts = play.score.split("-");
        var difference = Number(parts[0]) - Number(parts[1]);
        var x = 35 + (index / Math.max(1, scoringPlays.length - 1)) * 530;
        var y = 85 - (difference / maxAbsLead) * 65;

        return {
          x: x,
          y: y,
          difference: difference
        };
      });

      var chartPath = chartPoints.map(function(point, index) {
        return (index === 0 ? "M " : "L ") +
          point.x.toFixed(1) + " " + point.y.toFixed(1);
      }).join(" ");

      var chartDots = chartPoints.map(function(point) {
        return `
          <circle
            cx="${point.x.toFixed(1)}"
            cy="${point.y.toFixed(1)}"
            r="3.5"
            fill="${point.difference >= 0 ? "#f0d477" : "#69a77a"}"
          />
        `;
      }).join("");

      chartHtml = `
        <div class="sh-cc-flow-card">
          <div class="sh-cc-flow-heading">${esc(primaryLabel)} LEAD / DEFICIT</div>
          <div class="sh-cc-flow-chart-wrap">
            <svg viewBox="0 0 600 190"
              class="sh-cc-flow-chart"
              role="img"
              aria-label="Game scoring margin chart">

              <text x="35" y="13" fill="#f0d477" font-size="11">
                ${esc(primaryLabel)} LEADS
              </text>

              <line x1="35" y1="85" x2="565" y2="85"
                stroke="#89948b" stroke-width="1"
                stroke-dasharray="4 4"/>

              <path d="${chartPath}"
                fill="none"
                stroke="#f0d477"
                stroke-width="2.5"
                stroke-linejoin="round"
                stroke-linecap="round"/>

              ${chartDots}

              <text x="35" y="178" fill="#69a77a" font-size="11">
                ${esc(secondaryLabel)} LEADS
              </text>

              <text x="565" y="178" text-anchor="end"
                fill="#ffffff" font-size="11">
                FINAL
              </text>
            </svg>
          </div>
        </div>
      `;
    }

    var html = `
      ${chartHtml}
      <div class="sh-cc-flow-summary">
        <div class="sh-cc-flow-stat">
          <span>LEAD CHANGES</span>
          <strong>${leadChanges}</strong>
        </div>
        <div class="sh-cc-flow-stat">
          <span>${esc(primaryLabel.toUpperCase())} LARGEST LEAD</span>
          <strong>${largestSienaLead}</strong>
        </div>
        <div class="sh-cc-flow-stat">
          <span>${esc(secondaryLabel.toUpperCase())} LARGEST LEAD</span>
          <strong>${largestOpponentLead}</strong>
        </div>
        <div class="sh-cc-flow-stat">
          <span>BIGGEST SCORING RUN</span>
          <strong>${biggestRunPoints ?
            esc(teamName(biggestRunTeam)) + " +" + biggestRunPoints : "—"}</strong>
        </div>
      </div>

      <div class="sh-cc-flow-card">
        <details class="sh-cc-flow-details">
          <summary class="sh-cc-flow-heading">
            SCORING TIMELINE
            <span class="sh-cc-flow-toggle">SHOW / HIDE</span>
          </summary>
          <div class="sh-cc-flow-timeline">
            ${timelineHtml}
          </div>
        </details>
      </div>
      <div class="sh-cc-flow-card">
        <details class="sh-cc-flow-details">
          <summary class="sh-cc-flow-heading">
            FULL PLAY-BY-PLAY
            <span class="sh-cc-flow-toggle">SHOW / HIDE</span>
          </summary>
          <div class="sh-cc-flow-timeline">
            ${playByPlayHtml || emptyMessage("Play-by-play is not available.")}
          </div>
        </details>
      </div>
    `;

    panel("sh-command-game-flow", html);
  }

  function renderGameLeaders(summary) {
    var groups = summary.boxscore &&
      summary.boxscore.players || [];

    if (!groups.length) {
      panel("sh-command-game-leaders",
        emptyMessage("Game leaders will appear when player statistics are available."));
      return;
    }

    var categories = [
      { label: "POINTS", index: 1 },
      { label: "REBOUNDS", index: 5 },
      { label: "ASSISTS", index: 6 },
      { label: "STEALS", index: 8 },
      { label: "BLOCKS", index: 9 }
    ];

    var html = "";

    groups.forEach(function(group) {
      var teamName = group.team &&
        (group.team.displayName || group.team.name) || "Team";

      var leaders = categories.map(function(category) {
        var leader = { name: "—", value: -1 };

        (group.statistics || []).forEach(function(statGroup) {
          (statGroup.athletes || []).forEach(function(player) {
            if (player.didNotPlay) return;

            var stats = player.stats || [];
            var value = Number(stats[category.index]);

            if (!isFinite(value)) return;

            if (value > leader.value) {
              var athlete = player.athlete || {};

              leader = {
                name: athlete.displayName ||
                  athlete.fullName || "Player",
                value: value
              };
            }
          });
        });

        return {
          label: category.label,
          name: leader.name,
          value: leader.value
        };
      });

      html += `
        <div class="sh-cc-leader-team">
          <div class="sh-cc-leader-heading">
            ${esc(teamName)}
          </div>
          <div class="sh-cc-leader-grid">
            ${leaders.map(function(leader) {
              return `
                <div class="sh-cc-leader-item">
                  <span>${leader.label}</span>
                  <strong>${esc(leader.name)}</strong>
                  <b>${leader.value >= 0 ? leader.value : "—"}</b>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    });

    panel("sh-command-game-leaders",
      html || emptyMessage("Game leaders are not available."));
  }

  function renderPlayerStats(summary) {
    var box = summary.boxscore || {};
    var groups = box.players || [];

    if (!groups.length) {
      panel("sh-command-player-stats",
        emptyMessage("Player box scores will appear when available."));
      return;
    }

    function shootingPercentage(value) {
      var parts = String(value || "").split("-");
      var made = Number(parts[0]);
      var attempted = Number(parts[1]);

      if (parts.length !== 2 || !isFinite(made) ||
          !isFinite(attempted) || attempted === 0) {
        return "—";
      }

      return (made / attempted * 100).toFixed(1) + "%";
    }

    var html = "";
    var playerPlusMinus = calculatePlayerPlusMinus(summary) || {};

    groups.forEach(function (group) {
      var team = group.team &&
        (group.team.displayName || group.team.name) || "Team";

      var categories = group.statistics || [];

      categories.forEach(function (category) {
        var athletes = category.athletes || [];

        var activeAthletes = athletes.filter(function (athlete) {
          if (athlete.didNotPlay) return false;

          var stats = athlete.stats || [];

          return stats.some(function (value) {
            var text = String(value == null ? "" : value).trim();

            if (!text || /^(--|-|—|dnp|n\/a)$/i.test(text)) {
              return false;
            }

            var numbers = text.match(/-?\d+(?:\.\d+)?/g);

            if (!numbers) return true;

            return numbers.some(function (number) {
              return Number(number) !== 0;
            });
          });
        });

        if (!activeAthletes.length) return;

        html += `
          <div class="sh-cc-player-group">
            <div class="sh-cc-subtitle">${esc(team)}</div>
            <div class="sh-cc-table-wrap">
              <table class="sh-cc-table">
                <thead>
                  <tr>
                    <th>PLAYER</th>
                    <th>MIN</th>
                    <th>PTS</th>
                    <th>FG</th>
                    <th>FG%</th>
                    <th>3PT</th>
                    <th>3P%</th>
                    <th>FT</th>
                    <th>FT%</th>
                    <th>OREB</th>
                    <th>DREB</th>
                    <th>REB</th>
                    <th>PF</th>
                    <th>AST</th>
                    <th>TO</th>
                    <th>STL</th>
                    <th>BLK</th>
                    <th>+/-</th>
                  </tr>
                </thead>
                <tbody>
                  ${activeAthletes.map(function (athlete) {
                    var stats = athlete.stats || [];
                    var player = athlete.athlete || {};

                    var name = player.displayName ||
                      player.fullName || "Player";
                    var playerId = String(player.id || "");
                    var plusMinusValue = playerPlusMinus[playerId];

                    var plusMinusText = typeof plusMinusValue === "number"
                      ? (plusMinusValue > 0 ? "+" : "") + plusMinusValue
                      : "—";

                    var jersey = player.jersey
                      ? "#" + player.jersey + " "
                      : "";

                    var position = player.position &&
                      (player.position.abbreviation ||
                       player.position.displayName) || "";

                    return `
                      <tr>
                        <td>${esc(jersey + name)}
                          ${position ? " (" + esc(position) + ")" : ""}
                        </td>
                        <td>${esc(stats[0] || "—")}</td>
                        <td>${esc(stats[1] || "—")}</td>
                        <td>${esc(stats[2] || "—")}</td>
                        <td>${esc(shootingPercentage(stats[2]))}</td>
                        <td>${esc(stats[3] || "—")}</td>
                        <td>${esc(shootingPercentage(stats[3]))}</td>
                        <td>${esc(stats[4] || "—")}</td>
                        <td>${esc(shootingPercentage(stats[4]))}</td>
                        <td>${esc(stats[10] || "—")}</td>
                        <td>${esc(stats[11] || "—")}</td>
                        <td>${esc(stats[5] || "—")}</td>
                        <td>${esc(stats[12] || "—")}</td>
                        <td>${esc(stats[6] || "—")}</td>
                        <td>${esc(stats[7] || "—")}</td>
                        <td>${esc(stats[8] || "—")}</td>
                        <td>${esc(stats[9] || "—")}</td>
                        <td class="sh-cc-plus-minus">${esc(plusMinusText)}</td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </div>
        `;
      });
    });

    panel("sh-command-player-stats",
      html || emptyMessage("Player statistics are not available yet."));
  }

  async function loadGameSummary(game) {
    var id = game && game.id;
    if (!id) return;

    try {
      var response = await fetch(ROOT + "summary?event=" + encodeURIComponent(id));
      if (!response.ok) throw new Error("Summary HTTP " + response.status);

      var summary = await response.json();

      game.gameInfo = summary.gameInfo || {};
      renderScoreboard(game);
      renderTeamStats(summary);
      renderScoringShootingByPeriod(summary);
      renderGameFlow(summary);
      renderGameLeaders(summary);
      renderPlayerStats(summary);
    } catch (error) {
      console.error("Siena summary request failed:", error);
      panel("sh-command-team-stats", emptyMessage("Unable to load team statistics."));
      panel("sh-command-player-stats", emptyMessage("Unable to load player statistics."));
    }
  }

  async function loadSeasonResults() {
    var today = new Date();
    var start = new Date(today.getFullYear(), 10, 1);
    var dates = [];

    for (var d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      dates.push(dateKey(new Date(d)));
    }

    var responses = await Promise.all(dates.map(async function (date) {
      try {
        return await getScoreboard(date);
      } catch (error) {
        return null;
      }
    }));

    var completed = [];

    responses.forEach(function (data) {
      (data && data.events || []).forEach(function (event) {
        if (!event.competitions || !event.competitions[0]) return;
        if (!event.status || !event.status.type || event.status.type.state !== "post") return;

        var teams = event.competitions[0].competitors || [];
        var siena = teams.find(isSiena);
        var opponent = teams.find(function (t) { return !isSiena(t); });

        if (!siena || !opponent) return;

        var s = Number(siena.score);
        var o = Number(opponent.score);

        if (!Number.isFinite(s) || !Number.isFinite(o)) return;

        completed.push({
          date: event.date,
          opponent: teamName(opponent),
          sienaScore: s,
          opponentScore: o,
          homeAway: siena.homeAway,
          won: s > o,
          margin: s - o
        });
      });
    });

    completed.sort(function (a, b) {
      return new Date(a.date) - new Date(b.date);
    });

    window.sienaSeasonResults = completed;
    lastResultsUpdate = Date.now();

    renderSeasonResults(completed);
  }

  function renderSeasonResults(games) {
    if (!games.length) {
      panel("sh-command-season-results", emptyMessage("No completed Siena games found yet."));
      panel("sh-home-away", emptyMessage("Home and away statistics will appear after completed games."));
      return;
    }

    var wins = games.filter(function (g) { return g.won; }).length;
    var losses = games.length - wins;
    var last = games.slice(-10);
    var streak = "";

    for (var i = games.length - 1; i >= 0; i--) {
      if (!streak) streak = games[i].won ? "W" : "L";
      else if (games[i].won === (streak[0] === "W")) streak += streak[0];
      else break;
    }

    var sienaPoints = games.reduce(function (sum, g) { return sum + g.sienaScore; }, 0);
    var opponentPoints = games.reduce(function (sum, g) { return sum + g.opponentScore; }, 0);
    var ppg = (sienaPoints / games.length).toFixed(1);
    var oppPpg = (opponentPoints / games.length).toFixed(1);
    var margin = ((sienaPoints - opponentPoints) / games.length).toFixed(1);

    var maxScore = Math.max.apply(null, last.map(function (g) {
      return Math.max(g.sienaScore, g.opponentScore);
    }));

    var home = games.filter(function (g) { return g.homeAway === "home"; });
    var away = games.filter(function (g) { return g.homeAway === "away"; });

    function splitStats(list) {
      if (!list.length) return emptyMessage("No completed games.");
      var w = list.filter(function (g) { return g.won; }).length;
      var s = list.reduce(function (a, g) { return a + g.sienaScore; }, 0);
      var o = list.reduce(function (a, g) { return a + g.opponentScore; }, 0);
      return `
        <div class="sh-cc-record">${w}-${list.length - w}</div>
        <div class="sh-cc-stat-row"><span>Games</span><strong>${list.length}</strong></div>
        <div class="sh-cc-stat-row"><span>Siena PPG</span><strong>${(s / list.length).toFixed(1)}</strong></div>
        <div class="sh-cc-stat-row"><span>Opponent PPG</span><strong>${(o / list.length).toFixed(1)}</strong></div>
      `;
    }

    panel("sh-home-away", `
      <div class="sh-cc-split-grid">
        <div><div class="sh-cc-subtitle">HOME</div>${splitStats(home)}</div>
        <div><div class="sh-cc-subtitle">AWAY</div>${splitStats(away)}</div>
      </div>
    `);

    panel("sh-command-season-results", `
      <div class="sh-cc-record-grid">
        <div><strong>${wins}-${losses}</strong><span>OVERALL RECORD</span></div>
        <div><strong>${streak.length}${streak[0]}</strong><span>CURRENT STREAK</span></div>
        <div><strong>${ppg}</strong><span>SIENA PPG</span></div>
        <div><strong>${oppPpg}</strong><span>OPPONENT PPG</span></div>
        <div><strong>${margin > 0 ? "+" : ""}${margin}</strong><span>AVG. MARGIN</span></div>
      </div>

      <div class="sh-cc-subtitle">RECENT GAME RESULTS</div>

      <div class="sh-cc-trend-legend">
        <span><i class="sh-cc-gold-dot"></i> Siena points</span>
        <span><i class="sh-cc-gray-dot"></i> Opponent points</span>
      </div>

      ${last.slice().reverse().map(function (g) {
        return `
          <div class="sh-cc-trend-row" style="display:block; padding:10px 0;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:7px;">
              <div class="sh-cc-trend-label">${esc(g.opponent)}</div>
              <strong class="${g.won ? "sh-cc-win" : "sh-cc-loss"}" style="white-space:nowrap;">
                ${g.won ? "W" : "L"} ${g.sienaScore}-${g.opponentScore}
              </strong>
            </div>
            <div class="sh-cc-bars" style="max-width:85%;">
              <div class="sh-cc-bar sh-cc-bar-siena"
                style="width:${g.sienaScore / maxScore * 100}%">${g.sienaScore}</div>
              <div class="sh-cc-bar sh-cc-bar-opponent"
                style="width:${g.opponentScore / maxScore * 100}%">${g.opponentScore}</div>
            </div>
          </div>
        `;
      }).join("")}
    `);
  }

  async function loadSharedPostgameState() {
    try {
      const response = await fetch(STATE_URL, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Game Center state request failed: " + response.status);
      }

      const data = await response.json();

      if (data && data.success) {
        sharedPostgameState = data;
        return data;
      }

      throw new Error("Invalid Game Center state response.");

    } catch (error) {
      console.error("SienaHoop shared postgame state:", error);
      return sharedPostgameState;
    }
  }

  async function refresh() {
    if (!$("sh-command-center")) return;

    try {
      await loadSharedPostgameState();
      var game = await findCurrentGame();
/*new code added 12/2/26*/
        var game = await findCurrentGame();
if (window.__shApplyDevOverride) game = await window.__shApplyDevOverride(game);
/*end of new code*/
        
      if (!game) {
        panel("sh-command-scoreboard", emptyMessage(
          "No Siena game found in the search window."
        ));
        return;
      }

      currentGame = game;
      renderScoreboard(game);
        applyGameCenterMode(game);
      await loadGameSummary(game);

      // Refresh the generalized Pregame Matchup for the selected game.
      if (window.SienaHoopPregameMatchup?.refresh) {
        window.SienaHoopPregameMatchup.refresh();
      }

      // Refresh the separate Live Game Situation panel
      // after the selected game's summary has loaded.
      if (window.SienaHoopLiveSituation?.refresh) {
        window.SienaHoopLiveSituation.refresh();
      }

          if (Date.now() - lastResultsUpdate > 300000) {
        await loadSeasonResults();
      }

      if (game.status && game.status.type && game.status.type.state === "post") {
        refreshDelay = 300000;
      }

    } catch (error) {
      console.error("Siena Command Center update failed:", error);
    }

    scheduleRefresh();
  }

  function scheduleRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);

    refreshTimer = setTimeout(function () {
      refresh();
    }, refreshDelay);
  }

  function initialize() {
    if ($("sh-command-center")) return;

    // Only run the Command Center on its dedicated page.
    if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

    var content = $("content");
    var target = content && content.querySelector(".pbcpe-widgets.content");
    if (!target) return;

    var root = document.createElement("div");
    root.id = "sh-command-center";

    root.innerHTML = `
      <div class="sh-command-header">
        <div class="sh-command-brand">SIENAHOOP</div>
        <div class="sh-command-title">COMMAND CENTER</div>
        <div class="sh-command-subtitle">SIENA SAINTS MEN'S BASKETBALL</div>
      </div>

      <div id="sh-command-scoreboard"></div>

      ${section("TEAM STATISTICS", "sh-command-team-stats",
        emptyMessage("Loading team statistics..."))}
      ${section("SCORING & SHOOTING BY PERIOD", "sh-command-period-stats",
        emptyMessage("Loading period statistics..."))}
      ${section("GAME FLOW", "sh-command-game-flow",
        emptyMessage("Game flow will appear when game data is available."))}
      ${section("GAME LEADERS", "sh-command-game-leaders",
        emptyMessage("Loading game leaders..."))}
      ${section("PLAYER BOX SCORE", "sh-command-player-stats",
        emptyMessage("Loading player statistics..."))}
      ${section("HOME & AWAY PERFORMANCE", "sh-home-away",
        emptyMessage("Loading home and away performance..."))}
      ${section("SEASON OVERVIEW & RECENT FORM", "sh-command-season-results",
        emptyMessage("Loading season overview and recent form..."))}
    `;
    target.appendChild(root);

    refresh();
  }

  window.SienaHoopCommandCenter = {
    refresh: refresh,
    getCurrentGame: function () { return currentGame; },
    getSeasonResults: function () { return window.sienaSeasonResults || []; }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
/*########################################*/
