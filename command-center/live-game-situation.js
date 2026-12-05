/*new code added 12/2/2026*/
/* ============================================================
   SIENAHOOP — LIVE SITUATION FETCH INTERCEPTOR (STAFF ONLY)
   Paste at line 1 of your Live Situation plugin JS (above its IIFE).
   Usage: /page/live-game-center?sh_mode=in&sh_situation=mock
          /page/live-game-center?sh_mode=in&sh_situation=double_bonus
   Turn off: ?sh_situation=auto
   ============================================================ */
(function () {
  "use strict";

  var DEV_USER_IDS = [1]; // Add your ProBoards admin user ID(s)
  var user = window.pb && pb.data && pb.data("user");
  var isStaff =
    user &&
    user.is_logged_in &&
    (Boolean(user.is_staff) || DEV_USER_IDS.indexOf(Number(user.id)) !== -1);
  if (!isStaff) return;

  var params = new URLSearchParams(window.location.search);
  var sitParam = params.get("sh_situation");
  if (sitParam === "auto") localStorage.removeItem("sh_override_situation");
  else if (sitParam) localStorage.setItem("sh_override_situation", sitParam);

  var mockPreset = localStorage.getItem("sh_override_situation");
  if (!mockPreset) return;

  var PRESETS = {
    mock: {
      homeFouls: { teamFoulsCurrent: 5, foulsToGive: 2, bonusState: "NONE" },
      awayFouls: { teamFoulsCurrent: 8, foulsToGive: 0, bonusState: "BONUS" },
      homeTimeouts: { timeoutsRemainingCurrent: 2 },
      awayTimeouts: { timeoutsRemainingCurrent: 3 },
      lastPlay: {
        clock: { displayValue: "4:32" },
        period: { displayValue: "2nd Half" },
        text: "[MOCK] Justice Shoats fouled driving to the rim — opponent team foul #8 (Bonus)."
      }
    },
    double_bonus: {
      homeFouls: { teamFoulsCurrent: 11, foulsToGive: 0, bonusState: "DOUBLE_BONUS" },
      awayFouls: { teamFoulsCurrent: 10, foulsToGive: 0, bonusState: "DOUBLE_BONUS" },
      homeTimeouts: { timeoutsRemainingCurrent: 1 },
      awayTimeouts: { timeoutsRemainingCurrent: 1 },
      lastPlay: {
        clock: { displayValue: "0:48" },
        period: { displayValue: "OT" },
        text: "[MOCK OT] Technical / 10th team foul — Double Bonus both ways with 0:48 remaining."
      }
    }
  };

  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (url.indexOf("sports.core.api.espn.com") !== -1 && url.indexOf("/situation") !== -1) {
      var payload = PRESETS[mockPreset] || PRESETS.mock;
      console.info("[SienaHoop Mock] Returning mock /situation payload:", mockPreset);
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      );
    }
    return origFetch(input, init);
  };
  console.info("[SienaHoop Mock] Fetch interceptor armed:", mockPreset);
})();
/*end of new code*/

/* ============================================================
   SIENAHOOP — LIVE GAME SITUATION
   Version 1.0.0

   Independent companion to SienaHoop Command Center.
   Does NOT replace or modify:
   - Command Center
   - Pregame Intelligence
   - Existing ESPN schedule / game engine

   Data:
   - ESPN game situation endpoint
   - Current game from SienaHoopCommandCenter

   Refresh: 30 seconds during live games
   ============================================================ */

