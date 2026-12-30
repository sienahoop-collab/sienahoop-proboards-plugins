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
    entries: [],
    myBracket: null,
    draftPicks: {},
    chalkBreakerTeamId: "",
    tbTotal: "",
    tbMargin: "",
    tbThreePointers: "",
    activeView: "picks",
    activeDay: "all",
    compareA: "",
    compareB: "",
    inspectedMemberId: null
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
    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error("Server request failed.");
      return res.json();
    });
  }

  // Exact two-step challenge handshake matching SienaHoop Pick'em
  function requestChallenge(member) {
    return postAction({
      action: "getChallenge",
      memberId: member.id,
      username: member.username
    }).then(function (data) {
      if (!data || data.success !== true || !/^[a-f0-9]{64}$/i.test(data.challenge || "")) {
        throw new Error((data && data.message) || "Invalid security challenge returned.");
      }
      return data.challenge;
    });
  }

  function submitBracketToServer(member, payload) {
    return requestChallenge(member).then(function (challenge) {
      return postAction({
        action: "submitBracket",
        memberId: member.id,
        username: member.username,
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

  function setPick(gameId, teamId) {
    if (state.config && state.config.locked) return;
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

  function renderGameCard(game, picks, readOnly) {
    var m = resolveMatchup(game, picks);
    var chosen = picks[game.id] || "";
    var official = state.results.winners[game.id] || "";

    function btn(team) {
      if (!team) {
        return '<button type="button" class="sh-team-btn" disabled><span>TBD</span></button>';
      }
      var cls = ["sh-team-btn"];
      var tag = "";
      if (chosen === team.id) {
        if (official) {
          cls.push(official === team.id ? "is-correct" : "is-busted");
          tag = official === team.id ? "&#10003;" : "OUT";
        } else {
          cls.push("is-picked");
          tag = "&#10003;";
        }
      } else if (official === team.id) {
        tag = "WIN";
      }
      return (
        '<button type="button" class="' + cls.join(" ") + '"' +
          (readOnly ? " disabled" : ' data-sh-game="' + escapeHtml(game.id) + '" data-sh-team="' + escapeHtml(team.id) + '"') + '>' +
          '<span><span class="sh-seed">#' + escapeHtml(team.seed) + '</span>' + escapeHtml(team.name) + '</span>' +
          '<span>' + tag + '</span>' +
        '</button>'
      );
    }

    return (
      '<div class="sh-game-card' + (game.id === "g9" ? " is-champ" : "") + '">' +
        '<div class="sh-game-meta"><span>' + escapeHtml(game.roundLabel) + '</span><span>' + escapeHtml(game.points) + ' pts</span></div>' +
        btn(m.a) + btn(m.b) +
      '</div>'
    );
  }

  function renderPicksView() {
    var root = document.getElementById("sh-bracket-view-picks");
    if (!root || !state.games.length) return;
    var locked = isContestLocked();
    var byId = {};
    state.games.forEach(function (g) { byId[g.id] = g; });

    var html =
      '<div class="sh-bracket-grid">' +
        '<div class="sh-bracket-col"><div class="sh-round-title">R1 &middot; Mar 4 (10)</div>' + renderGameCard(byId.g1, state.draftPicks, locked) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">QF &middot; Mar 6 (20)</div>' + renderGameCard(byId.g3, state.draftPicks, locked) + renderGameCard(byId.g4, state.draftPicks, locked) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">Semis &amp; Final</div>' +
          renderGameCard(byId.g7, state.draftPicks, locked) +
          renderGameCard(byId.g9, state.draftPicks, locked) +
          renderGameCard(byId.g8, state.draftPicks, locked) +
        '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">QF &middot; Mar 6 (20)</div>' + renderGameCard(byId.g5, state.draftPicks, locked) + renderGameCard(byId.g6, state.draftPicks, locked) + '</div>' +
        '<div class="sh-bracket-col"><div class="sh-round-title">R1 &middot; Mar 4 (10)</div>' + renderGameCard(byId.g2, state.draftPicks, locked) + '</div>' +
      '</div>';

    var nonSienaOpts = ['<option value="">Choose non-Siena team...</option>'].concat(
      state.teams.filter(function (t) { return t.id !== "siena"; }).map(function (t) {
        return '<option value="' + escapeHtml(t.id) + '"' + (state.chalkBreakerTeamId === t.id ? " selected" : "") + '>#' +
          escapeHtml(t.seed) + " " + escapeHtml(t.name) + '</option>';
      })
    ).join("");

    html +=
      '<div class="sh-entry-panel">' +
        '<h3>Chalk Breaker Bonus &amp; 3-Tier Tiebreaker</h3>' +
        '<div class="sh-form-grid">' +
          '<div><label for="sh-cb-team">Chalk Breaker (+15 pts)</label>' +
            '<select id="sh-cb-team"' + (locked ? " disabled" : "") + '>' + nonSienaOpts + '</select></div>' +
          '<div><label for="sh-tb-total">TB1: Champ Total Pts</label>' +
            '<input id="sh-tb-total" type="number" min="70" max="240" value="' + escapeHtml(state.tbTotal) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 139"></div>' +
          '<div><label for="sh-tb-margin">TB2: Winning Margin</label>' +
            '<input id="sh-tb-margin" type="number" min="1" max="50" value="' + escapeHtml(state.tbMargin) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 7"></div>' +
          '<div><label for="sh-tb-threes">TB3: Total 3-Pointers</label>' +
            '<input id="sh-tb-threes" type="number" min="0" max="45" value="' + escapeHtml(state.tbThreePointers) + '"' + (locked ? " disabled" : "") + ' placeholder="e.g. 16"></div>' +
        '</div>' +
        '<div class="sh-toolbar" style="margin-top:14px;">' +
          (locked
            ? '<span class="sh-entry-note">Entries are locked. Your saved bracket is shown in read-only mode.</span>'
            : '<button type="button" class="sh-btn-primary" id="sh-bracket-submit">Submit Bracket</button>' +
              '<button type="button" class="sh-btn-clear" id="sh-bracket-clear">Clear / Start Over</button>') +
          '<button type="button" class="sh-btn-secondary" id="sh-download-my-bracket">Download My Bracket (CSV)</button>' +
          '<span id="sh-bracket-msg" class="sh-entry-note" role="status"></span>' +
        '</div>' +
      '</div>';

    root.innerHTML = html;
  }

  function renderStandingsView() {
    var root = document.getElementById("sh-bracket-view-standings");
    if (!root) return;
    var locked = isContestLocked();
    var rows = state.standings.map(function (r) {
      return (
        '<tr>' +
          '<td>' + escapeHtml(r.rank) + '</td>' +
          '<td><strong>' + escapeHtml(r.username) + '</strong>' + (r.isPerfect && locked ? ' &middot; PERFECT' : '') + '</td>' +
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
      '<p class="sh-entry-note">' + (locked ? "Bracket Reveal is active — all picks are public." : "Pre-lock privacy: picks &amp; tiebreakers stay hidden until tip-off.") + '</p>';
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
      '<p class="sh-entry-note"><strong>3-Tier Option A Tiebreaker:</strong> (1) Closest Championship combined total points &rarr; (2) Closest Championship winning margin &rarr; (3) Closest total 3-pointers made in the Championship &rarr; (4) Earliest server submission timestamp.</p>';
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

  function loadAll() {
    var panel = findPanel();
    if (!panel) return;
    var member = getBracketMember();
    panel.hidden = !member;
    if (!member) return;

    var welcome = document.getElementById("sh-bracket-welcome");
    if (welcome) welcome.textContent = "Welcome, " + member.displayName + "! Pick the Atlantic City champion below.";

    requestJsonp("state", { memberId: member.id, day: state.activeDay }).then(function (data) {
      if (!data || data.status !== "online") throw new Error("Unexpected state response.");
      state.config = data.config;
      state.teams = data.teams || [];
      state.games = data.games || [];
      state.results = data.results || { winners: {}, scores: {}, finalTiebreakers: null };
      state.standings = data.standings || [];
      state.entries = data.entries || [];

      if (data.myBracket) {
        state.draftPicks = data.myBracket.picks || {};
        state.chalkBreakerTeamId = data.myBracket.chalkBreakerTeamId || "";
        state.tbTotal = data.myBracket.totalPoints != null ? String(data.myBracket.totalPoints) : "";
        state.tbMargin = data.myBracket.margin != null ? String(data.myBracket.margin) : "";
        state.tbThreePointers = data.myBracket.threePointers != null ? String(data.myBracket.threePointers) : "";
      }

      var statusEl = document.getElementById("sh-bracket-status-text");
      if (statusEl) statusEl.textContent = state.config.statusBanner || "METRO BRACKET CONTEST";
      renderWatchStrip();
      switchView(state.activeView);
    }).catch(function (err) {
      var statusEl = document.getElementById("sh-bracket-status-text");
      if (statusEl) statusEl.textContent = err.message || "Unable to load contest.";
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

    var dayBtn = t.closest("[data-sh-day]");
    if (dayBtn) {
      state.activeDay = dayBtn.getAttribute("data-sh-day");
      loadAll();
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
      renderPicksView();
      var clearedMsg = document.getElementById("sh-bracket-msg");
      if (clearedMsg) clearedMsg.textContent = "Bracket cleared. Click teams to start over.";
      return;
    }

    if (t.closest("#sh-bracket-submit")) {
      event.preventDefault();
      var member = getBracketMember();
      var msg = document.getElementById("sh-bracket-msg");
      if (!member) return;
      var cbEl = document.getElementById("sh-cb-team");
      var totEl = document.getElementById("sh-tb-total");
      var marEl = document.getElementById("sh-tb-margin");
      var thrEl = document.getElementById("sh-tb-threes");
      state.chalkBreakerTeamId = cbEl ? cbEl.value : "";
      state.tbTotal = totEl ? totEl.value.trim() : "";
      state.tbMargin = marEl ? marEl.value.trim() : "";
      state.tbThreePointers = thrEl ? thrEl.value.trim() : "";

      if (msg) msg.textContent = "Requesting security challenge...";
      submitBracketToServer(member, {
        picks: state.draftPicks,
        chalkBreakerTeamId: state.chalkBreakerTeamId,
        totalPoints: Number(state.tbTotal),
        margin: Number(state.tbMargin),
        threePointers: Number(state.tbThreePointers)
      }).then(function (res) {
        if (!res || res.success !== true) throw new Error((res && res.message) || "Could not save bracket.");
        if (msg) msg.textContent = res.message || "Bracket submitted successfully!";
        loadAll();
      }).catch(function (err) {
        if (msg) msg.textContent = err.message || "Submission failed. Please try again.";
      });
      return;
    }

    if (t.closest("#sh-download-my-bracket")) {
      var me = getBracketMember();
      if (!me) return;
      var myRows = [["Game", "Round", "Pick", "Pts Value"]];
      state.games.forEach(function (g) {
        myRows.push([g.id.toUpperCase(), g.roundLabel, teamLabel(state.draftPicks[g.id]), g.points]);
      });
      myRows.push(["CHALK", "Chalk Breaker (+15)", teamLabel(state.chalkBreakerTeamId), CHALK_BREAKER_BONUS]);
      myRows.push(["TB1", "Champ Total Pts", state.tbTotal, ""]);
      myRows.push(["TB2", "Champ Winning Margin", state.tbMargin, ""]);
      myRows.push(["TB3", "Champ Total 3-Pointers", state.tbThreePointers, ""]);
      downloadCsv("SienaHoop-My-Metro-Bracket.csv", myRows);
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

  document.addEventListener("change", function (event) {
    var t = event.target;
    if (!t) return;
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
    document.addEventListener("DOMContentLoaded", function () { restoreCollapse(); loadAll(); });
  } else {
    restoreCollapse();
    loadAll();
  }
})();
