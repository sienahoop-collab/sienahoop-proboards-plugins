/* =====================================================================
   SIENAHOOP — GROWTH INTEL (PHASE 1 & PHASE 2)
   Phase 1: GA4 Guest vs. Member / Page Category tracking
   Phase 2: Repeat-Guest Sign-Up Prompt & Optional Soft Gating
   Zero external servers. Zero IP tracking on visitors.
   ===================================================================== */
(function () {
  "use strict";

  var DEFAULT_CONFIG = {
    enableGa4Tracking: true,
    enableGuestNudge: true,
    enableSoftGates: false, // Flip to true once ready to gate sections listed below

    // When to show the friendly repeat-guest prompt
    minSessionViews: 3,       // 3+ pages in a single browser session
    minDaysVisited: 2,        // OR 2+ separate calendar days in last 14 days
    minTotalViews: 4,         // OR 4+ lifetime views on this browser
    delayMs: 3500,            // Wait 3.5s after page load so it feels natural
    dismissCooldownDays: 3,   // Stay hidden for 3 days after closing

    // ProBoards Auth URLs (override via window.SH_GROWTH_CONFIG if needed)
    signupUrl: "/register",
    loginUrl: "/login",

    // Optional soft gates (kept OFF by default; enableSoftGates: true to activate)
    // Targets deep analytics sections while keeping top summaries & SEO previews open.
    softGates: [
      {
        pathPrefixes: ["/page/the-chalk-and-the-dog", "/the-chalk-and-the-dog"],
        selector: "#cd-tracker-card",
        title: "Unlock the Full 13-Team MAAC ATS & O/U Tracker",
        body: "Create a free SienaHoop account or log in to explore full season cover splits, game-by-game ATS logs, and team drilldowns.",
        minGuestViewsOnSite: 1
      },
      {
        pathPrefixes: ["/page/metro-center"],
        selector: "#metro-section-8",
        title: "Unlock MAAC Advanced Analytics",
        body: "Create a free SienaHoop account or log in to view full conference offensive/defensive efficiency tables and tempo rankings.",
        minGuestViewsOnSite: 1
      }
    ]
  };

  function mergeConfig() {
    var overrides = (typeof window !== "undefined" && window.SH_GROWTH_CONFIG) || {};
    var out = {};
    Object.keys(DEFAULT_CONFIG).forEach(function (k) {
      out[k] = overrides[k] !== undefined ? overrides[k] : DEFAULT_CONFIG[k];
    });
    return out;
  }

  var CFG = mergeConfig();
  var STORAGE_KEY = "sh_growth_guest_v1";
  var SESSION_KEY = "sh_growth_session_v1";
  var ROLLING_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

  var CATEGORY_LABELS = {
    chalk_and_dog: "The Chalk & The Dog",
    live_game_center: "Live Game Center",
    metro_center: "Metro Center",
    tnt_power_rankings: "TNT Power Rankings",
    shakedown_street: "Shakedown Street",
    whistle_report: "The Whistle Report", // Dormant until page goes live
    board: "the message boards",
    thread: "SienaHoop threads",
    home: "SienaHoop",
    custom_page: "SienaHoop",
    other: "SienaHoop"
  };

  var CATEGORY_HEADLINES = {
    metro_center: "You've been checking out Metro Center!",
    chalk_and_dog: "Following the lines on The Chalk & The Dog?",
    live_game_center: "Following Siena on Live Game Center?",
    tnt_power_rankings: "Checking out TNT Power Rankings?",
    shakedown_street: "Hanging out on Shakedown Street?",
    whistle_report: "Checking out The Whistle Report?"
  };

  /* ---------------- Safe Helpers ---------------- */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function isLikelyBot() {
    var ua = (navigator && navigator.userAgent) || "";
    if (navigator && navigator.webdriver) return true;
    return /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|applebot|semrushbot|ahrefsbot|mj12bot|bytespider|gptbot|claudebot|facebookexternalhit|twitterbot|linkedinbot|headlesschrome|lighthouse/i.test(ua);
  }

  function todayKey() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function loadJsonStorage(store, key, fallback) {
    try {
      var raw = store.getItem(key);
      return raw ? JSON.parse(raw) || fallback : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJsonStorage(store, key, val) {
    try {
      store.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  /* ---------------- ProBoards Context Detection ---------------- */
  function detectUserStatus() {
    // Primary: ProBoards built-in client object
    try {
      if (window.pb && typeof window.pb.data === "function") {
        var user = window.pb.data("user");
        if (user) {
          if (user.is_logged_in === true || user.is_logged_in === 1) {
            return user.is_staff ? "staff" : "member";
          }
          if (user.is_logged_in === false || user.is_logged_in === 0) {
            return "guest";
          }
        }
      }
    } catch (_) {}

    // Fallback: inspect ProBoards standard nav links / route
    if (document.querySelector('a[href*="/logout"]')) return "member";
    if (document.querySelector('a[href*="/login"], a[href*="/register"]')) return "guest";
    return "unknown";
  }

  function resolveAuthUrls() {
    var signup = CFG.signupUrl;
    var login = CFG.loginUrl;
    try {
      var regLink = document.querySelector('a[href*="/register"]');
      var logLink = document.querySelector('a[href*="/login"]');
      if (regLink && regLink.getAttribute("href")) signup = regLink.getAttribute("href");
      if (logLink && logLink.getAttribute("href")) login = logLink.getAttribute("href");
    } catch (_) {}
    return { signup: signup, login: login };
  }

  function classifyPage() {
    var path = ((window.location && window.location.pathname) || "/").toLowerCase().replace(/\/+$/, "") || "/";
    var parts = path.split("/").filter(Boolean);

    if (path === "/" || path === "/forum") return { category: "home", entity: "home" };
    if (/^\/(login|register|logout|forgot)/.test(path)) return { category: "auth", entity: parts[0] || "auth" };
    if (path.indexOf("/page/the-chalk-and-the-dog") === 0 || path.indexOf("/the-chalk-and-the-dog") === 0) {
      return { category: "chalk_and_dog", entity: "the-chalk-and-the-dog" };
    }
    if (path.indexOf("/page/referee-intel") === 0 || path.indexOf("/page/ref-intel") === 0 || path.indexOf("/siena-ref-intel") === 0) {
      return { category: "whistle_report", entity: "referee-intel" };
    }
    if (path.indexOf("/page/live-game-center") === 0) return { category: "live_game_center", entity: "live-game-center" };
    if (path.indexOf("/page/metro-center") === 0) return { category: "metro_center", entity: "metro-center" };
    if (path.indexOf("/page/tnt-power-rankings") === 0) return { category: "tnt_power_rankings", entity: "tnt-power-rankings" };
    if (path.indexOf("/page/shakedown-street") === 0) return { category: "shakedown_street", entity: "shakedown-street" };
    if (path.indexOf("/page/") === 0) return { category: "custom_page", entity: parts[1] || "custom" };
    if (path.indexOf("/board/") === 0) return { category: "board", entity: "board_" + (parts[1] || "unknown") };
    if (path.indexOf("/thread/") === 0) return { category: "thread", entity: "thread_" + (parts[1] || "unknown") };
    if (path.indexOf("/members") === 0 && /online/i.test((window.location && window.location.search) || "")) {
      return { category: "members_online", entity: "online" };
    }
    return { category: "other", entity: parts[0] || "other" };
  }

  /* ---------------- Phase 1: GA4 Event Bridge ---------------- */
  var debugEventLog = [];

  function sendGaEvent(eventName, params, userProps) {
    if (!CFG.enableGa4Tracking) return;
    var payload = Object.assign({ non_interaction: eventName === "sh_prompt_shown" }, params || {});
    debugEventLog.push({ ts: new Date().toISOString(), event: eventName, params: payload, userProperties: userProps || null });

    try {
      if (typeof window.gtag === "function") {
        if (userProps) window.gtag("set", "user_properties", userProps);
        window.gtag("event", eventName, payload);
        return;
      }
      if (Array.isArray(window.dataLayer)) {
        if (userProps) {
          window.dataLayer.push({ event: "sh_user_properties", user_properties: userProps });
        }
        window.dataLayer.push(Object.assign({ event: eventName }, payload));
      }
    } catch (_) {}
  }

  /* ---------------- Phase 2: Guest Repeat-Visit Tracker ---------------- */
  function readGuestState() {
    var st = loadJsonStorage(localStorage, STORAGE_KEY, {
      totalViews: 0,
      days: [],
      categories: {},
      lastDismissedAt: 0,
      lastShownAt: 0,
      hasLoggedInBefore: false
    });
    // Prune days older than rolling 14-day window
    var cutoff = Date.now() - ROLLING_DAYS_MS;
    st.days = (Array.isArray(st.days) ? st.days : []).filter(function (dayStr) {
      var ts = Date.parse(dayStr + "T12:00:00Z");
      return isFinite(ts) && ts >= cutoff;
    });
    if (!st.categories || typeof st.categories !== "object") st.categories = {};
    return st;
  }

  function recordVisit(userStatus, pageInfo) {
    var st = readGuestState();
    var sess = loadJsonStorage(sessionStorage, SESSION_KEY, { views: 0 });

    if (userStatus === "member" || userStatus === "staff") {
      st.hasLoggedInBefore = true;
      saveJsonStorage(localStorage, STORAGE_KEY, st);
      return { state: st, sessionViews: sess.views || 0 };
    }

    if (pageInfo.category === "auth") {
      return { state: st, sessionViews: sess.views || 0 };
    }

    st.totalViews = (st.totalViews || 0) + 1;
    var tk = todayKey();
    if (st.days.indexOf(tk) === -1) st.days.push(tk);
    st.categories[pageInfo.category] = (st.categories[pageInfo.category] || 0) + 1;

    sess.views = (sess.views || 0) + 1;

    saveJsonStorage(localStorage, STORAGE_KEY, st);
    saveJsonStorage(sessionStorage, SESSION_KEY, sess);
    return { state: st, sessionViews: sess.views };
  }

  function topCategory(guestState) {
    var bestCat = "home";
    var bestCount = 0;
    Object.keys(guestState.categories || {}).forEach(function (k) {
      if (k === "auth" || k === "other" || k === "home") return;
      if (guestState.categories[k] > bestCount) {
        bestCount = guestState.categories[k];
        bestCat = k;
      }
    });
    return { category: bestCat, count: bestCount };
  }

  function shouldShowNudge(guestState, sessionViews, pageInfo) {
    if (!CFG.enableGuestNudge) return false;
    if (pageInfo.category === "auth" || pageInfo.category === "members_online") return false;
    if (isLikelyBot()) return false;

    var cooldownMs = CFG.dismissCooldownDays * 24 * 60 * 60 * 1000;
    if (guestState.lastDismissedAt && Date.now() - guestState.lastDismissedAt < cooldownMs) {
      return false;
    }

    var hitSession = sessionViews >= CFG.minSessionViews;
    var hitDays = guestState.days.length >= CFG.minDaysVisited;
    var hitTotal = guestState.totalViews >= CFG.minTotalViews;
    return hitSession || hitDays || hitTotal;
  }

  function renderGuestNudge(guestState, pageInfo, forcePreview) {
    if (document.getElementById("sh-guest-nudge")) return;

    var auth = resolveAuthUrls();
    var top = topCategory(guestState);
    var focusCat = CATEGORY_HEADLINES[top.category] ? top.category : pageInfo.category;
    var daysCount = Math.max(1, (guestState.days || []).length);
    var viewsCount = Math.max(1, guestState.totalViews || 0);

    var returningMember = Boolean(guestState.hasLoggedInBefore);
    var kicker = "FREE SIENAHOOP ACCOUNT";
    var title = CATEGORY_HEADLINES[focusCat] || "Enjoying SienaHoop?";
    var body =
      "You've checked out " + viewsCount + " page" + (viewsCount === 1 ? "" : "s") +
      (daysCount >= 2 ? " across " + daysCount + " days" : "") +
      ". Join SienaHoop free or log in to talk Saints hoops with the community.";

    var el = document.createElement("aside");
    el.id = "sh-guest-nudge";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "SienaHoop account invitation");
    el.innerHTML =
      '<div class="sh-nudge-inner">' +
      '  <div class="sh-nudge-top">' +
      '    <div class="sh-nudge-kicker">' + esc(kicker) + '</div>' +
      '    <button type="button" class="sh-nudge-close" aria-label="Dismiss">&times;</button>' +
      '  </div>' +
      '  <h3 class="sh-nudge-title">' + esc(title) + '</h3>' +
      '  <p class="sh-nudge-msg">' + esc(body) + '</p>' +
      '  <ul class="sh-nudge-perks">' +
      '    <li>Post in gameday threads, polls, and recruiting talk</li>' +
      '    <li>Full access to gameday pages, stats, and member-only boards</li>' +
      '    <li>100% free Saints fan community</li>' +
      '  </ul>' +
      '  <div class="sh-nudge-actions">' +
      '    <a class="sh-nudge-btn-primary" href="' + esc(auth.signup) + '" data-sh-nudge-act="signup">Create Free Account</a>' +
      '    <a class="sh-nudge-btn-secondary" href="' + esc(auth.login) + '" data-sh-nudge-act="login">Log In</a>' +
      '  </div>' +
      '  <div class="sh-nudge-foot">' +
      '    <span>Stored locally in your browser &mdash; no spam</span>' +
      '    <button type="button" class="sh-nudge-dismiss-link" data-sh-nudge-act="dismiss">Maybe later</button>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(el);

    if (!forcePreview) {
      guestState.lastShownAt = Date.now();
      saveJsonStorage(localStorage, STORAGE_KEY, guestState);
    }

    sendGaEvent("sh_prompt_shown", {
      page_category: pageInfo.category,
      guest_total_views: viewsCount,
      guest_days_visited: daysCount,
      returning_member_browser: returningMember
    });

    function dismiss(reason) {
      var st = readGuestState();
      st.lastDismissedAt = Date.now();
      saveJsonStorage(localStorage, STORAGE_KEY, st);
      sendGaEvent("sh_prompt_dismissed", {
        page_category: pageInfo.category,
        dismiss_reason: reason || "close"
      });
      if (el.parentNode) el.parentNode.removeChild(el);
    }

    el.querySelector(".sh-nudge-close").addEventListener("click", function () { dismiss("close_x"); });
    el.querySelector('[data-sh-nudge-act="dismiss"]').addEventListener("click", function () { dismiss("maybe_later"); });

    el.querySelector('[data-sh-nudge-act="signup"]').addEventListener("click", function () {
      sendGaEvent("sh_signup_click", { source: "guest_nudge", page_category: pageInfo.category });
    });
    el.querySelector('[data-sh-nudge-act="login"]').addEventListener("click", function () {
      sendGaEvent("sh_login_click", { source: "guest_nudge", page_category: pageInfo.category });
    });
  }

  /* ---------------- Phase 2B: Optional Soft Gates ---------------- */
  var gatedEventSent = {};

  function matchesRulePath(rule, path) {
    var prefixes = Array.isArray(rule.pathPrefixes)
      ? rule.pathPrefixes
      : (rule.pathPrefix ? [rule.pathPrefix] : []);
    if (!prefixes.length) return true;
    return prefixes.some(function (p) {
      return path.indexOf(String(p).toLowerCase()) === 0;
    });
  }

  function buildGateOverlay(rule, pageInfo) {
    var auth = resolveAuthUrls();
    var ov = document.createElement("div");
    ov.className = "sh-soft-gate-overlay";
    ov.innerHTML =
      '<div class="sh-soft-gate-card">' +
      '  <div class="sh-soft-gate-kicker">FREE MEMBER ACCESS</div>' +
      '  <h3>' + esc(rule.title || "Unlock Full SienaHoop Access") + '</h3>' +
      '  <p>' + esc(rule.body || "Create a free account or log in to unlock this section.") + '</p>' +
      '  <div class="sh-soft-gate-actions">' +
      '    <a class="is-primary" href="' + esc(auth.signup) + '" data-sh-gate-act="signup">Join SienaHoop Free</a>' +
      '    <a class="is-secondary" href="' + esc(auth.login) + '" data-sh-gate-act="login">Log In</a>' +
      '  </div>' +
      '</div>';

    ov.querySelector('[data-sh-gate-act="signup"]').addEventListener("click", function () {
      sendGaEvent("sh_signup_click", { source: "soft_gate", page_category: pageInfo.category });
    });
    ov.querySelector('[data-sh-gate-act="login"]').addEventListener("click", function () {
      sendGaEvent("sh_login_click", { source: "soft_gate", page_category: pageInfo.category });
    });
    return ov;
  }

  function applySoftGate(rule, pageInfo) {
    var host = document.querySelector(rule.selector);
    if (!host) return;
    host.classList.add("sh-soft-gate-host");
    host.setAttribute("data-sh-gated", "1");

    function ensureOverlay() {
      if (!host.querySelector(".sh-soft-gate-overlay")) {
        host.appendChild(buildGateOverlay(rule, pageInfo));
      }
    }

    ensureOverlay();

    if (!gatedEventSent[rule.selector]) {
      gatedEventSent[rule.selector] = true;
      sendGaEvent("sh_gate_hit", {
        page_category: pageInfo.category,
        gate_selector: rule.selector
      });
    }

    // Re-attach overlay automatically if async page JS replaces host.innerHTML
    if (typeof MutationObserver === "function" && host.getAttribute("data-sh-gate-obs") !== "1") {
      host.setAttribute("data-sh-gate-obs", "1");
      var obs = new MutationObserver(function () {
        if (!host.classList.contains("sh-soft-gate-host")) host.classList.add("sh-soft-gate-host");
        if (!host.querySelector(".sh-soft-gate-overlay")) {
          ensureOverlay();
        }
      });
      obs.observe(host, { childList: true });
    }
  }

  function runSoftGates(guestState, pageInfo, forceApply) {
    if ((!CFG.enableSoftGates && !forceApply) || isLikelyBot()) return;
    var path = ((window.location && window.location.pathname) || "/").toLowerCase();
    (CFG.softGates || []).forEach(function (rule) {
      if (!forceApply && !matchesRulePath(rule, path)) return;
      if (forceApply && !matchesRulePath(rule, path)) return;
      if (!forceApply && (guestState.totalViews || 0) < (rule.minGuestViewsOnSite || 1)) return;

      // Retry briefly in case custom page JS renders the section asynchronously
      var tries = 0;
      function attempt() {
        var host = document.querySelector(rule.selector);
        if (host) {
          applySoftGate(rule, pageInfo);
        } else if (tries < 16) {
          tries++;
          window.setTimeout(attempt, 450);
        }
      }
      attempt();
    });
  }

  /* ---------------- Boot ---------------- */
  function boot() {
    var userStatus = detectUserStatus();
    var pageInfo = classifyPage();
    var visit = recordVisit(userStatus, pageInfo);

    // Phase 1: send structured context to GA4
    sendGaEvent(
      "sh_page_context",
      {
        user_status: userStatus,
        page_category: pageInfo.category,
        page_entity: pageInfo.entity,
        guest_total_views: userStatus === "guest" ? visit.state.totalViews : 0,
        guest_days_visited: userStatus === "guest" ? visit.state.days.length : 0
      },
      { member_status: userStatus }
    );

    // Phase 2: repeat-guest prompt & optional soft gates (guests only)
    if (userStatus === "guest") {
      if (shouldShowNudge(visit.state, visit.sessionViews, pageInfo)) {
        window.setTimeout(function () {
          renderGuestNudge(visit.state, pageInfo, false);
        }, CFG.delayMs);
      }
      runSoftGates(visit.state, pageInfo, false);
    }

    // Public debug / admin preview handle
    window.SHGrowthIntel = {
      getStatus: function () {
        return { userStatus: userStatus, pageInfo: pageInfo, guestState: readGuestState(), sessionViews: visit.sessionViews };
      },
      getGaLog: function () {
        return debugEventLog.slice();
      },
      previewNudge: function () {
        renderGuestNudge(readGuestState(), pageInfo, true);
      },
      previewSoftGates: function () {
        runSoftGates(readGuestState(), pageInfo, true);
      },
      resetGuestState: function () {
        try {
          localStorage.removeItem(STORAGE_KEY);
          sessionStorage.removeItem(SESSION_KEY);
        } catch (_) {}
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
