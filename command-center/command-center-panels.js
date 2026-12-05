
/* SIENAHOOP COMMAND CENTER — PREGAME MATCHUP */
(function () {
  "use strict";

  const ROOT =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";

  const SECTION_ID = "sh-command-pregame";
  const SIENA_ID = "2561";
  let scheduleRetryCount = 0;

  function addStyles() {
    if (document.getElementById("sh-pregame-styles")) return;

    const style = document.createElement("style");
    style.id = "sh-pregame-styles";
    style.textContent = `
      #${SECTION_ID} {
        background: #101812;
        border: 1px solid #b99a45;
        border-radius: 8px;
        color: #f5f1e5;
        margin: 18px 0;
        padding: 18px;
      }
      #${SECTION_ID} .sh-pregame-heading {
        color: #d5b65c;
        font-size: 19px;
        font-weight: 800;
        letter-spacing: 1.5px;
        text-align: center;
        margin-bottom: 16px;
      }
      #${SECTION_ID} .sh-matchup-teams {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        text-align: center;
      }
      #${SECTION_ID} .sh-matchup-team {
        background: #18251c;
        border: 1px solid #344b38;
        border-radius: 7px;
        padding: 14px 8px;
      }
      #${SECTION_ID} .sh-matchup-team img {
        width: 68px;
        height: 68px;
        object-fit: contain;
        display: block;
        margin: 0 auto 8px;
      }
      #${SECTION_ID} .sh-matchup-name {
        font-size: 15px;
        font-weight: 800;
      }
      #${SECTION_ID} .sh-matchup-record {
        color: #d5b65c;
        font-size: 14px;
        margin-top: 5px;
      }
      #${SECTION_ID} .sh-matchup-location {
        text-align: center;
        color: #d5b65c;
        margin: 15px 0 5px;
        font-weight: 700;
      }
      #${SECTION_ID} .sh-matchup-detail {
        text-align: center;
        color: #d5d5d5;
        font-size: 13px;
        margin-top: 5px;
      }
      #${SECTION_ID} .sh-matchup-stats {
        margin-top: 18px;
      }
      #${SECTION_ID} .sh-matchup-stats h4 {
        color: #d5b65c;
        text-align: center;
        margin: 0 0 10px;
      }
      #${SECTION_ID} .sh-matchup-stat {
        display: grid;
        grid-template-columns: 1fr 1.2fr 1fr;
        gap: 6px;
        border-top: 1px solid #344b38;
        padding: 8px 4px;
        text-align: center;
        font-size: 13px;
      }
      #${SECTION_ID} .sh-matchup-stat span:nth-child(2) {
        color: #d5b65c;
        font-weight: 700;
      }
      #${SECTION_ID} .sh-matchup-note {
        color: #bdbdbd;
        font-size: 12px;
        text-align: center;
        margin-top: 12px;
      }
      @media (max-width: 520px) {
        #${SECTION_ID} { padding: 12px; }
        #${SECTION_ID} .sh-matchup-team img {
          width: 52px;
          height: 52px;
        }
        #${SECTION_ID} .sh-matchup-name { font-size: 13px; }
      }
    `;
    document.head.appendChild(style);
  }

  function safeText(value) {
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

  function getTeamId(competitor) {
    return String(
      competitor?.team?.id ||
      competitor?.id ||
      ""
    );
  }

  function getTeamName(competitor) {
    return competitor?.team?.displayName ||
      competitor?.team?.shortDisplayName ||
      competitor?.team?.name ||
      "Team";
  }

  function getRecord(competitor, scheduleCompetitors) {
    const teamId = getTeamId(competitor);

    const scheduleTeam = (scheduleCompetitors || []).find(function (team) {
      return getTeamId(team) === teamId;
    });

    const records = scheduleTeam?.records || [];

    const overall = records.find(function (record) {
      return record.type === "total" ||
        record.name === "overall" ||
        record.name === "Overall";
    }) || records[0];

    return overall?.summary || "Record unavailable";
  }

  function findStat(team, possibleKeys) {
    const groups = team?.statistics || [];

    for (const group of groups) {
      const keys = group.keys || [];
      const names = group.names || [];
      const totals = group.totals || [];

      for (const wanted of possibleKeys) {
        let index = keys.indexOf(wanted);
        if (index < 0) index = names.indexOf(wanted);

        if (index >= 0 && totals[index] != null) {
          return totals[index];
        }
      }
    }

    return null;
  }

  function orderTeams(competitors) {
    const teams = (competitors || []).slice(0, 2);

    if (teams.length < 2) return [];

    /* Preserve the existing Siena-first presentation. */
    const siena = teams.find(team => getTeamId(team) === SIENA_ID);

    if (siena) {
      return [
        siena,
        teams.find(team => team !== siena)
      ];
    }

    /* For other matchups, show the away team first. */
    const away = teams.find(team => team.homeAway === "away");
    const home = teams.find(team => team.homeAway === "home");

    if (away && home) return [away, home];

    return teams;
  }

  function renderMatchup(data, currentGame) {
    const game = data.header?.competitions?.[0];
    if (!game) return;

    const competitors = orderTeams(game.competitors || []);
    if (competitors.length < 2) return;

    const scheduleCompetitors =
      currentGame?.competitions?.[0]?.competitors || [];

    const teamStats = data.boxscore?.teams || [];

    const first = competitors[0];
    const second = competitors[1];

    const firstId = getTeamId(first);
    const secondId = getTeamId(second);

    const firstStats = teamStats.find(team =>
      getTeamId(team) === firstId
    );

    const secondStats = teamStats.find(team =>
      getTeamId(team) === secondId
    );

    const venue =
      data.gameInfo?.venue?.fullName ||
      "Venue information unavailable";

    const date = game.date ? new Date(game.date) : null;

    const dateText = date && !Number.isNaN(date.getTime())
      ? date.toLocaleString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/New_York",
          timeZoneName: "short"
        })
      : "Game time unavailable";

    const statRows = [
      ["Field Goal %", ["fieldGoalPct", "fieldGoalsPercentage"]],
      ["3-Point %", ["threePointFieldGoalPct", "threePointFieldGoalsPercentage"]],
      ["Free Throw %", ["freeThrowPct", "freeThrowsPercentage"]],
      ["Rebounds", ["totalRebounds", "rebounds"]],
      ["Assists", ["assists"]],
      ["Turnovers", ["totalTurnovers", "turnovers"]]
    ];

    let comparison = "";

    if (firstStats && secondStats) {
      comparison = `
        <div class="sh-matchup-stats">
          <h4>TEAM STATISTICAL COMPARISON</h4>
          ${statRows.map(function (row) {
            const left = findStat(firstStats, row[1]);
            const right = findStat(secondStats, row[1]);

            if (left == null && right == null) return "";

            return `
              <div class="sh-matchup-stat">
                <span>${safeText(left ?? "—")}</span>
                <span>${safeText(row[0])}</span>
                <span>${safeText(right ?? "—")}</span>
              </div>`;
          }).join("")}
        </div>`;
    } else {
      comparison = `
        <div class="sh-matchup-note">
          Full team statistical comparison will appear when ESPN makes
          the game statistics available.
        </div>`;
    }

    const panel = document.getElementById(SECTION_ID);
    if (!panel) return;

    function teamCard(team) {
      const info = team.team || {};
      const isHome = team.homeAway === "home";

      return `
        <div class="sh-matchup-team">
          <img src="${safeText(info.logos?.[0]?.href || info.logo || "")}"
               alt="${safeText(getTeamName(team))} logo">
          <div class="sh-matchup-name">${safeText(getTeamName(team))}</div>
          <div class="sh-matchup-record">
            ${safeText(getRecord(team, scheduleCompetitors))}
          </div>
          <div class="sh-matchup-detail">
            ${isHome ? "HOME" : "AWAY"}
          </div>
        </div>`;
    }

    panel.innerHTML = `
      <div class="sh-cc-section-title">PREGAME MATCHUP</div>
      <div class="sh-matchup-teams">
        ${teamCard(first)}
        ${teamCard(second)}
      </div>
      <div class="sh-matchup-location">${safeText(venue)}</div>
      <div class="sh-matchup-detail">${safeText(dateText)}</div>
      ${comparison}
    `;
  }

  function initialize() {
    if (!document.getElementById("sh-command-center")) return;

    addStyles();

    let panel = document.getElementById(SECTION_ID);

    if (!panel) {
      panel = document.createElement("section");
      panel.id = SECTION_ID;
      panel.innerHTML =
        '<div class="sh-cc-section-title">PREGAME MATCHUP</div>' +
        '<div class="sh-matchup-note">Loading matchup information...</div>';

      const scoreboard = document.getElementById("sh-command-scoreboard");

      if (scoreboard) {
        scoreboard.insertAdjacentElement("afterend", panel);
      } else {
        const container = document.getElementById("sh-command-center");
        if (container) container.appendChild(panel);
      }
    }

    const cc = window.SienaHoopCommandCenter;
    const currentGame = cc?.getCurrentGame?.();

    if (!currentGame?.id) {
      const note = panel.querySelector(".sh-matchup-note");

      if (note) {
        note.textContent = "Loading game schedule...";
      }

      if (scheduleRetryCount < 15) {
        scheduleRetryCount++;
        setTimeout(initialize, 1000);
      }

      return;
    }

    scheduleRetryCount = 0;

    fetch(ROOT + "summary?event=" + encodeURIComponent(currentGame.id))
      .then(function (response) {
        if (!response.ok) {
          throw new Error("ESPN summary request failed");
        }
        return response.json();
      })
      .then(function (summary) {
        const latestGame =
          window.SienaHoopCommandCenter?.getCurrentGame?.();

        if (String(latestGame?.id || "") !== String(currentGame.id)) {
          return;
        }

        renderMatchup(summary, currentGame);
      })
      .catch(function (error) {
        console.warn("SienaHoop pregame matchup:", error);

        const note = panel.querySelector(".sh-matchup-note");

        if (note) {
          note.textContent =
            "Matchup information could not be loaded. The rest of the Command Center is unaffected.";
        }
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }

  window.SienaHoopPregameMatchup = {
    refresh: initialize
  };
})();


/* SIENAHOOP — SIENA VS OPPONENT STATISTICAL COMPARISON */
(function () {
  "use strict";

  const SECTION_ID = "sh-command-stat-comparison";

  const ESPN =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=";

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
    ];

 /* Keep current winning streak at the very bottom. */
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

    const scoring = advantageText(
      compare(siena, opponent, "avgPoints"),
      `${sienaName} scores more points per game (${getValue(siena, "avgPoints")} vs. ${getValue(opponent, "avgPoints")}).`,
      `${opponentName} scores more points per game (${getValue(opponent, "avgPoints")} vs. ${getValue(siena, "avgPoints")}).`,
      "Both teams have the same scoring average."
    );

    const rebounding = advantageText(
      compare(siena, opponent, "avgRebounds"),
      `${sienaName} has the rebounding edge (${getValue(siena, "avgRebounds")} vs. ${getValue(opponent, "avgRebounds")} per game).`,
      `${opponentName} has the rebounding edge (${getValue(opponent, "avgRebounds")} vs. ${getValue(siena, "avgRebounds")} per game).`,
      "The teams are even in rebounds per game."
    );

    const shooting = [
      `Field goal percentage: ${sienaName} ${getValue(siena, "fieldGoalPct")}, ${opponentName} ${getValue(opponent, "fieldGoalPct")}.`,
      `Three-point percentage: ${sienaName} ${getValue(siena, "threePointFieldGoalPct")}, ${opponentName} ${getValue(opponent, "threePointFieldGoalPct")}.`
    ].join(" ");

    const ballSecurity = advantageText(
      compare(siena, opponent, "avgTotalTurnovers"),
      `${sienaName} averages fewer turnovers (${getValue(siena, "avgTotalTurnovers")} vs. ${getValue(opponent, "avgTotalTurnovers")}).`,
      `${opponentName} averages fewer turnovers (${getValue(opponent, "avgTotalTurnovers")} vs. ${getValue(siena, "avgTotalTurnovers")}).`,
      "The teams average the same number of turnovers."
    );

    const defense = [
      `Points allowed: ${sienaName} ${getValue(siena, "avgPointsAgainst")}, ${opponentName} ${getValue(opponent, "avgPointsAgainst")}.`,
      `Blocks: ${sienaName} ${getValue(siena, "avgBlocks")}, ${opponentName} ${getValue(opponent, "avgBlocks")}.`,
      `Steals: ${sienaName} ${getValue(siena, "avgSteals")}, ${opponentName} ${getValue(opponent, "avgSteals")}.`
    ].join(" ");

    /* Offensive and defensive efficiency comparison. */
    const sienaORtg = numberValue(
      sienaAdvanced?.OffensiveRating
    );
    const opponentORtg = numberValue(
      opponentAdvanced?.OffensiveRating
    );
    const sienaDRtg = numberValue(
      sienaAdvanced?.DefensiveRating
    );
    const opponentDRtg = numberValue(
      opponentAdvanced?.DefensiveRating
    );

    const offenseResult = compareValues(
      sienaORtg,
      opponentORtg,
      "OffensiveRating"
    );

    const defenseResult = compareValues(
      sienaDRtg,
      opponentDRtg,
      "DefensiveRating"
    );

    const efficiencyParts = [];

    efficiencyParts.push(
      advantageText(
        offenseResult,
        `${sienaName} has the better offensive efficiency (ORtg ${formatAdvanced(sienaAdvanced, "OffensiveRating")} vs. ${formatAdvanced(opponentAdvanced, "OffensiveRating")}).`,
        `${opponentName} has the better offensive efficiency (ORtg ${formatAdvanced(opponentAdvanced, "OffensiveRating")} vs. ${formatAdvanced(sienaAdvanced, "OffensiveRating")}).`,
        "The teams have matching offensive efficiency ratings."
      )
    );

    efficiencyParts.push(
      advantageText(
        defenseResult,
        `${sienaName} has the better defensive efficiency (DRtg ${formatAdvanced(sienaAdvanced, "DefensiveRating")} vs. ${formatAdvanced(opponentAdvanced, "DefensiveRating")}).`,
        `${opponentName} has the better defensive efficiency (DRtg ${formatAdvanced(opponentAdvanced, "DefensiveRating")} vs. ${formatAdvanced(sienaAdvanced, "DefensiveRating")}).`,
        "The teams have matching defensive efficiency ratings."
      )
    );

    const efficiency = efficiencyParts.join(" ");

    /* Pace is contextual, not a win/loss category. */
    const sienaTempo = numberValue(sienaAdvanced?.Tempo);
    const opponentTempo = numberValue(opponentAdvanced?.Tempo);

    let pace = "Pace information is not available from the Advanced Stats feed.";

    if (
      Number.isFinite(sienaTempo) &&
      Number.isFinite(opponentTempo)
    ) {
      const difference = Math.abs(sienaTempo - opponentTempo);

      if (difference < 0.5) {
        pace = `The teams play at a similar pace: ${sienaName} ${formatAdvanced(sienaAdvanced, "Tempo")} and ${opponentName} ${formatAdvanced(opponentAdvanced, "Tempo")} possessions per 40 minutes.`;
      } else if (sienaTempo > opponentTempo) {
        pace = `${sienaName} plays at a faster pace (${formatAdvanced(sienaAdvanced, "Tempo")} vs. ${formatAdvanced(opponentAdvanced, "Tempo")} possessions per 40 minutes). The tempo of this game could be an important factor.`;
      } else {
        pace = `${opponentName} plays at a faster pace (${formatAdvanced(opponentAdvanced, "Tempo")} vs. ${formatAdvanced(sienaAdvanced, "Tempo")} possessions per 40 minutes). Siena's ability to control the tempo could be important.`;
      }
    }

    /*
     * Build a more useful verdict:
     * - where Siena holds statistical advantages
     * - where the opponent has an edge
     * - what the efficiency and pace numbers suggest
     */
    const topSiena = sienaEdges
      .slice(0, 4)
      .map(item => item.label.toLowerCase());

    const topOpponent = opponentEdges
      .slice(0, 4)
      .map(item => item.label.toLowerCase());

    let verdict = "";

    if (topSiena.length) {
      verdict += `${sienaName}'s statistical strengths include ${topSiena.join(", ")}. `;
    } else {
      verdict += `The available numbers do not show a clear statistical advantage for ${sienaName}. `;
    }

    if (topOpponent.length) {
      verdict += `${sienaName} will need to be especially aware of ${opponentName}'s advantages in ${topOpponent.join(", ")}. `;
    } else {
      verdict += `The available comparisons do not reveal a clear statistical advantage for ${opponentName}. `;
    }

    if (
      offenseResult === "siena" ||
      defenseResult === "siena"
    ) {
      verdict += `${sienaName}'s efficiency numbers provide an encouraging part of the matchup. `;
    } else if (
      offenseResult === "opponent" ||
      defenseResult === "opponent"
    ) {
      verdict += `${opponentName}'s efficiency numbers identify an area Siena must address. `;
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

  let retries = 0;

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

    if (!game?.id) {
      if (retries < 15) {
        retries++;
        setTimeout(initialize, 1000);
      }
      return;
    }

    retries = 0;

    Promise.all([
      fetch(ESPN + encodeURIComponent(game.id))
        .then(response => {
          if (!response.ok) {
            throw new Error("ESPN request failed");
          }
          return response.json();
        }),

      loadAdvancedStats().catch(error => {
        console.warn(
          "SienaHoop Advanced Stats:",
          error
        );
        return null;
      })
    ])
      .then(([summary, advancedData]) => {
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

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize,
      { once: true }
    );
  } else {
    initialize();
  }

  window.SienaHoopStatComparison = {
    refresh: initialize
  };
})();

/* ================= NEXT MODULE ================= */

/* SIENAHOOP COMMAND CENTER — RESPONSIVE LAYOUT */
(function () {
  "use strict";

  if (document.getElementById("sh-command-responsive-styles")) return;

  const style = document.createElement("style");
  style.id = "sh-command-responsive-styles";

  style.textContent = `
    /* Keep wide player tables inside the Command Center */
    #sh-command-center #sh-command-player-stats {
      max-width: 100%;
      min-width: 0;
      overflow-x: auto;
    }

    #sh-command-center #sh-command-player-stats table {
      min-width: 620px;
    }

    /* Narrow Command Center layout */
    @media (max-width: 720px) {
      #sh-command-center {
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
      }

      #sh-command-center img {
        max-width: 100%;
        height: auto;
      }

      #sh-command-center #sh-command-stat-comparison .sh-stat-row {
        gap: 6px;
      }

      #sh-command-center #sh-command-game-leaders .sh-leaders-grid {
        grid-template-columns: 1fr;
      }

      #sh-command-center #sh-command-game-leaders .sh-leaders-team {
        width: 100%;
        box-sizing: border-box;
      }

      #sh-command-center #sh-command-player-stats table {
        min-width: 620px;
      }
}
    /* Small phone layout */
    @media (max-width: 480px) {
      #sh-command-center {
        padding: 0 4px;
      }

      #sh-command-center h2,
      #sh-command-center h3 {
        font-size: 16px;
      }

      #sh-command-center #sh-command-scoreboard {
        padding: 10px;
      }

      #sh-command-center #sh-command-stat-comparison {
        padding: 10px;
      }

      #sh-command-center #sh-command-game-leaders {
        padding: 10px;
      }

      #sh-command-center #sh-command-player-stats {
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
    }
  `;

  document.head.appendChild(style);
})();


/*#######################################*/

/* SIENAHOOP COMMAND CENTER — PLAYERS TO WATCH */
(function () {
  "use strict";

  const ID = "sh-command-players-to-watch";
  const API = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byathlete?region=us&lang=en&season=2027&seasontype=2&isqualified=true&limit=50&conference=13&sort=offensive.avgPoints%3Adesc";

  let loadedGame = "";
  let loadingGame = "";
  let playerDataPromise = null;
  let retries = 0;

  function safe(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function getStat(player, categoryName, statName) {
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

  async function getPlayers() {
    if (playerDataPromise) return playerDataPromise;

    playerDataPromise = (async function () {
      const first = await fetch(API).then(r => {
        if (!r.ok) throw new Error("ESPN leaderboard request failed");
        return r.json();
      });

      window.__shPlayerStatDefinitions = first.categories || [];

      const pages = Number(first.pagination?.pages || 1);
      const requests = [];

      for (let p = 2; p <= pages; p++) {
        requests.push(
          fetch(API + "&page=" + p).then(r => {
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
      playerDataPromise = null;
      throw error;
    });

    return playerDataPromise;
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

    loadingGame = gameId;

    try {
      const players = await getPlayers();

      if (String(window.SienaHoopCommandCenter
        ?.getCurrentGame?.()?.id || "") !== gameId) return;

      const panel = createPanel();
      if (!panel) return;

      panel.innerHTML = `
        <div class="sh-pw-title">PLAYERS TO WATCH</div>
        <div class="sh-pw-subtitle">SEASON SCORING LEADERS · POINTS · REBOUNDS · ASSISTS</div>
        <div class="sh-pw-teams">
          ${renderTeam(siena.team?.shortDisplayName || siena.team?.displayName || "Siena", "2561", players)}
          ${renderTeam(opponent.team?.shortDisplayName || opponent.team?.displayName || "Opponent", String(opponent.team?.id || opponent.id || ""), players)}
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

    if (!game?.id) {
      if (retries++ < 15) setTimeout(refresh, 1000);
      return;
    }

    retries = 0;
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

  function initialize() {
    refresh();
    setInterval(refresh, 15000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }

  window.SienaHoopPlayersToWatch = { refresh };
})();



/* =========================================================
   SIENAHOOP — PREGAME INTELLIGENCE CENTER
   Adds:
   1. Three Keys to Victory
   2. Series History
   3. Last Five Games
   4. First Five Minutes

   Uses the existing Command Center and ESPN data.
   Does not replace JS1 or JS2.
   ========================================================= */

(function () {
  "use strict";

  if (window.SienaHoopPregameIntelligence) return;

  const ESPN =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/";

  const SIENA_ID = "2561";
  const SEASON = "2027";

  const IDS = {
    keys: "sh-pregame-keys",
    series: "sh-pregame-series",
    recent: "sh-pregame-last-five",
    opening: "sh-pregame-first-five"
  };

  let activeGameId = "";
  let refreshTimer = null;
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

    /* Keep the pregame reading order consistent. */
    if (comparison && players && players.previousElementSibling !== comparison) {
      comparison.insertAdjacentElement("afterend", players);
    }

    let anchor = players || comparison ||
      document.getElementById("sh-command-pregame");

    if (!anchor) return;

    /* First Five Minutes now follows Three Keys immediately. */
    const definitions = [
      [IDS.keys, "THREE KEYS TO VICTORY", "THE MATCHUP PLAN"],
      [IDS.opening, "FIRST FIVE MINUTES", "THE OPENING-MINUTES GAME PLAN"],
      [IDS.series, "SERIES HISTORY", "THE TEAMS' HEAD-TO-HEAD RECORD"],
      [IDS.recent, "LAST FIVE GAMES", "RECENT TEAM FORM"]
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
      const lastSeason = 2027;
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
          and postseason games from 2000 through 2027. This does not
          establish a complete all-time record if earlier records are
          unavailable from ESPN.
        </div>`;
    }

    const wins = completed.filter(game => game.result === "W").length;
    const losses = completed.filter(game => game.result === "L").length;
    const ties = completed.filter(game => game.result === "T").length;

    return `
      <div class="sh-pi-series-summary">
        <div class="sh-pi-series-record">
          <strong>${safe(sienaName)}</strong>
          <span>${wins}-${losses}${ties ? "-" + ties : ""}</span>
          <strong>${safe(opponentName)}</strong>
        </div>
        <div class="sh-pi-history-caveat">
          ESPN-recorded meetings found from 2000 through 2027,
          including available postseason games. Earlier meetings
          may not be included in ESPN's schedule archive.
        </div>
      </div>
      <div class="sh-pi-game-list">
        ${completed.map(game => `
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
          </div>
        `).join("")}
      </div>`;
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
        fetch(ESPN + "summary?event=" + encodeURIComponent(gameId))
          .then(response => {
            if (!response.ok) throw new Error("Game summary request failed");
            return response.json();
          }),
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

  function initialize() {
    createSections();
    refresh();

    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(refresh, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }

  window.SienaHoopPregameIntelligence = {
    refresh: refresh
  };

})();


