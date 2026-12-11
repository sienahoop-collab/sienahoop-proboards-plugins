/* ============================================================
   SIENAHOOP COMMAND CENTER (UNIFIED CORE + PREGAME PANELS)
   Includes Staff Dev Override Toolbar, Core Scoreboard & Box Score,
   Stat Comparison, Players to Watch, and Pregame Intelligence.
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

  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;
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

function clearPostgameHolds() {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf("sh_cc_postgame_hold_") === 0) {
          localStorage.removeItem(k);
        }
      });
    } catch (_) {}
  }

  function navigateWithParams(updates) {
    var next = new URLSearchParams(window.location.search);
    Object.keys(updates).forEach(function (k) {
      if (updates[k] === "auto") {
        if (k === "sh_mode") localStorage.removeItem("sh_override_mode");
        if (k === "sh_event") {
          localStorage.removeItem("sh_override_event");
          clearPostgameHolds();
        }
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
      (gameId ? (forcedEventId ? ' · FORCED Event #' : ' · Event #') + gameId : '') +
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
          clearPostgameHolds();
          navigateWithParams({ sh_mode: "auto", sh_situation: "auto", sh_event: "auto" });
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

(function () {
  "use strict";

  if (window.SienaHoopCommandCenter) return;
  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

  var NOW_DATE = new Date();
  var SEASON_START_YEAR = NOW_DATE.getMonth() >= 9 ? NOW_DATE.getFullYear() : NOW_DATE.getFullYear() - 1;
  var CURRENT_SEASON = String(SEASON_START_YEAR + 1);
  var activeSummaryCache = { id: "", promise: null, timestamp: 0 };

  function fetchGameSummary(gameId) {
    var id = String(gameId || "");
    if (!id) return Promise.reject(new Error("Missing game ID"));
    var now = Date.now();
    if (
      activeSummaryCache.id === id &&
      activeSummaryCache.promise &&
      now - activeSummaryCache.timestamp < 10000
    ) {
      return activeSummaryCache.promise;
    }
var promise = fetch(ROOT + "summary?event=" + encodeURIComponent(id), { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("Summary HTTP " + response.status);
        return response.json();
      })
      .catch(function (error) {
        if (activeSummaryCache.promise === promise) {
          activeSummaryCache = { id: "", promise: null, timestamp: 0 };
        }
        throw error;
      });
    activeSummaryCache = { id: id, promise: promise, timestamp: now };
    return promise;
  }

  var ROOT = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";
  var refreshTimer = null;
  var STATE_URL = "https://script.google.com/macros/s/AKfycbz3c8ibVGr6-Y4xeQbdndWQ3ETGaClaTncHjk7X9ZakE4J5j35Ap5OP44Q6aFzUd2TqXQ/exec?action=state";
  var sharedPostgameState = null;
  var POSTGAME_HOLD_MS = 24 * 60 * 60 * 1000;
  var POSTGAME_TIPOFF_WINDOW_MS = POSTGAME_HOLD_MS + 3 * 60 * 60 * 1000;
  var NEXT_GAME_CUTOFF_MS = 2 * 60 * 60 * 1000;
  var PRE_TIP_FAST_POLL_MS = 15 * 60 * 1000;
  var refreshDelay = 300000;
  var lastResultsUpdate = 0;
  var lastAutoRefreshAt = 0;
  var refreshInFlight = null;
  var currentGame = null;
  var postgameHoldMap = Object.create(null);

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
    var logo =
      team.team &&
      (team.team.logo ||
        (Array.isArray(team.team.logos) && team.team.logos[0] && team.team.logos[0].href))
        ? (team.team.logo || team.team.logos[0].href)
        : "";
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
      "sh-command-season-results": mode !== "live",
      "sh-home-away": mode === "pregame",
      "sh-scoring-trend": false,
      "sh-command-pregame": false,
      "sh-command-stat-comparison": mode === "pregame",
      "sh-pregame-intelligence-suite": mode !== "live"
    };
     
Object.keys(visibleSections).forEach(function (id) {
      var element = document.getElementById(id);

      if (element) {
        element.style.display = visibleSections[id] ? "" : "none";
      }
    });

    var teamStatsEl = document.getElementById("sh-command-team-stats");
    var gameFlowEl = document.getElementById("sh-command-game-flow");
    var leadersEl = document.getElementById("sh-command-game-leaders");
    var playerStatsEl = document.getElementById("sh-command-player-stats");

if (mode === "live" || mode === "postgame") {
      if (teamStatsEl && teamStatsEl.parentNode) {
        if (playerStatsEl && playerStatsEl.nextElementSibling !== teamStatsEl) {
          teamStatsEl.parentNode.insertBefore(playerStatsEl, teamStatsEl);
        }
        var topLeaderTarget = playerStatsEl || teamStatsEl;
        if (leadersEl && leadersEl.nextElementSibling !== topLeaderTarget) {
          teamStatsEl.parentNode.insertBefore(leadersEl, topLeaderTarget);
        }
      }
    } else if (gameFlowEl && gameFlowEl.parentNode) {
   if (leadersEl && gameFlowEl.nextElementSibling !== leadersEl) {
        gameFlowEl.insertAdjacentElement("afterend", leadersEl);
      }
      var postBoxAnchor = leadersEl || gameFlowEl;
      if (playerStatsEl && postBoxAnchor.nextElementSibling !== playerStatsEl) {
        postBoxAnchor.insertAdjacentElement("afterend", playerStatsEl);
      }
    }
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

refreshDelay = computeRefreshDelay(game);
  }

  function hasModeOverride() {
    try {
      return Boolean(localStorage.getItem("sh_override_mode"));
    } catch (_) {
      return false;
    }
  }

function recordPostgameHold(gameId, tipDate) {
    var id = String(gameId || "");
    if (!id || hasModeOverride()) return;
    try {
      if (localStorage.getItem("sh_override_event")) return;
    } catch (_) {}
    var expiresAt = Date.now() + POSTGAME_HOLD_MS;
    var tipMs = tipDate ? new Date(tipDate).getTime() : NaN;
    if (isFinite(tipMs)) {
      var maxExpiry = tipMs + POSTGAME_TIPOFF_WINDOW_MS;
      if (maxExpiry <= Date.now()) return;
      expiresAt = Math.min(expiresAt, maxExpiry);
    }
    if (!postgameHoldMap[id]) {
      postgameHoldMap[id] = expiresAt;
    }
    try {
      var key = "sh_cc_postgame_hold_" + id;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, String(expiresAt));
      }
    } catch (_) {}
  }

  function getPostgameHoldExpiry(gameId) {
    var id = String(gameId || "");
    if (!id) return 0;
    if (postgameHoldMap[id]) return postgameHoldMap[id];
    try {
      var stored = Number(localStorage.getItem("sh_cc_postgame_hold_" + id) || 0);
      if (isFinite(stored) && stored > 0) {
        postgameHoldMap[id] = stored;
        return stored;
      }
    } catch (_) {}
    return 0;
  }

  function computeRefreshDelay(game) {
    var state = game && game.status && game.status.type && game.status.type.state || "pre";
    if (state === "in") return 30000;
    if (state === "pre" && game && game.date) {
      var msUntilTip = new Date(game.date).getTime() - Date.now();
      if (isFinite(msUntilTip)) {
        if (msUntilTip <= PRE_TIP_FAST_POLL_MS) return 30000;
        if (msUntilTip < 20 * 60 * 1000) {
          return Math.max(30000, msUntilTip - PRE_TIP_FAST_POLL_MS);
        }
      }
    }
    return 300000;
  }

  async function getScoreboard(date) {
    var url = ROOT + "scoreboard?dates=" + date + "&groups=50&limit=500";
    var response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("ESPN scoreboard HTTP " + response.status);
    return response.json();
  }

  async function findCurrentGame() {
    var today = new Date();
    var dates = [];

    for (var i = -2; i <= 14; i++) {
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

    var now = Date.now();
    var postgame = null;

    if (
      sharedPostgameState &&
      sharedPostgameState.success &&
      sharedPostgameState.mode === "postgame" &&
      new Date(sharedPostgameState.expiresAt).getTime() > now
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

    var nextUpcoming = upcoming[0] || null;
    var nextGameImminent = Boolean(
      nextUpcoming &&
      nextUpcoming.date &&
      (new Date(nextUpcoming.date).getTime() - now) <= NEXT_GAME_CUTOFF_MS
    );
    var adminForcedPregame = Boolean(
      sharedPostgameState &&
      sharedPostgameState.success &&
      sharedPostgameState.mode === "pregame"
    );

    if (!nextGameImminent && !adminForcedPregame) {
      var completed = games.filter(function(game) {
        return game.status && game.status.type &&
          game.status.type.state === "post";
      }).sort(function(a, b) {
        return new Date(b.date) - new Date(a.date);
      });

      var latestPost = completed[0];
      if (latestPost) {
        if (
          currentGame &&
          String(currentGame.id) === String(latestPost.id) &&
          currentGame.status &&
          currentGame.status.type &&
          currentGame.status.type.state === "in"
        ) {
         recordPostgameHold(latestPost.id, latestPost.date);
        }

        var holdExpiry = getPostgameHoldExpiry(latestPost.id);
        var tipMs = latestPost.date ? new Date(latestPost.date).getTime() : NaN;
        var withinTipWindow = isFinite(tipMs) && (now - tipMs) <= POSTGAME_TIPOFF_WINDOW_MS;
        var holdValid = Boolean(holdExpiry && holdExpiry > now && (!isFinite(tipMs) || (now - tipMs) <= POSTGAME_TIPOFF_WINDOW_MS));

        if (holdValid || withinTipWindow) {
          return latestPost;
        }      }
    }

    if (nextUpcoming) return nextUpcoming;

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

  /*
        DEAN OLIVER FOUR FACTORS + TEAM COMPARISON TABLE */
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
    var groups = (summary.boxscore &&
      summary.boxscore.players || []).slice().sort(function(a, b) {
        return Number(isSiena(b)) - Number(isSiena(a));
      });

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
    var groups = (box.players || []).slice().sort(function(a, b) {
      return Number(isSiena(b)) - Number(isSiena(a));
    });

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

  function syncGameFromSummary(game, summary) {
    if (!game || !summary || hasModeOverride()) return false;
    var headerComp = summary.header &&
      summary.header.competitions &&
      summary.header.competitions[0];
    if (!headerComp || !headerComp.status || !headerComp.status.type) return false;

    var prevState = game.status && game.status.type && game.status.type.state || "";
    var nextState = headerComp.status.type.state || prevState;
    var rank = { pre: 0, "in": 1, post: 2 };

    if ((rank[nextState] || 0) >= (rank[prevState] || 0)) {
      game.status = headerComp.status;
if (game.competitions && game.competitions[0]) {
        game.competitions[0].status = headerComp.status;
        if (Array.isArray(headerComp.competitors) && headerComp.competitors.length) {
          var existingComps = Array.isArray(game.competitions[0].competitors)
            ? game.competitions[0].competitors
            : [];
          if (existingComps.length) {
            game.competitions[0].competitors = existingComps.map(function (existing) {
              var eid = String(existing.id || (existing.team && existing.team.id) || "");
              var hc = headerComp.competitors.find(function (c) {
                return String(c.id || (c.team && c.team.id) || "") === eid;
              });
              if (!hc) return existing;
              var mergedTeam = Object.assign({}, hc.team || {}, existing.team || {});
              if (!mergedTeam.logo && hc.team && Array.isArray(hc.team.logos) && hc.team.logos[0] && hc.team.logos[0].href) {
                mergedTeam.logo = hc.team.logos[0].href;
              }
              return Object.assign({}, existing, {
                score: hc.score != null ? hc.score : existing.score,
                winner: hc.winner != null ? hc.winner : existing.winner,
                record: hc.record || existing.record,
                records: existing.records || hc.record,
                team: mergedTeam
              });
            });
          } else {
            game.competitions[0].competitors = headerComp.competitors;
          }
        }
      }
if (prevState === "in" && nextState === "post") {
        recordPostgameHold(game.id, game.date);
        lastResultsUpdate = 0;
      }
    }

    return prevState !== (game.status && game.status.type && game.status.type.state || "");
  }

  async function loadGameSummary(game) {
    var id = game && game.id;
    if (!id) return;

    try {
      var summary = await fetchGameSummary(id);

      game.gameInfo = summary.gameInfo || {};
      if (syncGameFromSummary(game, summary)) {
        applyGameCenterMode(game);
      }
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
    var start = new Date(SEASON_START_YEAR, 10, 1);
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
      if (window.__shApplyDevOverride) game = await window.__shApplyDevOverride(game);

      if (!game) {
        panel("sh-command-scoreboard", emptyMessage(
          "No Siena game found in the search window."
        ));
        return;
      }

      currentGame = game;
      activeSummaryCache = { id: "", promise: null, timestamp: 0 };
      renderScoreboard(game);
      applyGameCenterMode(game);
      await loadGameSummary(game);

      // Refresh unified pregame & companion panels directly with the loaded game.
      if (window.SienaHoopStatComparison?.refresh) {
        window.SienaHoopStatComparison.refresh();
      }
      if (window.SienaHoopPlayersToWatch?.refresh) {
        window.SienaHoopPlayersToWatch.refresh();
      }
      if (window.SienaHoopPregameIntelligence?.refresh) {
        window.SienaHoopPregameIntelligence.refresh();
      }
      if (window.SienaHoopPregameSuite?.refresh) {
        window.SienaHoopPregameSuite.refresh();
      }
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
      <section id="sh-command-pregame" style="display:none" aria-hidden="true"></section>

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

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && Date.now() - lastAutoRefreshAt > 15000) {
        refresh();
      }
    });

    refresh();
  }
  /* =========================================================
     UNIFIED PANEL MODULES (PREGAME ANCHOR, STATS, PLAYERS, INTEL)
     ========================================================= */
  window.SienaHoopPregameMatchup = { refresh: function () {} };

