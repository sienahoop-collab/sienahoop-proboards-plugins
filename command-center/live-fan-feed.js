(function () {
  "use strict";

  var VERSION = "1.1.1";
  if (window.location.pathname.replace(/\/+$/, "") !== "/page/live-game-center") {
    return;
  }

  var NEWS_RAW_URL =
    "https://raw.githubusercontent.com/sienahoop-collab/sienahoop-proboards-plugins/main/command-center/news-feed.json";
  var NEWS_CDN_URL =
    "https://cdn.jsdelivr.net/gh/sienahoop-collab/sienahoop-proboards-plugins@main/command-center/news-feed.json";
  var LS_GAME_DAY_KEY = "sh_cc_game_day_url_v1";
  var LS_TICKER_MUTED_KEY = "sh_cc_ticker_muted_v1";

  var THREAD_POLL_MS = 45000;
  var TICKER_CYCLE_MS = 6000;
  var MAX_TICKER_POSTS = 8;
  var MAX_SNIPPET_CHARS = 280;
  var INITIAL_NEWS_LIMIT = 6;

  var state = {
    threadUrl: "",
    lastPagePath: "",
    threadTitle: "Game Day Thread",
    posts: [],
    tickerIdx: 0,
    paused: false,
    hovered: false,
    expanded: false,
    muted: false,
    lastThreadPollAt: 0,
    threadError: "",
    newsItems: [],
    newsGeneratedAt: "",
    newsLoaded: false,
    newsError: "",
    showAllNews: false,
    opponentKey: ""
  };

  var cycleTimer = null;
  var pollTimer = null;
  var observerAttached = false;
  var renderQueued = false;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function safeHttpUrl(raw) {
    var s = String(raw || "").trim();
    return /^https?:\/\//i.test(s) ? s : "";
  }

  function unescapeAttrUrl(raw) {
    return String(raw || "")
      .replace(/\\\//g, "/")
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/&amp;/g, "&")
      .trim();
  }

  function normalizeSameOriginPath(raw, basePath) {
    var s = unescapeAttrUrl(raw);
    if (!s) return "";
    try {
      var origin = window.location.origin;
      var base = basePath ? origin + (basePath.charAt(0) === "/" ? basePath : "/" + basePath) : origin + "/";
      var parsed = new URL(s, base);
      var isSameOrigin = parsed.origin === origin;
      var isProBoardsThread =
        /\.proboards\.com$/i.test(parsed.hostname) && /^\/(thread|post)\//i.test(parsed.pathname);
      if (!isSameOrigin && !isProBoardsThread) return "";
      return parsed.pathname + parsed.search;
    } catch (e) {
      return "";
    }
  }

  function sanitizeLinkHref(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (s.charAt(0) === "/" && s.charAt(1) !== "/") return s;
    return "";
  }

  function isSafeCssColor(val) {
    var v = String(val || "").trim();
    return /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i.test(v);
  }

  function sanitizeCellStyle(rawStyle) {
    if (!rawStyle) return "";
    var out = [];
    var decls = String(rawStyle).split(";");
    for (var i = 0; i < decls.length; i++) {
      var parts = decls[i].split(":");
      if (parts.length !== 2) continue;
      var prop = parts[0].trim().toLowerCase();
      var val = parts[1].trim();
      if ((prop === "background-color" || prop === "color") && isSafeCssColor(val)) {
        out.push(prop + ":" + val);
      } else if (prop === "font-weight" && /^(bold|normal|[1-9]00)$/i.test(val)) {
        out.push("font-weight:" + val);
      } else if (prop === "text-align" && /^(left|center|right)$/i.test(val)) {
        out.push("text-align:" + val);
      }
    }
    return out.join(";");
  }

  function readCachedThreadPath() {
    try {
      var raw = window.localStorage && window.localStorage.getItem(LS_GAME_DAY_KEY);
      if (!raw) return "";
      var obj = JSON.parse(raw);
      if (!obj || !obj.path || !obj.ts) return "";
      if (Date.now() - Number(obj.ts) > 24 * 60 * 60 * 1000) return "";
      return normalizeSameOriginPath(obj.path);
    } catch (e) {
      return "";
    }
  }

  function writeCachedThreadPath(path) {
    try {
      if (!window.localStorage) return;
      if (path) {
        window.localStorage.setItem(LS_GAME_DAY_KEY, JSON.stringify({ path: path, ts: Date.now() }));
      } else {
        window.localStorage.removeItem(LS_GAME_DAY_KEY);
      }
    } catch (e) {}
  }

  function readMutedPref() {
    try {
      return Boolean(window.localStorage && window.localStorage.getItem(LS_TICKER_MUTED_KEY) === "1");
    } catch (e) {
      return false;
    }
  }

  function writeMutedPref(muted) {
    try {
      if (!window.localStorage) return;
      if (muted) {
        window.localStorage.setItem(LS_TICKER_MUTED_KEY, "1");
      } else {
        window.localStorage.removeItem(LS_TICKER_MUTED_KEY);
      }
    } catch (e) {}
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

  function extractFromProBoardsPlugins() {
    try {
      var pbObj = window.pb || window.proboards;
      var plugins = pbObj && pbObj.plugin && pbObj.plugin._plugins;
      if (!plugins || typeof plugins !== "object") return "";
      var names = Object.keys(plugins);
      for (var i = 0; i < names.length; i++) {
        var pl = plugins[names[i]];
        var settings = pl && pl.settings;
        if (!settings || typeof settings !== "object") continue;
        var keys = Object.keys(settings);
        for (var k = 0; k < keys.length; k++) {
          if (!/game.?day|thread.?url/i.test(keys[k])) continue;
          var val = String(settings[keys[k]] || "").trim();
          if (/\/thread\/\d+/i.test(val)) return val;
        }
      }
    } catch (e) {}
    return "";
  }

  function extractGameDayUrlFromDoc(doc, rawHtml) {
    var rootPresent = false;
    if (doc) {
      var el = doc.getElementById ? doc.getElementById("sh-fan-zone-root") : null;
      if (el) {
        rootPresent = true;
        var attr = el.getAttribute("data-game-day-url");
        if (attr && attr.trim()) return { url: attr.trim(), rootPresent: true };
      }
      var anyRoot = doc.querySelector ? doc.querySelector("[data-game-day-url]") : null;
      if (anyRoot) {
        rootPresent = true;
        var anyAttr = anyRoot.getAttribute("data-game-day-url");
        if (anyAttr && anyAttr.trim()) return { url: anyAttr.trim(), rootPresent: true };
      }
      var links = doc.querySelectorAll ? doc.querySelectorAll("a[href]") : [];
      for (var i = 0; i < links.length; i++) {
        var txt = (links[i].textContent || "").trim();
        if (/^GAME DAY CENTRAL$/i.test(txt)) {
          var href = links[i].getAttribute("href");
          if (href && href.trim()) return { url: href.trim(), rootPresent: true };
        }
      }
    }
    if (rawHtml) {
      if (/sh-fan-zone-root/i.test(rawHtml)) rootPresent = true;
      var patterns = [
        /data-game-day-url\s*=\s*\\"((?:\\.|[^"\\])+)\\"/i,
        /data-game-day-url\s*=\s*\\'((?:\\.|[^'\\])+)\\'/i,
        /data-game-day-url\s*=\s*&quot;([^&<>]+)&quot;/i,
        /data-game-day-url\s*=\s*(["'])([^"'<>]+)\1/i,
        /SH_GAME_DAY_URL\s*=\s*(["'])([^"'<>]+)\1/i
      ];
      for (var p = 0; p < patterns.length; p++) {
        var m = rawHtml.match(patterns[p]);
        var rawMatch = m ? (m[2] != null ? m[2] : m[1]) : "";
        if (rawMatch) {
          var cleaned = unescapeAttrUrl(rawMatch);
          if (cleaned) return { url: cleaned, rootPresent: rootPresent };
        }
      }
    }
    return { url: "", rootPresent: rootPresent };
  }

  function checkHomeCandidate(path) {
    return fetch(path, { credentials: "same-origin", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) return { url: "", rootPresent: false };
        return res.text().then(function (html) {
          if (!html) return { url: "", rootPresent: false };
          var doc = null;
          try {
            doc = new DOMParser().parseFromString(html, "text/html");
          } catch (e) {}
          return extractGameDayUrlFromDoc(doc, html);
        });
      })
      .catch(function () {
        return { url: "", rootPresent: false };
      });
  }

  function resolveThreadUrl() {
    var localRes = extractGameDayUrlFromDoc(document, "");
    var local = localRes.url;
    if (!local && typeof window.SH_GAME_DAY_URL === "string" && window.SH_GAME_DAY_URL.trim()) {
      local = window.SH_GAME_DAY_URL.trim();
    }
    if (!local) {
      local = extractFromProBoardsPlugins();
    }
    if (local) {
      var normLocal = normalizeSameOriginPath(local);
      if (normLocal) {
        writeCachedThreadPath(normLocal);
        return Promise.resolve(normLocal);
      }
    }

    return checkHomeCandidate("/").then(function (homeRes) {
      if (homeRes.url) {
        var normHome = normalizeSameOriginPath(homeRes.url);
        if (normHome) {
          writeCachedThreadPath(normHome);
          return normHome;
        }
      }
      return checkHomeCandidate("/forum").then(function (forumRes) {
        if (forumRes.url) {
          var normForum = normalizeSameOriginPath(forumRes.url);
          if (normForum) {
            writeCachedThreadPath(normForum);
            return normForum;
          }
        }
        if (homeRes.rootPresent || forumRes.rootPresent) {
          writeCachedThreadPath("");
          return "";
        }
        return readCachedThreadPath();
      });
    });
  }

  function parseProBoardsTimestamp(postEl) {
    var tsEl = postEl.querySelector("abbr.time[data-timestamp], abbr.o-timestamp[data-timestamp], .date abbr[data-timestamp]");
    if (tsEl) {
      var raw = Number(tsEl.getAttribute("data-timestamp"));
      if (isFinite(raw) && raw > 0) {
        return raw < 1e12 ? raw * 1000 : raw;
      }
    }
    var timeEl = postEl.querySelector("time[datetime]");
    if (timeEl) {
      var parsed = Date.parse(timeEl.getAttribute("datetime") || "");
      if (isFinite(parsed)) return parsed;
    }
    var abbrEl = postEl.querySelector("abbr.time, abbr.o-timestamp, .date abbr");
    if (abbrEl) {
      var textTs = Date.parse(abbrEl.getAttribute("title") || abbrEl.textContent || "");
      if (isFinite(textTs)) return textTs;
    }
    return 0;
  }

  function extractFormattedText(node) {
    if (!node) return "";
    if (node.nodeType === 3) {
      return String(node.nodeValue || "").replace(/[ \t\r\n]+/g, " ");
    }
    if (node.nodeType !== 1) return "";
    var tag = String(node.tagName || "").toUpperCase();
    if (tag === "BR") return "\n";
    var children = node.childNodes || [];
    if (tag === "TR") {
      var cellParts = [];
      for (var c = 0; c < children.length; c++) {
        var cTag = children[c].nodeType === 1 ? String(children[c].tagName || "").toUpperCase() : "";
        if (cTag === "TH" || cTag === "TD") {
          var cellTxt = extractFormattedText(children[c]).replace(/\s+/g, " ").trim();
          if (cellTxt) cellParts.push(cellTxt);
        }
      }
      return cellParts.length ? "\n" + cellParts.join(" | ") + "\n" : "";
    }
    var isBlock =
      tag === "P" || tag === "DIV" || tag === "LI" || tag === "TABLE" ||
      tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4" || tag === "H5" || tag === "H6";
    var out = "";
    for (var i = 0; i < children.length; i++) {
      out += extractFormattedText(children[i]);
    }
    if (tag === "LI" && out.trim()) {
      out = "• " + out.trim();
    }
    return isBlock ? "\n" + out + "\n" : out;
  }

  function sanitizeNodeChildrenToHtml(parent) {
    var html = "";
    var children = parent.childNodes || [];
    for (var i = 0; i < children.length; i++) {
      html += sanitizeNodeToHtml(children[i]);
    }
    return html;
  }

  function sanitizeNodeToHtml(node) {
    if (!node) return "";
    if (node.nodeType === 3) {
      return esc(String(node.nodeValue || "").replace(/\r/g, ""));
    }
    if (node.nodeType !== 1) return "";

    var tag = String(node.tagName || "").toUpperCase();
    if (
      tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" ||
      tag === "OBJECT" || tag === "EMBED" || tag === "SVG" ||
      tag === "FORM" || tag === "INPUT" || tag === "BUTTON"
    ) {
      return "";
    }
    if (tag === "BR") return "<br>";
    if (tag === "HR") return "<hr>";

    var inner = sanitizeNodeChildrenToHtml(node);

    if (tag === "B" || tag === "STRONG") return "<strong>" + inner + "</strong>";
    if (tag === "I" || tag === "EM") return "<em>" + inner + "</em>";
    if (tag === "U") return "<u>" + inner + "</u>";
    if (tag === "S" || tag === "STRIKE") return "<s>" + inner + "</s>";
    if (tag === "SMALL" || tag === "SUB" || tag === "SUP") {
      return "<" + tag.toLowerCase() + ">" + inner + "</" + tag.toLowerCase() + ">";
    }
    if (tag === "P") return inner.trim() ? "<p>" + inner + "</p>" : "";
    if (tag === "DIV") return inner.trim() ? "<div>" + inner + "</div>" : "";
    if (tag === "UL" || tag === "OL" || tag === "LI") {
      return "<" + tag.toLowerCase() + ">" + inner + "</" + tag.toLowerCase() + ">";
    }
    if (tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4" || tag === "H5" || tag === "H6") {
      return inner.trim() ? "<p><strong>" + inner + "</strong></p>" : "";
    }
    if (tag === "A") {
      var href = sanitizeLinkHref(node.getAttribute && node.getAttribute("href"));
      if (!href) return inner;
      var ext = /^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
      return '<a href="' + esc(href) + '"' + ext + ">" + inner + "</a>";
    }
    if (tag === "TABLE") {
      return '<div class="sh-cc-ticker-table-wrap"><table class="sh-cc-ticker-table"><tbody>' +
        inner +
        "</tbody></table></div>";
    }
    if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT") {
      return inner;
    }
    if (tag === "TR") {
      return "<tr>" + inner + "</tr>";
    }
    if (tag === "TH" || tag === "TD") {
      var lower = tag.toLowerCase();
      var attrs = "";
      var cs = parseInt(node.getAttribute && node.getAttribute("colspan"), 10);
      var rs = parseInt(node.getAttribute && node.getAttribute("rowspan"), 10);
      if (cs > 1 && cs <= 20) attrs += ' colspan="' + cs + '"';
      if (rs > 1 && rs <= 20) attrs += ' rowspan="' + rs + '"';
      var safeStyle = sanitizeCellStyle(node.getAttribute && node.getAttribute("style"));
      if (safeStyle) attrs += ' style="' + esc(safeStyle) + '"';
      return "<" + lower + attrs + ">" + inner + "</" + lower + ">";
    }

    return inner;
  }

  function extractPostContent(postEl) {
    var msg =
      postEl.querySelector(".message") ||
      postEl.querySelector(".post-content") ||
      postEl.querySelector("td.content article") ||
      postEl.querySelector("article");
    if (!msg) return { snippet: "", fullHtml: "", hasTable: false };
    var clone = msg.cloneNode(true);
    var garbage = clone.querySelectorAll(
      ".quote, blockquote, .quote_header, .quote_body, .edited_by, .signature, script, style, iframe, object, embed, form, input, button, svg"
    );
    for (var i = 0; i < garbage.length; i++) {
      if (garbage[i].parentNode) garbage[i].parentNode.removeChild(garbage[i]);
    }
    var hasTable = Boolean(clone.querySelector("table"));
    var fullHtml = sanitizeNodeChildrenToHtml(clone).trim();
    var rawStructured = extractFormattedText(clone) || clone.textContent || "";
    var lines = rawStructured.replace(/\r/g, "").split("\n");
    var cleanedLines = [];
    for (var l = 0; l < lines.length; l++) {
      var ln = lines[l].replace(/[ \t]+/g, " ").trim();
      if (ln) cleanedLines.push(ln);
    }
    var compact = cleanedLines.join(" · ").replace(/\s+/g, " ").trim();
    if (!compact) {
      compact = String(clone.textContent || "").replace(/\s+/g, " ").trim();
    }
    var snippet = compact;
    if (snippet.length > MAX_SNIPPET_CHARS) {
      snippet = snippet.slice(0, MAX_SNIPPET_CHARS - 3).replace(/\s+\S*$/, "") + "...";
    }
    return {
      snippet: snippet,
      fullHtml: fullHtml,
      hasTable: hasTable
    };
  }

  function parseThreadDoc(html, currentPath) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var titleEl = doc.querySelector(".title-bar h1, .title-bar h2, h1.thread-title, title");
    var rawTitle = titleEl ? titleEl.textContent.trim() : "";
    var isErrorPage =
      /oops,\s*there was an error/i.test(rawTitle) ||
      Boolean(doc.querySelector(".container.error, #error-message"));
    var title = rawTitle ? rawTitle.replace(/\s*\|.*$/, "").trim() : "Game Day Thread";
    if (isErrorPage) {
      return {
        title: title,
        isErrorPage: true,
        maxPage: 1,
        lastPagePath: "",
        posts: []
      };
    }

    var maxPage = 1;
    var lastPageHref = "";
    var pageLinks = doc.querySelectorAll(".ui-pagination a[href], .pagination a[href], a[href*='page=']");
    for (var p = 0; p < pageLinks.length; p++) {
      var a = pageLinks[p];
      var href = a.getAttribute("href") || "";
      var pm = href.match(/[?&]page=(\d+)/i);
      if (pm) {
        var pNum = parseInt(pm[1], 10);
        if (pNum > maxPage) {
          maxPage = pNum;
          lastPageHref = href;
        }
      }
    }

    var postEls = doc.querySelectorAll("tr.item.post, tr[id^='post-'], .posts .post, div.post[id^='post-']");
    var posts = [];
    for (var i = 0; i < postEls.length; i++) {
      var el = postEls[i];
      var rawId = el.getAttribute("id") || el.getAttribute("data-id") || "";
      var postId = rawId.replace(/^post-/, "").replace(/[^0-9]/g, "");
      if (!postId) {
        var anchor = el.querySelector("a[name^='post-'], a[href*='/post/']");
        if (anchor) {
          var mId = (anchor.getAttribute("name") || anchor.getAttribute("href") || "").match(/post[\/-](\d+)/i);
          if (mId) postId = mId[1];
        }
      }

      var authorEl =
        el.querySelector(".user-link, .js-user-link, .o-user-link, .post-author a, td.left-panel a[href*='/user/']") ||
        el.querySelector(".post-author, .user_name");
      var author = authorEl ? authorEl.textContent.replace(/\s+/g, " ").trim() : "Fan";
      var content = extractPostContent(el);
      if (!content.snippet && !content.fullHtml) continue;

      var ts = parseProBoardsTimestamp(el);
      var abbrText = "";
      var abbrNode = el.querySelector("abbr.time, abbr.o-timestamp, .date abbr");
      if (abbrNode) abbrText = abbrNode.textContent.replace(/\s+/g, " ").trim();

      var postHref = postId
        ? "/post/" + postId + "/thread"
        : (currentPath || state.threadUrl) + (rawId ? "#" + rawId : "");

      posts.push({
        id: postId || String(i),
        author: author,
        snippet: content.snippet || "View table post",
        fullHtml: content.fullHtml || esc(content.snippet),
        hasTable: content.hasTable,
        timeLabel: ts ? formatRelativeTime(ts) : abbrText,
        url: postHref
      });
    }

    return {
      title: title,
      isErrorPage: false,
      maxPage: maxPage,
      lastPagePath: lastPageHref ? normalizeSameOriginPath(lastPageHref, currentPath) : "",
      posts: posts
    };
  }

  function fetchThreadPosts(force) {
    if (state.muted && !force) {
      return resolveThreadUrl().then(function (resolvedPath) {
        state.threadUrl = resolvedPath;
        renderTicker();
      });
    }
    state.lastThreadPollAt = Date.now();
    return resolveThreadUrl().then(function (resolvedPath) {
      state.threadUrl = resolvedPath;
      if (!resolvedPath) {
        state.posts = [];
        state.lastPagePath = "";
        state.threadError = "";
        renderTicker();
        return;
      }

      return fetch(resolvedPath, { credentials: "same-origin", cache: "no-store" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.text();
        })
        .then(function (html) {
          var first = parseThreadDoc(html, resolvedPath);
          if (first.isErrorPage) return first;
          state.threadTitle = first.title || "Game Day Thread";
          if (first.maxPage > 1 && first.lastPagePath && first.lastPagePath !== resolvedPath) {
            state.lastPagePath = first.lastPagePath;
            return fetch(first.lastPagePath, { credentials: "same-origin", cache: "no-store" })
              .then(function (res2) {
                if (!res2.ok) return first;
                return res2.text().then(function (html2) {
                  return parseThreadDoc(html2, first.lastPagePath);
                });
              })
              .catch(function () {
                return first;
              });
          }
          state.lastPagePath = resolvedPath;
          return first;
        })
        .then(function (finalDoc) {
          if (finalDoc && finalDoc.isErrorPage) {
            state.posts = [];
            state.threadError = "Thread unavailable on this forum — verify the Game Day Thread link.";
            renderTicker();
            return;
          }
          var list = (finalDoc.posts || []).slice(-MAX_TICKER_POSTS).reverse();
          state.posts = list;
          state.threadError = "";
          if (state.tickerIdx >= list.length) state.tickerIdx = 0;
          renderTicker();
        })
        .catch(function () {
          state.threadError = "Unable to load thread posts right now.";
          renderTicker();
        });
    });
  }

  function isLiveGameMode() {
    var seasonEl = document.getElementById("sh-command-season-results");
    if (seasonEl && seasonEl.style && seasonEl.style.display === "none") {
      return true;
    }
    var sb = document.getElementById("sh-command-scoreboard");
    if (sb) {
      var kicker = sb.querySelector(".sh-cc-kicker");
      if (kicker && /^\s*LIVE\b/i.test(kicker.textContent || "")) {
        return true;
      }
    }
    return false;
  }

  function syncNewsPanelVisibility() {
    var newsSec = document.getElementById("sh-cc-news-panel");
    if (!newsSec) return;
    newsSec.style.display = isLiveGameMode() ? "none" : "";
  }

  function detectOpponentFromScoreboard() {
    var sb = document.getElementById("sh-command-scoreboard");
    if (!sb) return "";
    var names = sb.querySelectorAll(".sh-cc-team-name");
    for (var i = 0; i < names.length; i++) {
      var txt = (names[i].textContent || "").trim();
      if (txt && !/siena/i.test(txt)) {
        return txt.toLowerCase();
      }
    }
    return "";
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

  function fetchNewsFeed() {
    var bucket = Math.floor(Date.now() / 300000);
    var url = NEWS_RAW_URL + "?t=" + bucket;
    return fetch(url, { credentials: "omit", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .catch(function () {
        return fetch(NEWS_CDN_URL + "?t=" + bucket, { credentials: "omit", cache: "no-store" }).then(function (r2) {
          if (!r2.ok) throw new Error("HTTP " + r2.status);
          return r2.json();
        });
      })
      .then(function (data) {
        state.newsItems = Array.isArray(data && data.items) ? data.items : [];
        state.newsGeneratedAt = (data && data.generatedAt) || "";
        state.newsLoaded = true;
        state.newsError = "";
        renderNewsPanel();
      })
      .catch(function () {
        state.newsLoaded = true;
        state.newsError = "News feed is initializing or temporarily unavailable.";
        renderNewsPanel();
      });
  }

  function ensureAnchors() {
    var root = document.getElementById("sh-command-center");
    if (!root) return false;

    if (!document.getElementById("sh-cc-thread-ticker")) {
      var sb = document.getElementById("sh-command-scoreboard");
      var tickerEl = document.createElement("div");
      tickerEl.id = "sh-cc-thread-ticker";
      tickerEl.className = "sh-cc-ticker-bar";
      if (sb && sb.parentNode) {
        sb.insertAdjacentElement("afterend", tickerEl);
      } else {
        root.appendChild(tickerEl);
      }
      bindTickerEvents(tickerEl);
    }

    if (!document.getElementById("sh-cc-news-panel")) {
      var seasonSec = document.getElementById("sh-command-season-results");
      var newsSec = document.createElement("section");
      newsSec.id = "sh-cc-news-panel";
      newsSec.className = "sh-cc-section";
      newsSec.innerHTML =
        '<div class="sh-cc-section-title sh-cc-news-header">' +
        '  <span>BEAT COVERAGE &amp; SIENA NEWS</span>' +
        '  <span class="sh-cc-news-meta" id="sh-cc-news-meta">Loading coverage...</span>' +
        '</div>' +
        '<div id="sh-cc-news-body" class="sh-cc-empty">Loading latest Siena basketball articles...</div>';

      var seasonWrapper = seasonSec && seasonSec.closest ? seasonSec.closest(".sh-cc-section") : null;
      if (seasonWrapper && seasonWrapper.parentNode) {
        seasonWrapper.insertAdjacentElement("beforebegin", newsSec);
      } else {
        root.appendChild(newsSec);
      }
      bindNewsEvents(newsSec);
    }

    syncNewsPanelVisibility();
    return true;
  }

  function bindTickerEvents(tickerEl) {
    tickerEl.addEventListener("mouseenter", function () {
      state.hovered = true;
    });
    tickerEl.addEventListener("mouseleave", function () {
      state.hovered = false;
    });
    tickerEl.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-ticker-action]") : null;
      if (!btn) return;
      hashScrollAborted = true;
      var action = btn.getAttribute("data-ticker-action");
      if (action === "prev" && state.posts.length) {
        state.tickerIdx = (state.tickerIdx - 1 + state.posts.length) % state.posts.length;
        renderTicker();
      } else if (action === "next" && state.posts.length) {
        state.tickerIdx = (state.tickerIdx + 1) % state.posts.length;
        renderTicker();
      } else if (action === "pause") {
        state.paused = !state.paused;
        renderTicker();
      } else if (action === "expand" && state.posts.length) {
        state.expanded = !state.expanded;
        renderTicker();
      } else if (action === "mute") {
        state.muted = !state.muted;
        if (state.muted) {
          state.expanded = false;
        }
        writeMutedPref(state.muted);
        renderTicker();
        if (!state.muted && (!state.posts.length || Date.now() - state.lastThreadPollAt > 15000)) {
          fetchThreadPosts(true);
        }
      } else if (action === "refresh") {
        fetchThreadPosts(true);
      }
    });
  }

  function bindNewsEvents(newsSec) {
    newsSec.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-news-toggle]") : null;
      if (!btn) return;
      hashScrollAborted = true;
      state.showAllNews = !state.showAllNews;
      renderNewsPanel();
    });
  }

  function renderTicker() {
    if (!ensureAnchors()) return;
    var el = document.getElementById("sh-cc-thread-ticker");
    if (!el) return;

    var hasPosts = state.posts.length > 0;
    var active = hasPosts ? state.posts[state.tickerIdx % state.posts.length] : null;
    var targetThreadUrl = state.lastPagePath || state.threadUrl || "/";

    if (state.muted) {
      el.className = "sh-cc-ticker-bar is-muted";
      el.innerHTML =
        '<div class="sh-cc-ticker-main">' +
        '  <div class="sh-cc-ticker-label">' +
        '    <span class="sh-cc-ticker-dot is-idle"></span>' +
        '    <span>GAME THREAD</span>' +
        '  </div>' +
        '  <div class="sh-cc-ticker-stage">' +
        '    <div class="sh-cc-ticker-empty">Posts muted — click Show Posts to resume live thread updates.</div>' +
        '  </div>' +
        '  <div class="sh-cc-ticker-actions">' +
        '    <button type="button" class="sh-cc-ticker-btn sh-cc-ticker-text-btn is-active" data-ticker-action="mute" title="Show game thread posts" aria-label="Show game thread posts">Show Posts</button>' +
        (state.threadUrl
          ? '<a class="sh-cc-ticker-join" href="' + esc(targetThreadUrl) + '">Join Thread &rarr;</a>'
          : '<a class="sh-cc-ticker-join" href="/">Forum &rarr;</a>') +
        '  </div>' +
        '</div>';
      return;
    }

    el.className = "sh-cc-ticker-bar";

    var stageHtml = "";
    if (!state.threadUrl) {
      stageHtml =
        '<div class="sh-cc-ticker-empty">Game Day Thread URL not configured yet in Fan Zone Root.</div>';
    } else if (state.threadError && !hasPosts) {
      stageHtml = '<div class="sh-cc-ticker-empty">' + esc(state.threadError) + "</div>";
    } else if (!hasPosts) {
      stageHtml = '<div class="sh-cc-ticker-empty">Waiting for replies in ' + esc(state.threadTitle) + "...</div>";
    } else {
      stageHtml =
        '<a class="sh-cc-ticker-post" href="' +
        esc(active.url) +
        '">' +
        '<span class="sh-cc-ticker-author">' +
        esc(active.author) +
        "</span>" +
        (active.timeLabel ? '<span class="sh-cc-ticker-time">' + esc(active.timeLabel) + "</span>" : "") +
        '<span class="sh-cc-ticker-snippet">' +
        esc(active.snippet) +
        "</span>" +
        "</a>";
    }

    var counterHtml = hasPosts
      ? '<span class="sh-cc-ticker-counter">' + ((state.tickerIdx % state.posts.length) + 1) + "/" + state.posts.length + "</span>"
      : "";

    var expandLabel = state.expanded ? "Less" : (active && active.hasTable ? "Full Table" : "Full Post");

    var expandedHtml = "";
    if (hasPosts && state.expanded && active) {
      expandedHtml =
        '<div class="sh-cc-ticker-expanded">' +
        '  <div class="sh-cc-ticker-expanded-head">' +
        '    <div class="sh-cc-ticker-expanded-meta">' +
        '      <span class="sh-cc-ticker-author">' + esc(active.author) + "</span>" +
        (active.timeLabel ? '<span class="sh-cc-ticker-time">' + esc(active.timeLabel) + "</span>" : "") +
        '    </div>' +
        '    <a class="sh-cc-ticker-expanded-link" href="' + esc(active.url) + '">Open Post in Thread &rarr;</a>' +
        '  </div>' +
        '  <div class="sh-cc-ticker-expanded-body">' + (active.fullHtml || esc(active.snippet)) + "</div>" +
        '</div>';
    }

    el.innerHTML =
      '<div class="sh-cc-ticker-main">' +
      '  <div class="sh-cc-ticker-label">' +
      '    <span class="sh-cc-ticker-dot' + (hasPosts ? "" : " is-idle") + '"></span>' +
      '    <span>GAME THREAD</span>' +
      '  </div>' +
      '  <div class="sh-cc-ticker-stage">' +
      stageHtml +
      '  </div>' +
      '  <div class="sh-cc-ticker-actions">' +
      counterHtml +
      (hasPosts
        ? '<button type="button" class="sh-cc-ticker-btn" data-ticker-action="prev" title="Previous reply" aria-label="Previous reply">&lsaquo;</button>' +
          '<button type="button" class="sh-cc-ticker-btn" data-ticker-action="pause" title="' +
          (state.paused ? "Resume auto-scroll" : "Pause auto-scroll") +
          '" aria-label="Toggle auto-scroll">' +
          (state.paused ? "&#9654;" : "&#10074;&#10074;") +
          "</button>" +
          '<button type="button" class="sh-cc-ticker-btn" data-ticker-action="next" title="Next reply" aria-label="Next reply">&rsaquo;</button>' +
          '<button type="button" class="sh-cc-ticker-btn sh-cc-ticker-text-btn' + (state.expanded ? " is-active" : "") + '" data-ticker-action="expand" title="' +
          (state.expanded ? "Collapse full post" : "Read full post") +
          '" aria-label="Toggle full post" aria-expanded="' + (state.expanded ? "true" : "false") + '">' +
          expandLabel +
          "</button>"
        : "") +
      '<button type="button" class="sh-cc-ticker-btn" data-ticker-action="refresh" title="Refresh thread replies" aria-label="Refresh thread replies">&#8635;</button>' +
      '<button type="button" class="sh-cc-ticker-btn sh-cc-ticker-text-btn" data-ticker-action="mute" title="Mute game thread posts" aria-label="Mute game thread posts">Mute</button>' +
      (state.threadUrl
        ? '<a class="sh-cc-ticker-join" href="' + esc(targetThreadUrl) + '">Join Thread &rarr;</a>'
        : '<a class="sh-cc-ticker-join" href="/">Forum &rarr;</a>') +
      '  </div>' +
      '</div>' +
      expandedHtml;
  }

  function renderNewsPanel() {
    if (!ensureAnchors()) return;
    syncNewsPanelVisibility();
    var body = document.getElementById("sh-cc-news-body");
    var meta = document.getElementById("sh-cc-news-meta");
    if (!body) return;

    state.opponentKey = detectOpponentFromScoreboard();

    if (meta) {
      if (state.newsGeneratedAt) {
        meta.textContent = "Updated " + formatNewsDate(state.newsGeneratedAt);
      } else if (state.newsLoaded) {
        meta.textContent = "RSS Digest";
      }
    }

    if (!state.newsLoaded) {
      body.className = "sh-cc-empty";
      body.textContent = "Loading latest Siena basketball articles...";
      return;
    }

    if (!state.newsItems.length) {
      body.className = "sh-cc-empty";
      body.textContent = state.newsError || "No recent Siena basketball articles found.";
      return;
    }

    var sorted = state.newsItems
      .map(function (item, idx) {
        return {
          item: item,
          idx: idx,
          matchup: isOpponentMatch(item, state.opponentKey)
        };
      })
      .sort(function (a, b) {
        if (a.matchup !== b.matchup) return a.matchup ? -1 : 1;
        return a.idx - b.idx;
      });

    var limit = state.showAllNews ? sorted.length : Math.min(INITIAL_NEWS_LIMIT, sorted.length);
    var cards = [];
    for (var i = 0; i < limit; i++) {
      var entry = sorted[i];
      var art = entry.item;
      var href = safeHttpUrl(art.url);
      if (!href) continue;

      var badgeHtml = entry.matchup
        ? '<span class="sh-cc-news-tag">MATCHUP</span>'
        : art.official
        ? '<span class="sh-cc-news-tag is-official">OFFICIAL</span>'
        : "";

      cards.push(
        '<article class="sh-cc-news-card' +
          (entry.matchup ? " is-matchup" : "") +
          '">' +
          '  <div class="sh-cc-news-top">' +
          '    <div class="sh-cc-news-source-wrap">' +
          '      <span class="sh-cc-news-source">' +
          esc(art.source || "Siena News") +
          '</span>' +
          badgeHtml +
          '    </div>' +
          '    <span class="sh-cc-news-date">' +
          esc(formatNewsDate(art.publishedAt)) +
          '</span>' +
          '  </div>' +
          '  <a class="sh-cc-news-title" href="' +
          esc(href) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc(art.title) +
          '</a>' +
          (art.snippet ? '  <div class="sh-cc-news-snippet">' + esc(art.snippet) + '</div>' : "") +
          '</article>'
      );
    }

    var toggleHtml =
      sorted.length > INITIAL_NEWS_LIMIT
        ? '<div class="sh-cc-news-footer"><button type="button" class="sh-cc-news-toggle" data-news-toggle="1">' +
          (state.showAllNews ? "Show fewer articles" : "Show all " + sorted.length + " articles") +
          '</button></div>'
        : "";

    body.className = "";
    body.innerHTML = '<div class="sh-cc-news-grid">' + cards.join("") + "</div>" + toggleHtml;
    window.setTimeout(scrollToHashTargetIfNeeded, 150);
  }

  function startTimers() {
    if (!cycleTimer) {
      cycleTimer = window.setInterval(function () {
        if (state.muted || state.paused || state.hovered || state.expanded || state.posts.length <= 1) return;
        state.tickerIdx = (state.tickerIdx + 1) % state.posts.length;
        renderTicker();
      }, TICKER_CYCLE_MS);
    }
    if (!pollTimer) {
      pollTimer = window.setInterval(function () {
        if (!state.muted && document.visibilityState === "visible") {
          fetchThreadPosts();
        }
      }, THREAD_POLL_MS);
    }
  }

  var hashScrollWindowEndsAt = 0;
  var hashScrollDidFirst = false;
  var hashScrollAborted = false;
  var hashLastOffsetTop = null;
  var hashResizeObserver = null;

  function getDocOffsetTop(el) {
    var top = 0;
    var cur = el;
    while (cur && typeof cur.offsetTop === "number") {
      top += cur.offsetTop;
      cur = cur.offsetParent;
    }
    return top;
  }

  function scrollToHashTargetIfNeeded() {
    if (hashScrollAborted) return;
    var hash = String((window.location && window.location.hash) || "").replace(/^#/, "");
    if (hash !== "sh-cc-news-panel" && hash !== "sh-cc-thread-ticker") return;
    if (!hashScrollWindowEndsAt) {
      hashScrollWindowEndsAt = Date.now() + 8000;
    }
    if (Date.now() > hashScrollWindowEndsAt) return;

    var target = document.getElementById(hash);
    if (!target || (target.style && target.style.display === "none")) return;
    if (hash === "sh-cc-news-panel" && !state.newsLoaded) return;

    var absTop = getDocOffsetTop(target);
    if (!hashScrollDidFirst) {
      window.scrollTo({ top: Math.max(0, absTop - 16), behavior: "auto" });
      hashLastOffsetTop = absTop;
      hashScrollDidFirst = true;
      return;
    }

    if (hashLastOffsetTop !== null && absTop !== hashLastOffsetTop) {
      var delta = absTop - hashLastOffsetTop;
      hashLastOffsetTop = absTop;
      var curY = window.scrollY || window.pageYOffset || 0;
      window.scrollTo({ top: Math.max(0, curY + delta), behavior: "auto" });
      return;
    }

    var rect = typeof target.getBoundingClientRect === "function" ? target.getBoundingClientRect() : null;
    if (rect && Math.abs(rect.top - 16) > 40) {
      window.scrollTo({ top: Math.max(0, absTop - 16), behavior: "auto" });
      hashLastOffsetTop = absTop;
    }
  }

  function attachHashResizeObserver() {
    if (hashResizeObserver || typeof ResizeObserver !== "function") return;
    var hash = String((window.location && window.location.hash) || "").replace(/^#/, "");
    if (hash !== "sh-cc-news-panel" && hash !== "sh-cc-thread-ticker") return;
    var root = document.getElementById("sh-command-center");
    if (!root) return;
    hashResizeObserver = new ResizeObserver(function () {
      scrollToHashTargetIfNeeded();
    });
    hashResizeObserver.observe(root);
  }

  function scheduleMount() {
    if (renderQueued) return;
    renderQueued = true;
    window.setTimeout(function () {
      renderQueued = false;
      if (!ensureAnchors()) return;
      renderTicker();
      renderNewsPanel();
      attachHashResizeObserver();
      scrollToHashTargetIfNeeded();
    }, 60);
  }

  function init() {
    state.muted = readMutedPref();

    var abortHashScroll = function () {
      hashScrollAborted = true;
      if (hashResizeObserver) {
        hashResizeObserver.disconnect();
      }
    };
    window.addEventListener("wheel", abortHashScroll, { passive: true, once: true });
    window.addEventListener("touchstart", abortHashScroll, { passive: true, once: true });
    window.addEventListener("keydown", function (e) {
      if (e && (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "PageUp" || e.key === "PageDown" || e.key === " ")) {
        abortHashScroll();
      }
    }, { passive: true });
    window.addEventListener("load", scrollToHashTargetIfNeeded);

    if (ensureAnchors()) {
      renderTicker();
      renderNewsPanel();
      fetchThreadPosts();
      fetchNewsFeed();
      startTimers();
      attachHashResizeObserver();
      scrollToHashTargetIfNeeded();
    }

    if (!observerAttached && document.body && typeof MutationObserver === "function") {
      observerAttached = true;
      var obs = new MutationObserver(function () {
        var root = document.getElementById("sh-command-center");
        if (!root) return;
        if (!document.getElementById("sh-cc-thread-ticker") || !document.getElementById("sh-cc-news-panel")) {
          ensureAnchors();
          renderTicker();
          renderNewsPanel();
          if (!state.lastThreadPollAt) fetchThreadPosts();
          if (!state.newsLoaded) fetchNewsFeed();
          startTimers();
          attachHashResizeObserver();
          scrollToHashTargetIfNeeded();
        } else {
          syncNewsPanelVisibility();
          attachHashResizeObserver();
          scrollToHashTargetIfNeeded();
          var nextOpp = detectOpponentFromScoreboard();
          if (nextOpp && nextOpp !== state.opponentKey && state.newsLoaded) {
            scheduleMount();
          }
        }
      });
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style"]
      });
    }

    document.addEventListener("visibilitychange", function () {
      if (!state.muted && document.visibilityState === "visible" && Date.now() - state.lastThreadPollAt > 20000) {
        fetchThreadPosts();
      }
    });
  }

  window.SienaHoopLiveFanFeed = {
    version: VERSION,
    refreshTicker: fetchThreadPosts,
    refreshNews: fetchNewsFeed,
    syncVisibility: syncNewsPanelVisibility,
    _extractGameDayUrlFromDoc: extractGameDayUrlFromDoc,
    _parseThreadDoc: parseThreadDoc,
    _normalizeSameOriginPath: normalizeSameOriginPath
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