(function () {
  "use strict";

  if (window.SienaHoopLiveSituationLoaded) return;
  window.SienaHoopLiveSituationLoaded = true;

  var ROOT =
    "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/";

  var REFRESH_MS = 30000;
  var PANEL_ID = "sh-live-situation-panel";

  var refreshTimer = null;
  var lastEventId = "";
  var requestInProgress = false;
  var lastSituation = null;

  /* ------------------------------------------------------------
     GENERAL HELPERS
  ------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getCompetition(game) {
    if (!game) return null;

    if (Array.isArray(game.competitions) &&
        game.competitions.length) {
      return game.competitions[0];
    }

    if (game.competition) return game.competition;

    return null;
  }

  function getEventId(game) {
    if (!game) return "";

    var competition = getCompetition(game);

    return String(
      game.id ||
      game.eventId ||
      (competition && competition.id) ||
      ""
    );
  }

  function getGameState(game) {
    if (!game) return "";

    var competition = getCompetition(game);
    var status =
      game.status ||
      (competition && competition.status) ||
      {};

    var type = status.type || {};

    return String(
      type.state ||
      status.state ||
      ""
    ).toLowerCase();
  }

  function getCurrentGame() {
    try {
      if (
        window.SienaHoopCommandCenter &&
        typeof window.SienaHoopCommandCenter.getCurrentGame ===
          "function"
      ) {
        return window.SienaHoopCommandCenter.getCurrentGame();
      }
    } catch (error) {
      console.warn(
        "SienaHoop Live Situation: Could not read current game.",
        error
      );
    }

    return null;
  }

  function getCompetitors(game) {
    var competition = getCompetition(game);

    return competition &&
      Array.isArray(competition.competitors)
      ? competition.competitors
      : [];
  }

  function getTeamName(team) {
    if (!team) return "Team";

    return (
      team.displayName ||
      team.name ||
      team.shortDisplayName ||
      team.abbreviation ||
      "Team"
    );
  }

  function getTeamSide(game, side) {
    var competitors = getCompetitors(game);

    for (var i = 0; i < competitors.length; i++) {
      if (competitors[i].homeAway === side) {
        return competitors[i];
      }
    }

    return null;
  }

  function getSienaSide(game) {
    var competitors = getCompetitors(game);

    for (var i = 0; i < competitors.length; i++) {
      var competitor = competitors[i];
      var team = competitor.team || {};

      if (
        String(team.id || competitor.id || "") === "2561" ||
        /siena/i.test(getTeamName(team))
      ) {
        return competitor.homeAway || "";
      }
    }

    return "";
  }

  function getSituationUrl(eventId) {
    return (
      ROOT +
      "events/" + encodeURIComponent(eventId) +
      "/competitions/" + encodeURIComponent(eventId) +
      "/situation?lang=en&region=us"
    );
  }

  function fetchJson(url) {
    return fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "omit"
    }).then(function (response) {
      if (!response.ok) {
        throw new Error("ESPN request failed: " + response.status);
      }

      return response.json();
    });
  }

  /* ------------------------------------------------------------
     DATA FORMATTING
  ------------------------------------------------------------ */

  function numberOrDash(value) {
    if (value === undefined || value === null || value === "") {
      return "—";
    }

    var number = Number(value);

    return Number.isFinite(number) ? String(number) : "—";
  }

  function getFouls(data, side) {
    var item =
      side === "home"
        ? data.homeFouls
        : data.awayFouls;

    if (!item) return null;

    return {
      total:
        item.teamFoulsCurrent != null
          ? item.teamFoulsCurrent
          : item.teamFouls,

      toGive: item.foulsToGive,

      bonus: String(item.bonusState || "UNKNOWN").toUpperCase()
    };
  }

    function resolveLastPlay(data) {
    var lp = data && data.lastPlay;
    if (!lp) return Promise.resolve("");

    function formatPlay(play) {
      if (!play) return "";
      var period = play.period && play.period.displayValue ? play.period.displayValue : "";
      var clock = play.clock && play.clock.displayValue ? play.clock.displayValue : "";
      var meta = [period, clock].filter(Boolean).join(" · ");
      var desc = play.text || play.shortText || "";
      return meta && desc ? meta + " — " + desc : desc;
    }

    if (lp.text || lp.shortText) {
      return Promise.resolve(formatPlay(lp));
    }

    if (lp.$ref) {
      var refUrl = String(lp.$ref).replace(/^http:\/\//i, "https://");
      return fetchJson(refUrl).then(formatPlay).catch(function () {
        return "";
      });
    }

    return Promise.resolve("");
  }
    
  function getTimeouts(data, side) {
    var item =
      side === "home"
        ? data.homeTimeouts
        : data.awayTimeouts;

    if (!item) return null;

    return {
      remaining: item.timeoutsRemainingCurrent,
      current: item.timeoutsCurrent
    };
  }

  function bonusLabel(value) {
    var bonus = String(value || "").toUpperCase();

    if (
      bonus.indexOf("DOUBLE") !== -1 ||
      bonus.indexOf("2") !== -1
    ) {
      return "DOUBLE BONUS";
    }

    if (
      bonus === "BONUS" ||
      bonus.indexOf("BONUS") !== -1
    ) {
      return "BONUS";
    }

    if (bonus === "NONE" || bonus === "NO_BONUS") {
      return "NO BONUS";
    }

    return bonus === "UNKNOWN" ? "—" : bonus.replace(/_/g, " ");
  }

  function getPossessionValue(data, game) {
    /*
      ESPN's supplied situation sample did not contain a
      confirmed possession-arrow field.

      Check several possible field names in case ESPN supplies
      one in a future response. Never infer possession from
      the last scoring team.
    */

    var candidates = [
      data && data.possession,
      data && data.possessionArrow,
      data && data.possessionTeam,
      data && data.currentPossession,
      data && data.possessionIndicator,
      game && game.possession,
      game && game.possessionArrow,
      game && game.possessionTeam
    ];

    for (var i = 0; i < candidates.length; i++) {
      var value = candidates[i];

      if (value && typeof value === "object") {
        value =
          value.displayName ||
          value.name ||
          value.abbreviation ||
          value.id ||
          value.teamId ||
          "";
      }

      if (value !== undefined && value !== null && value !== "") {
        return String(value);
      }
    }

    return "";
  }

  function getClockInfo(game) {
    var competition = getCompetition(game);
    var status =
      game.status ||
      (competition && competition.status) ||
      {};

    var period =
      status.period ||
      (status.type && status.type.period) ||
      "";

    var clock =
      status.displayClock ||
      status.clock ||
      "";

    return {
      period: period ? "PERIOD " + period : "LIVE",
      clock: clock || "—"
    };
  }

  function getLastPlayText(data) {
    if (!data || !data.lastPlay) return "";

    var play = data.lastPlay;

    if (typeof play === "string") return "";

    return (
      play.text ||
      play.shortText ||
      play.alternativeText ||
      ""
    );
  }

  /* ------------------------------------------------------------
     PANEL CREATION
  ------------------------------------------------------------ */

  function getHost() {
    return (
      document.getElementById("sh-command-center") ||
      document.querySelector("#sh-command-center") ||
      null
    );
  }

function ensurePanel() {
    var host = getHost();
    if (!host) return null;

    var panel = document.getElementById(PANEL_ID);

    if (!panel) {
      panel = document.createElement("section");
      panel.id = PANEL_ID;
      panel.className = "sh-live-situation";
      panel.innerHTML =
        '<div class="sh-ls-heading">' +
          '<div>' +
            '<span class="sh-ls-kicker">SIENAHOOP</span>' +
            '<h3>LIVE GAME SITUATION</h3>' +
          '</div>' +
          '<span class="sh-ls-live-indicator">' +
            '<i></i> LIVE DATA' +
          '</span>' +
        '</div>' +
        '<div class="sh-ls-content">' +
          '<div class="sh-ls-loading">Waiting for live game data...</div>' +
        '</div>' +
        '<div class="sh-ls-footer">' +
          'ESPN GAME SITUATION DATA' +
          '<span class="sh-ls-updated">Waiting for update</span>' +
        '</div>';
    }

    var scoreboard = document.getElementById("sh-command-scoreboard");
    if (scoreboard) {
      if (panel.previousElementSibling !== scoreboard) {
        scoreboard.insertAdjacentElement("afterend", panel);
      }
    } else if (panel.parentNode !== host) {
      host.appendChild(panel);
    }

    return panel;
  }

  function renderMessage(message) {
    var panel = ensurePanel();

    if (!panel) return;

    var content = panel.querySelector(".sh-ls-content");

    if (content) {
      content.innerHTML =
        '<div class="sh-ls-loading">' + esc(message) + "</div>";
    }
  }

  function renderSituation(game, data) {
    var panel = ensurePanel();

    if (!panel) return;

    var content = panel.querySelector(".sh-ls-content");
    if (!content) return;

    var home = getTeamSide(game, "home");
    var away = getTeamSide(game, "away");

    var homeName = getTeamName(home && home.team);
    var awayName = getTeamName(away && away.team);

    var homeFouls = getFouls(data, "home");
    var awayFouls = getFouls(data, "away");

    var homeTimeouts = getTimeouts(data, "home");
    var awayTimeouts = getTimeouts(data, "away");

    var sienaSide = getSienaSide(game);

    var homeClass = sienaSide === "home" ? " sh-ls-siena" : "";
    var awayClass = sienaSide === "away" ? " sh-ls-siena" : "";

    var clock = getClockInfo(game);
    var lastPlay = getLastPlayText(data);
    var possession = getPossessionValue(data, game);

    function teamCard(name, fouls, timeouts, extraClass) {
      var foulCount = fouls
        ? numberOrDash(fouls.total)
        : "—";

      var foulToGive = fouls
        ? numberOrDash(fouls.toGive)
        : "—";

      var bonus = fouls
        ? bonusLabel(fouls.bonus)
        : "—";

      var timeoutCount = timeouts
        ? numberOrDash(timeouts.remaining)
        : "—";

      return (
        '<div class="sh-ls-team' + extraClass + '">' +
          '<div class="sh-ls-team-name">' + esc(name) + '</div>' +
          '<div class="sh-ls-stat-grid">' +
            '<div class="sh-ls-stat">' +
              '<span>TEAM FOULS</span>' +
              '<strong>' + esc(foulCount) + '</strong>' +
            '</div>' +
            '<div class="sh-ls-stat">' +
              '<span>TIMEOUTS LEFT*</span>' +
              '<strong>' + esc(timeoutCount) + '</strong>' +
            '</div>' +
          '</div>' +
          '<div class="sh-ls-bonus">' +
            '<span>BONUS STATUS</span>' +
            '<strong>' + esc(bonus) + '</strong>' +
          '</div>' +
          '<div class="sh-ls-fouls-to-give">' +
            'Fouls to give: ' + esc(foulToGive) +
          '</div>' +
        '</div>'
      );
    }

    var possessionText = possession
      ? esc(possession)
      : "Not supplied by ESPN";

 var resolvedLastPlay = data._lastPlayText || lastPlay;

    var lastPlayHtml =
      '<div class="sh-ls-last-play">' +
        '<span>LAST PLAY</span>' +
        '<strong>' + esc(resolvedLastPlay || "Waiting for play update") + '</strong>' +
      '</div>';

    content.innerHTML =
      '<div class="sh-ls-teams">' +
        teamCard(homeName, homeFouls, homeTimeouts, homeClass) +
        teamCard(awayName, awayFouls, awayTimeouts, awayClass) +
      '</div>' +

      lastPlayHtml +

      '<div class="sh-ls-timeout-note">' +
        '*Timeout figure is the value supplied by ESPN for the current period.' +
      '</div>';

    var updated = panel.querySelector(".sh-ls-updated");

    if (updated) {
      updated.textContent =
        "Updated " +
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit"
        });
    }
  }

  /* ------------------------------------------------------------
     LIVE GAME UPDATE
  ------------------------------------------------------------ */

  function hidePanel() {
    var panel = document.getElementById(PANEL_ID);

    if (panel) panel.style.display = "none";
  }

  function showPanel() {
    var panel = ensurePanel();

    if (panel) panel.style.display = "";
  }

  function updateSituation() {
    var game = getCurrentGame();

    if (!game) {
      hidePanel();
      return;
    }

    var state = getGameState(game);

    /*
      Only display this section during a live game.
      Pregame and postgame screens remain unchanged.
    */

    if (state !== "in") {
      hidePanel();
      lastEventId = "";
      lastSituation = null;
      return;
    }

    showPanel();

    var eventId = getEventId(game);

    if (!eventId) {
      renderMessage("Waiting for the current game ID...");
      return;
    }

    if (requestInProgress) return;

    requestInProgress = true;

    if (eventId !== lastEventId) {
      lastEventId = eventId;
      lastSituation = null;
      renderMessage("Loading live game situation...");
    }

fetchJson(getSituationUrl(eventId))
      .then(function (data) {
        return resolveLastPlay(data).then(function (lastPlayText) {
          data._lastPlayText = lastPlayText;
          lastSituation = data;
          renderSituation(game, data);
        });
      })
      .catch(function (error) {
        console.warn(
          "SienaHoop Live Situation: ESPN situation request failed.",
          error
        );

        if (lastSituation) {
          renderSituation(game, lastSituation);
        } else {
          renderMessage(
            "Live situation data is temporarily unavailable. Retrying automatically."
          );
        }
      })
      .finally(function () {
        requestInProgress = false;
      });
  }
  

  /* ------------------------------------------------------------
     INITIALIZATION / REFRESH
  ------------------------------------------------------------ */

  function start() {
    ensurePanel();
    updateSituation();

    if (refreshTimer) {
      clearInterval(refreshTimer);
    }

    refreshTimer = setInterval(function () {
      ensurePanel();
      updateSituation();
    }, REFRESH_MS);
  }

  /*
    The Command Center may render after this component loads.
    Watch for its arrival and for its content being rebuilt.
  */

/*
    Only observe on /page/live-game-center, and narrow the observer
    to #sh-command-center as soon as it arrives.
  */
  var isGameCenterPage =
    window.location.pathname.replace(/\/+$/, "") === "/page/live-game-center";

  if (isGameCenterPage) {
    var attachedRoot = null;
    var observer = new MutationObserver(function () {
      var ccRoot = document.getElementById("sh-command-center");
      if (ccRoot && attachedRoot !== ccRoot) {
        attachedRoot = ccRoot;
        observer.disconnect();
        observer.observe(ccRoot, { childList: true, subtree: true });
      }
      if (ccRoot && !document.getElementById(PANEL_ID)) {
        ensurePanel();
      }
    });

    var initialTarget =
      document.getElementById("sh-command-center") ||
      document.querySelector(".pbcpe-widgets.content") ||
      document.body;

    if (initialTarget) {
      attachedRoot = document.getElementById("sh-command-center");
      observer.observe(initialTarget, {
        childList: true,
        subtree: true
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  window.SienaHoopLiveSituation = {
    refresh: updateSituation,
    getLastSituation: function () {
      return lastSituation;
    }
  };

  console.log("SienaHoop Live Game Situation loaded.");

})();
  