(function () {
  "use strict";

  const SECTION_ID = "sh-command-stat-comparison";

  const ADVANCED_STATS_URL =
    "https://script.google.com/macros/s/AKfycbwX2rdZOgfxZUNQ6hPYp2rvAnPxPhd20z9-CiU3w3IezaNYrWLkl1HEOlj1WFJxJuq8/exec";

  const STAT_ROWS = [
    { name: "avgPoints", label: "POINTS PER GAME", numeric: true },
    { name: "avgPointsAgainst", label: "POINTS ALLOWED", numeric: true },
    { name: "fieldGoalPct", label: "FIELD GOAL %", numeric: true },
    { name: "threePointFieldGoalPct", label: "THREE-POINT %", numeric: true },
    { name: "avgRebounds", label: "REBOUNDS PER GAME", numeric: true },
    { name: "avgAssists", label: "ASSISTS PER GAME", numeric: true },
    { name: "avgBlocks", label: "BLOCKS PER GAME", numeric: true },
    { name: "avgSteals", label: "STEALS PER GAME", numeric: true },
    { name: "avgTotalTurnovers", label: "TURNOVERS PER GAME", numeric: true }
  ];

  const LOWER_IS_BETTER = [
    "avgPointsAgainst",
    "avgTotalTurnovers",
    "DefensiveRating"
  ];

  let advancedCache = null;
  let advancedCacheTime = 0;
  let advancedRequest = null;
const ESPN_TEAM_API =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/";
  const ESPN_SUMMARY_API =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=";
  const espnFallbackCache = {};

  async function loadEspnFallbackAdvanced(teamId, boxTeam) {
    const id = String(teamId || "");
    if (!id) return null;

    const cached = espnFallbackCache[id];
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      return cached.promise;
    }

    const promise = (async function () {
      const [teamStatsJson, scheduleJson] = await Promise.all([
        fetch(ESPN_TEAM_API + encodeURIComponent(id) + "/statistics")
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(ESPN_TEAM_API + encodeURIComponent(id) + "/schedule")
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null)
      ]);

      const statsMap = {};
      const cats = teamStatsJson?.results?.stats?.categories || [];
      cats.forEach(cat => {
        (cat.stats || []).forEach(stat => {
          if (stat?.name && stat.value != null) {
            statsMap[stat.name] = Number(stat.value);
          }
        });
      });

      const gp = Number(statsMap.gamesPlayed || 0);
      const fga = Number(statsMap.fieldGoalsAttempted);
      const oreb = Number(statsMap.offensiveRebounds);
      const tov = Number(statsMap.turnovers);
      const fta = Number(statsMap.freeThrowsAttempted);
      const pts = Number(statsMap.points);
      const ftPct = Number(statsMap.freeThrowPct);

      const poss =
        Number.isFinite(fga) &&
        Number.isFinite(oreb) &&
        Number.isFinite(tov) &&
        Number.isFinite(fta)
          ? fga - oreb + tov + 0.44 * fta
          : NaN;

      const ortg =
        Number.isFinite(poss) && poss > 0 && Number.isFinite(pts)
          ? (pts / poss) * 100
          : NaN;

      const tempo =
        Number.isFinite(poss) && gp > 0
          ? poss / gp
          : NaN;

      let drtg = NaN;
      const completed = (scheduleJson?.events || []).filter(
        ev => ev?.competitions?.[0]?.status?.type?.completed
      );

      if (completed.length) {
        const summaries = await Promise.all(
          completed.map(ev =>
            fetch(ESPN_SUMMARY_API + encodeURIComponent(ev.id))
              .then(r => (r.ok ? r.json() : null))
              .catch(() => null)
          )
        );

        let oppPts = 0;
        let oppFga = 0;
        let oppOreb = 0;
        let oppTov = 0;
        let oppFta = 0;
        let boxCount = 0;
        let scoreCount = 0;

        summaries.forEach(sum => {
          if (!sum) return;
          const oppComp = (sum.header?.competitions?.[0]?.competitors || []).find(
            c => String(c.id) !== id
          );
          const oppScore = Number(oppComp?.score);
          if (Number.isFinite(oppScore)) {
            oppPts += oppScore;
            scoreCount++;
          }

          const boxOpp = (sum.boxscore?.teams || []).find(
            t => String(t.team?.id) !== id
          );
          if (boxOpp?.statistics) {
            const bm = {};
            boxOpp.statistics.forEach(s => {
              bm[s.name] = s.displayValue;
            });
            const bFga = Number(String(bm["fieldGoalsMade-fieldGoalsAttempted"] || "").split("-")[1]);
            const bFta = Number(String(bm["freeThrowsMade-freeThrowsAttempted"] || "").split("-")[1]);
            const bOreb = Number(bm.offensiveRebounds);
            const bTov = Number(bm.turnovers ?? bm.totalTurnovers);

            if (
              Number.isFinite(bFga) &&
              Number.isFinite(bFta) &&
              Number.isFinite(bOreb) &&
              Number.isFinite(bTov)
            ) {
              oppFga += bFga;
              oppFta += bFta;
              oppOreb += bOreb;
              oppTov += bTov;
              boxCount++;
            }
          }
        });

        const oppPoss = oppFga - oppOreb + oppTov + 0.44 * oppFta;
        if (scoreCount > 0 && boxCount === scoreCount && oppPoss > 0) {
          drtg = (oppPts / oppPoss) * 100;
        } else if (scoreCount > 0 && Number.isFinite(poss) && poss > 0) {
          drtg = (oppPts / poss) * 100;
        }
      }

      if (!Number.isFinite(drtg) && boxTeam && Number.isFinite(poss) && poss > 0 && gp > 0) {
        const avgAgainst = numberValue(getValue(boxTeam, "avgPointsAgainst"));
        if (Number.isFinite(avgAgainst)) {
          drtg = ((avgAgainst * gp) / poss) * 100;
        }
      }

      return {
        TeamID: id,
        FreeThrowPct: Number.isFinite(ftPct) ? ftPct : NaN,
        OffensiveRating: ortg,
        DefensiveRating: drtg,
        Tempo: tempo
      };
    })().catch(err => {
      delete espnFallbackCache[id];
      throw err;
    });

    espnFallbackCache[id] = { time: Date.now(), promise };
    return promise;
  }

  async function resolveAdvancedTeams(summary, advancedData) {
    const teams = summary?.boxscore?.teams || [];
    const siena = teams.find(t =>
      String(t.team?.id) === "2561" ||
      /siena/i.test(t.team?.displayName || "")
    );
    const opponent = teams.find(t => t !== siena);
    if (!siena || !opponent) return advancedData;

    const sienaId = String(siena.team?.id || "2561");
    const opponentId = String(opponent.team?.id || "");
    const resolvedTeams = Array.isArray(advancedData?.teams)
      ? advancedData.teams.slice()
      : [];

    const tasks = [];
    if (!findAdvancedTeam({ teams: resolvedTeams }, sienaId)) {
      tasks.push(
        loadEspnFallbackAdvanced(sienaId, siena)
          .then(t => { if (t) resolvedTeams.push(t); })
          .catch(() => {})
      );
    }
    if (opponentId && !findAdvancedTeam({ teams: resolvedTeams }, opponentId)) {
      tasks.push(
        loadEspnFallbackAdvanced(opponentId, opponent)
          .then(t => { if (t) resolvedTeams.push(t); })
          .catch(() => {})
      );
    }

    if (tasks.length) {
      await Promise.all(tasks);
    }

    return Object.assign({}, advancedData || {}, {
      teams: resolvedTeams
    });
  }
   
  function safe(value) {
    return String(value ?? "—").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  function getValue(team, name) {
    const stat = (team.statistics || []).find(s => s.name === name);
    return stat ? stat.displayValue : "—";
  }

  function numberValue(value) {
    const parsed = parseFloat(
      String(value ?? "").replace(/[^0-9.-]/g, "")
    );
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  function formatAdvanced(team, field) {
    const value = numberValue(team?.[field]);
    return Number.isFinite(value) ? value.toFixed(1) : "—";
  }

  function compareValues(a, b, statName) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return "unknown";
    }

    if (Math.abs(a - b) < 0.0001) return "even";

    const lowerWins = LOWER_IS_BETTER.includes(statName);

    return (lowerWins ? a < b : a > b)
      ? "siena"
      : "opponent";
  }

  function compare(team1, team2, statName) {
    return compareValues(
      numberValue(getValue(team1, statName)),
      numberValue(getValue(team2, statName)),
      statName
    );
  }

  async function loadAdvancedStats() {
    const now = Date.now();

    if (
      advancedCache &&
      now - advancedCacheTime < 5 * 60 * 1000
    ) {
      return advancedCache;
    }

    if (advancedRequest) return advancedRequest;

    advancedRequest = fetch(ADVANCED_STATS_URL)
      .then(response => {
        if (!response.ok) {
          throw new Error("Advanced Stats request failed");
        }
        return response.json();
      })
      .then(data => {
        if (
          !data?.success ||
          !Array.isArray(data.teams)
        ) {
          throw new Error(
            data?.error || "Advanced Stats data is unavailable"
          );
        }

        advancedCache = data;
        advancedCacheTime = Date.now();

        return data;
      })
      .finally(() => {
        advancedRequest = null;
      });

    return advancedRequest;
  }

  function findAdvancedTeam(data, teamId) {
    if (!Array.isArray(data?.teams)) return null;

    return data.teams.find(team =>
      String(team.TeamID) === String(teamId)
    ) || null;
  }

  function render(data, advancedData) {
    const teams = data.boxscore?.teams || [];

    const siena = teams.find(t =>
      String(t.team?.id) === "2561" ||
      /siena/i.test(t.team?.displayName || "")
    );

    const opponent = teams.find(t => t !== siena);


    if (!siena || !opponent) return;

    const panel = document.getElementById(SECTION_ID);
    if (!panel) return;

    const sienaName =
      siena.team?.shortDisplayName || "Siena";

    const opponentName =
      opponent.team?.shortDisplayName ||
      opponent.team?.displayName ||
      "Opponent";

    const sienaId = siena.team?.id || "2561";
    const opponentId = opponent.team?.id;

    const sienaAdvanced =
      findAdvancedTeam(advancedData, sienaId);

    const opponentAdvanced =
      findAdvancedTeam(advancedData, opponentId);


    /* Existing ESPN statistical comparisons. */
    const tableRows = STAT_ROWS.map(stat => {
      const left = getValue(siena, stat.name);
      const right = getValue(opponent, stat.name);

      return {
        name: stat.name,
        label: stat.label,
        left,
        right,
        numeric: stat.numeric
      };
    });

      /* Free-throw percentage from Metro Advanced Stats. */
const sienaFT = Number(sienaAdvanced?.FreeThrowPct);
const opponentFT = Number(opponentAdvanced?.FreeThrowPct);

tableRows.push({
  name: "FreeThrowPct",
  label: "FREE-THROW %",
  left: Number.isFinite(sienaFT)
    ? sienaFT.toFixed(1) + "%"
    : "—",
  right: Number.isFinite(opponentFT)
    ? opponentFT.toFixed(1) + "%"
    : "—",
  numeric: true
});

    /* Advanced statistics from the Metro Advanced Stats feed. */
    const advancedRows = [
      {
        name: "OffensiveRating",
        label: "OFFENSIVE EFFICIENCY (ORtg)",
        left: formatAdvanced(sienaAdvanced, "OffensiveRating"),
        right: formatAdvanced(opponentAdvanced, "OffensiveRating"),
        numeric: true
      },
      {
        name: "DefensiveRating",
        label: "DEFENSIVE EFFICIENCY (DRtg)",
        left: formatAdvanced(sienaAdvanced, "DefensiveRating"),
        right: formatAdvanced(opponentAdvanced, "DefensiveRating"),
        numeric: true
      },
      {
        name: "Tempo",
        label: "PACE (POSSESSIONS / 40 MIN)",
        left: formatAdvanced(sienaAdvanced, "Tempo"),
        right: formatAdvanced(opponentAdvanced, "Tempo"),
        numeric: true
      }
    ]; /* Keep current winning streak at the very bottom. */
const streakRow = {
  name: "streak",
  label: "CURRENT WINNING STREAK",
  left: getValue(siena, "streak"),
  right: getValue(opponent, "streak"),
  numeric: false
};

const allTableRows = tableRows.concat(advancedRows, streakRow);


    const rows = allTableRows.map(stat => {
      const a = numberValue(stat.left);
      const b = numberValue(stat.right);
      const max = Math.max(
        Number.isFinite(a) ? a : 0,
        Number.isFinite(b) ? b : 0,
        1
      );

      const leftWidth =
        Number.isFinite(a) ? a / max * 100 : 0;

      const rightWidth =
        Number.isFinite(b) ? b / max * 100 : 0;

      return `
        <div class="sh-stat-row">
          <div>
            <div class="sh-stat-value">${safe(stat.left)}</div>
            ${stat.numeric ? `
              <meter class="sh-stat-meter"
                min="0" max="100" value="${leftWidth}"></meter>
            ` : ""}
          </div>

          <div class="sh-stat-label">${safe(stat.label)}</div>

          <div>
            <div class="sh-stat-value">${safe(stat.right)}</div>
            ${stat.numeric ? `
              <meter class="sh-stat-meter"
                min="0" max="100" value="${rightWidth}"></meter>
            ` : ""}
          </div>
        </div>`;
    }).join("");

    /*
     * Pace is displayed and discussed, but is not counted
     * as a statistical advantage. Faster is not automatically better.
     */
    const comparisonRows = allTableRows
      .filter(stat =>
        stat.numeric && stat.name !== "Tempo"
      )
      .map(stat => ({
        label: stat.label,
        left: stat.left,
        right: stat.right,
        result: compareValues(
          numberValue(stat.left),
          numberValue(stat.right),
          stat.name
        )
      }));

    const sienaEdges = [];
    const opponentEdges = [];
    const evenStats = [];

    comparisonRows.forEach(item => {
      if (item.result === "siena") sienaEdges.push(item);
      else if (item.result === "opponent") opponentEdges.push(item);
      else if (item.result === "even") evenStats.push(item);
    });

    function edgeList(items) {
      if (!items.length) {
        return `
          <div class="sh-edge-item">
            No statistical advantage in these categories.
          </div>`;
      }

      return items.map(item => `
        <div class="sh-edge-item">
          <strong>${safe(item.label)}</strong>
          <span class="sh-edge-values">
            ${safe(item.left)} – ${safe(item.right)}
          </span>
        </div>
      `).join("");
    }

    function advantageText(
      result,
      sienaText,
      opponentText,
      evenText
    ) {
      if (result === "siena") return sienaText;
      if (result === "opponent") return opponentText;
      if (result === "even") return evenText;
      return "Not available in the current statistics.";
    }

const sPpg = numberValue(getValue(siena, "avgPoints"));
    const oPpg = numberValue(getValue(opponent, "avgPoints"));
    const sPapg = numberValue(getValue(siena, "avgPointsAgainst"));
    const oPapg = numberValue(getValue(opponent, "avgPointsAgainst"));
    const sReb = numberValue(getValue(siena, "avgRebounds"));
    const oReb = numberValue(getValue(opponent, "avgRebounds"));
    const sFg = numberValue(getValue(siena, "fieldGoalPct"));
    const oFg = numberValue(getValue(opponent, "fieldGoalPct"));
    const s3 = numberValue(getValue(siena, "threePointFieldGoalPct"));
    const o3 = numberValue(getValue(opponent, "threePointFieldGoalPct"));
    const sTo = numberValue(getValue(siena, "avgTotalTurnovers"));
    const oTo = numberValue(getValue(opponent, "avgTotalTurnovers"));
    const sAst = numberValue(getValue(siena, "avgAssists"));
    const oAst = numberValue(getValue(opponent, "avgAssists"));
    const sStl = numberValue(getValue(siena, "avgSteals"));
    const oStl = numberValue(getValue(opponent, "avgSteals"));
    const sBlk = numberValue(getValue(siena, "avgBlocks"));
    const oBlk = numberValue(getValue(opponent, "avgBlocks"));

    const sNetScoring = Number.isFinite(sPpg) && Number.isFinite(sPapg) ? sPpg - sPapg : null;
    const oNetScoring = Number.isFinite(oPpg) && Number.isFinite(oPapg) ? oPpg - oPapg : null;
    const sMatchupDelta = Number.isFinite(sPpg) && Number.isFinite(oPapg) ? sPpg - oPapg : null;
    const oMatchupDelta = Number.isFinite(oPpg) && Number.isFinite(sPapg) ? oPpg - sPapg : null;

    let scoring = advantageText(
      compare(siena, opponent, "avgPoints"),
      `${sienaName} averages ${getValue(siena, "avgPoints")} PPG vs. ${opponentName}'s ${getValue(opponent, "avgPoints")} PPG (+${(sPpg - oPpg).toFixed(1)} scoring edge).`,
      `${opponentName} averages ${getValue(opponent, "avgPoints")} PPG vs. ${sienaName}'s ${getValue(siena, "avgPoints")} PPG (+${(oPpg - sPpg).toFixed(1)} scoring edge).`,
      `Both teams enter with identical scoring averages (${getValue(siena, "avgPoints")} PPG).`
    );
    if (sMatchupDelta != null && oMatchupDelta != null) {
      scoring += ` Matchup clash: ${sienaName} (${getValue(siena, "avgPoints")} PPG) faces an ${opponentName} defense allowing ${getValue(opponent, "avgPointsAgainst")} PPG (${sMatchupDelta >= 0 ? "+" : ""}${sMatchupDelta.toFixed(1)}), while ${opponentName} faces ${sienaName}'s ${getValue(siena, "avgPointsAgainst")} PAPG (${oMatchupDelta >= 0 ? "+" : ""}${oMatchupDelta.toFixed(1)}).`;
    }

    const rebGap = Number.isFinite(sReb) && Number.isFinite(oReb) ? Math.abs(sReb - oReb).toFixed(1) : null;
    const rebounding = advantageText(
      compare(siena, opponent, "avgRebounds"),
      `${sienaName} holds a +${rebGap} RPG edge on the glass (${getValue(siena, "avgRebounds")} vs. ${getValue(opponent, "avgRebounds")}), creating extra-possession upside.`,
      `${opponentName} holds a +${rebGap} RPG edge on the glass (${getValue(opponent, "avgRebounds")} vs. ${getValue(siena, "avgRebounds")}), putting a premium on ${sienaName} box-outs.`,
      `Both teams are even on the boards (${getValue(siena, "avgRebounds")} RPG).`
    );

    const shootingParts = [];
    if (Number.isFinite(sFg) && Number.isFinite(oFg)) {
      const fgLeader = sFg >= oFg ? sienaName : opponentName;
      shootingParts.push(`FG%: ${sienaName} ${getValue(siena, "fieldGoalPct")} vs. ${opponentName} ${getValue(opponent, "fieldGoalPct")} (${fgLeader} +${Math.abs(sFg - oFg).toFixed(1)}%).`);
    } else {
      shootingParts.push(`FG%: ${sienaName} ${getValue(siena, "fieldGoalPct")}, ${opponentName} ${getValue(opponent, "fieldGoalPct")}.`);
    }
    if (Number.isFinite(s3) && Number.isFinite(o3)) {
      const threeLeader = s3 >= o3 ? sienaName : opponentName;
      shootingParts.push(`3PT%: ${sienaName} ${getValue(siena, "threePointFieldGoalPct")} vs. ${opponentName} ${getValue(opponent, "threePointFieldGoalPct")} (${threeLeader} +${Math.abs(s3 - o3).toFixed(1)}%).`);
    }
    if (Number.isFinite(sienaFT) && Number.isFinite(opponentFT)) {
      shootingParts.push(`FT%: ${sienaName} ${sienaFT.toFixed(1)}% vs. ${opponentName} ${opponentFT.toFixed(1)}%.`);
    }
    const shooting = shootingParts.join(" ");

    const toGap = Number.isFinite(sTo) && Number.isFinite(oTo) ? Math.abs(sTo - oTo).toFixed(1) : null;
    const astContext = Number.isFinite(sAst) && Number.isFinite(oAst)
      ? ` Ball movement: ${sienaName} ${sAst.toFixed(1)} APG vs. ${opponentName} ${oAst.toFixed(1)} APG.`
      : "";
    const ballSecurity = advantageText(
      compare(siena, opponent, "avgTotalTurnovers"),
      `${sienaName} commits ${toGap} fewer turnovers per game (${getValue(siena, "avgTotalTurnovers")} vs. ${getValue(opponent, "avgTotalTurnovers")}).${astContext}`,
      `${opponentName} commits ${toGap} fewer turnovers per game (${getValue(opponent, "avgTotalTurnovers")} vs. ${getValue(siena, "avgTotalTurnovers")}).${astContext}`,
      `Turnovers are dead even at ${getValue(siena, "avgTotalTurnovers")} per game.${astContext}`
    );

    const defEdgeText = Number.isFinite(sPapg) && Number.isFinite(oPapg)
      ? (sPapg <= oPapg
        ? `${sienaName} allows ${(oPapg - sPapg).toFixed(1)} fewer PPG (${getValue(siena, "avgPointsAgainst")} vs. ${getValue(opponent, "avgPointsAgainst")}).`
        : `${opponentName} allows ${(sPapg - oPapg).toFixed(1)} fewer PPG (${getValue(opponent, "avgPointsAgainst")} vs. ${getValue(siena, "avgPointsAgainst")}).`)
      : `Points allowed: ${sienaName} ${getValue(siena, "avgPointsAgainst")}, ${opponentName} ${getValue(opponent, "avgPointsAgainst")}.`;
    const disruptionText = Number.isFinite(sStl) && Number.isFinite(oStl) && Number.isFinite(sBlk) && Number.isFinite(oBlk)
      ? ` Disruption: ${sienaName} ${sStl.toFixed(1)} STL / ${sBlk.toFixed(1)} BLK vs. ${opponentName} ${oStl.toFixed(1)} STL / ${oBlk.toFixed(1)} BLK.`
      : ` Blocks: ${sienaName} ${getValue(siena, "avgBlocks")}, ${opponentName} ${getValue(opponent, "avgBlocks")}. Steals: ${sienaName} ${getValue(siena, "avgSteals")}, ${opponentName} ${getValue(opponent, "avgSteals")}.`;
    const defense = defEdgeText + disruptionText;

    /* Offensive and defensive efficiency comparison. */
    const sienaORtg = numberValue(sienaAdvanced?.OffensiveRating);
    const opponentORtg = numberValue(opponentAdvanced?.OffensiveRating);
    const sienaDRtg = numberValue(sienaAdvanced?.DefensiveRating);
    const opponentDRtg = numberValue(opponentAdvanced?.DefensiveRating);

    const offenseResult = compareValues(sienaORtg, opponentORtg, "OffensiveRating");
    const defenseResult = compareValues(sienaDRtg, opponentDRtg, "DefensiveRating");

    const efficiencyParts = [];
    efficiencyParts.push(
      advantageText(
        offenseResult,
        `${sienaName} holds the offensive efficiency edge (ORtg ${formatAdvanced(sienaAdvanced, "OffensiveRating")} vs. ${formatAdvanced(opponentAdvanced, "OffensiveRating")}).`,
        `${opponentName} holds the offensive efficiency edge (ORtg ${formatAdvanced(opponentAdvanced, "OffensiveRating")} vs. ${formatAdvanced(sienaAdvanced, "OffensiveRating")}).`,
        "Matching offensive efficiency ratings."
      )
    );
    efficiencyParts.push(
      advantageText(
        defenseResult,
        `${sienaName} holds the defensive efficiency edge (DRtg ${formatAdvanced(sienaAdvanced, "DefensiveRating")} vs. ${formatAdvanced(opponentAdvanced, "DefensiveRating")}).`,
        `${opponentName} holds the defensive efficiency edge (DRtg ${formatAdvanced(opponentAdvanced, "DefensiveRating")} vs. ${formatAdvanced(sienaAdvanced, "DefensiveRating")}).`,
        "Matching defensive efficiency ratings."
      )
    );
    if (Number.isFinite(sienaORtg) && Number.isFinite(sienaDRtg) && Number.isFinite(opponentORtg) && Number.isFinite(opponentDRtg)) {
      const sNetEff = sienaORtg - sienaDRtg;
      const oNetEff = opponentORtg - opponentDRtg;
      efficiencyParts.push(`Net efficiency: ${sienaName} ${sNetEff >= 0 ? "+" : ""}${sNetEff.toFixed(1)} vs. ${opponentName} ${oNetEff >= 0 ? "+" : ""}${oNetEff.toFixed(1)}.`);
    }
    const efficiency = efficiencyParts.join(" ");

    /* Pace is contextual, not a win/loss category. */
    const sienaTempo = numberValue(sienaAdvanced?.Tempo);
    const opponentTempo = numberValue(opponentAdvanced?.Tempo);

    let pace = "Pace information is not available from the Advanced Stats feed.";
    if (Number.isFinite(sienaTempo) && Number.isFinite(opponentTempo)) {
      const difference = Math.abs(sienaTempo - opponentTempo);
      const avgTempo = ((sienaTempo + opponentTempo) / 2).toFixed(1);
      if (difference < 0.8) {
        pace = `Similar preferred tempo (${sienaName} ${formatAdvanced(sienaAdvanced, "Tempo")} vs. ${opponentName} ${formatAdvanced(opponentAdvanced, "Tempo")} poss/40), pointing toward ~${avgTempo} possessions.`;
      } else if (sienaTempo > opponentTempo) {
        pace = `${sienaName} plays faster (${formatAdvanced(sienaAdvanced, "Tempo")} vs. ${formatAdvanced(opponentAdvanced, "Tempo")} poss/40). Expect a ~${avgTempo}-possession clash depending on who dictates tempo.`;
      } else {
        pace = `${opponentName} prefers a faster tempo (${formatAdvanced(opponentAdvanced, "Tempo")} vs. ${formatAdvanced(sienaAdvanced, "Tempo")} poss/40). ${sienaName}'s half-court control will steer a ~${avgTempo}-possession game.`;
      }
    }

   const topSiena = sienaEdges.slice(0, 4).map(item => `${item.label.toLowerCase()} (${item.left} vs. ${item.right})`);
    const topOpponent = opponentEdges.slice(0, 4).map(item => `${item.label.toLowerCase()} (${item.right} vs. ${item.left})`);

    const styleNotes = [];
    if (Number.isFinite(s3) && Number.isFinite(o3) && Math.abs(s3 - o3) >= 2.5) {
      styleNotes.push(s3 > o3 ? `${sienaName} holds a +${(s3 - o3).toFixed(1)}% 3PT edge` : `${opponentName} carries a +${(o3 - s3).toFixed(1)}% 3PT perimeter edge`);
    }
    if (Number.isFinite(sReb) && Number.isFinite(oReb) && Math.abs(sReb - oReb) >= 2.5) {
      styleNotes.push(sReb > oReb ? `${sienaName} owns a +${(sReb - oReb).toFixed(1)} RPG glass advantage` : `${opponentName} owns a +${(oReb - sReb).toFixed(1)} RPG glass edge`);
    }
    if (Number.isFinite(sTo) && Number.isFinite(oTo) && Math.abs(sTo - oTo) >= 1.5) {
      styleNotes.push(sTo < oTo ? `${sienaName} protects the ball better (${sTo.toFixed(1)} vs. ${oTo.toFixed(1)} TO/G)` : `${opponentName} commits fewer turnovers (${oTo.toFixed(1)} vs. ${sTo.toFixed(1)} TO/G)`);
    }

    let verdict = `${sienaName} leads ${sienaEdges.length} compared categories to ${opponentName}'s ${opponentEdges.length}${sNetScoring != null && oNetScoring != null ? ` (net scoring margin: ${sienaName} ${sNetScoring >= 0 ? "+" : ""}${sNetScoring.toFixed(1)} vs. ${opponentName} ${oNetScoring >= 0 ? "+" : ""}${oNetScoring.toFixed(1)})` : ""}. `;
    if (styleNotes.length) {
      verdict += `Biggest stylistic gaps: ${styleNotes.join("; ")}. `;
    }
    if (topSiena.length) {
      verdict += `${sienaName}'s clearest edges: ${topSiena.join("; ")}. `;
    }
    if (topOpponent.length) {
      verdict += `Primary threats from ${opponentName}: ${topOpponent.join("; ")}. `;
    }
    verdict += pace;
    const breakdown = `
      <div class="sh-breakdown">
        <div class="sh-stat-title">MATCHUP BREAKDOWN</div>
        <div class="sh-stat-subtitle">WHAT THE SEASON NUMBERS TELL US</div>

        <div class="sh-breakdown-grid">
          <div class="sh-breakdown-card">
            <strong>SCORING</strong>
            <p>${safe(scoring)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>REBOUNDING</strong>
            <p>${safe(rebounding)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>SHOOTING</strong>
            <p>${safe(shooting)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>BALL SECURITY</strong>
            <p>${safe(ballSecurity)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>DEFENSIVE PRESSURE</strong>
            <p>${safe(defense)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>EFFICIENCY</strong>
            <p>${safe(efficiency)}</p>
          </div>

          <div class="sh-breakdown-card">
            <strong>PACE</strong>
            <p>${safe(pace)}</p>
          </div>
        </div>

        <div class="sh-verdict">
          <div class="sh-verdict-title">MATCHUP VERDICT</div>
          <p>${safe(verdict)}</p>
        </div>
      </div>`;

    const advantages = `
      <div class="sh-breakdown">
        <div class="sh-stat-title">MATCHUP ADVANTAGES</div>
        <div class="sh-stat-subtitle">
          WHERE EACH TEAM HOLDS A STATISTICAL EDGE
        </div>

        <div class="sh-edge-section">
          <div class="sh-edge-heading">
            ${safe(sienaName)} (${sienaEdges.length})
          </div>
          ${edgeList(sienaEdges)}
        </div>

        <div class="sh-edge-section">
          <div class="sh-edge-heading">
            ${safe(opponentName)} (${opponentEdges.length})
          </div>
          ${edgeList(opponentEdges)}
        </div>

        ${evenStats.length ? `
          <div class="sh-edge-section">
            <div class="sh-edge-heading">EVEN</div>
            ${edgeList(evenStats)}
          </div>` : ""}

        <div class="sh-stat-note">
          Higher values are better except points allowed, turnovers,
          and defensive efficiency, where lower values are better.
          Pace is contextual and is not counted as an advantage.
          Season statistics are comparisons, not game predictions.
        </div>
      </div>`;

    const advancedUpdated = advancedData?.lastUpdated
      ? new Date(advancedData.lastUpdated).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit"
        })
      : "";

    panel.innerHTML = `
      <div class="sh-stat-title">SIENA VS. OPPONENT</div>
      <div class="sh-stat-subtitle">SEASON STATISTICAL COMPARISON</div>

      <div class="sh-stat-team-head">
        <div>${safe(sienaName)}</div>
        <div>TEAM STATISTICS</div>
        <div>${safe(opponentName)}</div>
      </div>

      ${rows}

      <div class="sh-stat-note">
        Season averages supplied by ESPN.
        Advanced efficiency and pace supplied by Metro Advanced Stats.
        Bars compare displayed values.
        ${advancedUpdated
          ? ` Advanced Stats updated ${safe(advancedUpdated)}.`
          : ""}
      </div>

      ${breakdown}
      ${advantages}
    `;
  }

  function initialize() {
    if (!document.getElementById("sh-command-center")) return;

    let panel = document.getElementById(SECTION_ID);

    if (!panel) {
      panel = document.createElement("section");
      panel.id = SECTION_ID;
      panel.innerHTML = `
        <div class="sh-stat-title">SIENA VS. OPPONENT</div>
        <div class="sh-stat-note">Loading season comparison...</div>
      `;

      const pregame =
        document.getElementById("sh-command-pregame");

      if (pregame) {
        pregame.insertAdjacentElement("afterend", panel);
      } else {
        document
          .getElementById("sh-command-center")
          .appendChild(panel);
      }
    }

    const game =
      window.SienaHoopCommandCenter?.getCurrentGame?.();

    if (!game?.id) return;

    const state = game.status?.type?.state || "pre";
    if (state !== "pre") {
      panel.style.display = "none";
      return;
    }
    panel.style.display = "";

    Promise.all([
      fetchGameSummary(game.id),

      loadAdvancedStats().catch(error => {
        console.warn(
          "SienaHoop Advanced Stats:",
          error
        );
        return null;
      })
    ])
      .then(async ([summary, advancedData]) => {
        advancedData = await resolveAdvancedTeams(summary, advancedData);
         
         const currentGame =
          window.SienaHoopCommandCenter?.getCurrentGame?.();

        if (String(currentGame?.id || "") !== String(game.id)) {
          return;
        }

        render(summary, advancedData);
      })
      .catch(error => {
        console.warn(
          "SienaHoop statistical comparison:",
          error
        );

        const note = panel.querySelector(".sh-stat-note");

        if (note) {
          note.textContent =
            "Season comparison is temporarily unavailable.";
        }
      });
  }

  window.SienaHoopStatComparison = {
    refresh: initialize
  };
})();

