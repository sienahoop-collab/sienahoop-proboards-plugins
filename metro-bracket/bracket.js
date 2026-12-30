(function () {
  "use strict";

  // Dedicated Google Apps Script Web App URL (SEPARATE from SienaHoop Pick'em!)
  var ENDPOINT = "https://script.google.com/macros/s/AKfycbxsofYBAnuPd3qwB8DxvogN4m0LQAzZca14QoqFaT5YDAuQxrAjD4S755hQ8Bq2Yz84/exec";
  var CHALK_BREAKER_BONUS = 15;
  var DOWNSTREAM = {
    g1: ["g3", "g7", "g9"],
    g2: ["g5", "g8", "g9"],
    g3: ["g7", "g9"],
    g4: ["g7", "g9"],
    g5: ["g8", "g9"],
    g6: ["g8", "g9"],
    g7: ["g9"],
    g8: ["g9"],
    g9: []
  };

  if (window.shBracketLoaded) return;
  window.shBracketLoaded = true;

  var state = {
    config: null,
    teams: [],
    games: [],
    results: { winners: {}, scores: {}, finalTiebreakers: null },
    standings: [],
    standingsByDay: { day1: [], day2: [], day3: [], all: [] },
    entries: [],
    myBracket: null,
    draftPicks: {},
    chalkBreakerTeamId: "",
    tbTotal: "",
    tbMargin: "",
    tbThreePointers: "",
    activeView: "picks",
    activeDay: "all",
    bracketMode: "my",
    compareA: "",
    compareB: "",
    inspectedMemberId: null,
    isSubmitting: false,
    isRefreshing: false,
    lastUpdatedAt: "",
    showValidationErrors: false,
    statusMessage: null
  };

  var jsonpSeq = 0;

  function findPanel() {
    return document.getElementById("sh-bracket");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function getBracketMember() {
    try {
      if (typeof proboards === "undefined" || typeof proboards.data !== "function") return null;
      var user = proboards.data("user");
      if (!user || Number(user.is_logged_in) !== 1) return null;
      return {
        id: String(user.id),
        username: user.username || "",
        displayName: user.name || user.username || "Member"
      };
    } catch (e) {
      return null;
    }
  }

  function csvCell(value) {
    return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
  }

  function downloadCsv(filename, rows) {
    var csv = rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n");
    var blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function requestJsonp(action, params) {
    return new Promise(function (resolve, reject) {
      var cb = "shBracketCb" + (++jsonpSeq);
      var script = document.createElement("script");
      var done = false;
      var timer = window.setTimeout(function () {
        finish(new Error("Bracket request timed out."));
      }, 15000);

      function finish(err, data) {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        try { delete window[cb]; } catch (ignore) {}
        script.remove();
        if (err) reject(err);
        else resolve(data);
      }

      window[cb] = function (data) { finish(null, data); };
      script.onerror = function () { finish(new Error("Unable to load bracket data.")); };

      var query = ["action=" + encodeURIComponent(action), "callback=" + encodeURIComponent(cb)];
      Object.keys(params || {}).forEach(function (k) {
        query.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])));
      });
      script.src = ENDPOINT + "?" + query.join("&");
      document.head.appendChild(script);
    });
  }

  function postAction(payload) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? window.setTimeout(function () { controller.abort(); }, 18000) : null;
    var options = {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload)
    };
    if (controller) options.signal = controller.signal;

    return fetch(ENDPOINT, options).then(function (res) {
      if (timer) window.clearTimeout(timer);
      return res.text().then(function (text) {
        if (!res.ok) {
          throw new Error("Server returned HTTP " + res.status + ". Please try again.");
        }
        try {
          return JSON.parse(text);
        } catch (parseErr) {
          throw new Error("Server returned an unexpected response (check Apps Script deployment access & re-deploy New Version).");
        }
      });
    }).catch(function (err) {
      if (timer) window.clearTimeout(timer);
      if (err && err.name === "AbortError") {
        throw new Error("Request timed out talking to Google Sheets. Please try again.");
      }
      throw err;
    });
  }

  // Exact two-step challenge handshake matching SienaHoop Pick'em
  function requestChallenge(member) {
    return postAction({
      action: "getChallenge",
      memberId: String(member.id),
      username: String(member.username)
    }).then(function (data) {
      if (!data || data.success !== true || !/^[a-f0-9]{64}$/i.test(data.challenge || "")) {
        throw new Error((data && data.message) || "Invalid security challenge returned.");
      }
      return data.challenge;
    });
  }

  function submitBracketToServer(member, payload, onStep) {
    if (typeof onStep === "function") onStep("Step 1 of 2: Requesting security challenge...");
    return requestChallenge(member).then(function (challenge) {
      if (typeof onStep === "function") onStep("Step 2 of 2: Saving your bracket to Google Sheets...");
      return postAction({
        action: "submitBracket",
        memberId: String(member.id),
        username: String(member.username),
        challenge: challenge,
        picks: payload.picks,
        chalkBreakerTeamId: payload.chalkBreakerTeamId,
        totalPoints: payload.totalPoints,
        margin: payload.margin,
        threePointers: payload.threePointers
      });
    });
  }

  function teamById(id) {
    for (var i = 0; i < state.teams.length; i++) {
      if (state.teams[i].id === id) return state.teams[i];
    }
    return null;
  }

  function teamBySeed(seed) {
    for (var i = 0; i < state.teams.length; i++) {
      if (Number(state.teams[i].seed) === Number(seed)) return state.teams[i];
    }
    return null;
  }

  function teamLabel(id) {
    var t = teamById(id);
    return t ? "#" + t.seed + " " + t.name : "TBD";
  }

  function resolveMatchup(game, picks) {
    function slot(s) {
      if (s.type === "seed") return teamBySeed(s.seed);
      return picks[s.gameId] ? teamById(picks[s.gameId]) : null;
    }
    return { a: slot(game.slotA), b: slot(game.slotB) };
  }

  function isWholeNumberInRange(raw, min, max) {
    var s = String(raw == null ? "" : raw).trim();
    if (!/^-?[0-9]+$/.test(s)) return false;
    var n = Number(s);
    return n >= min && n <= max;
  }

  function getValidationSummary() {
    var missingGames = [];
    state.games.forEach(function (g) {
      if (!state.draftPicks[g.id]) missingGames.push(g);
    });
    var missingFields = {};
    var messages = [];

    if (missingGames.length > 0) {
      messages.push("Pick all 9 matchups (missing: " + missingGames.map(function (g) { return g.roundLabel; }).join(", ") + ")");
    }
    if (!state.chalkBreakerTeamId || state.chalkBreakerTeamId === "siena") {
      missingFields.cb = true;
      messages.push("Chalk Breaker non-Siena team");
    }
    if (!isWholeNumberInRange(state.tbTotal, 70, 240)) {
      missingFields.total = true;
      messages.push("TB1 Total Points (whole number 70–240)");
    }
    if (!isWholeNumberInRange(state.tbMargin, 1, 50)) {
      missingFields.margin = true;
      messages.push("TB2 Winning Margin (whole number 1–50)");
    }
    if (!isWholeNumberInRange(state.tbThreePointers, 0, 45)) {
      missingFields.threes = true;
      messages.push("TB3 Total 3-Pointers (whole number 0–45)");
    }

    var bonusDone = (missingFields.cb ? 0 : 1) +
      (missingFields.total ? 0 : 1) +
      (missingFields.margin ? 0 : 1) +
      (missingFields.threes ? 0 : 1);

    return {
      valid: messages.length === 0,
      missingGames: missingGames,
      missingFields: missingFields,
      messages: messages,
      pickedCount: state.games.length - missingGames.length,
      bonusDone: bonusDone
    };
  }

  function setStatusMessage(type, text) {
    state.statusMessage = text ? { type: type || "info", text: text } : null;
    var msg = document.getElementById("sh-bracket-msg");
    if (!msg) return;
    if (!state.statusMessage) {
      msg.hidden = true;
      msg.className = "sh-status-box";
      msg.textContent = "";
      return;
    }
    msg.hidden = false;
    msg.className = "sh-status-box is-" + state.statusMessage.type;
    msg.textContent = state.statusMessage.text;
  }

  function syncDraftFormValues() {
    var cbEl = document.getElementById("sh-cb-team");
    var totEl = document.getElementById("sh-tb-total");
    var marEl = document.getElementById("sh-tb-margin");
    var thrEl = document.getElementById("sh-tb-threes");
    if (cbEl) state.chalkBreakerTeamId = cbEl.value;
    if (totEl) state.tbTotal = totEl.value.trim();
    if (marEl) state.tbMargin = marEl.value.trim();
    if (thrEl) state.tbThreePointers = thrEl.value.trim();
  }

  function formatSavedTimestamp(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function setPick(gameId, teamId) {
    if (state.config && state.config.locked) return;
    syncDraftFormValues();
    var prev = state.draftPicks[gameId];
    state.draftPicks[gameId] = teamId;
    if (prev && prev !== teamId) {
      (DOWNSTREAM[gameId] || []).forEach(function (dId) {
        if (state.draftPicks[dId] === prev) delete state.draftPicks[dId];
      });
    }
    renderPicksView();
  }

  function isContestLocked() {
    return Boolean(state.config && state.config.locked);
  }

  var clearConfirmTimer = null;

  function ensureLayoutElements() {
    var panel = findPanel();
    if (!panel) return;

    // 1. Self-heal status bar if older bracket.html lacks .sh-status-left / #sh-bracket-refresh
    var statusBar = panel.querySelector(".sh-bracket-status");
    if (statusBar && !statusBar.querySelector("#sh-bracket-refresh")) {
      var oldDot = statusBar.querySelector(".sh-bracket-status-dot");
      var oldText = document.getElementById("sh-bracket-status-text");
      var currentText = oldText ? oldText.textContent : "LOADING CONTEST...";
      statusBar.innerHTML =
        '<div class="sh-status-left">' +
          '<span class="sh-bracket-status-dot"></span>' +
          '<span id="sh-bracket-status-text">' + escapeHtml(currentText) + '</span>' +
        '</div>' +
        '<div class="sh-status-right">' +
          '<span id="sh-bracket-updated" class="sh-bracket-updated"></span>' +
          '<button type="button" id="sh-bracket-refresh" class="sh-refresh-btn">Refresh</button>' +
        '</div>';
      if (oldDot && oldDot.parentNode === statusBar) oldDot.remove();
    }

    // 2. Ensure Winner Banner sits right above the Watch Strip
    var strip = document.getElementById("sh-bracket-watch-strip");
    if (strip && !document.getElementById("sh-bracket-winner-banner")) {
      var wb = document.createElement("div");
      wb.id = "sh-bracket-winner-banner";
      wb.className = "sh-winner-banner";
      wb.hidden = true;
      strip.parentNode.insertBefore(wb, strip);
    }

    // 3. Ensure Tournament Honorable Mentions sits right below the Watch Strip (near top, above tabs)
    if (strip && !document.getElementById("sh-bracket-honorable-mentions")) {
      var hm = document.createElement("div");
      hm.id = "sh-bracket-honorable-mentions";
      hm.className = "sh-awards-section";
      hm.hidden = true;
      strip.insertAdjacentElement("afterend", hm);
    }
  }

  function renderHonorableMentions() {
    var box = document.getElementById("sh-bracket-honorable-mentions");
    if (!box || !state.config) return;
    var awards = (state.config.summary && state.config.summary.awards) || [];
    if (!isContestLocked() || !awards.length) {
      box.hidden = true;
      return;
    }
    box.innerHTML =
      '<h4>Tournament Honorable Mentions</h4>' +
      '<div class="sh-awards-grid">' +
        awards.map(function (a) {
          return (
            '<div class="sh-award-card">' +
              '<div class="sh-award-title">' + escapeHtml(a.title) + '</div>' +
              '<div class="sh-award-winner">' + escapeHtml(a.winner) + '</div>' +
              '<div class="sh-award-detail">' + escapeHtml(a.detail) + '</div>' +
            '</div>'
          );
        }).join("") +
      '</div>';
    box.hidden = false;
  }

  function renderWatchStrip() {
    var strip = document.getElementById("sh-bracket-watch-strip");
    if (!strip || !state.config) return;
    var s = state.config.summary || {};
    var upset = s.biggestUpsetOverall
      ? "#" + s.biggestUpsetOverall.winnerSeed + " " + s.biggestUpsetOverall.winnerName +
        " over #" + s.biggestUpsetOverall.loserSeed
      : (isContestLocked() ? "None yet" : "Unlocks at tip-off");
    strip.hidden = false;
    strip.innerHTML =
      '<div class="sh-watch-card"><div class="sh-watch-label">Siena Watch</div>' +
        '<div class="sh-watch-value">' + escapeHtml((s.sienaChampPct || 0) + "%") + '</div>' +
        '<div class="sh-watch-sub">' + escapeHtml((s.sienaChampCount || 0) + " of " + (s.totalEntries || 0) + " picked Siena") + '</div></div>' +
      '<div class="sh-watch-card"><div class="sh-watch-label">Perfect Bracket Watch</div>' +
        '<div class="sh-watch-value">' + escapeHtml(s.perfectCount != null ? s.perfectCount : "—") + '</div>' +
        '<div class="sh-watch-sub">' + escapeHtml(isContestLocked() ? "Brackets still unblemished" : "Tracks once R1 tips") + '</div></div>' +
      '<div class="sh-watch-card"><div class="sh-watch-label">Biggest Upset Called</div>' +
        '<div class="sh-watch-value">' + escapeHtml(upset) + '</div>' +
        '<div class="sh-watch-sub">' + escapeHtml(s.biggestUpsetOverall ? s.biggestUpsetOverall.callerCount + " called (+" + s.biggestUpsetOverall.seedDiff + " diff)" : "Largest seed diff hit") + '</div></div>' +
      '<div class="sh-watch-card"><div class="sh-watch-label">Bracket Busts</div>' +
        '<div class="sh-watch-value">' + escapeHtml(s.bustedCount != null ? s.bustedCount : "—") + '</div>' +
        '<div class="sh-watch-sub">Champion pick eliminated</div></div>';
  }

  function getEliminatedTeamsMap() {
    var map = {};
    var winners = (state.results && state.results.winners) || {};
    state.games.forEach(function (g) {
      var w = winners[g.id];
      if (!w) return;
      var m = resolveMatchup(g, winners);
      if (m.a && m.a.id !== w) map[m.a.id] = true;
      if (m.b && m.b.id !== w) map[m.b.id] = true;
    });
    return map;
  }

  function renderWinnerBanner() {
    var banner = document.getElementById("sh-bracket-winner-banner");
    if (!banner || !state.config) return;
    var locked = isContestLocked();
    var allStandings = (state.standingsByDay && state.standingsByDay.all) || state.standings || [];
    var winnersObj = (state.results && state.results.winners) || {};
    var decidedCount = Object.keys(winnersObj).length;
    var isFinal = Boolean(winnersObj.g9);

    if (!locked || !allStandings.length || decidedCount === 0) {
      banner.hidden = true;
      return;
    }

    var topRank = allStandings[0].rank;
    var leaders = allStandings.filter(function (s) { return s.rank === topRank; });
    var leaderNames = leaders.map(function (s) { return s.username; }).join(", ");
    var topPts = leaders[0].points;
    var sub = "";

    if (isFinal) {
      if (leaders.length === 1 && allStandings.length > 1 && allStandings[1].points === topPts) {
        sub = "Won on tiebreaker over " + allStandings[1].username + " (" + (leaders[0].tiebreakerNote || "closest TB") + ").";
      } else if (leaders.length > 1) {
        sub = "Co-champions tied on points and all tiebreakers!";
      } else {
        sub = "Final Champion: " + teamLabel(winnersObj.g9) +
          (state.results.scores && state.results.scores.g9 ? " (" + state.results.scores.g9 + ")" : "") +
          (leaders[0].championId ? " · Picked " + teamLabel(leaders[0].championId) : "");
      }
      banner.innerHTML =
        '<div class="sh-winner-eyebrow">' + (leaders.length > 1 ? "2027 Metro Bracket Co-Champions" : "2027 Metro Bracket Champion") + '</div>' +
        '<div class="sh-winner-title">' + escapeHtml(leaderNames) + ' &mdash; ' + escapeHtml(topPts) + ' pts</div>' +
        '<div class="sh-winner-sub">' + escapeHtml(sub) + '</div>';
    } else {
      sub = (leaders.length > 1 ? leaders.length + "-way tie" : "Sole leader") +
        " · Max possible: " + leaders[0].maxPossible + " pts · " + decidedCount + " of 9 games final";
      banner.innerHTML =
        '<div class="sh-winner-eyebrow">' + (leaders.length > 1 ? "Current Co-Leaders" : "Current Leader") + '</div>' +
        '<div class="sh-winner-title">' + escapeHtml(leaderNames) + ' &mdash; ' + escapeHtml(topPts) + ' pts</div>' +
        '<div class="sh-winner-sub">' + escapeHtml(sub) + '</div>';
    }
    banner.hidden = false;
  }

  function renderGameCard(game, picks, readOnly, mode, eliminatedMap) {
    var m = resolveMatchup(game, picks);
    var chosen = picks[game.id] || "";
    var officialWinner = (state.results.winners && state.results.winners[game.id]) || "";
    var scoreText = (state.results.scores && state.results.scores[game.id]) || "";

    function btn(team) {
      if (!team) {
        return '<button type="button" class="sh-team-btn" disabled><span>TBD</span></button>';
      }
      var cls = ["sh-team-btn"];
      var tag = "";
      var isTeamEliminated = Boolean(eliminatedMap && eliminatedMap[team.id]);

      if (mode === "official") {
        if (officialWinner === team.id) {
          cls.push("is-correct");
          tag = "WIN";
        } else if (officialWinner) {
          cls.push("is-busted");
          tag = "OUT";
        }
      } else {
        if (chosen === team.id) {
          if (officialWinner) {
            cls.push(officialWinner === team.id ? "is-correct" : "is-busted");
            tag = officialWinner === team.id ? "&#10003;" : "OUT";
          } else if (isTeamEliminated) {
            // Carry red/crossed-out elimination through future rounds!
            cls.push("is-busted");
            tag = "OUT";
          } else {
            cls.push("is-picked");
            tag = "&#10003;";
          }
        } else if (officialWinner === team.id) {
          tag = "WIN";
        } else if (officialWinner || isTeamEliminated) {
          cls.push("is-busted");
          tag = "OUT";
        }
      }

      return (
        '<button type="button" class="' + cls.join(" ") + '"' +
          (readOnly ? " disabled" : ' data-sh-game="' + escapeHtml(game.id) + '" data-sh-team="' + escapeHtml(team.id) + '"') + '>' +
          '<span><span class="sh-seed">#' + escapeHtml(team.seed) + '</span>' + escapeHtml(team.name) + '</span>' +
          '<span>' + tag + '</span>' +
        '</button>'
      );
    }

    var actualNote = "";
    if (mode !== "official" && officialWinner && (chosen !== officialWinner || !m.a || !m.b)) {
      actualNote = '<div class="sh-actual-note">Actual: ' + escapeHtml(teamLabel(officialWinner)) +
        (scoreText ? " (" + escapeHtml(scoreText) + ")" : "") + '</div>';
    } else if (officialWinner && scoreText) {
      actualNote = '<div class="sh-actual-note">Final: ' + escapeHtml(teamLabel(officialWinner)) + " &middot; " + escapeHtml(scoreText) + '</div>';
    }

    var isMissing = state.showValidationErrors && !readOnly && !chosen;
    return (
      '<div class="sh-game-card' + (game.id === "g9" ? " is-champ" : "") + (isMissing ? " is-missing" : "") + '">' +
        '<div class="sh-game-meta"><span>' + escapeHtml(game.roundLabel) + '</span>' +
          (scoreText ? '<span class="sh-game-score">' + escapeHtml(scoreText) + '</span>' : '<span>' + escapeHtml(game.points) + ' pts</span>') +
        '</div>' +
        btn(m.a) + btn(m.b) + actualNote +
      '</div>'
    );
  }

  function renderPicksView() {
    var root = document.getElementById("sh-bracket-view-picks");
    if (!root || !state.games.length) return;
    var locked = isContestLocked();
    var byId = {};
    state.games.forEach(function (g) { byId[g.id] = g; });
    var check = getValidationSummary();
    var hasSaved = Boolean(state.myBracket && state.myBracket.memberId);
    var eliminatedMap = getEliminatedTeamsMap();
    var isOfficialMode = state.bracketMode === "official";
    var displayPicks = isOfficialMode ? (state.results.winners || {}) : state.draftPicks;
    var boardReadOnly = locked || isOfficialMode;
    var hasAnyResult = Object.keys(state.results.winners || {}).length > 0;

    var savedBanner = hasSaved
      ? '<div class="sh-saved-banner"><strong>Saved Bracket on File:</strong> ' +
        'Champion ' + escapeHtml(teamLabel(state.myBracket.picks && state.myBracket.picks.g9)) +
        (state.myBracket.submittedAt ? ' &middot; Saved ' + escapeHtml(formatSavedTimestamp(state.myBracket.submittedAt)) : '') +
        (state.myBracket.editCount ? ' &middot; Revision #' + escapeHtml(state.myBracket.editCount) : '') +
        (locked ? '' : ' &mdash; Change any pick or tiebreaker and click <strong>Update Bracket</strong> anytime before lock.') +
        '</div>'
      : '';

    var completionBar = locked
      ? ''
      : '<div class="sh-completion-bar">' +
          '<span><strong>Matchups Picked:</strong> ' + check.pickedCount + ' of ' + state.games.length + '</span>' +
          '<span><strong>Bonus &amp; Tiebreakers:</strong> ' + check.bonusDone + ' of 4</span>' +
          '<span>' + (check.valid ? 'Ready to submit!' : 'All fields marked <span class="sh-required">*</span> are required') + '</span>' +
        '</div>';

    var modeBar = (locked || hasAnyResult)
      ? '<div class="sh-bracket-mode-bar">' +
          '<div class="sh-bracket-mode-btns">' +
            '<button type="button" class="sh-btn-secondary' + (!isOfficialMode ? " is-active" : "") + '" data-sh-bmode="my">My Bracket (Graded)</button>' +
            '<button type="button" class="sh-btn-secondary' + (isOfficialMode ? " is-active" : "") + '" data-sh-bmode="official">Official Live Results</button>' +
          '</div>' +
          '<span class="sh-entry-note" style="margin:0;">' + (isOfficialMode ? "Showing actual Atlantic City tournament results &amp; final scores." : "Red/crossed-out = eliminated; check Actual line below any missed pick.") + '</span>' +
        '</div>'
      : '';

    var html = savedBanner + completionBar + modeBar +
      '<div class="sh-bracket-grid">' +
        '<div class="sh-bracket-col"><div class="sh-round-title">R1 &middot; Mar 4 (10)</div>' + renderGameCard(byId.g1, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">QF &middot; Mar 6 (20)</div>' + renderGameCard(byId.g3, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + renderGameCard(byId.g4, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">Semis &amp; Final</div>' +
          renderGameCard(byId.g7, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) +
          renderGameCard(byId.g9, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) +
          renderGameCard(byId.g8, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) +
        '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">QF &middot; Mar 6 (20)</div>' + renderGameCard(byId.g5, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + renderGameCard(byId.g6, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">R1 &middot; Mar 4 (10)</div>' + renderGameCard(byId.g2, displayPicks, boardReadOnly, state.bracketMode, eliminatedMap) + '</div>' +
      '</div>';

    var nonSienaOpts = ['<option value="">Choose non-Siena team...</option>'].concat(
      state.teams.filter(function (t) { return t.id !== "siena"; }).map(function (t) {
        return '<option value="' + escapeHtml(t.id) + '"' + (state.chalkBreakerTeamId === t.id ? " selected" : "") + '>#' +
          escapeHtml(t.seed) + " " + escapeHtml(t.name) + '</option>';
      })
    ).join("");

    var submitLabel = state.isSubmitting
      ? "Saving..."
      : (hasSaved ? "Update Bracket" : "Submit Bracket");

    var statusCls = state.statusMessage ? "sh-status-box is-" + state.statusMessage.type : "sh-status-box";
    var statusText = state.statusMessage ? escapeHtml(state.statusMessage.text) : "";

    html +=
      '<div class="sh-entry-panel">' +
        '<h3>Chalk Breaker Bonus &amp; 3-Tier Tiebreaker</h3>' +
        '<p class="sh-entry-note" style="margin:0 0 8px;">Fields marked <span class="sh-required">*</span> are required before submitting. You can return and update your saved bracket anytime before the deadline.</p>' +
        '<div class="sh-form-grid">' +
          '<div><label for="sh-cb-team">Chalk Breaker (+15 pts)<span class="sh-required">*</span></label>' +
            '<select id="sh-cb-team" required' + (state.showValidationErrors && check.missingFields.cb ? ' class="is-missing"' : '') + (locked ? " disabled" : "") + '>' + nonSienaOpts + '</select>' +
            '<span class="sh-field-hint">1 non-Siena team to reach Semifinals</span></div>' +
          '<div><label for="sh-tb-total">TB1: Champ Total Pts<span class="sh-required">*</span></label>' +
            '<input id="sh-tb-total" type="number" min="70" max="240" step="1" required' + (state.showValidationErrors && check.missingFields.total ? ' class="is-missing"' : '') + ' value="' + escapeHtml(state.tbTotal) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 139">' +
            '<span class="sh-field-hint">Whole number, 70&ndash;240</span></div>' +
          '<div><label for="sh-tb-margin">TB2: Winning Margin<span class="sh-required">*</span></label>' +
            '<input id="sh-tb-margin" type="number" min="1" max="50" step="1" required' + (state.showValidationErrors && check.missingFields.margin ? ' class="is-missing"' : '') + ' value="' + escapeHtml(state.tbMargin) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 7">' +
            '<span class="sh-field-hint">Whole number, 1&ndash;50</span></div>' +
          '<div><label for="sh-tb-threes">TB3: Total 3-Pointers<span class="sh-required">*</span></label>' +
            '<input id="sh-tb-threes" type="number" min="0" max="45" step="1" required' + (state.showValidationErrors && check.missingFields.threes ? ' class="is-missing"' : '') + ' value="' + escapeHtml(state.tbThreePointers) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 16">' +
            '<span class="sh-field-hint">Whole number, 0&ndash;45</span></div>' +
        '</div>' +
        '<div class="sh-toolbar" style="margin-top:14px;">' +
          (locked
            ? '<span class="sh-entry-note">Entries are locked. Your saved bracket is shown in read-only mode.</span>'
            : '<button type="button" class="sh-btn-primary" id="sh-bracket-submit"' + (state.isSubmitting ? " disabled" : "") + '>' + submitLabel + '</button>' +
              '<button type="button" class="sh-btn-clear" id="sh-bracket-clear"' + (state.isSubmitting ? " disabled" : "") + '>Clear / Start Over</button>') +
          '<button type="button" class="sh-btn-secondary" id="sh-download-my-bracket"' + (hasSaved ? "" : " disabled") + '>Download My Saved Bracket (CSV)</button>' +
        '</div>' +
        '<div id="sh-bracket-msg" class="' + statusCls + '" role="status" aria-live="polite"' + (state.statusMessage ? "" : " hidden") + '>' + statusText + '</div>' +
      '</div>';

    root.innerHTML = html;
  }

  function renderStandingsView() {
    var root = document.getElementById("sh-bracket-view-standings");
    if (!root) return;
    var locked = isContestLocked();
    var rows = state.standings.map(function (r) {
      var rankLabel = r.displayRank || String(r.rank);
      var tbNote = (locked && state.activeDay === "all" && r.tiebreakerNote)
        ? '<span class="sh-tb-sub">' + escapeHtml(r.tiebreakerNote) + '</span>'
        : '';
      return (
        '<tr>' +
          '<td><strong>' + escapeHtml(rankLabel) + '</strong></td>' +
          '<td><strong>' + escapeHtml(r.username) + '</strong>' + (r.isPerfect && locked ? ' &middot; PERFECT' : '') + tbNote + '</td>' +
          '<td>' + escapeHtml(locked ? teamLabel(r.championId) : "Hidden until lock") + (r.championEliminated ? ' (OUT)' : '') + '</td>' +
          '<td>' + escapeHtml(r.points) + '</td>' +
          '<td>' + escapeHtml(r.maxPossible) + '</td>' +
          '<td>' + escapeHtml(locked ? r.tbTotal : "—") + '</td>' +
          '<td>' + escapeHtml(locked ? r.tbMargin : "—") + '</td>' +
          '<td>' + escapeHtml(locked ? r.tbThreePointers : "—") + '</td>' +
          '<td>' + escapeHtml(r.chalkBreakerStatus || "Pending") + '</td>' +
        '</tr>'
      );
    }).join("");

    function dayBtn(key, label) {
      return '<button type="button" class="sh-btn-secondary' + (state.activeDay === key ? " is-active" : "") + '" data-sh-day="' + key + '">' + label + '</button>';
    }

    var tbBanner = state.results.finalTiebreakers
      ? '<p class="sh-entry-note"><strong>Official Championship Tiebreakers:</strong> TB1 Total ' +
        escapeHtml(state.results.finalTiebreakers.totalPoints) + ' &middot; TB2 Margin ' +
        escapeHtml(state.results.finalTiebreakers.margin) + ' &middot; TB3 3-Pointers ' +
        escapeHtml(state.results.finalTiebreakers.threePointers) + '</p>'
      : '';

    root.innerHTML =
      '<div class="sh-toolbar">' +
        dayBtn("day1", "Day 1 (R1)") +
        dayBtn("day2", "Day 2 (QF)") +
        dayBtn("day3", "Day 3 (SF)") +
        dayBtn("all", "Overall / Final") +
        '<button type="button" class="sh-btn-secondary" id="sh-download-community"' + (locked ? "" : " disabled") + '>Download Community Brackets (CSV)</button>' +
      '</div>' +
      tbBanner +
      '<div class="sh-table-wrap"><table class="sh-table">' +
        '<thead><tr><th>Rank</th><th>Member</th><th>Champion</th><th>Pts</th><th>Max</th><th>TB1 Total</th><th>TB2 Margin</th><th>TB3 3PT</th><th>Chalk Bonus</th></tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="9">No entries submitted yet.</td></tr>') + '</tbody>' +
      '</table></div>' +
      '<p class="sh-entry-note">' + (locked ? "Bracket Reveal is active — tied players share the same rank (e.g. T-1) until final Championship tiebreakers decide the winner." : "Pre-lock privacy: picks &amp; tiebreakers stay hidden until tip-off.") + '</p>';
  }

  function renderCompareView() {
    var root = document.getElementById("sh-bracket-view-compare");
    if (!root) return;
    if (!isContestLocked()) {
      root.innerHTML = '<p class="sh-entry-note">Head-to-head Bracket Comparison unlocks automatically after entries close on Thu, Mar 4.</p>';
      return;
    }
    var opts = state.entries.map(function (e) {
      return '<option value="' + escapeHtml(e.memberId) + '">' + escapeHtml(e.username) + '</option>';
    }).join("");
    var a = state.entries.filter(function (e) { return e.memberId === state.compareA; })[0] || state.entries[0];
    var b = state.entries.filter(function (e) { return e.memberId === state.compareB; })[0] || state.entries[1];
    if (!a || !b) {
      root.innerHTML = '<p class="sh-entry-note">Need at least two entries to compare.</p>';
      return;
    }
    var trs = state.games.map(function (g) {
      var pa = a.picks[g.id];
      var pb = b.picks[g.id];
      return '<tr><td>' + escapeHtml(g.roundLabel) + ' (' + g.points + ')</td>' +
        '<td>' + escapeHtml(teamLabel(pa)) + '</td>' +
        '<td>' + escapeHtml(teamLabel(pb)) + '</td>' +
        '<td>' + (pa === pb ? "Match" : "Swing Game") + '</td></tr>';
    }).join("");

    root.innerHTML =
      '<div class="sh-toolbar">' +
        '<select id="sh-cmp-a" aria-label="First member">' + opts + '</select>' +
        '<select id="sh-cmp-b" aria-label="Second member">' + opts + '</select>' +
      '</div>' +
      '<div class="sh-table-wrap"><table class="sh-table">' +
        '<thead><tr><th>Matchup</th><th>' + escapeHtml(a.username) + '</th><th>' + escapeHtml(b.username) + '</th><th>Status</th></tr></thead>' +
        '<tbody>' + trs +
          '<tr><td>Chalk Breaker (+15)</td><td>' + escapeHtml(teamLabel(a.chalkBreakerTeamId)) + '</td><td>' + escapeHtml(teamLabel(b.chalkBreakerTeamId)) + '</td><td>' + (a.chalkBreakerTeamId === b.chalkBreakerTeamId ? "Match" : "Diff") + '</td></tr>' +
          '<tr><td>TB1 / TB2 / TB3</td><td>' + escapeHtml(a.totalPoints + " / " + a.margin + " / " + a.threePointers) + '</td><td>' + escapeHtml(b.totalPoints + " / " + b.margin + " / " + b.threePointers) + '</td><td>Tiebreakers</td></tr>' +
        '</tbody></table></div>';
    var selA = document.getElementById("sh-cmp-a");
    var selB = document.getElementById("sh-cmp-b");
    if (selA) selA.value = a.memberId;
    if (selB) selB.value = b.memberId;
  }

  function renderTrendsView() {
    var root = document.getElementById("sh-bracket-view-trends");
    if (!root) return;
    if (!isContestLocked()) {
      root.innerHTML = '<p class="sh-entry-note">Pick Trends &amp; Bracket Reveal unlock once entries close.</p>';
      return;
    }
    var summary = (state.config && state.config.summary) || {};
    var rows = (summary.champCounts || []).map(function (c) {
      return '<tr><td>' + escapeHtml(teamLabel(c.teamId)) + '</td><td>' + c.count + '</td><td>' + c.pct + '%</td></tr>';
    }).join("");
    var cbRows = (summary.chalkBreakerCounts || []).map(function (c) {
      return '<tr><td>' + escapeHtml(teamLabel(c.teamId)) + '</td><td>' + c.count + '</td><td>' + c.pct + '%</td></tr>';
    }).join("");
    root.innerHTML =
      '<h3>Champion Pick Distribution (Siena Watch)</h3>' +
      '<div class="sh-table-wrap"><table class="sh-table"><thead><tr><th>Team</th><th>Picks</th><th>Share</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="3">No entries yet.</td></tr>') + '</tbody></table></div>' +
      '<h3 style="margin-top:18px;">Chalk Breaker Bonus Picks (+15 pts)</h3>' +
      '<div class="sh-table-wrap"><table class="sh-table"><thead><tr><th>Non-Siena Team</th><th>Picks</th><th>Share</th></tr></thead><tbody>' +
        (cbRows || '<tr><td colspan="3">No Chalk Breaker picks yet.</td></tr>') + '</tbody></table></div>';
  }

  function renderRulesView() {
    var root = document.getElementById("sh-bracket-view-rules");
    if (!root) return;
    root.innerHTML =
      '<h3>Scoring &amp; Tiebreaker Rules</h3>' +
      '<p class="sh-entry-note">Official 10-team Metro Conference Tournament (Seeds 1&ndash;6 receive First Round byes into the Quarterfinals at Jim Whelan Boardwalk Hall, Atlantic City).</p>' +
      '<div class="sh-table-wrap"><table class="sh-table">' +
        '<thead><tr><th>Round</th><th>Games</th><th>Pts / Correct</th><th>Max Round Pts</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>First Round (8/9, 7/10)</td><td>2</td><td>10</td><td>20</td></tr>' +
          '<tr><td>Quarterfinals (1&ndash;6 enter)</td><td>4</td><td>20</td><td>80</td></tr>' +
          '<tr><td>Semifinals</td><td>2</td><td>40</td><td>80</td></tr>' +
          '<tr><td>Championship</td><td>1</td><td>80</td><td>80</td></tr>' +
          '<tr><td>Chalk Breaker Bonus (1 non-Siena team to SF)</td><td>1</td><td>+15</td><td>15</td></tr>' +
          '<tr class="is-summary-row"><td>Total Possible</td><td>9 + Bonus</td><td>&mdash;</td><td>275</td></tr>' +
        '</tbody></table></div>' +
      '<p class="sh-entry-note"><strong>3-Tier Tiebreaker:</strong> (1) Closest Championship combined total points &rarr; (2) Closest Championship winning margin &rarr; (3) Closest total 3-pointers made in the Championship &rarr; (4) Earliest server submission timestamp.</p>';
  }

  function switchView(view) {
    state.activeView = view;
    ["picks", "standings", "compare", "trends", "rules"].forEach(function (v) {
      var el = document.getElementById("sh-bracket-view-" + v);
      var btn = document.getElementById("sh-bracket-tab-" + v);
      if (el) el.hidden = v !== view;
      if (btn) btn.classList.toggle("is-active", v === view);
    });
    if (view === "picks") renderPicksView();
    if (view === "standings") renderStandingsView();
    if (view === "compare") renderCompareView();
    if (view === "trends") renderTrendsView();
    if (view === "rules") renderRulesView();
  }

  function loadAll(isManualRefresh) {
    ensureLayoutElements();
    var panel = findPanel();
    if (!panel) return;
    var member = getBracketMember();
    panel.hidden = !member;
    if (!member) return;

    var welcome = document.getElementById("sh-bracket-welcome");
    if (welcome) welcome.textContent = "Welcome, " + member.displayName + "! Pick the Atlantic City champion below.";

    var refreshBtn = document.getElementById("sh-bracket-refresh");
    if (refreshBtn && isManualRefresh) {
      state.isRefreshing = true;
      refreshBtn.disabled = true;
      refreshBtn.textContent = "Refreshing...";
    }

    requestJsonp("state", { memberId: member.id, day: state.activeDay }).then(function (data) {
      if (!data || data.status !== "online") throw new Error("Unexpected state response.");
      state.config = data.config;
      state.teams = data.teams || [];
      state.games = data.games || [];
      state.results = data.results || { winners: {}, scores: {}, finalTiebreakers: null };
      state.standingsByDay = data.standingsByDay || {
        day1: data.standings || [],
        day2: data.standings || [],
        day3: data.standings || [],
        all: data.standings || []
      };
      state.standings = state.standingsByDay[state.activeDay] || data.standings || [];
      state.entries = data.entries || [];

      state.myBracket = data.myBracket || null;
      if (state.myBracket) {
        state.draftPicks = Object.assign({}, state.myBracket.picks || {});
        state.chalkBreakerTeamId = state.myBracket.chalkBreakerTeamId || "";
        state.tbTotal = state.myBracket.totalPoints != null ? String(state.myBracket.totalPoints) : "";
        state.tbMargin = state.myBracket.margin != null ? String(state.myBracket.margin) : "";
        state.tbThreePointers = state.myBracket.threePointers != null ? String(state.myBracket.threePointers) : "";
      }

      var statusEl = document.getElementById("sh-bracket-status-text");
      if (statusEl) statusEl.textContent = state.config.statusBanner || "METRO BRACKET CONTEST";
      var updatedEl = document.getElementById("sh-bracket-updated");
      state.lastUpdatedAt = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      if (updatedEl) updatedEl.textContent = "Updated " + state.lastUpdatedAt;

      renderWinnerBanner();
      renderWatchStrip();
      renderHonorableMentions();
      switchView(state.activeView);
    }).catch(function (err) {
      var statusEl = document.getElementById("sh-bracket-status-text");
      if (statusEl) statusEl.textContent = err.message || "Unable to load contest.";
    }).finally(function () {
      state.isRefreshing = false;
      var btn = document.getElementById("sh-bracket-refresh");
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Refresh";
      }
    });
  }

  document.addEventListener("click", function (event) {
    var t = event.target;
    if (!t || typeof t.closest !== "function") return;

    var collapseBtn = t.closest("#sh-bracket-collapse");
    if (collapseBtn) {
      var body = document.getElementById("sh-bracket-body");
      if (!body) return;
      var collapsed = !body.hidden;
      body.hidden = collapsed;
      collapseBtn.textContent = collapsed ? "Expand" : "Collapse";
      collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      try { localStorage.setItem("shBracketCollapsed", collapsed ? "true" : "false"); } catch (e) {}
      return;
    }

    var viewBtn = t.closest("[data-sh-view]");
    if (viewBtn) {
      event.preventDefault();
      switchView(viewBtn.getAttribute("data-sh-view"));
      return;
    }

    var teamBtn = t.closest("[data-sh-game][data-sh-team]");
    if (teamBtn) {
      event.preventDefault();
      setPick(teamBtn.getAttribute("data-sh-game"), teamBtn.getAttribute("data-sh-team"));
      return;
    }

    var refreshBtn = t.closest("#sh-bracket-refresh");
    if (refreshBtn) {
      event.preventDefault();
      if (!state.isRefreshing) loadAll(true);
      return;
    }

    var bmodeBtn = t.closest("[data-sh-bmode]");
    if (bmodeBtn) {
      event.preventDefault();
      state.bracketMode = bmodeBtn.getAttribute("data-sh-bmode");
      renderPicksView();
      return;
    }

    var dayBtn = t.closest("[data-sh-day]");
    if (dayBtn) {
      event.preventDefault();
      state.activeDay = dayBtn.getAttribute("data-sh-day");
      // Instant client-side switch from preloaded standingsByDay (zero network delay!)
      if (state.standingsByDay && state.standingsByDay[state.activeDay]) {
        state.standings = state.standingsByDay[state.activeDay];
        renderStandingsView();
      } else {
        loadAll(true);
      }
      return;
    }

    var clearBtn = t.closest("#sh-bracket-clear");
    if (clearBtn) {
      event.preventDefault();
      if (isContestLocked()) return;
      if (!clearBtn.classList.contains("is-confirming")) {
        clearBtn.classList.add("is-confirming");
        clearBtn.textContent = "Click Again to Clear";
        window.clearTimeout(clearConfirmTimer);
        clearConfirmTimer = window.setTimeout(function () {
          clearBtn.classList.remove("is-confirming");
          clearBtn.textContent = "Clear / Start Over";
        }, 4000);
        return;
      }
      window.clearTimeout(clearConfirmTimer);
      state.draftPicks = {};
      state.chalkBreakerTeamId = "";
      state.tbTotal = "";
      state.tbMargin = "";
      state.tbThreePointers = "";
      state.showValidationErrors = false;
      state.statusMessage = { type: "info", text: "Draft board cleared (any previously saved bracket remains in the spreadsheet until you submit an update)." };
      renderPicksView();
      return;
    }

    if (t.closest("#sh-bracket-submit")) {
      event.preventDefault();
      if (state.isSubmitting || isContestLocked()) return;
      var member = getBracketMember();
      if (!member) {
        setStatusMessage("error", "Please sign in to ProBoards to submit your bracket.");
        return;
      }

      syncDraftFormValues();
      var validation = getValidationSummary();
      if (!validation.valid) {
        state.showValidationErrors = true;
        state.statusMessage = {
          type: "error",
          text: "Cannot submit yet — please complete: " + validation.messages.join("; ") + "."
        };
        renderPicksView();
        return;
      }

      state.showValidationErrors = false;
      state.isSubmitting = true;
      var submitBtn = document.getElementById("sh-bracket-submit");
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving..."; }

      submitBracketToServer(member, {
        picks: state.draftPicks,
        chalkBreakerTeamId: state.chalkBreakerTeamId,
        totalPoints: Number(state.tbTotal),
        margin: Number(state.tbMargin),
        threePointers: Number(state.tbThreePointers)
      }, function (stepText) {
        setStatusMessage("info", stepText);
      }).then(function (res) {
        if (!res || res.success !== true) throw new Error((res && res.message) || "Could not save bracket.");
        state.isSubmitting = false;
        state.statusMessage = {
          type: "success",
          text: res.message || "Bracket saved to Google Sheets! You can update your picks anytime before lock."
        };
        loadAll();
      }).catch(function (err) {
        state.isSubmitting = false;
        var retryBtn = document.getElementById("sh-bracket-submit");
        if (retryBtn) {
          retryBtn.disabled = false;
          retryBtn.textContent = (state.myBracket && state.myBracket.memberId) ? "Update Bracket" : "Submit Bracket";
        }
        setStatusMessage("error", (err && err.message) || "Submission failed. Please try again.");
      });
      return;
    }

    if (t.closest("#sh-download-my-bracket")) {
      var me = getBracketMember();
      if (!me) return;
      if (!state.myBracket || !state.myBracket.picks) {
        setStatusMessage("error", "No saved bracket found in the spreadsheet yet. Complete all required fields and submit first.");
        return;
      }
      var myRows = [["Game", "Round", "Saved Pick", "Pts Value"]];
      state.games.forEach(function (g) {
        myRows.push([g.id.toUpperCase(), g.roundLabel, teamLabel(state.myBracket.picks[g.id]), g.points]);
      });
      myRows.push(["CHALK", "Chalk Breaker (+15)", teamLabel(state.myBracket.chalkBreakerTeamId), CHALK_BREAKER_BONUS]);
      myRows.push(["TB1", "Champ Total Pts", state.myBracket.totalPoints, ""]);
      myRows.push(["TB2", "Champ Winning Margin", state.myBracket.margin, ""]);
      myRows.push(["TB3", "Champ Total 3-Pointers", state.myBracket.threePointers, ""]);
      myRows.push(["META", "Saved At", state.myBracket.submittedAt || "", state.myBracket.editCount ? "Rev " + state.myBracket.editCount : ""]);
      downloadCsv("SienaHoop-My-Saved-Metro-Bracket.csv", myRows);
      return;
    }

    if (t.closest("#sh-download-community")) {
      if (!isContestLocked()) return;
      var headers = ["Rank", "Member", "Champion", "Points", "Max", "Chalk Breaker", "TB1 Total", "TB2 Margin", "TB3 3PT"];
      state.games.forEach(function (g) { headers.push(g.id.toUpperCase() + " " + g.roundLabel); });
      var cRows = [headers];
      state.standings.forEach(function (r) {
        var entry = state.entries.filter(function (e) { return e.memberId === r.memberId; })[0];
        var row = [r.rank, r.username, teamLabel(r.championId), r.points, r.maxPossible, teamLabel(entry && entry.chalkBreakerTeamId), r.tbTotal, r.tbMargin, r.tbThreePointers];
        state.games.forEach(function (g) { row.push(entry ? teamLabel(entry.picks[g.id]) : ""); });
        cRows.push(row);
      });
      downloadCsv("SienaHoop-Community-Metro-Brackets.csv", cRows);
    }
  });

  document.addEventListener("input", function (event) {
    var t = event.target;
    if (!t) return;
    if (t.id === "sh-tb-total") {
      state.tbTotal = t.value.trim();
      t.classList.toggle("is-missing", state.showValidationErrors && !isWholeNumberInRange(state.tbTotal, 70, 240));
    }
    if (t.id === "sh-tb-margin") {
      state.tbMargin = t.value.trim();
      t.classList.toggle("is-missing", state.showValidationErrors && !isWholeNumberInRange(state.tbMargin, 1, 50));
    }
    if (t.id === "sh-tb-threes") {
      state.tbThreePointers = t.value.trim();
      t.classList.toggle("is-missing", state.showValidationErrors && !isWholeNumberInRange(state.tbThreePointers, 0, 45));
    }
  });

  document.addEventListener("change", function (event) {
    var t = event.target;
    if (!t) return;
    if (t.id === "sh-cb-team") {
      state.chalkBreakerTeamId = t.value;
      t.classList.toggle("is-missing", state.showValidationErrors && (!state.chalkBreakerTeamId || state.chalkBreakerTeamId === "siena"));
    }
    if (t.id === "sh-cmp-a") { state.compareA = t.value; renderCompareView(); }
    if (t.id === "sh-cmp-b") { state.compareB = t.value; renderCompareView(); }
  });

  function restoreCollapse() {
    var body = document.getElementById("sh-bracket-body");
    var btn = document.getElementById("sh-bracket-collapse");
    if (!body || !btn) return;
    var collapsed = false;
    try { collapsed = localStorage.getItem("shBracketCollapsed") === "true"; } catch (e) {}
    body.hidden = collapsed;
    btn.textContent = collapsed ? "Expand" : "Collapse";
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { ensureLayoutElements(); restoreCollapse(); loadAll(); });
  } else {
    ensureLayoutElements();
    restoreCollapse();
    loadAll();
  }
})();
