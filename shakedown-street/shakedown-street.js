(function () {
  "use strict";

var VERSION = "1.0.2";

  var NEWS_RAW_URL =
    "https://raw.githubusercontent.com/sienahoop-collab/sienahoop-proboards-plugins/main/command-center/news-feed.json";
  var NEWS_CDN_URL =
    "https://cdn.jsdelivr.net/gh/sienahoop-collab/sienahoop-proboards-plugins@main/command-center/news-feed.json";
  var NEWS_API_URL =
    "https://api.github.com/repos/sienahoop-collab/sienahoop-proboards-plugins/contents/command-center/news-feed.json";
  var ESPN_SCHEDULE_URL =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/2561/schedule";
  var state = {
    items: [],
    generatedAt: "",
    loaded: false,
    error: "",
    filter: "all",
    query: "",
    opponentKey: ""
  };

  function isTargetPage() {
    if (document.getElementById("sh-news-page")) return true;
    var path = (window.location && window.location.pathname || "").replace(/\/+$/, "").toLowerCase();
    return path === "/page/shakedown-street" || path === "/page/siena-news";
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function safeHttpUrl(raw) {
    var s = String(raw || "").trim();
    return /^https?:\/\//i.test(s) ? s : "";
  }

  function formatRelativeTime(ms) {
    if (!ms || !isFinite(ms)) return "";
    var diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "just now";
    var mins = Math.floor(diffSec / 60);
    if (mins < 60) return mins + "m ago";
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    var days = Math.floor(hrs / 24);
    if (days < 7) return days + "d ago";
    try {
      return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch (e) {
      return "";
    }
  }

  function formatNewsDate(isoStr) {
    if (!isoStr) return "";
    var ms = Date.parse(isoStr);
    if (!isFinite(ms)) return "";
    return formatRelativeTime(ms);
  }

  function isLocalMedia(source) {
    return /times union|daily gazette|troy record|wten|news10|wnyt|wrgb|cbs6|spectrum|albany/i.test(String(source || ""));
  }

  function isOpponentMatch(item, opp) {
    if (!opp) return false;
    var tokens = opp
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(function (t) {
        return t.length >= 4 && !/^(state|university|college|saints|hawks|gaels|stags|peacocks|bobcats|jaspers|broncs|griffins|purple|red|gold|blue|great|danes)$/i.test(t);
      });
    if (!tokens.length) tokens = [opp];
    var haystack = ((item.title || "") + " " + (item.snippet || "")).toLowerCase();
    for (var i = 0; i < tokens.length; i++) {
      if (haystack.indexOf(tokens[i]) !== -1) return true;
    }
    return false;
  }

  function ensureContainer() {
    if (!isTargetPage()) return null;
    var root = document.getElementById("sh-news-page");
    if (!root) {
      var target =
        document.querySelector(".page-content") ||
        document.querySelector("#content") ||
        document.querySelector("main") ||
        document.body;
      if (!target) return null;
      root = document.createElement("div");
      root.id = "sh-news-page";
      target.appendChild(root);
    }

    if (!root.getAttribute("data-sh-news-bound")) {
      root.setAttribute("data-sh-news-bound", "1");
      root.innerHTML =
        '<header class="sh-news-header">' +
        '  <div class="sh-news-brand">SHAKEDOWN STREET</div>' +
        '  <h1 class="sh-news-page-title">BEAT COVERAGE &amp; SIENA NEWS</h1>' +
        '  <p class="sh-news-subtitle">Siena Men\'s Basketball &middot; Capital Region Press, TV &amp; Official Releases</p>' +
        '  <nav class="sh-news-nav" aria-label="SienaHoop Sections">' +
        '    <a class="sh-news-nav-link" href="/">&larr; Forum Home</a>' +
        '    <a class="sh-news-nav-link" href="/page/live-game-center">Live Game Center</a>' +
        '    <a class="sh-news-nav-link" href="/page/metro-center">Metro Center</a>' +
        '  </nav>' +
        '</header>' +
        '<div class="sh-news-toolbar">' +
        '  <div class="sh-news-filters" id="sh-news-filters"></div>' +
        '  <div class="sh-news-search-wrap">' +
        '    <input type="search" class="sh-news-search" id="sh-news-search" placeholder="Search headlines or outlets..." aria-label="Search Siena news">' +
        '    <button type="button" class="sh-news-refresh-btn" id="sh-news-refresh" title="Refresh news feed">&#8635; Refresh</button>' +
        '  </div>' +
        '</div>' +
        '<div class="sh-news-status-row" id="sh-news-status-row">' +
        '  <span id="sh-news-count">Loading latest Siena basketball coverage...</span>' +
        '  <span id="sh-news-updated"></span>' +
        '</div>' +
        '<div id="sh-news-list" class="sh-news-empty">Loading latest Siena basketball articles...</div>';

      bindEvents(root);
    }

    return root;
  }

  function bindEvents(root) {
    root.addEventListener("click", function (e) {
      var filterBtn = e.target && e.target.closest ? e.target.closest("[data-sh-filter]") : null;
      if (filterBtn) {
        state.filter = filterBtn.getAttribute("data-sh-filter") || "all";
        render();
        return;
      }
      var refreshBtn = e.target && e.target.closest ? e.target.closest("#sh-news-refresh") : null;
      if (refreshBtn) {
        fetchNewsFeed(true);
      }
    });

    var searchInput = root.querySelector("#sh-news-search");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        state.query = (searchInput.value || "").trim().toLowerCase();
        render();
      });
    }
  }

function fetchNextOpponent() {
    return fetch(ESPN_SCHEDULE_URL, { credentials: "omit", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) return null;
        return res.json();
      })
      .then(function (data) {
        var events = data && Array.isArray(data.events) ? data.events : [];
        var comp = null;
        for (var i = 0; i < events.length; i++) {
          var c = events[i] && events[i].competitions && events[i].competitions[0];
          var completed = c && c.status && c.status.type && c.status.type.completed;
          if (!completed) {
            comp = c;
            break;
          }
        }
        if (!comp && events.length) {
          var lastEv = events[events.length - 1];
          comp = lastEv && lastEv.competitions && lastEv.competitions[0];
        }
        var comps = comp && comp.competitors;
        if (!Array.isArray(comps)) return;
        for (var j = 0; j < comps.length; j++) {
          var team = comps[j] && comps[j].team;
          var name = team && (team.displayName || team.shortDisplayName || team.name || "");
          if (name && !/siena/i.test(name)) {
            state.opponentKey = name.toLowerCase();
            render();
            return;
          }
        }
      })
      .catch(function () {});
  }