(function () {
  "use strict";

  const ID = "sh-command-players-to-watch";
  const BASE_API = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byathlete?region=us&lang=en&season=" + CURRENT_SEASON + "&seasontype=2&isqualified=true&limit=50&sort=offensive.avgPoints%3Adesc";
  const TEAM_API = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/";

  let loadedGame = "";
  let loadingGame = "";
  const conferencePlayersCache = {};
  const teamConferenceCache = {};
  const teamStatsFallbackCache = {};

  function safe(v) {
    return String(v ?? "").replace(/[&<>\"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function getStat(player, categoryName, statName) {
    const directCategory = (player.categories || []).find(c =>
      c.name === categoryName && Array.isArray(c.stats)
    );
    if (directCategory) {
      const statObj = directCategory.stats.find(s => s.name === statName);
      const directVal = Number(statObj?.value);
      return Number.isFinite(directVal) ? directVal : null;
    }

    const category = (player.categories || []).find(c =>
      c.name === categoryName
    );
    const definition = (window.__shPlayerStatDefinitions || [])
      .find(c => c.name === categoryName);

    if (!category || !definition) return null;

    const index = (definition.names || []).indexOf(statName);
    if (index < 0) return null;

    const value = Number(category.values?.[index]);
    return Number.isFinite(value) ? value : null;
  }

  async function getConferenceId(teamId) {
    const id = String(teamId || "");
    if (!id) return "";
    if (id === "2561") return "13";
    if (teamConferenceCache[id]) return teamConferenceCache[id];

    teamConferenceCache[id] = fetch(TEAM_API + encodeURIComponent(id) + "/schedule")
      .then(r => (r.ok ? r.json() : null))
      .then(data => String(data?.team?.groups?.id || ""))
      .catch(() => "");

    return teamConferenceCache[id];
  }

  async function getConferencePlayers(conferenceId) {
    const conf = String(conferenceId || "");
    if (!conf) return [];
    if (conferencePlayersCache[conf]) return conferencePlayersCache[conf];

    const url = BASE_API + "&conference=" + encodeURIComponent(conf);
    conferencePlayersCache[conf] = (async function () {
      const first = await fetch(url).then(r => {
        if (!r.ok) throw new Error("ESPN leaderboard request failed");
        return r.json();
      });

      if (!window.__shPlayerStatDefinitions && first.categories) {
        window.__shPlayerStatDefinitions = first.categories;
      }

      const pages = Number(first.pagination?.pages || 1);
      const requests = [];

      for (let p = 2; p <= pages; p++) {
        requests.push(
          fetch(url + "&page=" + p).then(r => {
            if (!r.ok) throw new Error("ESPN leaderboard page failed");
            return r.json();
          })
        );
      }

      const rest = await Promise.all(requests);
      return (first.athletes || []).concat(
        ...rest.map(data => data.athletes || [])
      );
    })().catch(error => {
      delete conferencePlayersCache[conf];
      throw error;
    });

    return conferencePlayersCache[conf];
  }

  async function getTeamFallbackPlayers(teamId) {
    const id = String(teamId || "");
    if (!id) return [];
    if (teamStatsFallbackCache[id]) return teamStatsFallbackCache[id];

    teamStatsFallbackCache[id] = fetch(
      TEAM_API + encodeURIComponent(id) + "/athletes/statistics"
    )
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        const leaders = data?.results?.[0]?.leaders || [];
        return leaders.map(entry => ({
          athlete: Object.assign({}, entry.athlete || {}, { teamId: id }),
          categories: entry.statistics || []
        }));
      })
      .catch(() => []);

    return teamStatsFallbackCache[id];
  }

  function hasTeamPlayers(players, teamId) {
    const id = String(teamId || "");
    return players.some(p =>
      String(p.athlete?.teamId || p.athlete?.teams?.[0]?.id || "") === id
    );
  }

  async function getPlayers(opponentId) {
    const oppId = String(opponentId || "");
    const oppConf = oppId ? await getConferenceId(oppId) : "";
    const confIds = oppConf && oppConf !== "13" ? ["13", oppConf] : ["13"];

    const lists = await Promise.all(
      confIds.map(id =>
        getConferencePlayers(id).catch(err => {
          if (id === "13") throw err;
          return [];
        })
      )
    );

    let combined = [].concat(...lists);

    if (oppId && !hasTeamPlayers(combined, oppId)) {
      const fallback = await getTeamFallbackPlayers(oppId);
      if (fallback.length) {
        combined = combined.concat(fallback);
      }
    }

    return combined;
  }

  function createPanel() {
    let panel = document.getElementById(ID);
    if (panel) return panel;

    panel = document.createElement("section");
    panel.id = ID;
    panel.innerHTML =
      '<div class="sh-pw-title">PLAYERS TO WATCH</div>' +
      '<div class="sh-pw-note">Loading season player leaders...</div>';

    const comparison = document.getElementById("sh-command-stat-comparison");
    const root = document.getElementById("sh-command-center");

    if (comparison) {
      comparison.insertAdjacentElement("afterend", panel);
    } else if (root) {
      root.appendChild(panel);
    }

    return panel;
  }

  function message(text) {
    const panel = createPanel();
    if (panel) {
      panel.innerHTML =
        '<div class="sh-pw-title">PLAYERS TO WATCH</div>' +
        '<div class="sh-pw-note">' + safe(text) + '</div>';
    }
  }

  function renderTeam(name, id, players) {
    const teamPlayers = players.filter(p =>
      String(p.athlete?.teamId || p.athlete?.teams?.[0]?.id || "") === id
    ).map(p => ({
      athlete: p.athlete,
      ppg: getStat(p, "offensive", "avgPoints"),
      rpg: getStat(p, "general", "avgRebounds"),
      apg: getStat(p, "offensive", "avgAssists")
    })).filter(p => p.athlete?.id && p.ppg != null)
      .sort((a, b) => b.ppg - a.ppg)
      .slice(0, 3);

    const rows = teamPlayers.map(p => {
      const a = p.athlete;
      const photo = a.headshot?.href || "";

      return `
        <div class="sh-pw-player">
          ${photo ? `<img class="sh-pw-headshot" src="${safe(photo)}" alt="${safe(a.displayName || "Player")}">` : '<div class="sh-pw-headshot"></div>'}
          <div class="sh-pw-player-info">
            <div class="sh-pw-player-name">${safe(a.displayName || "Player")}</div>
            ${a.position?.abbreviation ? `<div class="sh-pw-position">${safe(a.position.abbreviation)}</div>` : ""}
            <div class="sh-pw-stats">
              <span class="sh-pw-stat">PPG: ${p.ppg.toFixed(1)}</span>
              <span class="sh-pw-stat">RPG: ${p.rpg == null ? "—" : p.rpg.toFixed(1)}</span>
              <span class="sh-pw-stat">APG: ${p.apg == null ? "—" : p.apg.toFixed(1)}</span>
            </div>
          </div>
        </div>`;
    }).join("");

    return `
      <div class="sh-pw-team">
        <div class="sh-pw-team-name">${safe(name)}</div>
        ${rows || '<div class="sh-pw-note">No qualified player leaders available.</div>'}
      </div>`;
  }

  async function loadPlayers(game) {
    const gameId = String(game.id);
    if (loadingGame === gameId || loadedGame === gameId) return;

    const competitors = game.competitions?.[0]?.competitors || [];
    const siena = competitors.find(c =>
      String(c.team?.id || c.id || "") === "2561" ||
      /siena/i.test(c.team?.displayName || "")
    );
    const opponent = competitors.find(c => c !== siena);

    if (!siena || !opponent) return;

    const opponentId = String(opponent.team?.id || opponent.id || "");
    loadingGame = gameId;

    try {
      const players = await getPlayers(opponentId);

      if (String(window.SienaHoopCommandCenter
        ?.getCurrentGame?.()?.id || "") !== gameId) return;

      const panel = createPanel();
      if (!panel) return;

      panel.innerHTML = `
        <div class="sh-pw-title">PLAYERS TO WATCH</div>
        <div class="sh-pw-subtitle">SEASON SCORING LEADERS · POINTS · REBOUNDS · ASSISTS</div>
        <div class="sh-pw-teams">
          ${renderTeam(siena.team?.shortDisplayName || siena.team?.displayName || "Siena", "2561", players)}
          ${renderTeam(opponent.team?.shortDisplayName || opponent.team?.displayName || "Opponent", opponentId, players)}
        </div>
        <div class="sh-pw-footer">Season player statistics supplied by ESPN.</div>`;

      loadedGame = gameId;
    } catch (error) {
      console.warn("SienaHoop Players to Watch:", error);
      message("Player season leaders could not be loaded. The rest of the Command Center is unaffected.");
    } finally {
      loadingGame = "";
    }
  }

  function refresh() {
    const root = document.getElementById("sh-command-center");
    if (!root) return;

    const game = window.SienaHoopCommandCenter
      ?.getCurrentGame?.();

    if (!game?.id) return;

    const state = game.status?.type?.state || "pre";
    const panel = document.getElementById(ID);

    if (state !== "in" && state !== "post") {
      const target = createPanel();
      if (target) target.style.display = "";
      loadPlayers(game);
    } else if (panel) {
      panel.style.display = "none";
    }
  }

  window.SienaHoopPlayersToWatch = { refresh: refresh };
})();
(function () {
  "use strict";

  if (window.SienaHoopPregameIntelligence) return;

  const ESPN =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";

  const SIENA_ID = "2561";
  const SEASON = CURRENT_SEASON;

  const IDS = {
    keys: "sh-pregame-keys",
    series: "sh-pregame-series",
    recent: "sh-pregame-last-five",
    opening: "sh-pregame-first-five"
  };

  let activeGameId = "";
  let loading = false;

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, function (c) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c];
  });
}

  function number(value) {
    const n = parseFloat(String(value ?? "").replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : null;
  }

  function display(value, suffix) {
    const n = number(value);
    return n == null ? "—" : n.toFixed(1) + (suffix || "");
  }

  function getTeamId(competitor) {
    return String(competitor?.team?.id || competitor?.id || "");
  }

  function getTeamName(competitor) {
    return competitor?.team?.shortDisplayName ||
      competitor?.team?.displayName ||
      competitor?.team?.name ||
      "Team";
  }

  function getStat(team, names) {
    const groups = team?.statistics || [];

    for (const group of groups) {
      const keys = group.keys || [];
      const labels = group.names || [];
      const totals = group.totals || [];

      for (const wanted of names) {
        let index = keys.indexOf(wanted);
        if (index < 0) index = labels.indexOf(wanted);

        if (index >= 0 && totals[index] != null) {
          return number(totals[index]);
        }
      }
    }

    return null;
  }

  function getSummaryStat(team, name) {
    const stat = (team?.statistics || []).find(function (item) {
      return item.name === name;
    });

    return stat?.displayValue ?? null;
  }

  function section(id, title, subtitle, content) {
    return `
      <section class="sh-pi-section" id="${id}">
        <div class="sh-pi-heading">${safe(title)}</div>
        ${subtitle ? `<div class="sh-pi-subtitle">${safe(subtitle)}</div>` : ""}
        <div class="sh-pi-content">${content}</div>
      </section>`;
  }

  function note(message) {
    return `<div class="sh-pi-note">${safe(message)}</div>`;
  }

  function createSections() {
    const root = document.getElementById("sh-command-center");
    if (!root) return;

const comparison = document.getElementById("sh-command-stat-comparison");
    const players = document.getElementById("sh-command-players-to-watch");
    const rotation = document.getElementById("sh-command-pregame-rotation");

    /* Keep the pregame reading order consistent. */
    if (comparison && players && players.previousElementSibling !== comparison) {
      comparison.insertAdjacentElement("afterend", players);
    }
    if (players && rotation && rotation.previousElementSibling !== players) {
      players.insertAdjacentElement("afterend", rotation);
    }

    let anchor = rotation || players || comparison ||
      document.getElementById("sh-command-pregame");
     
    if (!anchor) return;

/* Last Five Games & Recent Team Tendencies follow Last Game Rotation immediately. */
    const definitions = [
      [IDS.recent, "LAST FIVE GAMES", "RECENT TEAM FORM"],
      [IDS.keys, "THREE KEYS TO VICTORY", "THE MATCHUP PLAN"],
      [IDS.opening, "FIRST FIVE MINUTES", "THE OPENING-MINUTES GAME PLAN"],
      [IDS.series, "SERIES HISTORY", "THE TEAMS' HEAD-TO-HEAD RECORD"]
    ];

    definitions.forEach(function (item) {
      let panel = document.getElementById(item[0]);

      if (!panel) {
        panel = document.createElement("section");
        panel.id = item[0];
        panel.className = "sh-pi-section";
        panel.innerHTML =
          `<div class="sh-pi-heading">${item[1]}</div>` +
          `<div class="sh-pi-subtitle">${item[2]}</div>` +
          `<div class="sh-pi-content">${note("Loading matchup analysis...")}</div>`;
      }

      /* Move existing panels into the requested order as well. */
      if (panel.previousElementSibling !== anchor) {
        anchor.insertAdjacentElement("afterend", panel);
      }

      anchor = panel;
    });
  }

  function getScheduleEvents(data) {
    const candidates = [
      data?.events,
      data?.season?.events,
      data?.items,
      data?.schedule?.events,
      data?.team?.events
    ];

    for (const candidate of candidates) {
      if (Array.isArray(candidate)) return candidate;
      if (Array.isArray(candidate?.items)) return candidate.items;
    }

    return [];
  }

  function getEventInfo(event) {
    const competition =
      event?.competitions?.[0] ||
      event?.competitions?.items?.[0] ||
      event;

const competitors = Array.isArray(competition?.competitors)
  ? competition.competitors
  : competition?.competitors?.items ||
    (Array.isArray(event?.competitors)
      ? event.competitors
      : event?.competitors?.items || []);

    if (!Array.isArray(competitors) || competitors.length < 2) {
      return null;
    }

    const status =
      competition?.status?.type ||
      competition?.status ||
      event?.status?.type ||
      event?.status ||
      {};

    const state = String(status.state || "").toLowerCase();
    const statusName = String(status.name || "").toLowerCase();
    const statusDetail = String(status.detail || "").toLowerCase();

    const completed =
      status.completed === true ||
      state === "post" ||
      statusName.includes("final") ||
      statusDetail.includes("final");

    const home = competitors.find(c => c.homeAway === "home");
    const away = competitors.find(c => c.homeAway === "away");

    return {
      id: String(event.id || competition.id || ""),
      date: event.date || competition.date || "",
      name: event.name || event.shortName || "",
      completed,
      home: home || competitors[0],
      away: away || competitors[1],
      competitors
    };
  }

  function resultForTeam(eventInfo, teamId) {
    const team = eventInfo.competitors.find(c =>
      getTeamId(c) === String(teamId)
    );

    const opponent = eventInfo.competitors.find(c =>
      getTeamId(c) !== String(teamId)
    );

    if (!team || !opponent) return null;

    function scoreValue(value) {
      if (value && typeof value === "object") {
        value = value.displayValue ?? value.value;
      }
      return number(value);
    }

    const teamScore = scoreValue(team.score);
    const opponentScore = scoreValue(opponent.score);

    if (teamScore == null || opponentScore == null) return null;

    return {
      opponent: getTeamName(opponent),
      opponentId: getTeamId(opponent),
      score: teamScore,
      opponentScore,
      result: teamScore > opponentScore ? "W" :
        teamScore < opponentScore ? "L" : "T",
      date: eventInfo.date,
      homeAway: team.homeAway || "",
      eventId: eventInfo.id
    };
  }

  function formatShortDate(value) {
    if (!value) return "Date unavailable";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Date unavailable";

    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric"
    });
  }

  async function fetchTeamSchedule(teamId) {
    const cache = fetchTeamSchedule.cache ||
      (fetchTeamSchedule.cache = new Map());

    const cacheKey = String(teamId);

    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    const request = (async function () {
      const firstSeason = 2000;
      const lastSeason = Number(CURRENT_SEASON);
      const seasonTypes = [2, 3];
      const tasks = [];

      for (let season = firstSeason; season <= lastSeason; season++) {
        for (const seasonType of seasonTypes) {
          tasks.push({ season, seasonType });
        }
      }

      const allEvents = [];
      let nextTask = 0;

      async function worker() {
        while (nextTask < tasks.length) {
          const task = tasks[nextTask++];

          const url = ESPN + "teams/" +
            encodeURIComponent(cacheKey) +
            "/schedule?season=" + task.season +
            "&seasontype=" + task.seasonType;

          try {
            const response = await fetch(url);
            if (!response.ok) continue;

            const data = await response.json();
            const events = getScheduleEvents(data)
              .map(getEventInfo)
              .filter(Boolean);

            allEvents.push(...events);
          } catch (error) {
            // A missing historical season should not stop other seasons.
          }
        }
      }

      await Promise.all([
        worker(),
        worker(),
        worker(),
        worker()
      ]);

      const unique = new Map();

      allEvents.forEach(function (event) {
        const teamIds = event.competitors
          .map(getTeamId)
          .sort()
          .join("-");

        const key = event.id ||
          (String(event.date) + "|" + teamIds);

        if (!unique.has(key)) unique.set(key, event);
      });

      return Array.from(unique.values());
    })();

    cache.set(cacheKey, request);

    try {
      return await request;
    } catch (error) {
      cache.delete(cacheKey);
      throw error;
    }
  }

  function renderRecentTeam(name, teamId, events) {
    const completed = events
      .filter(event => event.completed)
      .map(event => resultForTeam(event, teamId))
      .filter(Boolean)
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 5);

    if (!completed.length) {
      return `
        <div class="sh-pi-team-block">
          <div class="sh-pi-team-name">${safe(name)}</div>
          ${note("No completed results were returned by ESPN for this season.")}
        </div>`;
    }

    const wins = completed.filter(g => g.result === "W").length;

    return `
      <div class="sh-pi-team-block">
        <div class="sh-pi-team-name">${safe(name)}</div>
        <div class="sh-pi-form">${wins}-${completed.length - wins} in these games</div>
        <div class="sh-pi-game-list">
          ${completed.map(function (game) {
            const location = game.homeAway === "home" ? "vs." : "@";
            return `
              <div class="sh-pi-game-row">
                <span class="sh-pi-result ${game.result === "W" ? "is-win" : "is-loss"}">
                  ${safe(game.result)}
                </span>
                <span class="sh-pi-game-opponent">
                  ${safe(location)} ${safe(game.opponent)}
                </span>
                <span class="sh-pi-game-score">
                  ${game.score}-${game.opponentScore}
                </span>
                <span class="sh-pi-game-date">${safe(formatShortDate(game.date))}</span>
              </div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function renderSeries(sienaName, opponentName, opponentId, sienaEvents, opponentEvents) {
    const allEvents = sienaEvents.concat(opponentEvents);
    const seen = new Set();

    const meetings = allEvents.filter(function (event) {
      const ids = event.competitors.map(getTeamId);

      if (!ids.includes(SIENA_ID) ||
          !ids.includes(String(opponentId))) {
        return false;
      }

      const key = event.id ||
        (String(event.date) + "|" + ids.sort().join("-"));

      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const completed = meetings
      .filter(event => event.completed)
      .map(event => resultForTeam(event, SIENA_ID))
      .filter(Boolean)
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    if (!completed.length) {
      return `
        ${note("No completed Siena–opponent meetings were found in the ESPN historical schedules checked.")}
        <div class="sh-pi-history-caveat">
          ESPN historical schedule data was checked for regular-season
          and postseason games from 2000 through ${CURRENT_SEASON}. This does not
          establish a complete all-time record if earlier records are
          unavailable from ESPN.
        </div>`;
    }

   const wins = completed.filter(game => game.result === "W").length;
    const losses = completed.filter(game => game.result === "L").length;
    const ties = completed.filter(game => game.result === "T").length;

    function recordLine(list) {
      const w = list.filter(g => g.result === "W").length;
      const l = list.filter(g => g.result === "L").length;
      const t = list.filter(g => g.result === "T").length;
      return `${w}-${l}${t ? "-" + t : ""}`;
    }

    function renderSeriesRow(game) {
      return `
        <div class="sh-pi-game-row">
          <span class="sh-pi-result ${
            game.result === "W" ? "is-win" :
            game.result === "T" ? "is-tie" : "is-loss"
          }">
            ${safe(game.result)}
          </span>
          <span class="sh-pi-game-opponent">${safe(opponentName)}</span>
          <span class="sh-pi-game-score">${game.score}-${game.opponentScore}</span>
          <span class="sh-pi-game-date">${safe(formatShortDate(game.date))}</span>
        </div>`;
    }

    const recentFive = completed.slice(0, 5);
    const earlierMeetings = completed.slice(5);
    const streakParts = [];
    if (completed.length > 5) {
      streakParts.push(`Last 5: ${recordLine(recentFive)}`);
    }
    if (completed.length >= 10) {
      streakParts.push(`Last 10: ${recordLine(completed.slice(0, 10))}`);
    }

    return `
      <div class="sh-pi-series-summary">
        <div class="sh-pi-series-record">
          <strong>${safe(sienaName)}</strong>
          <span>${wins}-${losses}${ties ? "-" + ties : ""}</span>
          <strong>${safe(opponentName)}</strong>
        </div>
        ${streakParts.length ? `<div class="sh-pi-series-splits">${streakParts.join(" · ")}</div>` : ""}
        <div class="sh-pi-history-caveat">
          ESPN-recorded meetings found from 2000 through ${CURRENT_SEASON},
          including available postseason games. Earlier meetings
          may not be included in ESPN's schedule archive.
        </div>
      </div>
      <div class="sh-pi-game-list">
        ${recentFive.map(renderSeriesRow).join("")}
      </div>
      ${earlierMeetings.length ? `
        <details class="sh-pi-series-collapse">
          <summary>VIEW EARLIER MEETINGS (${earlierMeetings.length})</summary>
          <div class="sh-pi-game-list sh-pi-series-earlier">
            ${earlierMeetings.map(renderSeriesRow).join("")}
          </div>
        </details>` : ""}`;
  }

  function makeKeys(sienaName, opponentName, siena, opponent) {
    const sienaPoints = number(getSummaryStat(siena, "avgPoints"));
    const opponentPoints = number(getSummaryStat(opponent, "avgPoints"));
    const sienaAllowed = number(getSummaryStat(siena, "avgPointsAgainst"));
    const opponentAllowed = number(getSummaryStat(opponent, "avgPointsAgainst"));
    const sienaRebounds = number(getSummaryStat(siena, "avgRebounds"));
    const opponentRebounds = number(getSummaryStat(opponent, "avgRebounds"));
    const sienaTurnovers = number(getSummaryStat(siena, "avgTotalTurnovers"));
    const opponentTurnovers = number(getSummaryStat(opponent, "avgTotalTurnovers"));
    const siena3pt = number(getSummaryStat(siena, "threePointFieldGoalPct"));
    const opponent3pt = number(getSummaryStat(opponent, "threePointFieldGoalPct"));

    const keys = [];

    if (sienaRebounds != null && opponentRebounds != null) {
      keys.push({
        title: "WIN THE REBOUNDING BATTLE",
        text: sienaRebounds >= opponentRebounds
          ? `${sienaName} has the higher season rebounding average (${display(sienaRebounds)} to ${display(opponentRebounds)}). Make that edge count by finishing defensive possessions and creating second chances.`
          : `${opponentName} has the higher season rebounding average (${display(opponentRebounds)} to ${display(sienaRebounds)}). Siena must limit second chances and compete on the defensive glass.`
      });
    }

    if (sienaTurnovers != null && opponentTurnovers != null) {
      keys.push({
        title: "PROTECT THE BASKETBALL",
        text: sienaTurnovers <= opponentTurnovers
          ? `${sienaName} averages fewer turnovers (${display(sienaTurnovers)} to ${display(opponentTurnovers)}). Value possessions and avoid giving the opponent easy transition chances.`
          : `${opponentName} averages fewer turnovers (${display(opponentTurnovers)} to ${display(sienaTurnovers)}). Siena needs to pressure the ball without sacrificing offensive execution.`
      });
    }

    if (siena3pt != null && opponent3pt != null) {
      keys.push({
        title: "CONTROL THE PERIMETER",
        text: siena3pt >= opponent3pt
          ? `${sienaName} has the better season three-point percentage (${display(siena3pt, "%")} to ${display(opponent3pt, "%")}). Create quality perimeter looks while closing out under control on defense.`
          : `${opponentName} has the better season three-point percentage (${display(opponent3pt, "%")} to ${display(siena3pt, "%")}). Contest outside shots and avoid giving up clean catch-and-shoot opportunities.`
      });
    }

    if (keys.length < 3 && sienaPoints != null && opponentPoints != null) {
      keys.push({
        title: "SET THE DEFENSIVE TONE",
        text: sienaPoints >= opponentPoints
          ? `${sienaName} scores more per game (${display(sienaPoints)} to ${display(opponentPoints)}). Siena should use its offensive production without allowing the opponent to dictate tempo.`
          : `${opponentName} scores more per game (${display(opponentPoints)} to ${display(sienaPoints)}). Siena must make the opponent work for points and avoid easy transition baskets.`
      });
    }

    if (keys.length < 3 && sienaAllowed != null && opponentAllowed != null) {
      keys.push({
        title: "MAKE EVERY POSSESSION COUNT",
        text: `${sienaName} allows ${display(sienaAllowed)} points per game; ${opponentName} allows ${display(opponentAllowed)}. Execute in the half court, get quality shots, and limit empty possessions.`
      });
    }

    return keys.slice(0, 3);
  }

  function renderKeys(sienaName, opponentName, siena, opponent) {
    const keys = makeKeys(sienaName, opponentName, siena, opponent);

    if (!keys.length) {
      return note("There is not enough team statistical data available to generate matchup-specific keys.");
    }

    return `
      <div class="sh-pi-key-grid">
        ${keys.map((key, index) => `
          <article class="sh-pi-key-card">
            <div class="sh-pi-key-number">${index + 1}</div>
            <div class="sh-pi-key-title">${safe(key.title)}</div>
            <p>${safe(key.text)}</p>
          </article>
        `).join("")}
      </div>
      <div class="sh-pi-disclaimer">
        Keys are generated from the season statistics ESPN makes available.
        They are matchup analysis, not reported coaching instructions.
      </div>`;
  }

  function renderOpening(sienaName, opponentName, siena, opponent) {
    const sienaRebounds = number(getSummaryStat(siena, "avgRebounds"));
    const opponentRebounds = number(getSummaryStat(opponent, "avgRebounds"));
    const sienaTurnovers = number(getSummaryStat(siena, "avgTotalTurnovers"));
    const opponentTurnovers = number(getSummaryStat(opponent, "avgTotalTurnovers"));
    const sienaPoints = number(getSummaryStat(siena, "avgPoints"));
    const opponentPoints = number(getSummaryStat(opponent, "avgPoints"));

    const items = [
      {
        title: "ESTABLISH THE PACE",
        text: sienaPoints != null && opponentPoints != null
          ? `The season scoring averages are ${sienaName} ${display(sienaPoints)} and ${opponentName} ${display(opponentPoints)}. Siena should establish its preferred tempo early and avoid allowing easy transition points.`
          : "Settle into the offense early, get organized defensively, and avoid rushed possessions."
      },
      {
        title: "OWN THE FIRST REBOUND",
        text: sienaRebounds != null && opponentRebounds != null
          ? `The season rebounding averages are ${sienaName} ${display(sienaRebounds)} and ${opponentName} ${display(opponentRebounds)}. The opening possessions are a chance to establish physical presence on the glass.`
          : "Finish defensive possessions with a rebound and make the opponent earn second chances."
      },
      {
        title: "TAKE CARE OF THE BALL",
        text: sienaTurnovers != null && opponentTurnovers != null
          ? `The teams average ${sienaName} ${display(sienaTurnovers)} and ${opponentName} ${display(opponentTurnovers)} turnovers. Clean early possessions can prevent the opponent from building momentum.`
          : "Value the first few possessions, make the simple pass, and avoid live-ball turnovers."
      }
    ];

    return `
      <div class="sh-pi-opening-intro">
        The opening stretch is about execution: establish the defensive tone,
        secure the ball, and make the opponent play against a set defense.
      </div>
      <div class="sh-pi-opening-grid">
        ${items.map((item, index) => `
          <article class="sh-pi-opening-card">
            <div class="sh-pi-opening-number">0${index + 1}</div>
            <div class="sh-pi-key-title">${safe(item.title)}</div>
            <p>${safe(item.text)}</p>
          </article>
        `).join("")}
      </div>
      <div class="sh-pi-disclaimer">
        These are data-based opening-game storylines, not a live play-by-play prediction.
      </div>`;
  }

  function renderRecent(sienaName, opponentName, sienaId, opponentId, sienaEvents, opponentEvents) {
    return `
      <div class="sh-pi-recent-grid">
        ${renderRecentTeam(sienaName, sienaId, sienaEvents)}
        ${renderRecentTeam(opponentName, opponentId, opponentEvents)}
      </div>`;
  }

  function setContent(id, content) {
    const panel = document.getElementById(id);
    const target = panel?.querySelector(".sh-pi-content");
    if (target) target.innerHTML = content;
  }

  async function refresh() {
    const root = document.getElementById("sh-command-center");
    if (!root || loading) return;

    const commandCenter = window.SienaHoopCommandCenter;
    const game = commandCenter?.getCurrentGame?.();

    if (!game?.id) return;

    const gameId = String(game.id);
    const state = game.status?.type?.state || "pre";

    createSections();

    const panels = Object.values(IDS)
      .map(id => document.getElementById(id))
      .filter(Boolean);

    if (state === "in" || state === "post") {
      panels.forEach(panel => panel.style.display = "none");
      return;
    }

    panels.forEach(panel => panel.style.display = "");

    if (activeGameId === gameId) return;

    loading = true;
    activeGameId = gameId;

    try {
      const competitors = game.competitions?.[0]?.competitors || [];
      const sienaCompetitor = competitors.find(c =>
        getTeamId(c) === SIENA_ID ||
        /siena/i.test(c.team?.displayName || "")
      );
      const opponentCompetitor = competitors.find(c =>
        c !== sienaCompetitor
      );

      if (!sienaCompetitor || !opponentCompetitor) {
        throw new Error("Could not identify both teams in the current game.");
      }

      const opponentId = getTeamId(opponentCompetitor);
      const sienaName = getTeamName(sienaCompetitor);
      const opponentName = getTeamName(opponentCompetitor);

      const results = await Promise.all([
        fetchGameSummary(gameId),
        fetchTeamSchedule(SIENA_ID),
        fetchTeamSchedule(opponentId)
      ]);

      if (String(commandCenter?.getCurrentGame?.()?.id || "") !== gameId) {
        activeGameId = "";
        return;
      }

      const summary = results[0];
      const sienaEvents = results[1];
      const opponentEvents = results[2];

      const teams = summary.boxscore?.teams || [];
      const sienaStats = teams.find(t => getTeamId(t) === SIENA_ID);
      const opponentStats = teams.find(t => getTeamId(t) === opponentId);

      if (!sienaStats || !opponentStats) {
        throw new Error("Team statistics are not yet available from ESPN.");
      }

      setContent(
        IDS.keys,
        renderKeys(sienaName, opponentName, sienaStats, opponentStats)
      );

      setContent(
        IDS.series,
        renderSeries(sienaName, opponentName, opponentId, sienaEvents, opponentEvents)
      );

      setContent(
        IDS.recent,
        renderRecent(
          sienaName,
          opponentName,
          SIENA_ID,
          opponentId,
          sienaEvents,
          opponentEvents
        )
      );

      setContent(
        IDS.opening,
        renderOpening(sienaName, opponentName, sienaStats, opponentStats)
      );

    } catch (error) {
      console.warn("SienaHoop Pregame Intelligence:", error);

      const messageText =
        "This section could not be loaded from ESPN. The other Command Center panels are unaffected.";

      Object.values(IDS).forEach(id => {
        setContent(id, note(messageText));
      });

      activeGameId = "";
    } finally {
      loading = false;
    }
  }

  window.SienaHoopPregameIntelligence = {
    refresh: refresh
  };
})();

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


