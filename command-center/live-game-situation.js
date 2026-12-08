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

  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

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
   Version 1.1.1

   Independent companion to SienaHoop Command Center.
   Does NOT replace or modify:
   - Command Center
   - Pregame Intelligence
   - Existing ESPN schedule / game engine

   Data:
   - ESPN game situation endpoint (lastPlay + live counts if populated)
   - ESPN game summary play-by-play fallback for NCAA team fouls,
     shooting bonus state, fouls to give, and timeouts remaining
   - Current game from SienaHoopCommandCenter

   Refresh: 30 seconds during live games
   ============================================================ */

(function () {
  "use strict";

  if (window.SienaHoopLiveSituationLoaded) return;
  window.SienaHoopLiveSituationLoaded = true;

  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") return;

  var ROOT =
    "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/";
  var SUMMARY_ROOT =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";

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

  function getSummaryUrl(eventId) {
    return SUMMARY_ROOT + "summary?event=" + encodeURIComponent(eventId);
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
     DATA FORMATTING & PLAY-BY-PLAY SITUATION DERIVATION
  ------------------------------------------------------------ */

  function hasLiveSituationCounts(data) {
    if (!data) return false;
    var hf = data.homeFouls && (data.homeFouls.teamFoulsCurrent || data.homeFouls.teamFouls || 0);
    var af = data.awayFouls && (data.awayFouls.teamFoulsCurrent || data.awayFouls.teamFouls || 0);
    var ht = data.homeTimeouts && (data.homeTimeouts.timeoutsRemainingCurrent || data.homeTimeouts.timeoutsCurrent || 0);
    var at = data.awayTimeouts && (data.awayTimeouts.timeoutsRemainingCurrent || data.awayTimeouts.timeoutsCurrent || 0);
    return Number(hf) > 0 || Number(af) > 0 || Number(ht) > 0 || Number(at) > 0;
  }

  function formatPlayObject(play) {
    if (!play) return "";
    var period = play.period && play.period.displayValue ? play.period.displayValue : "";
    if (!period && play.period && play.period.number) {
      var pn = Number(play.period.number);
      period = pn === 1 ? "1st Half" : pn === 2 ? "2nd Half" : pn === 3 ? "OT" : "OT" + (pn - 2);
    }
    var clock = play.clock && play.clock.displayValue ? play.clock.displayValue : "";
    var meta = [period, clock].filter(Boolean).join(" · ");
    var desc = play.text || play.shortText || play.alternativeText || "";
    return meta && desc ? meta + " — " + desc : desc;
  }

  function computeSituationFromSummary(summary, game) {
    var plays = (summary && summary.plays) || [];
    var headerComp =
      (summary && summary.header && summary.header.competitions && summary.header.competitions[0]) ||
      getCompetition(game) ||
      {};
    var competitors = headerComp.competitors || getCompetitors(game);
    var home = null;
    var away = null;

    for (var i = 0; i < competitors.length; i++) {
      if (competitors[i].homeAway === "home") home = competitors[i];
      if (competitors[i].homeAway === "away") away = competitors[i];
    }

    if (!home || !away) return null;

    var homeId = String((home.team && home.team.id) || home.id || "");
    var awayId = String((away.team && away.team.id) || away.id || "");

    var currentPeriod = Number(
      (game && game.status && game.status.period) ||
      (headerComp && headerComp.status && headerComp.status.period) ||
      0
    );

    if (!currentPeriod && plays.length) {
      plays.forEach(function (p) {
        var pn = Number(p.period && p.period.number || 0);
        if (pn > currentPeriod) currentPeriod = pn;
      });
    }
    if (!currentPeriod) currentPeriod = 1;

    function calcTeamFouls(teamId) {
      var count = 0;
      plays.forEach(function (p) {
        if (String(p.team && p.team.id || "") !== teamId) return;
        var period = Number(p.period && p.period.number || 0);
        if (currentPeriod === 1 ? period !== 1 : period < 2) return;
        var typeText = (p.type && p.type.text) || "";
        var text = p.text || "";
        if (/foul/i.test(typeText + " " + text)) {
          count++;
        }
      });

      var bonusState = count >= 10 ? "DOUBLE_BONUS" : count >= 7 ? "BONUS" : "NONE";
      var foulsToGive = count >= 7 ? 0 : Math.max(0, 7 - count);

      return {
        teamFoulsCurrent: count,
        foulsToGive: foulsToGive,
        bonusState: bonusState
      };
    }

    function calcTimeouts(teamId) {
      var used1H = 0;
      var used2HPlus = 0;
      var seenTimeoutClock = {};

      // Pass 1: standard team timeout plays (exclude Official TV timeouts & Challenge rows)
      plays.forEach(function (p) {
        if (String(p.team && p.team.id || "") !== teamId) return;
        var typeText = (p.type && p.type.text) || "";
        var text = p.text || "";
        if (/official\s*tv|officialtvtimeout/i.test(typeText + " " + text)) return;
        if (/challenge/i.test(typeText + " " + text)) return;
        if (/timeout/i.test(typeText) || /\btimeout\b/i.test(text)) {
          var period = Number(p.period && p.period.number || 1);
          var clock = (p.clock && p.clock.displayValue) || "";
          seenTimeoutClock[period + "|" + clock] = true;
          if (period === 1) used1H++;
          else used2HPlus++;
        }
      });

      // Pass 2: unsuccessful coach's challenge charged with a timeout if not already paired with a timeout play
      plays.forEach(function (p) {
        if (String(p.team && p.team.id || "") !== teamId) return;
        var text = p.text || "";
        if (/charged with a timeout/i.test(text)) {
          var period = Number(p.period && p.period.number || 1);
          var clock = (p.clock && p.clock.displayValue) || "";
          var key = period + "|" + clock;
          if (!seenTimeoutClock[key]) {
            seenTimeoutClock[key] = true;
            if (period === 1) used1H++;
            else used2HPlus++;
          }
        }
      });

      // NCAA Men's Basketball: 4 regulation timeouts, max 3 carry over into 2nd half, +1 per OT
      var remaining;
      if (currentPeriod <= 1) {
        remaining = Math.max(0, 4 - used1H);
      } else {
        var carryOver = Math.min(3, Math.max(0, 4 - used1H));
        var otCount = Math.max(0, currentPeriod - 2);
        remaining = Math.max(0, carryOver + otCount - used2HPlus);
      }

      return { timeoutsRemainingCurrent: remaining };
    }

    var lastPlayObj = plays.length ? plays[plays.length - 1] : null;

    return {
      homeFouls: calcTeamFouls(homeId),
      awayFouls: calcTeamFouls(awayId),
      homeTimeouts: calcTimeouts(homeId),
      awayTimeouts: calcTimeouts(awayId),
      fallbackLastPlayText: formatPlayObject(lastPlayObj)
    };
  }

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

    if (lp.text || lp.shortText) {
      return Promise.resolve(formatPlayObject(lp));
    }

    if (lp.$ref) {
      var refUrl = String(lp.$ref).replace(/^http:\/\//i, "https://");
      return fetchJson(refUrl).then(formatPlayObject).catch(function () {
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
      return "BONUS (1-AND-1)";
    }

    if (bonus === "NONE" || bonus === "NO_BONUS") {
      return "NO BONUS";
    }

    return bonus === "UNKNOWN" ? "—" : bonus.replace(/_/g, " ");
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

    var lastPlay = getLastPlayText(data);

    function teamCard(name, ownFouls, opponentFouls, timeouts, extraClass) {
      var foulCount = ownFouls
        ? numberOrDash(ownFouls.total)
        : "—";

      var foulToGive = ownFouls
        ? numberOrDash(ownFouls.toGive)
        : "—";

      var shootingBonus = opponentFouls
        ? bonusLabel(opponentFouls.bonus)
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
            '<span>SHOOTING BONUS</span>' +
            '<strong>' + esc(shootingBonus) + '</strong>' +
          '</div>' +
          '<div class="sh-ls-fouls-to-give">' +
            'Fouls to give: ' + esc(foulToGive) +
          '</div>' +
        '</div>'
      );
    }

    var resolvedLastPlay = data._lastPlayText || lastPlay;

    var lastPlayHtml =
      '<div class="sh-ls-last-play">' +
        '<span>LAST PLAY</span>' +
        '<strong>' + esc(resolvedLastPlay || "Waiting for play update") + '</strong>' +
      '</div>';

var homeCardHtml = teamCard(homeName, homeFouls, awayFouls, homeTimeouts, homeClass);
    var awayCardHtml = teamCard(awayName, awayFouls, homeFouls, awayTimeouts, awayClass);
    var leftCardHtml = sienaSide === "away" ? awayCardHtml : homeCardHtml;
    var rightCardHtml = sienaSide === "away" ? homeCardHtml : awayCardHtml;

    content.innerHTML =
      '<div class="sh-ls-teams">' +
        leftCardHtml +
        rightCardHtml +
      '</div>' +
       
      lastPlayHtml +

      '<div class="sh-ls-timeout-note">' +
        '*Fouls, shooting bonus, and timeouts are derived from ESPN play-by-play when ESPN’s live situation feed leaves them blank.' +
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
      .catch(function () {
        return {};
      })
      .then(function (data) {
        var needsSummaryFallback = !hasLiveSituationCounts(data);
        var lastPlayPromise = resolveLastPlay(data);
        var summaryPromise = needsSummaryFallback
          ? fetchJson(getSummaryUrl(eventId)).catch(function () { return null; })
          : Promise.resolve(null);

        return Promise.all([lastPlayPromise, summaryPromise]).then(function (results) {
          var lastPlayText = results[0];
          var summary = results[1];

          if (needsSummaryFallback && summary) {
            var derived = computeSituationFromSummary(summary, game);
            if (derived) {
              data.homeFouls = derived.homeFouls;
              data.awayFouls = derived.awayFouls;
              data.homeTimeouts = derived.homeTimeouts;
              data.awayTimeouts = derived.awayTimeouts;
              if (!lastPlayText && derived.fallbackLastPlayText) {
                lastPlayText = derived.fallbackLastPlayText;
              }
            }
          }

          if (!lastPlayText && !hasLiveSituationCounts(data)) {
            throw new Error("ESPN situation and summary play data unavailable");
          }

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
