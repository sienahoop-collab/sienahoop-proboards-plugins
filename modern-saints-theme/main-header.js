(function () {
  "use strict";

  var FAN_ZONE_HTML = [
    '<div class="sh-home-feature" data-sh-carousel>',
    '  <div class="sh-home-feature__heading">',
    '    <span>THE SAINTS FAN ZONE</span>',
    '    <div class="sh-home-feature__actions">',
'__GAME_DAY_BUTTON__',
    '      <div class="sh-home-carousel-controls">',
    '        <button type="button" class="sh-home-carousel-arrow" data-sh-prev aria-label="Previous cards">&#8592;</button>',
    '        <button type="button" class="sh-home-carousel-arrow" data-sh-next aria-label="Next cards">&#8594;</button>',
    '      </div>',
    '    </div>',
    '  </div>',
    '  <div class="sh-home-feature__viewport">',
    '    <div class="sh-home-feature__grid" data-sh-track>',
    '      <div class="sh-home-card sh-home-card--shakedown">',
    '        <div class="sh-home-card__visual sh-home-card__visual--shakedown">',
    '          <img src="https://cdn.jsdelivr.net/gh/sienahoop-collab/sienahoop-proboards-plugins@main/images/shakedownstreet.png" referrerpolicy="no-referrer" alt="Shakedown Street">',
    '        </div>',
    '        <div class="sh-home-card__body">',
    '          <h3>SHAKEDOWN STREET</h3>',
    '          <p>Get the beat from the street. RSS Intel Feed - All your sports news in one place</p>',
    '          <a class="sh-home-card__link" href="https://sienahoop.proboards.com/page/live-game-center#sh-cc-news-panel">EXPLORE SHAKEDOWN STREET &rarr;</a>',
    '        </div>',
    '      </div>',
    '      <div class="sh-home-card sh-home-card--tnt">',
    '        <div class="sh-home-card__visual sh-home-card__visual--tnt">',
    '          <div class="sh-home-tnt-graphic">',
    '            <span class="sh-home-tnt-kicker">THE LATEST</span>',
    '            <strong>T-N-T</strong>',
    '            <span class="sh-home-tnt-subtitle">TIM &amp; TONY&#39;S POWER RANKINGS</span>',
    '            <span class="sh-home-tnt-rule"></span>',
    '            <span class="sh-home-tnt-tagline">SIENAHOOP PRESENTS</span>',
    '          </div>',
    '        </div>',
    '        <div class="sh-home-card__body">',
    '          <h3>T-N-T POWER RANKINGS</h3>',
    '          <p>See how the Metro teams stack up. Follow the rankings, debate the order, and track the conference race.</p>',
    '          <a class="sh-home-card__link" href="https://sienahoop.proboards.com/page/tnt-power-rankings">VIEW POWER RANKINGS &rarr;</a>',
    '        </div>',
    '      </div>',
    '      <div class="sh-home-card sh-home-card--live">',
    '        <div class="sh-home-card__visual sh-home-card__visual--live">',
    '          <img src="https://i.postimg.cc/mgvVB52c/gamecenteropen.png" referrerpolicy="no-referrer" alt="Siena Saints basketball arena with game scoreboard">',
    '        </div>',
    '        <div class="sh-home-card__body">',
    '          <h3>LIVE GAME CENTER</h3>',
    '          <p>Exclusive live game coverage dedicated to Siena men&#39;s basketball.</p>',
    '          <a class="sh-home-card__link" href="https://sienahoop.proboards.com/page/live-game-center">ACCESS LIVE GAME CENTER &rarr;</a>',
    '        </div>',
    '      </div>',
    '      <div class="sh-home-card sh-home-card--challenge">',
    '        <div class="sh-home-card__visual sh-home-card__visual--challenge">',
    '          <img src="https://i.postimg.cc/7Z91SS2t/menucard3.png" referrerpolicy="no-referrer" alt="Metro Men&#39;s Basketball Tournament Challenge championship trophy">',
    '        </div>',
    '        <div class="sh-home-card__body">',
    '          <h3>METRO TOURNAMENT CHALLENGE</h3>',
    '          <p>Make your picks, compete against fellow Sienahoop members, and follow the conference tournament.</p>',
    '          <span class="sh-home-card__status">COMING IN MARCH</span>',
    '        </div>',
    '      </div>',
    '      <div class="sh-home-card sh-home-card--metro">',
    '        <div class="sh-home-card__visual sh-home-card__visual--metro">',
    '          <img src="https://i.postimg.cc/mrSfGXKj/menucard1a.png" referrerpolicy="no-referrer" alt="Metro Center neon OPEN basketball sign">',
    '        </div>',
    '        <div class="sh-home-card__body">',
    '          <h3>METRO CENTER</h3>',
    '          <p>Explore conference standings, player leaders, team statistics, and more.</p>',
    '          <a class="sh-home-card__link" href="https://sienahoop.proboards.com/page/metro-center">EXPLORE METRO CENTER &rarr;</a>',
    '        </div>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join("\n");

  function isHomePage() {
    var path = (window.location && window.location.pathname) || "/";
    if (path === "/" || path === "/forum") return true;
    try {
      if (window.pb && typeof window.pb.data === "function") {
        var route = window.pb.data("route");
        if (route && route.name === "home") return true;
      }
    } catch (e) {}
    return false;
  }

function escapeAttr(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function resolveGameDayUrl(root) {
    var attrUrl = root && root.getAttribute ? root.getAttribute("data-game-day-url") : "";
    var globalUrl = typeof window.SH_GAME_DAY_URL === "string" ? window.SH_GAME_DAY_URL : "";
    var raw = (attrUrl || globalUrl || "").trim();
    if (!raw || !/^(https?:\/\/|\/)/i.test(raw)) {
      return "";
    }
    return raw;
  }

  function mountFanZone(inlineAnchor) {
    if (document.querySelector(".sh-home-feature[data-sh-carousel]")) return;

    var root = document.getElementById("sh-fan-zone-root");
    var gameDayUrl = resolveGameDayUrl(root);
    var buttonHtml = gameDayUrl
      ? '      <a href="' + escapeAttr(gameDayUrl) + '">\n        <span class="sh-home-feature__label">GAME DAY CENTRAL</span>\n      </a>'
      : "";
    var html = FAN_ZONE_HTML.replace("__GAME_DAY_BUTTON__", buttonHtml);

    if (root) {
      root.innerHTML = html;
    } else if (inlineAnchor && inlineAnchor.parentNode) {
      inlineAnchor.insertAdjacentHTML("beforebegin", html);
    } else {
      if (!isHomePage()) return;
      var content = document.getElementById("content") || document.body;
      if (!content) return;
      var firstContainer = content.querySelector(".container");
      if (firstContainer && firstContainer.parentNode) {
        firstContainer.insertAdjacentHTML("beforebegin", html);
      } else {
        content.insertAdjacentHTML("afterbegin", html);
      }
    }
    if (typeof window.initSaintsFanZoneCarousel === "function") {
      window.initSaintsFanZoneCarousel();
    }
    try {
      document.dispatchEvent(new CustomEvent("sh-fan-zone-rendered"));
    } catch (e) {}
  }

  var currentScript = document.currentScript;
  var inlineAnchor =
    currentScript &&
    document.body &&
    document.body.contains(currentScript)
      ? currentScript
      : null;

  if (document.readyState === "loading" && !inlineAnchor) {
    document.addEventListener("DOMContentLoaded", function () {
      mountFanZone(null);
    });
  } else {
    mountFanZone(inlineAnchor);
  }
})();