function setRefreshingUi(active) {
    var btn = document.getElementById("sh-news-refresh");
    if (!btn) return;
    btn.disabled = Boolean(active);
    btn.innerHTML = active ? "Refreshing..." : "&#8635; Refresh";
  }

  function fetchNewsFeed(bypassCache) {
    var bucket = bypassCache ? Date.now() : Math.floor(Date.now() / 300000);
    if (bypassCache) setRefreshingUi(true);
    var primaryPromise = bypassCache
      ? fetch(NEWS_API_URL, {
          credentials: "omit",
          cache: "no-store",
          headers: { Accept: "application/vnd.github.raw+json" }
        }).then(function (rApi) {
          if (!rApi.ok) throw new Error("HTTP " + rApi.status);
          return rApi.json();
        }).catch(function () {
          return fetch(NEWS_RAW_URL + "?t=" + bucket, { credentials: "omit", cache: "no-store" }).then(function (res) {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.json();
          });
        })
      : fetch(NEWS_RAW_URL + "?t=" + bucket, { credentials: "omit", cache: "no-store" }).then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        });

    return primaryPromise
      .catch(function () {
        return fetch(NEWS_CDN_URL + "?t=" + bucket, { credentials: "omit", cache: "no-store" }).then(function (r2) {
          if (!r2.ok) throw new Error("HTTP " + r2.status);
          return r2.json();
        });
      })
      .then(function (data) {
        state.items = Array.isArray(data && data.items) ? data.items : [];
        state.generatedAt = (data && data.generatedAt) || "";
        state.loaded = true;
        state.error = "";
        render();
      })
      .catch(function () {
        state.loaded = true;
        state.error = "News feed is initializing or temporarily unavailable.";
        render();
      })
      .then(function () {
        if (bypassCache) setRefreshingUi(false);
      });
  }

  function render() {
    var root = ensureContainer();
    if (!root) return;

    var filtersEl = root.querySelector("#sh-news-filters");
    var countEl = root.querySelector("#sh-news-count");
    var updatedEl = root.querySelector("#sh-news-updated");
    var listEl = root.querySelector("#sh-news-list");
    if (!listEl) return;

    if (updatedEl) {
      if (state.generatedAt) {
        updatedEl.textContent = "Updated " + formatNewsDate(state.generatedAt);
      } else if (state.loaded) {
        updatedEl.textContent = "RSS Digest";
      }
    }

    var enriched = state.items
      .map(function (item, idx) {
        return {
          item: item,
          idx: idx,
          matchup: isOpponentMatch(item, state.opponentKey),
          local: isLocalMedia(item.source)
        };
      })
      .sort(function (a, b) {
        if (a.matchup !== b.matchup) return a.matchup ? -1 : 1;
        return a.idx - b.idx;
      });

    var hasMatchups = enriched.some(function (e) { return e.matchup; });
    if (state.filter === "matchup" && !hasMatchups) {
      state.filter = "all";
    }

    if (filtersEl) {
      var filterDefs = [
        { id: "all", label: "All Coverage" },
        { id: "local", label: "Local Press & TV" },
        { id: "official", label: "Official (SienaSaints.com)" }
      ];
      if (hasMatchups) {
        filterDefs.splice(1, 0, { id: "matchup", label: "Next Matchup" });
      }
      filtersEl.innerHTML = filterDefs
        .map(function (f) {
          var activeCls = state.filter === f.id ? " is-active" : "";
          return '<button type="button" class="sh-news-filter-btn' + activeCls + '" data-sh-filter="' + esc(f.id) + '">' + esc(f.label) + "</button>";
        })
        .join("");
    }

    if (!state.loaded) {
      if (countEl) countEl.textContent = "Loading latest Siena basketball coverage...";
      listEl.className = "sh-news-empty";
      listEl.textContent = "Loading latest Siena basketball articles...";
      return;
    }

    if (!enriched.length) {
      if (countEl) countEl.textContent = "0 articles";
      listEl.className = "sh-news-empty";
      listEl.textContent = state.error || "No recent Siena basketball articles found.";
      return;
    }

    var filtered = enriched.filter(function (entry) {
      var art = entry.item;
      if (state.filter === "official" && !art.official) return false;
      if (state.filter === "local" && !entry.local) return false;
      if (state.filter === "matchup" && !entry.matchup) return false;
      if (state.query) {
        var blob = ((art.title || "") + " " + (art.source || "") + " " + (art.snippet || "")).toLowerCase();
        if (blob.indexOf(state.query) === -1) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = "Showing " + filtered.length + " of " + enriched.length + " articles";
    }

    if (!filtered.length) {
      listEl.className = "sh-news-empty";
      listEl.textContent = "No articles match your current filter or search.";
      return;
    }

    var cards = [];
    for (var i = 0; i < filtered.length; i++) {
      var entry = filtered[i];
      var art = entry.item;
      var href = safeHttpUrl(art.url);
      if (!href) continue;

      var badgeHtml =
        (entry.matchup ? '<span class="sh-news-tag">MATCHUP</span>' : "") +
        (art.official ? '<span class="sh-news-tag is-official">OFFICIAL</span>' : "");

      cards.push(
        '<article class="sh-news-card' +
          (entry.matchup ? " is-matchup" : "") +
          '">' +
          '  <div class="sh-news-top">' +
          '    <div class="sh-news-source-wrap">' +
          '      <span class="sh-news-source">' +
          esc(art.source || "Siena News") +
          '</span>' +
          badgeHtml +
          '    </div>' +
          '    <span class="sh-news-date">' +
          esc(formatNewsDate(art.publishedAt)) +
          '</span>' +
          '  </div>' +
          '  <a class="sh-news-title" href="' +
          esc(href) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc(art.title) +
          '</a>' +
          (art.snippet ? '  <div class="sh-news-snippet">' + esc(art.snippet) + '</div>' : "") +
          '</article>'
      );
    }

    listEl.className = "sh-news-grid";
    listEl.innerHTML = cards.join("");
  }

  function init() {
    if (!ensureContainer()) return;
    render();
    fetchNewsFeed(false);
    fetchNextOpponent();
  }

  window.SienaHoopShakedownStreet = {
    version: VERSION,
    refresh: function () { return fetchNewsFeed(true); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
