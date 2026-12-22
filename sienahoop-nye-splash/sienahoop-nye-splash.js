/* =====================================================================
   SIENAHOOP — NEW YEAR'S EVE SPLASH & AMBIENT OVERLAY
   Version 1.0.0
   Midnight fireworks show, glowing basketball ball drop, live countdown
   to the new year, champagne-gold confetti, and all 5 Siena Saints
   (#5, #12, #13, #21, #22) celebrating on the court in party hats.
   ===================================================================== */
(function () {
  "use strict";

  if (window.__SH_NYE_LOADED__) return;
  window.__SH_NYE_LOADED__ = true;

  var STORAGE_ENABLED_KEY = "sh_nye_enabled_v1";
  var SESSION_SEEN_KEY = "sh_nye_splash_seen_v1";
  var REDUCED_MOTION = false;
  try {
    REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {}

  var TARGET_YEAR = (function () {
    var now = new Date();
    // On Jan 1–2 celebrate the brand-new year; otherwise count down to next Jan 1
    if (now.getMonth() === 0 && now.getDate() <= 3) return now.getFullYear();
    return now.getFullYear() + 1;
  })();

  var COLORS = {
    emerald: "#006747",
    emeraldBright: "#18b578",
    emeraldDark: "#041c12",
    gold: "#e8b923",
    goldSoft: "#f8e08e",
    champagne: "#fff3c4",
    silver: "#e8eff0",
    woodLight: "#c88d52",
    woodDark: "#9c6632"
  };

  var CALLOUTS = [
    "HAPPY " + TARGET_YEAR + "!",
    "NEW YEAR SWISH!",
    "+3 FOR '" + String(TARGET_YEAR).slice(-2) + "!",
    "GO SAINTS!",
    "METRO MAGIC!"
  ];

  var FIREWORK_PALETTES = [
    [COLORS.gold, COLORS.goldSoft, COLORS.champagne],
    [COLORS.emeraldBright, "#4ade80", COLORS.goldSoft],
    [COLORS.goldSoft, COLORS.silver, "#fef9e7"],
    [COLORS.gold, COLORS.emeraldBright, "#ffffff"]
  ];

  var state = {
    enabled: loadEnabled(),
    splashOpen: false,
    celebratingMidnight: false,
    w: 1280,
    h: 720,
    dpr: 1,
    rafId: 0,
    lastTs: 0,
    time: 0,
    stars: [],
    confettiDriftSplash: [],
    confettiDriftAmbient: [],
    rockets: [],
    sparks: [],
    ambientFireworks: [],
    burstConfetti: [],
    callouts: [],
    extraBalls: [],
    fwTimer: 0.35,
    ambientFwTimer: 4.5,
    countdownTick: 0,
    netWhip: 0,
    netWhipVel: 0,
    rimGlow: 0,
    cheerTimer: 0,
    shotTimer: 0,
    ballT: 0,
    ballStartX: 0,
    ballStartY: 0,
    ballTargetX: 0,
    ballTargetY: 0,
    ballPeakY: 0,
    ballPhase: "dribble",
    ballDropY: 0,
    ballDropVy: 0,
    ballDropX: 0,
    calloutIdx: 0
  };

  var els = {
    splash: null,
    splashCanvas: null,
    splashCtx: null,
    ambient: null,
    ambientCanvas: null,
    ambientCtx: null,
    ctrl: null,
    toggleBtn: null,
    replayBtn: null,
    countdownEl: null
  };

  function loadEnabled() {
    try {
      return localStorage.getItem(STORAGE_ENABLED_KEY) !== "off";
    } catch (_) {
      return true;
    }
  }

  function saveEnabled(on) {
    try {
      localStorage.setItem(STORAGE_ENABLED_KEY, on ? "on" : "off");
    } catch (_) {}
  }

  function hasSeenSplashThisSession() {
    try {
      return sessionStorage.getItem(SESSION_SEEN_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function markSplashSeen() {
    try {
      sessionStorage.setItem(SESSION_SEEN_KEY, "1");
    } catch (_) {}
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function getCountdownInfo() {
    if (state.celebratingMidnight) {
      return { done: true, progress: 1, text: "Welcome to " + TARGET_YEAR + " · Go Saints!" };
    }
    var now = new Date();
    if (now.getMonth() === 0 && now.getDate() <= 3 && now.getFullYear() === TARGET_YEAR) {
      return { done: true, progress: 1, text: "Welcome to " + TARGET_YEAR + " · Go Saints!" };
    }
    var target = new Date(TARGET_YEAR, 0, 1, 0, 0, 0, 0);
    var diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) {
      return { done: true, progress: 1, text: "Welcome to " + TARGET_YEAR + " · Go Saints!" };
    }
    var totalSec = Math.floor(diffMs / 1000);
    var d = Math.floor(totalSec / 86400);
    var h = Math.floor((totalSec % 86400) / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    // Animate ball drop smoothly inside the final 24h (or gently near bottom when far out)
    var dayProgress = clamp(1 - diffMs / (24 * 3600 * 1000), 0.12, 0.96);
    var html = d > 0
      ? "<strong>" + d + "d</strong><span class='shn-sep'>&middot;</span><strong>" + pad2(h) + "h</strong><span class='shn-sep'>&middot;</span><strong>" + pad2(m) + "m</strong><span class='shn-sep'>&middot;</span><strong>" + pad2(s) + "s</strong> until " + TARGET_YEAR
      : "<strong>" + pad2(h) + "h</strong><span class='shn-sep'>&middot;</span><strong>" + pad2(m) + "m</strong><span class='shn-sep'>&middot;</span><strong>" + pad2(s) + "s</strong> until " + TARGET_YEAR;
    return { done: false, progress: dayProgress, html: html };
  }

  function updateCountdownDom() {
    if (!els.countdownEl) return;
    var info = getCountdownInfo();
    if (info.done) {
      els.countdownEl.innerHTML = "<strong>Welcome to " + TARGET_YEAR + "</strong><span class='shn-sep'>&middot;</span>Let's Go Saints!";
    } else {
      els.countdownEl.innerHTML = info.html;
    }
  }

  /* =====================================================================
     DOM SETUP
     ===================================================================== */
  function buildDom() {
    var ambient = document.createElement("div");
    ambient.id = "sh-nye-ambient";
    ambient.setAttribute("aria-hidden", "true");
    ambient.innerHTML = '<canvas id="sh-nye-ambient-canvas"></canvas>';
    document.body.appendChild(ambient);

    var splash = document.createElement("div");
    splash.id = "sh-nye-splash";
    splash.setAttribute("role", "dialog");
    splash.setAttribute("aria-modal", "true");
    splash.setAttribute("aria-label", "SienaHoop New Year's Eve Greeting");
    splash.innerHTML =
      '<canvas id="sh-nye-splash-canvas"></canvas>' +
      '<button type="button" class="shn-close-x" id="shn-close-x" aria-label="Close New Year\'s Eve splash">&times;</button>' +
      '<div class="shn-card">' +
      '  <p class="shn-kicker">SienaHoop &middot; New Year\'s Eve</p>' +
      '  <h1 class="shn-title">Happy New Year,<br/><span>Saints Nation</span></h1>' +
      '  <div class="shn-countdown" id="shn-countdown"></div>' +
      '  <p class="shn-sub">Cheers to a bright ' + TARGET_YEAR + ', great memories together, and big Metro Conference wins all winter long.</p>' +
      '  <div class="shn-actions">' +
      '    <button type="button" class="shn-btn-primary" id="shn-enter-btn">Enter SienaHoop</button>' +
      '    <button type="button" class="shn-btn-secondary" id="shn-disable-btn">Turn Off NYE Overlay</button>' +
      '  </div>' +
      '  <p class="shn-hint">Tap anywhere in the sky to set off fireworks &amp; shoot a three &middot; Toggle anytime in the corner</p>' +
      '</div>';
    document.body.appendChild(splash);

    var ctrl = document.createElement("div");
    ctrl.id = "sh-nye-ctrl";
    ctrl.innerHTML =
      '<button type="button" class="shn-ctrl-btn shn-ctrl-replay" id="shn-replay-btn" title="Watch the New Year\'s Eve splash again">' +
      '  <svg class="shn-ctrl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>' +
      '  <span>Splash</span>' +
      '</button>' +
      '<button type="button" class="shn-ctrl-btn shn-ctrl-toggle" id="shn-toggle-btn" aria-pressed="true">' +
      '  <svg class="shn-ctrl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
      '  <span id="shn-toggle-label">NYE: On</span>' +
      '</button>';
    document.body.appendChild(ctrl);

    els.ambient = ambient;
    els.ambientCanvas = document.getElementById("sh-nye-ambient-canvas");
    els.ambientCtx = els.ambientCanvas.getContext("2d");
    els.splash = splash;
    els.splashCanvas = document.getElementById("sh-nye-splash-canvas");
    els.splashCtx = els.splashCanvas.getContext("2d");
    els.ctrl = ctrl;
    els.toggleBtn = document.getElementById("shn-toggle-btn");
    els.replayBtn = document.getElementById("shn-replay-btn");
    els.countdownEl = document.getElementById("shn-countdown");

    document.getElementById("shn-enter-btn").addEventListener("click", closeSplash);
    document.getElementById("shn-close-x").addEventListener("click", closeSplash);
    document.getElementById("shn-disable-btn").addEventListener("click", function () { setEnabled(false); });
    els.toggleBtn.addEventListener("click", function () { setEnabled(!state.enabled); });
    els.replayBtn.addEventListener("click", function () {
      if (!state.enabled) setEnabled(true);
      openSplash();
    });

    els.splashCanvas.addEventListener("pointerdown", function (e) {
      var rect = els.splashCanvas.getBoundingClientRect();
      var cx = e.clientX - rect.left;
      var cy = e.clientY - rect.top;
      explodeFirework(cx, cy, 48, FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)], state.sparks);
      launchBonusShot(cx, cy);
    });

    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.splashOpen) closeSplash();
    });
    window.addEventListener("resize", handleResize, { passive: true });
    updateCountdownDom();
  }

  /* =====================================================================
     RESIZE & PARTICLES
     ===================================================================== */
  function handleResize() {
    state.w = Math.max(320, window.innerWidth || 1280);
    state.h = Math.max(420, window.innerHeight || 720);
    state.dpr = Math.min(2, window.devicePixelRatio || 1);

    [
      [els.splashCanvas, els.splashCtx],
      [els.ambientCanvas, els.ambientCtx]
    ].forEach(function (pair) {
      var c = pair[0];
      var ctx = pair[1];
      if (!c || !ctx) return;
      c.width = Math.round(state.w * state.dpr);
      c.height = Math.round(state.h * state.dpr);
      c.style.width = state.w + "px";
      c.style.height = state.h + "px";
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    });

    seedParticles();
    if (REDUCED_MOTION) drawFrame();
  }

  function makeDriftBit(w, h) {
    var palette = [COLORS.goldSoft, COLORS.gold, COLORS.emeraldBright, COLORS.silver];
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      w: rand(3, 6.5),
      h: rand(2, 4),
      vy: rand(20, 56),
      vx: rand(-16, 16),
      swayAmp: rand(10, 26),
      swaySpd: rand(0.6, 1.8),
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI,
      rotSpd: rand(-2.8, 2.8),
      alpha: rand(0.35, 0.85),
      round: Math.random() < 0.35,
      color: palette[Math.floor(Math.random() * palette.length)]
    };
  }

  function seedParticles() {
    var w = state.w;
    var h = state.h;
    state.stars = [];
    var starCount = clamp(Math.round((w * h) / 14500), 45, 115);
    for (var i = 0; i < starCount; i++) {
      state.stars.push({
        x: Math.random() * w,
        y: Math.random() * h * 0.62,
        r: Math.random() < 0.14 ? rand(1.6, 2.4) : rand(0.6, 1.5),
        phase: Math.random() * Math.PI * 2,
        spd: rand(1.2, 3.0)
      });
    }

    state.confettiDriftSplash = [];
    var sc = clamp(Math.round(w / 22), 36, 72);
    for (var j = 0; j < sc; j++) state.confettiDriftSplash.push(makeDriftBit(w, h));

    state.confettiDriftAmbient = [];
    var ac = clamp(Math.round(w / 38), 20, 42);
    for (var k = 0; k < ac; k++) state.confettiDriftAmbient.push(makeDriftBit(w, h));
  }

  /* =====================================================================
     COURT & TOWER GEOMETRY
     ===================================================================== */
  function getCourtMetrics() {
    var w = state.w;
    var h = state.h;
    var scale = clamp(Math.min(w / 1180, h / 720), 0.56, 1.15);
    var groundY = h - Math.max(58, h * 0.11);
    var courtW = Math.min(w * 0.92, 920 * scale);
    var courtLeft = (w - courtW) / 2;
    var courtRight = courtLeft + courtW;

    var hoopX = courtRight - 96 * scale;
    var rimY = groundY - 148 * scale;
    var rimX = hoopX - 24 * scale;

    var p1x = courtLeft + courtW * 0.17;
    var p2x = courtLeft + courtW * 0.305; // shooter (#12)
    var p3x = courtLeft + courtW * 0.44;
    var p4x = courtLeft + courtW * 0.575;
    var p5x = courtLeft + courtW * 0.71;
    var towerX = courtLeft + 46 * scale;

    return {
      scale: scale,
      groundY: groundY,
      courtW: courtW,
      courtLeft: courtLeft,
      courtRight: courtRight,
      hoopX: hoopX,
      rimX: rimX,
      rimY: rimY,
      shooterX: p2x,
      playersX: [p1x, p2x, p3x, p4x, p5x],
      towerX: towerX
    };
  }

  /* =====================================================================
     FIREWORKS, SWISH & BONUS SHOTS
     ===================================================================== */
  function launchRocket() {
    var w = state.w;
    var h = state.h;
    var x = rand(w * 0.12, w * 0.88);
    state.rockets.push({
      x: x,
      y: h * 0.78,
      vx: rand(-28, 28),
      vy: -rand(320, 460),
      targetY: rand(h * 0.1, h * 0.34),
      palette: FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)]
    });
  }

  function explodeFirework(x, y, count, palette, targetArr) {
    for (var i = 0; i < count; i++) {
      var ang = (Math.PI * 2 * i) / count + rand(-0.08, 0.08);
      var ring = i % 3 === 0 ? 0.55 : 1;
      var spd = rand(70, 210) * ring;
      targetArr.push({
        x: x,
        y: y,
        px: x,
        py: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: rand(0.9, 1.65),
        maxLife: 1.65,
        size: rand(1.6, 3.2),
        color: palette[i % palette.length]
      });
    }
  }

  function spawnConfettiBurst(x, y, count) {
    var pal = [COLORS.gold, COLORS.goldSoft, COLORS.emeraldBright, COLORS.silver, "#ffffff"];
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = rand(50, 215);
      state.burstConfetti.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rand(40, 120),
        life: rand(0.75, 1.4),
        maxLife: 1.4,
        size: rand(2.5, 6.2),
        rot: Math.random() * Math.PI,
        rotSpd: rand(-8, 8),
        color: pal[i % pal.length]
      });
    }
  }

  function triggerSwish(rimX, rimY) {
    state.netWhipVel = 9.5;
    state.rimGlow = 1;
    state.cheerTimer = 1.65;
    spawnConfettiBurst(rimX, rimY + 6, 26);
    var label = CALLOUTS[state.calloutIdx % CALLOUTS.length];
    state.calloutIdx++;
    state.callouts.push({
      x: rimX - 8,
      y: rimY - 26,
      vy: -36,
      life: 1.4,
      maxLife: 1.4,
      text: label
    });
  }

  function launchBonusShot(x, y) {
    var m = getCourtMetrics();
    var peak = Math.min(y, m.rimY) - clamp(Math.abs(m.rimX - x) * 0.34, 80, 190);
    state.extraBalls.push({
      t: 0, sx: x, sy: y, tx: m.rimX, ty: m.rimY, peak: Math.max(36, peak),
      phase: "shoot", x: x, y: y, vy: 0, rot: 0, alpha: 1
    });
  }

  function triggerMidnightFinale() {
    state.celebratingMidnight = true;
    updateCountdownDom();
    for (var i = 0; i < 6; i++) {
      explodeFirework(
        rand(state.w * 0.14, state.w * 0.86),
        rand(state.h * 0.1, state.h * 0.34),
        52,
        FIREWORK_PALETTES[i % FIREWORK_PALETTES.length],
        state.sparks
      );
    }
    state.cheerTimer = 3.2;
    spawnConfettiBurst(state.w * 0.5, state.h * 0.38, 48);
  }

  /* =====================================================================
     DRAW HELPERS
     ===================================================================== */
  function drawFestoonLights(ctx, w, t, compact) {
    var span = compact ? 155 : 190;
    var count = Math.ceil(w / span);
    var droop = compact ? 15 : 24;
    var cols = [COLORS.goldSoft, COLORS.gold, COLORS.champagne, COLORS.emeraldBright];

    ctx.save();
    for (var s = 0; s < count; s++) {
      var x0 = s * span;
      var x1 = x0 + span;
      ctx.beginPath();
      ctx.moveTo(x0, 2);
      ctx.quadraticCurveTo((x0 + x1) / 2, droop + 6, x1, 2);
      ctx.strokeStyle = "rgba(30, 48, 38, 0.85)";
      ctx.lineWidth = compact ? 1.3 : 1.8;
      ctx.stroke();

      var bulbs = compact ? 4 : 5;
      for (var b = 1; b < bulbs; b++) {
        var u = b / bulbs;
        var bx = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * ((x0 + x1) / 2) + u * u * x1;
        var by = (1 - u) * (1 - u) * 2 + 2 * (1 - u) * u * (droop + 6) + u * u * 2;
        var col = cols[(s * 2 + b) % cols.length];
        var pulse = REDUCED_MOTION ? 0.85 : 0.58 + 0.42 * Math.sin(t * 2.8 + s * 1.5 + b * 1.7);

        var grd = ctx.createRadialGradient(bx, by + 3, 1, bx, by + 3, compact ? 10 : 15);
        grd.addColorStop(0, col);
        grd.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = pulse * (compact ? 0.34 : 0.5);
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(bx, by + 3, compact ? 10 : 15, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = clamp(pulse + 0.2, 0.45, 1);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(bx, by + 3, compact ? 2.6 : 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawStars(ctx, t) {
    ctx.save();
    for (var i = 0; i < state.stars.length; i++) {
      var s = state.stars[i];
      ctx.globalAlpha = REDUCED_MOTION ? 0.8 : 0.35 + 0.65 * Math.sin(t * s.spd + s.phase);
      ctx.fillStyle = i % 5 === 0 ? COLORS.champagne : "#eef6f0";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFireworkParticles(ctx, list) {
    ctx.save();
    ctx.lineCap = "round";
    for (var i = 0; i < list.length; i++) {
      var sp = list[i];
      var a = clamp(sp.life / 0.85, 0, 1);
      ctx.globalAlpha = a * 0.65;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = sp.size * 0.9;
      ctx.beginPath();
      ctx.moveTo(sp.px, sp.py);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSkyline(ctx, w, h, groundY) {
    ctx.save();
    // Distant hills
    ctx.fillStyle = "#04140d";
    ctx.beginPath();
    ctx.moveTo(0, groundY + 8);
    for (var x = 0; x <= w + 40; x += 40) {
      ctx.lineTo(x, groundY - 56 - Math.sin(x * 0.0045) * 26 - Math.cos(x * 0.01) * 10);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Subtle city skyline & arena dome
    var buildings = [
      [0.08, 42, 74], [0.12, 34, 96], [0.16, 52, 62],
      [0.72, 48, 86], [0.77, 36, 114], [0.81, 56, 72], [0.87, 40, 82]
    ];
    buildings.forEach(function (b) {
      var bx = w * b[0];
      var bw = b[1];
      var bh = b[2];
      ctx.fillStyle = "#061b12";
      ctx.fillRect(bx, groundY - bh - 10, bw, bh + 16);
      ctx.fillStyle = "rgba(248, 224, 142, 0.36)";
      for (var wy = groundY - bh + 2; wy < groundY - 22; wy += 12) {
        for (var wx = bx + 6; wx < bx + bw - 8; wx += 10) {
          if ((Math.round(wx + wy) % 3) !== 0) {
            ctx.fillRect(wx, wy, 4, 5);
          }
        }
      }
    });

    // Arena dome silhouette
    var ax = w * 0.28;
    var aw = Math.min(200, w * 0.2);
    var ay = groundY - 80;
    ctx.fillStyle = "#061d13";
    ctx.fillRect(ax, ay + 24, aw, 64);
    ctx.beginPath();
    ctx.moveTo(ax - 8, ay + 26);
    ctx.quadraticCurveTo(ax + aw / 2, ay - 6, ax + aw + 8, ay + 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(248, 224, 142, 0.44)";
    for (var wi = 0; wi < 6; wi++) {
      var ww = (aw - 34) / 6 - 5;
      ctx.fillRect(ax + 17 + wi * (ww + 5), ay + 38, ww, 11);
    }

    // Moonlit snow ground
    var snowGrad = ctx.createLinearGradient(0, groundY - 10, 0, h);
    snowGrad.addColorStop(0, "#cfe0d6");
    snowGrad.addColorStop(0.35, "#adc4b7");
    snowGrad.addColorStop(1, "#6f8d7c");
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 4);
    for (var gx = 0; gx <= w + 60; gx += 60) {
      ctx.lineTo(gx, groundY - 2 + Math.sin(gx * 0.008) * 4);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- Glowing Basketball Ball Drop Tower ---------------- */
  function drawBallDropTower(ctx, x, groundY, sc, t) {
    var cd = getCountdownInfo();
    var towerH = 195 * sc;
    var topY = groundY - towerH;
    var ballY = topY + 28 * sc + cd.progress * (towerH - 86 * sc);

    ctx.save();
    // Tower base pedestal with year sign
    ctx.fillStyle = "#082417";
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2 * sc;
    ctx.beginPath();
    ctx.roundRect(x - 26 * sc, groundY - 38 * sc, 52 * sc, 38 * sc, 4 * sc);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.goldSoft;
    ctx.font = "800 " + Math.round(13 * sc) + "px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(TARGET_YEAR), x, groundY - 19 * sc);

    // Tall lit pole
    ctx.strokeStyle = "#395246";
    ctx.lineWidth = 5 * sc;
    ctx.beginPath();
    ctx.moveTo(x, groundY - 38 * sc);
    ctx.lineTo(x, topY);
    ctx.stroke();

    // Glowing lit track dots along pole
    for (var dy = groundY - 46 * sc; dy > topY + 6 * sc; dy -= 14 * sc) {
      ctx.fillStyle = dy >= ballY ? COLORS.goldSoft : "rgba(248,224,142,0.28)";
      ctx.beginPath();
      ctx.arc(x, dy, 2.2 * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing championship basketball dropping down the pole!
    var br = 18 * sc;
    var glow = ctx.createRadialGradient(x, ballY, br * 0.3, x, ballY, br * 2.5);
    glow.addColorStop(0, "rgba(248, 224, 142, 0.85)");
    glow.addColorStop(0.5, "rgba(232, 185, 35, 0.25)");
    glow.addColorStop(1, "rgba(232, 185, 35, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, ballY, br * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Ball body with sparkling disco facets
    var bGrad = ctx.createRadialGradient(x - 5 * sc, ballY - 5 * sc, 2 * sc, x, ballY, br);
    bGrad.addColorStop(0, "#fff6cc");
    bGrad.addColorStop(0.55, COLORS.gold);
    bGrad.addColorStop(1, "#a66c16");
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(x, ballY, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#4d2c05";
    ctx.lineWidth = 1.6 * sc;
    ctx.stroke();
    // Seams
    ctx.beginPath();
    ctx.moveTo(x - br, ballY); ctx.lineTo(x + br, ballY);
    ctx.moveTo(x, ballY - br); ctx.lineTo(x, ballY + br);
    ctx.stroke();
    // Sparkle glint
    var glint = 0.6 + 0.4 * Math.sin(t * 6);
    ctx.globalAlpha = glint;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x - 6 * sc, ballY - 6 * sc, 3.2 * sc, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCourt(ctx, m) {
    var sc = m.scale;
    ctx.save();
    var ch = 26 * sc;
    ctx.fillStyle = "#5c3616";
    ctx.beginPath();
    ctx.roundRect(m.courtLeft, m.groundY - 4 * sc, m.courtW, ch + 8 * sc, 6 * sc);
    ctx.fill();

    var woodGrad = ctx.createLinearGradient(m.courtLeft, m.groundY - 4 * sc, m.courtRight, m.groundY + ch);
    woodGrad.addColorStop(0, COLORS.woodDark);
    woodGrad.addColorStop(0.5, COLORS.woodLight);
    woodGrad.addColorStop(1, COLORS.woodDark);
    ctx.fillStyle = woodGrad;
    ctx.fillRect(m.courtLeft + 4 * sc, m.groundY - 3 * sc, m.courtW - 8 * sc, ch);

    var keyW = 190 * sc;
    ctx.fillStyle = COLORS.emerald;
    ctx.fillRect(m.courtRight - keyW - 14 * sc, m.groundY - 1 * sc, keyW, ch - 4 * sc);

    ctx.strokeStyle = COLORS.goldSoft;
    ctx.lineWidth = 2.2 * sc;
    ctx.strokeRect(m.courtLeft + 4 * sc, m.groundY - 3 * sc, m.courtW - 8 * sc, ch);
    ctx.restore();
  }

  function drawHoop(ctx, m, t) {
    var sc = m.scale;
    var x = m.hoopX;
    var gy = m.groundY;
    var rimY = m.rimY;
    var rimX = m.rimX;

    ctx.save();
    ctx.fillStyle = "#1d2d25";
    ctx.fillRect(x, rimY - 34 * sc, 9 * sc, gy - rimY + 34 * sc);
    ctx.fillStyle = COLORS.emerald;
    ctx.fillRect(x - 3 * sc, gy - 72 * sc, 15 * sc, 72 * sc);
    ctx.fillStyle = COLORS.goldSoft;
    ctx.fillRect(x - 3 * sc, gy - 54 * sc, 15 * sc, 4 * sc);

    ctx.strokeStyle = "#31443a";
    ctx.lineWidth = 6 * sc;
    ctx.beginPath();
    ctx.moveTo(x + 2 * sc, rimY - 8 * sc);
    ctx.lineTo(rimX + 22 * sc, rimY - 8 * sc);
    ctx.stroke();

    // Glass backboard framed with champagne lights
    var bbX = rimX + 18 * sc;
    ctx.fillStyle = "rgba(255, 244, 200, 0.16)";
    ctx.strokeStyle = COLORS.goldSoft;
    ctx.lineWidth = 2.8 * sc;
    ctx.beginPath();
    ctx.roundRect(bbX, rimY - 58 * sc, 9 * sc, 70 * sc, 2 * sc);
    ctx.fill();
    ctx.stroke();

    // Mini glowing star topper on backboard
    var sx = bbX + 4.5 * sc;
    var sy = rimY - 68 * sc;
    ctx.fillStyle = COLORS.goldSoft;
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 5);
    ctx.beginPath();
    for (var p = 0; p < 10; p++) {
      var ang = -Math.PI / 2 + (p * Math.PI) / 5;
      var rad = (p % 2 === 0 ? 10 : 4.2) * sc;
      var px = sx + Math.cos(ang) * rad;
      var py = sy + Math.sin(ang) * rad;
      if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    if (state.rimGlow > 0.02) {
      var rg = ctx.createRadialGradient(rimX, rimY, 4 * sc, rimX, rimY, 50 * sc);
      rg.addColorStop(0, "rgba(248, 224, 142, " + (state.rimGlow * 0.78).toFixed(2) + ")");
      rg.addColorStop(1, "rgba(248, 224, 142, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rimX, rimY, 50 * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    var whip = state.netWhip;
    var netW = 24 * sc;
    var netH = 26 * sc;
    ctx.strokeStyle = "rgba(255, 246, 214, 0.9)";
    ctx.lineWidth = 1.6 * sc;
    for (var i = 0; i <= 4; i++) {
      var topX = rimX - netW / 2 + (netW / 4) * i;
      var botX = rimX - netW * 0.28 + (netW * 0.56 / 4) * i + whip * 1.4 * sc;
      var botY = rimY + netH - Math.abs(whip) * 0.8 * sc;
      ctx.beginPath();
      ctx.moveTo(topX, rimY + 2 * sc);
      ctx.quadraticCurveTo((topX + botX) / 2 + whip * 0.9 * sc, rimY + netH * 0.5, botX, botY);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(rimX - netW * 0.42 + whip * 0.6 * sc, rimY + netH * 0.42);
    ctx.lineTo(rimX + netW * 0.42 + whip * 0.6 * sc, rimY + netH * 0.42);
    ctx.moveTo(rimX - netW * 0.34 + whip * 1.1 * sc, rimY + netH * 0.74);
    ctx.lineTo(rimX + netW * 0.34 + whip * 1.1 * sc, rimY + netH * 0.74);
    ctx.stroke();

    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 4.2 * sc;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rimX - netW / 2 - 2 * sc, rimY);
    ctx.lineTo(rimX + netW / 2 + 6 * sc, rimY);
    ctx.stroke();
    ctx.restore();
  }

  function drawSaintPlayer(ctx, opts) {
    var sc = opts.sc;
    var x = opts.x;
    var y = opts.y - (opts.jump || 0) * sc;
    var facing = opts.facing || 1;
    var skin = opts.skin || "#d9a679";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * sc, sc);

    if ((opts.jump || 0) >= 0) {
      ctx.save();
      ctx.translate(0, opts.jump || 0);
      ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    var lBend = opts.crouch || 0;
    ctx.strokeStyle = skin;
    ctx.lineWidth = 6.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-6, -24 + lBend); ctx.lineTo(-10 - lBend * 0.3, -2);
    ctx.moveTo(6, -24 + lBend); ctx.lineTo(10 + lBend * 0.3, -2);
    ctx.stroke();

    ctx.fillStyle = "#f4f7f4";
    ctx.beginPath();
    ctx.ellipse(-9 - lBend * 0.3, -1, 7, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(12 + lBend * 0.3, -1, 7, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = opts.jersey;
    ctx.beginPath();
    ctx.roundRect(-13, -39 + lBend, 26, 17, 4);
    ctx.fill();
    ctx.strokeStyle = opts.trim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-12, -25 + lBend); ctx.lineTo(12, -25 + lBend);
    ctx.stroke();

    ctx.fillStyle = opts.jersey;
    ctx.beginPath();
    ctx.roundRect(-12, -68 + lBend, 24, 31, 5);
    ctx.fill();
    ctx.strokeStyle = opts.trim;
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -67 + lBend, 22, 29);

    ctx.save();
    ctx.scale(facing, 1);
    ctx.fillStyle = opts.numColor || COLORS.goldSoft;
    ctx.font = "700 12px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.number, 0, -52 + lBend);
    ctx.restore();

    ctx.strokeStyle = skin;
    ctx.lineWidth = 5.4;
    ctx.lineCap = "round";
    if (opts.pose === "shoot") {
      ctx.beginPath();
      ctx.moveTo(8, -62 + lBend); ctx.lineTo(18, -88 + lBend);
      ctx.moveTo(-8, -62 + lBend); ctx.lineTo(4, -84 + lBend);
      ctx.stroke();
    } else if (opts.pose === "cheer") {
      ctx.beginPath();
      ctx.moveTo(-10, -62 + lBend); ctx.lineTo(-18, -88 + lBend);
      ctx.moveTo(10, -62 + lBend); ctx.lineTo(18, -88 + lBend);
      ctx.stroke();
    } else {
      var dHand = opts.dribbleHandY || 0;
      ctx.beginPath();
      ctx.moveTo(9, -62 + lBend); ctx.lineTo(20, -40 + dHand + lBend);
      ctx.moveTo(-9, -62 + lBend); ctx.lineTo(-18, -48 + lBend);
      ctx.stroke();
    }

    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -80 + lBend, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Festive New Year's Eve gold/emerald party cone hat!
    ctx.fillStyle = opts.hatColor || COLORS.gold;
    ctx.beginPath();
    ctx.moveTo(-9, -87 + lBend);
    ctx.lineTo(0, -108 + lBend);
    ctx.lineTo(9, -87 + lBend);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, -93 + lBend); ctx.lineTo(6, -93 + lBend);
    ctx.moveTo(-3.5, -99 + lBend); ctx.lineTo(3.5, -99 + lBend);
    ctx.stroke();
    // Sparkle star pom-pom on party hat tip
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, -109 + lBend, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawBasketball(ctx, x, y, r, rot, glowing) {
    ctx.save();
    ctx.translate(x, y);
    if (glowing) {
      var g = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.5);
      g.addColorStop(0, "rgba(248, 224, 142, 0.62)");
      g.addColorStop(1, "rgba(248, 224, 142, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.rotate(rot);
    ctx.fillStyle = glowing ? "#f2a93b" : "#ea7926";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3b1c06";
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
    ctx.moveTo(0, -r); ctx.lineTo(0, r);
    ctx.stroke();
    ctx.restore();
  }

  function drawDriftBits(ctx, list) {
    ctx.save();
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      if (b.round) {
        ctx.beginPath();
        ctx.arc(0, 0, b.w * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /* =====================================================================
     UPDATE LOOP
     ===================================================================== */
  function updateParticles(dt) {
    var w = state.w;
    var h = state.h;

    state.countdownTick += dt;
    if (state.countdownTick >= 0.5) {
      state.countdownTick = 0;
      updateCountdownDom();
    }

    if (state.splashOpen) {
      for (var i = 0; i < state.confettiDriftSplash.length; i++) {
        var b = state.confettiDriftSplash[i];
        b.y += b.vy * dt;
        b.x += (b.vx + Math.sin(state.time * b.swaySpd + b.phase) * b.swayAmp) * dt;
        b.rot += b.rotSpd * dt;
        if (b.y > h + 12) { b.y = -10; b.x = Math.random() * w; }
        if (b.x > w + 12) b.x = -10;
        if (b.x < -12) b.x = w + 10;
      }

      // Auto-launch rockets for a lively fireworks show
      state.fwTimer -= dt;
      if (state.fwTimer <= 0) {
        launchRocket();
        if (Math.random() < 0.35) launchRocket();
        state.fwTimer = rand(1.1, 2.2);
      }

      for (var r = state.rockets.length - 1; r >= 0; r--) {
        var rk = state.rockets[r];
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.vy += 120 * dt;
        if (rk.y <= rk.targetY || rk.vy >= 0) {
          explodeFirework(rk.x, rk.y, Math.floor(rand(32, 48)), rk.palette, state.sparks);
          state.rockets.splice(r, 1);
        }
      }

      for (var s = state.sparks.length - 1; s >= 0; s--) {
        var sp = state.sparks[s];
        sp.px = sp.x;
        sp.py = sp.y;
        sp.vx *= 0.965;
        sp.vy = sp.vy * 0.965 + 115 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) state.sparks.splice(s, 1);
      }
    } else if (state.enabled) {
      for (var j = 0; j < state.confettiDriftAmbient.length; j++) {
        var ab = state.confettiDriftAmbient[j];
        ab.y += ab.vy * 0.72 * dt;
        ab.x += (ab.vx + Math.sin(state.time * ab.swaySpd + ab.phase) * ab.swayAmp * 0.7) * dt;
        ab.rot += ab.rotSpd * dt;
        if (ab.y > h + 12) { ab.y = -10; ab.x = Math.random() * w; }
        if (ab.x > w + 12) ab.x = -10;
        if (ab.x < -12) ab.x = w + 10;
      }

      state.ambientFwTimer -= dt;
      if (state.ambientFwTimer <= 0) {
        explodeFirework(
          rand(w * 0.14, w * 0.86),
          rand(58, Math.min(180, h * 0.25)),
          28,
          FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)],
          state.ambientFireworks
        );
        state.ambientFwTimer = rand(6.5, 11.5);
      }
      for (var af = state.ambientFireworks.length - 1; af >= 0; af--) {
        var asp = state.ambientFireworks[af];
        asp.px = asp.x; asp.py = asp.y;
        asp.vx *= 0.96; asp.vy = asp.vy * 0.96 + 90 * dt;
        asp.x += asp.vx * dt; asp.y += asp.vy * dt;
        asp.life -= dt;
        if (asp.life <= 0) state.ambientFireworks.splice(af, 1);
      }
    }

    for (var c = state.burstConfetti.length - 1; c >= 0; c--) {
      var cf = state.burstConfetti[c];
      cf.vy += 320 * dt;
      cf.x += cf.vx * dt; cf.y += cf.vy * dt;
      cf.rot += cf.rotSpd * dt;
      cf.life -= dt;
      if (cf.life <= 0) state.burstConfetti.splice(c, 1);
    }

    for (var co = state.callouts.length - 1; co >= 0; co--) {
      var cl = state.callouts[co];
      cl.y += cl.vy * dt;
      cl.life -= dt;
      if (cl.life <= 0) state.callouts.splice(co, 1);
    }

    state.netWhipVel += (-42 * state.netWhip - 5.2 * state.netWhipVel) * dt;
    state.netWhip += state.netWhipVel * dt;
    state.rimGlow = Math.max(0, state.rimGlow - dt * 1.4);
    state.cheerTimer = Math.max(0, state.cheerTimer - dt);

    var m = getCourtMetrics();
    state.shotTimer += dt;
    if (state.ballPhase === "dribble") {
      if (state.shotTimer >= 2.2) {
        state.ballPhase = "shoot";
        state.ballT = 0;
        state.ballStartX = m.shooterX + 18 * m.scale;
        state.ballStartY = m.groundY - 92 * m.scale;
        state.ballTargetX = m.rimX;
        state.ballTargetY = m.rimY;
        state.ballPeakY = m.rimY - 122 * m.scale;
      }
    } else if (state.ballPhase === "shoot") {
      state.ballT += dt * 0.92;
      if (state.ballT >= 1) {
        state.ballPhase = "drop";
        state.ballDropX = m.rimX;
        state.ballDropY = m.rimY + 4 * m.scale;
        state.ballDropVy = 90 * m.scale;
        triggerSwish(m.rimX, m.rimY);
      }
    } else if (state.ballPhase === "drop") {
      state.ballDropVy += 540 * m.scale * dt;
      state.ballDropY += state.ballDropVy * dt;
      if (state.ballDropY >= m.groundY - 6 * m.scale) {
        state.ballPhase = "dribble";
        state.shotTimer = 0;
      }
    }

    for (var eb = state.extraBalls.length - 1; eb >= 0; eb--) {
      var bb = state.extraBalls[eb];
      if (bb.phase === "shoot") {
        bb.t += dt * 1.15;
        var u = Math.min(1, bb.t);
        bb.x = (1 - u) * (1 - u) * bb.sx + 2 * (1 - u) * u * ((bb.sx + bb.tx) / 2) + u * u * bb.tx;
        bb.y = (1 - u) * (1 - u) * bb.sy + 2 * (1 - u) * u * bb.peak + u * u * bb.ty;
        bb.rot += dt * 10;
        if (bb.t >= 1) {
          bb.phase = "drop";
          bb.vy = 110 * m.scale;
          triggerSwish(m.rimX, m.rimY);
        }
      } else {
        bb.vy += 580 * m.scale * dt;
        bb.y += bb.vy * dt;
        bb.alpha -= dt * 1.3;
        if (bb.alpha <= 0 || bb.y > h + 20) state.extraBalls.splice(eb, 1);
      }
    }
  }

  /* =====================================================================
     FRAME RENDERER
     ===================================================================== */
  function drawFrame() {
    var w = state.w;
    var h = state.h;
    var t = state.time;

    if (state.splashOpen && els.splashCtx) {
      var ctx = els.splashCtx;
      ctx.clearRect(0, 0, w, h);

      var sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#020806");
      sky.addColorStop(0.54, "#061d13");
      sky.addColorStop(1, "#0d2e1f");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      drawStars(ctx, t);

      // Ascending firework rockets
      for (var r = 0; r < state.rockets.length; r++) {
        var rk = state.rockets[r];
        ctx.fillStyle = COLORS.champagne;
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      drawFireworkParticles(ctx, state.sparks);

      var m = getCourtMetrics();
      drawSkyline(ctx, w, h, m.groundY);
      drawCourt(ctx, m);
      drawBallDropTower(ctx, m.towerX, m.groundY, m.scale, t);

      // All 5 Siena Saints (#5, #12, #13, #21, #22) in festive NYE party hats
      var shootJump = state.ballPhase === "shoot" && state.ballT < 0.35
        ? Math.sin((state.ballT / 0.35) * Math.PI) * 26
        : 0;
      var shooterCrouch = state.ballPhase === "dribble" && state.shotTimer > 1.85 ? 8 : 0;
      var dribY = Math.abs(Math.sin(t * 7.2)) * 18;
      var pSc = w < 620 ? m.scale * 0.78 : m.scale * 0.94;
      var cheerActive = state.cheerTimer > 0;

      var lineup = [
        { x: m.playersX[0], sc: pSc * 0.95, facing: 1, jersey: COLORS.emerald, trim: COLORS.gold, numColor: COLORS.goldSoft, number: "5", skin: "#c68b59", hatColor: COLORS.gold, pose: cheerActive ? "cheer" : "dribble", jump: cheerActive ? Math.abs(Math.sin(t * 9.5 + 0.4)) * 18 : 0, crouch: 0, dribbleHandY: 3 },
        { x: m.playersX[1], sc: pSc * 1.03, facing: 1, jersey: COLORS.gold, trim: COLORS.emerald, numColor: COLORS.emeraldDark, number: "12", skin: "#d8a477", hatColor: COLORS.emeraldBright, pose: state.ballPhase === "shoot" ? "shoot" : "dribble", jump: shootJump, crouch: shooterCrouch, dribbleHandY: dribY },
        { x: m.playersX[2], sc: pSc * 0.94, facing: 1, jersey: "#f4f7f4", trim: COLORS.emerald, numColor: COLORS.emerald, number: "13", skin: "#8b5e3c", hatColor: COLORS.gold, pose: cheerActive ? "cheer" : "dribble", jump: cheerActive ? Math.abs(Math.sin(t * 9 + 1.2)) * 16 : 0, crouch: 0, dribbleHandY: 5 },
        { x: m.playersX[3], sc: pSc * 0.96, facing: -1, jersey: COLORS.emerald, trim: COLORS.gold, numColor: COLORS.goldSoft, number: "21", skin: "#d9a679", hatColor: COLORS.emeraldBright, pose: cheerActive ? "cheer" : "dribble", jump: cheerActive ? Math.abs(Math.sin(t * 10 + 1.8)) * 20 : 0, crouch: 0, dribbleHandY: 2 },
        { x: m.playersX[4], sc: pSc * 0.98, facing: -1, jersey: "#f4f7f4", trim: COLORS.emerald, numColor: COLORS.emerald, number: "22", skin: "#9f6b43", hatColor: COLORS.gold, pose: cheerActive ? "cheer" : "dribble", jump: cheerActive ? Math.abs(Math.sin(t * 10.4 + 0.7)) * 22 : 0, crouch: 0, dribbleHandY: 0 }
      ];
      for (var lp = 0; lp < lineup.length; lp++) {
        var pl = lineup[lp];
        drawSaintPlayer(ctx, {
          x: pl.x, y: m.groundY, sc: pl.sc, facing: pl.facing,
          jersey: pl.jersey, trim: pl.trim, numColor: pl.numColor,
          number: pl.number, skin: pl.skin, hatColor: pl.hatColor,
          pose: pl.pose, jump: pl.jump, crouch: pl.crouch, dribbleHandY: pl.dribbleHandY
        });
      }

      var br = 8.8 * m.scale;
      if (state.ballPhase === "dribble") {
        drawBasketball(ctx, m.shooterX + 22 * m.scale, m.groundY - 9 * m.scale - dribY * m.scale, br, t * 4, false);
      } else if (state.ballPhase === "shoot") {
        var u = clamp(state.ballT, 0, 1);
        var mx = (state.ballStartX + state.ballTargetX) / 2;
        var sbx = (1 - u) * (1 - u) * state.ballStartX + 2 * (1 - u) * u * mx + u * u * state.ballTargetX;
        var sby = (1 - u) * (1 - u) * state.ballStartY + 2 * (1 - u) * u * state.ballPeakY + u * u * state.ballTargetY;
        drawBasketball(ctx, sbx, sby, br, u * Math.PI * 4, true);
      } else {
        drawBasketball(ctx, state.ballDropX, state.ballDropY, br, t * 6, true);
      }

      for (var eb = 0; eb < state.extraBalls.length; eb++) {
        var bb = state.extraBalls[eb];
        ctx.save();
        ctx.globalAlpha = clamp(bb.alpha, 0, 1);
        drawBasketball(ctx, bb.x, bb.y, br, bb.rot, true);
        ctx.restore();
      }

      drawHoop(ctx, m, t);

      for (var c = 0; c < state.burstConfetti.length; c++) {
        var cf = state.burstConfetti[c];
        ctx.save();
        ctx.globalAlpha = clamp(cf.life / 0.8, 0, 1);
        ctx.translate(cf.x, cf.y);
        ctx.rotate(cf.rot);
        ctx.fillStyle = cf.color;
        ctx.fillRect(-cf.size / 2, -cf.size / 2, cf.size, cf.size * 0.6);
        ctx.restore();
      }

      for (var co = 0; co < state.callouts.length; co++) {
        var cl = state.callouts[co];
        ctx.save();
        ctx.globalAlpha = clamp(cl.life / cl.maxLife, 0, 1);
        ctx.font = "800 " + Math.round(18 * m.scale) + "px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = COLORS.goldSoft;
        ctx.shadowColor = "rgba(0,0,0,0.75)";
        ctx.shadowBlur = 8;
        ctx.fillText(cl.text, cl.x, cl.y);
        ctx.restore();
      }

      drawDriftBits(ctx, state.confettiDriftSplash);
      drawFestoonLights(ctx, w, t, false);
    }

    if (state.enabled && !state.splashOpen && els.ambientCtx) {
      var actx = els.ambientCtx;
      actx.clearRect(0, 0, w, h);
      drawDriftBits(actx, state.confettiDriftAmbient);
      drawFireworkParticles(actx, state.ambientFireworks);
      drawFestoonLights(actx, w, t, true);
    }
  }

  function loop(ts) {
    if (!state.enabled && !state.splashOpen) { state.rafId = 0; return; }
    var now = ts || performance.now();
    var dt = state.lastTs ? Math.min(0.05, (now - state.lastTs) / 1000) : 0.016;
    state.lastTs = now;
    state.time += dt;
    updateParticles(dt);
    drawFrame();
    state.rafId = window.requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (REDUCED_MOTION) { drawFrame(); return; }
    if (!state.rafId && (state.enabled || state.splashOpen)) {
      state.lastTs = 0;
      state.rafId = window.requestAnimationFrame(loop);
    }
  }

  function syncUi() {
    var lbl = document.getElementById("shn-toggle-label");
    if (lbl) lbl.textContent = state.enabled ? "NYE: On" : "NYE: Off";
    if (els.toggleBtn) els.toggleBtn.setAttribute("aria-pressed", String(state.enabled));
    if (els.ctrl) els.ctrl.classList.toggle("is-off", !state.enabled);
    if (els.ambient) els.ambient.classList.toggle("is-active", state.enabled && !state.splashOpen);
    if (els.splash) els.splash.classList.toggle("is-open", state.splashOpen);
    if (!state.enabled && els.ambientCtx) els.ambientCtx.clearRect(0, 0, state.w, state.h);
  }

  function openSplash() {
    state.splashOpen = true;
    state.celebratingMidnight = false;
    state.shotTimer = 1.4;
    state.fwTimer = 0.15;
    updateCountdownDom();
    syncUi();
    ensureLoop();
  }

  function closeSplash() {
    state.splashOpen = false;
    markSplashSeen();
    syncUi();
    ensureLoop();
  }

  function setEnabled(on) {
    state.enabled = Boolean(on);
    saveEnabled(state.enabled);
    if (!state.enabled) {
      state.splashOpen = false;
      markSplashSeen();
    }
    syncUi();
    ensureLoop();
  }

  function init() {
    buildDom();
    handleResize();
    if (state.enabled && !hasSeenSplashThisSession()) openSplash();
    else { syncUi(); ensureLoop(); }

    window.SHNye = {
      openSplash: openSplash,
      closeSplash: closeSplash,
      setEnabled: setEnabled,
      toggle: function () { setEnabled(!state.enabled); },
      isEnabled: function () { return state.enabled; },
      testMidnightDrop: triggerMidnightFinale
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
