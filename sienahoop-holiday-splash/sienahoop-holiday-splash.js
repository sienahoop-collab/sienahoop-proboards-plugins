/* =====================================================================
   SIENAHOOP — HOLIDAY SPLASH & AMBIENT OVERLAY
   Version 1.0.0
   Animated Loudonville winter night scene with falling snow, string
   lights, Santa's sleigh & reindeer, and Siena Saints shooting hoops
   into a wreath-rimmed basket. Users can toggle On/Off anytime.
   ===================================================================== */
(function () {
  "use strict";

  if (window.__SH_HOLIDAY_LOADED__) return;
  window.__SH_HOLIDAY_LOADED__ = true;

  var STORAGE_ENABLED_KEY = "sh_holiday_enabled_v1";
  var SESSION_SEEN_KEY = "sh_holiday_splash_seen_v1";
  var REDUCED_MOTION = false;
  try {
    REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {}

  var COLORS = {
    emerald: "#006747",
    emeraldBright: "#0e8a61",
    emeraldDark: "#052116",
    gold: "#e8b923",
    goldSoft: "#f7dc7a",
    crimson: "#d9363e",
    snow: "#f3f7f4",
    woodLight: "#c88d52",
    woodDark: "#a86f38"
  };

  var CALLOUTS = ["SWISH!", "+3!", "GO SAINTS!", "HO HO 3!", "METRO MAGIC!"];

  var state = {
    enabled: loadEnabled(),
    splashOpen: false,
    w: 1280,
    h: 720,
    dpr: 1,
    rafId: 0,
    lastTs: 0,
    time: 0,
    stars: [],
    snowSplash: [],
    snowAmbient: [],
    sparkles: [],
    confetti: [],
    callouts: [],
    extraBalls: [],
    sleighX: -260,
    sleighAmbientX: -300,
    sleighAmbientWait: 3.5,
    netWhip: 0,
    netWhipVel: 0,
    rimGlow: 0,
    cheerTimer: 0,
    shotTimer: 0,
    ballActive: false,
    ballT: 0,
    ballStartX: 0,
    ballStartY: 0,
    ballTargetX: 0,
    ballTargetY: 0,
    ballPeakY: 0,
    ballPhase: "dribble", // "dribble" | "shoot" | "drop"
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
    replayBtn: null
  };

  function loadEnabled() {
    try {
      var val = localStorage.getItem(STORAGE_ENABLED_KEY);
      if (val === "off") return false;
      return true;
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

  /* =====================================================================
     DOM SETUP
     ===================================================================== */
  function buildDom() {
    // 1. Ambient overlay (non-blocking across forum pages)
    var ambient = document.createElement("div");
    ambient.id = "sh-holiday-ambient";
    ambient.setAttribute("aria-hidden", "true");
    ambient.innerHTML = '<canvas id="sh-holiday-ambient-canvas"></canvas>';
    document.body.appendChild(ambient);

    // 2. Full-screen Splash overlay
    var splash = document.createElement("div");
    splash.id = "sh-holiday-splash";
    splash.setAttribute("role", "dialog");
    splash.setAttribute("aria-modal", "true");
    splash.setAttribute("aria-label", "SienaHoop Holiday Greeting");
    splash.innerHTML =
      '<canvas id="sh-holiday-splash-canvas"></canvas>' +
      '<button type="button" class="shh-close-x" id="shh-close-x" aria-label="Close holiday splash">&times;</button>' +
      '<div class="shh-card">' +
      '  <p class="shh-kicker">SienaHoop &middot; Happy Holidays</p>' +
      '  <h1 class="shh-title">Merry Christmas,<br/><span>Saints Nation</span></h1>' +
      '  <p class="shh-sub">Wishing every Siena fan warm holidays, safe travels, and big Metro Conference wins all winter long.</p>' +
      '  <div class="shh-actions">' +
      '    <button type="button" class="shh-btn-primary" id="shh-enter-btn">Enter SienaHoop</button>' +
      '    <button type="button" class="shh-btn-secondary" id="shh-disable-btn">Turn Off Holiday Overlay</button>' +
      '  </div>' +
      '  <p class="shh-hint">Tap anywhere in the sky to shoot a bonus three &middot; Toggle anytime in the corner</p>' +
      '</div>';
    document.body.appendChild(splash);

    // 3. Compact corner toggle
    var ctrl = document.createElement("div");
    ctrl.id = "sh-holiday-ctrl";
    ctrl.innerHTML =
      '<button type="button" class="shh-ctrl-btn shh-ctrl-replay" id="shh-replay-btn" title="Watch the holiday splash again">' +
      '  <svg class="shh-ctrl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>' +
      '  <span>Splash</span>' +
      '</button>' +
      '<button type="button" class="shh-ctrl-btn shh-ctrl-toggle" id="shh-toggle-btn" aria-pressed="true">' +
      '  <svg class="shh-ctrl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="2" x2="12" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"></line></svg>' +
      '  <span id="shh-toggle-label">Holiday: On</span>' +
      '</button>';
    document.body.appendChild(ctrl);

    els.ambient = ambient;
    els.ambientCanvas = document.getElementById("sh-holiday-ambient-canvas");
    els.ambientCtx = els.ambientCanvas.getContext("2d");
    els.splash = splash;
    els.splashCanvas = document.getElementById("sh-holiday-splash-canvas");
    els.splashCtx = els.splashCanvas.getContext("2d");
    els.ctrl = ctrl;
    els.toggleBtn = document.getElementById("shh-toggle-btn");
    els.replayBtn = document.getElementById("shh-replay-btn");

    // Events
    document.getElementById("shh-enter-btn").addEventListener("click", function () {
      closeSplash();
    });
    document.getElementById("shh-close-x").addEventListener("click", function () {
      closeSplash();
    });
    document.getElementById("shh-disable-btn").addEventListener("click", function () {
      setEnabled(false);
    });
    els.toggleBtn.addEventListener("click", function () {
      setEnabled(!state.enabled);
    });
    els.replayBtn.addEventListener("click", function () {
      if (!state.enabled) setEnabled(true);
      openSplash();
    });

    els.splashCanvas.addEventListener("pointerdown", function (e) {
      var rect = els.splashCanvas.getBoundingClientRect();
      var cx = e.clientX - rect.left;
      var cy = e.clientY - rect.top;
      launchBonusShot(cx, cy);
    });

    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.splashOpen) {
        closeSplash();
      }
    });

    window.addEventListener("resize", handleResize, { passive: true });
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

    seedSceneParticles();
    if (REDUCED_MOTION) {
      drawFrame(0);
    }
  }

  function makeSnowflake(w, h, layer) {
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      r: layer === 0 ? rand(1.1, 2.2) : layer === 1 ? rand(2.2, 3.8) : rand(3.6, 5.8),
      vy: layer === 0 ? rand(16, 30) : layer === 1 ? rand(32, 54) : rand(56, 86),
      vx: rand(-14, 18),
      swayAmp: rand(8, 26),
      swaySpd: rand(0.5, 1.4),
      phase: Math.random() * Math.PI * 2,
      alpha: layer === 0 ? rand(0.28, 0.5) : layer === 1 ? rand(0.5, 0.8) : rand(0.75, 0.96),
      crystal: layer === 2,
      rot: Math.random() * Math.PI,
      rotSpd: rand(-0.9, 0.9)
    };
  }

  function seedSceneParticles() {
    var w = state.w;
    var h = state.h;

    state.stars = [];
    var starCount = clamp(Math.round((w * h) / 14000), 45, 120);
    for (var i = 0; i < starCount; i++) {
      state.stars.push({
        x: Math.random() * w,
        y: Math.random() * h * 0.62,
        r: Math.random() < 0.14 ? rand(1.6, 2.5) : rand(0.6, 1.5),
        phase: Math.random() * Math.PI * 2,
        spd: rand(1.2, 3.2),
        sparkle: Math.random() < 0.12
      });
    }

    state.snowSplash = [];
    var splashCount = clamp(Math.round(w / 10), 65, 145);
    for (var s = 0; s < splashCount; s++) {
      var lyr = s < splashCount * 0.45 ? 0 : s < splashCount * 0.84 ? 1 : 2;
      state.snowSplash.push(makeSnowflake(w, h, lyr));
    }

    state.snowAmbient = [];
    var ambCount = clamp(Math.round(w / 18), 38, 78);
    for (var a = 0; a < ambCount; a++) {
      var alyr = a < ambCount * 0.55 ? 0 : a < ambCount * 0.9 ? 1 : 2;
      state.snowAmbient.push(makeSnowflake(w, h, alyr));
    }
  }

  /* =====================================================================
     COURT GEOMETRY (Responsive Desktop + Mobile)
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
    var treeX = courtLeft + 46 * scale;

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
      treeX: treeX
    };
  }

  /* =====================================================================
     INTERACTION & EFFECTS
     ===================================================================== */
  function spawnBurst(x, y, count, palette) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = rand(45, 210);
      state.confetti.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rand(30, 120),
        life: rand(0.65, 1.35),
        maxLife: 1.35,
        size: rand(2.5, 6),
        rot: Math.random() * Math.PI,
        rotSpd: rand(-8, 8),
        color: palette[i % palette.length]
      });
    }
  }

  function triggerSwish(rimX, rimY) {
    state.netWhipVel = 9.5;
    state.rimGlow = 1;
    state.cheerTimer = 1.6;
    spawnBurst(rimX, rimY + 6, 26, [COLORS.gold, COLORS.goldSoft, "#22c55e", COLORS.snow, COLORS.crimson]);
    var label = CALLOUTS[state.calloutIdx % CALLOUTS.length];
    state.calloutIdx++;
    state.callouts.push({
      x: rimX - 10,
      y: rimY - 26,
      vy: -36,
      life: 1.35,
      maxLife: 1.35,
      text: label
    });
  }

  function launchBonusShot(x, y) {
    var m = getCourtMetrics();
    spawnBurst(x, y, 10, [COLORS.goldSoft, COLORS.snow, "#22c55e"]);
    var startX = x;
    var startY = y;
    var peak = Math.min(startY, m.rimY) - clamp(Math.abs(m.rimX - startX) * 0.34, 80, 190);
    state.extraBalls.push({
      t: 0,
      sx: startX,
      sy: startY,
      tx: m.rimX,
      ty: m.rimY,
      peak: Math.max(36, peak),
      phase: "shoot",
      x: startX,
      y: startY,
      vy: 0,
      rot: 0,
      alpha: 1
    });
  }

  /* =====================================================================
     DRAW HELPERS — STRING LIGHTS, MOON, SKYLINE, SNOW
     ===================================================================== */
  function drawStringLights(ctx, w, t, compact) {
    var span = compact ? 150 : 185;
    var count = Math.ceil(w / span);
    var droop = compact ? 16 : 26;
    var bulbColors = [COLORS.gold, "#2dd488", COLORS.goldSoft, "#ff5b61", "#fefcf2"];

    ctx.save();
    for (var s = 0; s < count; s++) {
      var x0 = s * span;
      var x1 = x0 + span;
      ctx.beginPath();
      ctx.moveTo(x0, 2);
      ctx.quadraticCurveTo((x0 + x1) / 2, droop + 6, x1, 2);
      ctx.strokeStyle = "rgba(18, 42, 30, 0.9)";
      ctx.lineWidth = compact ? 1.4 : 2;
      ctx.stroke();

      var bulbs = compact ? 4 : 5;
      for (var b = 1; b < bulbs; b++) {
        var u = b / bulbs;
        var bx = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * ((x0 + x1) / 2) + u * u * x1;
        var by = (1 - u) * (1 - u) * 2 + 2 * (1 - u) * u * (droop + 6) + u * u * 2;
        var col = bulbColors[(s * 3 + b) % bulbColors.length];
        var pulse = REDUCED_MOTION ? 0.85 : 0.62 + 0.38 * Math.sin(t * 2.6 + s * 1.4 + b * 1.9);

        var grd = ctx.createRadialGradient(bx, by + 3, 1, bx, by + 3, compact ? 10 : 16);
        grd.addColorStop(0, col);
        grd.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = pulse * (compact ? 0.34 : 0.5);
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(bx, by + 3, compact ? 10 : 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = clamp(pulse + 0.18, 0.4, 1);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(bx, by + 3, compact ? 2.6 : 3.5, compact ? 3.8 : 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawMoon(ctx, w, h) {
    var mx = w * 0.82;
    var my = Math.max(92, h * 0.19);
    var r = clamp(Math.min(w, h) * 0.055, 28, 46);

    ctx.save();
    var halo = ctx.createRadialGradient(mx, my, r * 0.4, mx, my, r * 3.8);
    halo.addColorStop(0, "rgba(255, 240, 190, 0.30)");
    halo.addColorStop(0.5, "rgba(232, 185, 35, 0.08)");
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, r * 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fff5d6";
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();

    // Soft crescent cut matched to sky tone
    ctx.fillStyle = "#082015";
    ctx.beginPath();
    ctx.arc(mx - r * 0.34, my - r * 0.14, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawStars(ctx, t) {
    ctx.save();
    for (var i = 0; i < state.stars.length; i++) {
      var s = state.stars[i];
      var tw = REDUCED_MOTION ? 0.85 : 0.4 + 0.6 * Math.sin(t * s.spd + s.phase);
      ctx.globalAlpha = tw;
      ctx.fillStyle = i % 7 === 0 ? "#ffe89e" : "#eef6f0";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();

      if (s.sparkle && tw > 0.72) {
        var len = s.r * 3.2;
        ctx.strokeStyle = "rgba(255, 240, 188, 0.75)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(s.x - len, s.y);
        ctx.lineTo(s.x + len, s.y);
        ctx.moveTo(s.x, s.y - len);
        ctx.lineTo(s.x, s.y + len);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawWinterHorizon(ctx, w, h, groundY) {
    ctx.save();

    // Far pine hills
    ctx.fillStyle = "#061b12";
    ctx.beginPath();
    ctx.moveTo(0, groundY + 10);
    for (var x = 0; x <= w + 40; x += 40) {
      var hill = Math.sin(x * 0.0042 + 0.6) * 34 + Math.cos(x * 0.009) * 16;
      ctx.lineTo(x, groundY - 68 - hill);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Distant snowy Albany/Loudonville arena silhouette (center-left)
    var ax = w * 0.14;
    var aw = Math.min(220, w * 0.22);
    var ay = groundY - 96;
    ctx.fillStyle = "#082417";
    ctx.fillRect(ax, ay + 24, aw, 74);
    ctx.beginPath();
    ctx.moveTo(ax - 10, ay + 26);
    ctx.quadraticCurveTo(ax + aw / 2, ay - 6, ax + aw + 10, ay + 26);
    ctx.closePath();
    ctx.fill();
    // Snow roof trim
    ctx.strokeStyle = "rgba(235, 244, 238, 0.4)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ax - 10, ay + 26);
    ctx.quadraticCurveTo(ax + aw / 2, ay - 6, ax + aw + 10, ay + 26);
    ctx.stroke();
    // Warm glowing arena windows
    ctx.fillStyle = "rgba(245, 211, 103, 0.46)";
    var winCount = 6;
    var winW = (aw - 34) / winCount - 6;
    for (var wi = 0; wi < winCount; wi++) {
      ctx.fillRect(ax + 17 + wi * (winW + 6), ay + 40, winW, 12);
    }

    // Background evergreens scattered along ridge
    var pineSpots = [0.04, 0.09, 0.34, 0.42, 0.62, 0.69, 0.87, 0.94];
    pineSpots.forEach(function (frac, idx) {
      var px = w * frac;
      var py = groundY - 18 - (idx % 2) * 14;
      var ph = 42 + (idx % 3) * 16;
      ctx.fillStyle = "#072015";
      for (var t = 0; t < 3; t++) {
        var topY = py - ph + t * (ph * 0.24);
        var halfW = 12 + t * 8;
        ctx.beginPath();
        ctx.moveTo(px, topY);
        ctx.lineTo(px - halfW, topY + ph * 0.42);
        ctx.lineTo(px + halfW, topY + ph * 0.42);
        ctx.closePath();
        ctx.fill();
      }
    });

    // Foreground snowy ground blanket
    var snowGrad = ctx.createLinearGradient(0, groundY - 12, 0, h);
    snowGrad.addColorStop(0, "#d8e7de");
    snowGrad.addColorStop(0.28, "#b7cec1");
    snowGrad.addColorStop(1, "#7b9c89");
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 4);
    for (var gx = 0; gx <= w + 60; gx += 60) {
      ctx.lineTo(gx, groundY - 2 + Math.sin(gx * 0.008) * 5);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawSnowflakes(ctx, list) {
    ctx.save();
    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = "#ffffff";
      if (!f.crystal) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.strokeStyle = "rgba(255,255,255,0.92)";
        ctx.lineWidth = 1.25;
        for (var arm = 0; arm < 3; arm++) {
          ctx.beginPath();
          ctx.moveTo(-f.r, 0);
          ctx.lineTo(f.r, 0);
          ctx.stroke();
          ctx.rotate(Math.PI / 3);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* =====================================================================
     SANTA'S SLEIGH & REINDEER (Vector Canvas Art)
     ===================================================================== */
  function drawSantaSleigh(ctx, x, y, sc, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);

    // Golden stardust magic ribbon trailing behind sleigh
    var trailGrad = ctx.createLinearGradient(-220, 12, -25, 0);
    trailGrad.addColorStop(0, "rgba(247, 220, 122, 0)");
    trailGrad.addColorStop(1, "rgba(247, 220, 122, 0.45)");
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-210, 18 + Math.sin(t * 4) * 6);
    ctx.quadraticCurveTo(-110, 2, -22, 8);
    ctx.stroke();

    // Soft glow behind sleigh
    var sGlow = ctx.createRadialGradient(18, 0, 8, 18, 0, 72);
    sGlow.addColorStop(0, "rgba(245, 211, 103, 0.22)");
    sGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sGlow;
    ctx.beginPath();
    ctx.arc(18, 0, 72, 0, Math.PI * 2);
    ctx.fill();

    // Reins from sleigh to 3 reindeer
    ctx.strokeStyle = "rgba(245, 211, 103, 0.78)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(46, -2);
    ctx.quadraticCurveTo(105, 8, 178, -6);
    ctx.moveTo(46, 2);
    ctx.quadraticCurveTo(118, 14, 218, -4);
    ctx.stroke();

    // Gift sack overflowing in back of sleigh (with green/gold gifts + mini basketball!)
    ctx.fillStyle = "#5c3b23";
    ctx.beginPath();
    ctx.ellipse(-2, -10, 15, 13, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Little wrapped gifts
    ctx.fillStyle = COLORS.emeraldBright;
    ctx.fillRect(-10, -24, 10, 9);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(-6, -24, 2, 9);
    ctx.fillRect(0, -22, 9, 8);
    ctx.fillStyle = COLORS.crimson;
    ctx.fillRect(3.5, -22, 2, 8);
    // Mini orange basketball peeking out of Santa's sack
    ctx.fillStyle = "#ea7c28";
    ctx.beginPath();
    ctx.arc(-11, -18, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3a1d06";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Santa sitting in sleigh
    ctx.fillStyle = COLORS.crimson;
    ctx.beginPath();
    ctx.ellipse(18, -12, 11, 13, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // Fur collar & head
    ctx.fillStyle = "#f9dfd0";
    ctx.beginPath();
    ctx.arc(21, -26, 6.2, 0, Math.PI * 2);
    ctx.fill();
    // Beard
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(23.5, -22, 5.5, 4.8, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // Santa hat
    ctx.fillStyle = COLORS.crimson;
    ctx.beginPath();
    ctx.moveTo(15, -29);
    ctx.quadraticCurveTo(10, -40, 2, -35 + Math.sin(t * 7) * 1.5);
    ctx.lineTo(26, -30);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(2, -35 + Math.sin(t * 7) * 1.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(14.5, -31.5, 12.5, 3.2);
    // Waving arm
    var wave = Math.sin(t * 6) * 0.25;
    ctx.strokeStyle = COLORS.crimson;
    ctx.lineWidth = 4.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(22, -16);
    ctx.lineTo(31, -24 + wave * 14);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(32, -25 + wave * 14, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Sleigh body (emerald & crimson classic with gold runners)
    ctx.fillStyle = "#8c1d24";
    ctx.beginPath();
    ctx.moveTo(-26, -6);
    ctx.quadraticCurveTo(-18, 12, 10, 12);
    ctx.lineTo(42, 12);
    ctx.quadraticCurveTo(54, 12, 52, -4);
    ctx.lineTo(36, -2);
    ctx.quadraticCurveTo(32, 4, 22, 4);
    ctx.lineTo(8, 4);
    ctx.quadraticCurveTo(-2, -2, -10, -14);
    ctx.quadraticCurveTo(-20, -16, -26, -6);
    ctx.closePath();
    ctx.fill();

    // Gold trim along sleigh side
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.quadraticCurveTo(4, 5, 48, 0);
    ctx.stroke();

    // Curved gold sleigh runners
    ctx.strokeStyle = COLORS.goldSoft;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-26, 20);
    ctx.lineTo(46, 20);
    ctx.quadraticCurveTo(60, 20, 62, 10);
    ctx.quadraticCurveTo(63, 4, 56, 4);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 12); ctx.lineTo(-10, 20);
    ctx.moveTo(28, 12); ctx.lineTo(28, 20);
    ctx.stroke();

    // 3 Galloping Reindeer (front one = Rudolph!)
    var deerOffsets = [104, 158, 212];
    for (var d = 0; d < deerOffsets.length; d++) {
      var dx = deerOffsets[d];
      var gallop = Math.sin(t * 9 + d * 1.4);
      var dy = -4 + gallop * 3.5;
      var isRudolph = d === deerOffsets.length - 1;

      ctx.save();
      ctx.translate(dx, dy);

      // Legs
      ctx.strokeStyle = "#8d5b34";
      ctx.lineWidth = 2.8;
      ctx.lineCap = "round";
      var legA = gallop * 7;
      ctx.beginPath();
      // Front legs
      ctx.moveTo(9, 4); ctx.lineTo(14 + legA, 15);
      ctx.moveTo(6, 5); ctx.lineTo(10 - legA * 0.7, 16);
      // Back legs
      ctx.moveTo(-11, 4); ctx.lineTo(-18 - legA, 15);
      ctx.moveTo(-8, 5); ctx.lineTo(-14 + legA * 0.7, 15);
      ctx.stroke();

      // Tail
      ctx.fillStyle = "#d9c2a6";
      ctx.beginPath();
      ctx.arc(-16, -1, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Body
      ctx.fillStyle = "#9c663a";
      ctx.beginPath();
      ctx.ellipse(0, 1, 16, 6.8, -0.06, 0, Math.PI * 2);
      ctx.fill();

      // Siena gold harness bell strap
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(6, -5); ctx.lineTo(4, 7);
      ctx.stroke();

      // Neck & head
      ctx.fillStyle = "#9c663a";
      ctx.beginPath();
      ctx.moveTo(10, -2);
      ctx.lineTo(19, -13);
      ctx.lineTo(24, -10);
      ctx.lineTo(15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(23, -11, 6.6, 4.1, 0.14, 0, Math.PI * 2);
      ctx.fill();

      // Antlers
      ctx.strokeStyle = "#e6cfa8";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(19, -14); ctx.lineTo(15, -24);
      ctx.moveTo(17, -19); ctx.lineTo(12, -21);
      ctx.moveTo(21, -14); ctx.lineTo(22, -23);
      ctx.moveTo(21, -19); ctx.lineTo(25, -21);
      ctx.stroke();

      // Rudolph's glowing red nose
      if (isRudolph) {
        var rGlow = ctx.createRadialGradient(30, -11, 1, 30, -11, 12);
        rGlow.addColorStop(0, "rgba(255, 68, 72, 0.95)");
        rGlow.addColorStop(1, "rgba(255, 68, 72, 0)");
        ctx.fillStyle = rGlow;
        ctx.beginPath();
        ctx.arc(30, -11, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ff4c52";
        ctx.beginPath();
        ctx.arc(29.5, -10.8, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#2d1a0b";
        ctx.beginPath();
        ctx.arc(29, -10.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  /* =====================================================================
     HOLIDAY COURT, TREE, HOOP & SIENA SAINTS PLAYERS
     ===================================================================== */
  function drawCourt(ctx, m) {
    var sc = m.scale;
    ctx.save();

    // Hardwood strip nestled in the snow
    var ch = 26 * sc;
    ctx.fillStyle = "#6c421e";
    ctx.beginPath();
    ctx.roundRect(m.courtLeft, m.groundY - 4 * sc, m.courtW, ch + 8 * sc, 6 * sc);
    ctx.fill();

    var woodGrad = ctx.createLinearGradient(m.courtLeft, m.groundY - 4 * sc, m.courtRight, m.groundY + ch);
    woodGrad.addColorStop(0, COLORS.woodDark);
    woodGrad.addColorStop(0.5, COLORS.woodLight);
    woodGrad.addColorStop(1, COLORS.woodDark);
    ctx.fillStyle = woodGrad;
    ctx.fillRect(m.courtLeft + 4 * sc, m.groundY - 3 * sc, m.courtW - 8 * sc, ch);

    // Emerald painted key on the right
    var keyW = 190 * sc;
    ctx.fillStyle = COLORS.emerald;
    ctx.fillRect(m.courtRight - keyW - 14 * sc, m.groundY - 1 * sc, keyW, ch - 4 * sc);

    // Crisp gold baseline & trim
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2.2 * sc;
    ctx.strokeRect(m.courtLeft + 4 * sc, m.groundY - 3 * sc, m.courtW - 8 * sc, ch);

    // Snow tufts hugging edges of the court
    ctx.fillStyle = "rgba(242, 248, 244, 0.88)";
    for (var i = 0; i < 6; i++) {
      var sx = m.courtLeft + (m.courtW / 5) * i;
      ctx.beginPath();
      ctx.ellipse(sx, m.groundY + ch + 3 * sc, 28 * sc, 7 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHolidayTree(ctx, x, groundY, sc, t) {
    ctx.save();
    ctx.translate(x, groundY - 2 * sc);
    ctx.scale(sc, sc);

    // Trunk
    ctx.fillStyle = "#4d2f18";
    ctx.fillRect(-8, -18, 16, 20);

    // Pine tiers dusted with snow
    var tiers = [
      { y: -18, w: 48, h: 48 },
      { y: -48, w: 40, h: 44 },
      { y: -78, w: 30, h: 40 },
      { y: -104, w: 20, h: 32 }
    ];
    tiers.forEach(function (tr) {
      ctx.fillStyle = "#084c35";
      ctx.beginPath();
      ctx.moveTo(0, tr.y - tr.h);
      ctx.lineTo(-tr.w, tr.y);
      ctx.lineTo(tr.w, tr.y);
      ctx.closePath();
      ctx.fill();

      // Subtle snow tip highlight
      ctx.strokeStyle = "rgba(235, 246, 239, 0.6)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-tr.w * 0.72, tr.y - tr.h * 0.25);
      ctx.quadraticCurveTo(0, tr.y - tr.h * 0.08, tr.w * 0.72, tr.y - tr.h * 0.25);
      ctx.stroke();
    });

    // Gold garland ribbons
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-36, -26); ctx.quadraticCurveTo(0, -14, 34, -32);
    ctx.moveTo(-26, -60); ctx.quadraticCurveTo(0, -48, 25, -66);
    ctx.moveTo(-16, -90); ctx.quadraticCurveTo(0, -82, 16, -95);
    ctx.stroke();

    // Twinkling ornaments (gold, crimson, white)
    var orns = [
      [-22, -26, COLORS.gold], [14, -28, COLORS.crimson], [0, -42, "#ffffff"],
      [-18, -58, COLORS.crimson], [16, -62, COLORS.gold], [-8, -86, COLORS.goldSoft],
      [10, -88, COLORS.crimson], [0, -110, "#ffffff"]
    ];
    orns.forEach(function (o, i) {
      var glow = REDUCED_MOTION ? 0.9 : 0.6 + 0.4 * Math.sin(t * 3.4 + i * 1.1);
      ctx.globalAlpha = glow;
      ctx.fillStyle = o[2];
      ctx.beginPath();
      ctx.arc(o[0], o[1], 3.8, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Glowing Star topper
    var starY = -140;
    var sGlow = ctx.createRadialGradient(0, starY, 1, 0, starY, 22);
    sGlow.addColorStop(0, "rgba(247, 220, 122, 0.85)");
    sGlow.addColorStop(1, "rgba(247, 220, 122, 0)");
    ctx.fillStyle = sGlow;
    ctx.beginPath();
    ctx.arc(0, starY, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.goldSoft;
    ctx.beginPath();
    for (var p = 0; p < 10; p++) {
      var ang = -Math.PI / 2 + (p * Math.PI) / 5;
      var rad = p % 2 === 0 ? 11 : 4.5;
      var sx = Math.cos(ang) * rad;
      var sy = starY + Math.sin(ang) * rad;
      if (p === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawHoop(ctx, m) {
    var sc = m.scale;
    var x = m.hoopX;
    var gy = m.groundY;
    var rimY = m.rimY;
    var rimX = m.rimX;

    ctx.save();
    // Vertical stanchion pole + Siena emerald pad
    ctx.fillStyle = "#1f2e26";
    ctx.fillRect(x, rimY - 34 * sc, 9 * sc, gy - rimY + 34 * sc);
    ctx.fillStyle = COLORS.emerald;
    ctx.fillRect(x - 3 * sc, gy - 72 * sc, 15 * sc, 72 * sc);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(x - 3 * sc, gy - 54 * sc, 15 * sc, 4 * sc);

    // Support arm
    ctx.strokeStyle = "#31443a";
    ctx.lineWidth = 6 * sc;
    ctx.beginPath();
    ctx.moveTo(x + 2 * sc, rimY - 8 * sc);
    ctx.lineTo(rimX + 22 * sc, rimY - 8 * sc);
    ctx.stroke();

    // Glass backboard
    var bbX = rimX + 18 * sc;
    ctx.fillStyle = "rgba(220, 240, 228, 0.24)";
    ctx.strokeStyle = "rgba(245, 248, 245, 0.9)";
    ctx.lineWidth = 2.6 * sc;
    ctx.beginPath();
    ctx.roundRect(bbX, rimY - 58 * sc, 9 * sc, 70 * sc, 2 * sc);
    ctx.fill();
    ctx.stroke();

    // Festive evergreen wreath mounted on the backboard top edge!
    var wx = bbX + 4 * sc;
    var wy = rimY - 62 * sc;
    ctx.strokeStyle = "#0e7a4f";
    ctx.lineWidth = 6 * sc;
    ctx.beginPath();
    ctx.arc(wx, wy, 11 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = COLORS.crimson;
    ctx.beginPath();
    ctx.arc(wx, wy + 10 * sc, 3.6 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.goldSoft;
    ctx.beginPath();
    ctx.arc(wx - 8 * sc, wy - 3 * sc, 1.8 * sc, 0, Math.PI * 2);
    ctx.arc(wx + 8 * sc, wy - 1 * sc, 1.8 * sc, 0, Math.PI * 2);
    ctx.fill();

    // Rim flash glow on swish
    if (state.rimGlow > 0.02) {
      var rg = ctx.createRadialGradient(rimX, rimY, 4 * sc, rimX, rimY, 48 * sc);
      rg.addColorStop(0, "rgba(247, 220, 122, " + (state.rimGlow * 0.72).toFixed(2) + ")");
      rg.addColorStop(1, "rgba(247, 220, 122, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rimX, rimY, 48 * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // Swaying white net
    var whip = state.netWhip;
    var netW = 24 * sc;
    var netH = 26 * sc;
    ctx.strokeStyle = "rgba(245, 250, 246, 0.88)";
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
    // Cross net diamonds
    ctx.beginPath();
    ctx.moveTo(rimX - netW * 0.42 + whip * 0.6 * sc, rimY + netH * 0.42);
    ctx.lineTo(rimX + netW * 0.42 + whip * 0.6 * sc, rimY + netH * 0.42);
    ctx.moveTo(rimX - netW * 0.34 + whip * 1.1 * sc, rimY + netH * 0.74);
    ctx.lineTo(rimX + netW * 0.34 + whip * 1.1 * sc, rimY + netH * 0.74);
    ctx.stroke();

    // Golden-orange rim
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
    // Stylized athletic basketball player wearing Siena colors + playful Santa hat
    var sc = opts.sc;
    var x = opts.x;
    var y = opts.y - (opts.jump || 0) * sc;
    var facing = opts.facing || 1;
    var skin = opts.skin || "#d9a679";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * sc, sc);

    // Subtle ground contact shadow
    if ((opts.jump || 0) >= 0) {
      ctx.save();
      ctx.translate(0, (opts.jump || 0));
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Legs & sneakers
    ctx.strokeStyle = skin;
    ctx.lineWidth = 6.2;
    ctx.lineCap = "round";
    var lBend = opts.crouch || 0;
    ctx.beginPath();
    ctx.moveTo(-6, -24 + lBend);
    ctx.lineTo(-10 - lBend * 0.3, -2);
    ctx.moveTo(6, -24 + lBend);
    ctx.lineTo(10 + lBend * 0.3, -2);
    ctx.stroke();

    // Gold/white Siena sneakers
    ctx.fillStyle = "#f4f7f4";
    ctx.beginPath();
    ctx.ellipse(-9 - lBend * 0.3, -1, 7, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(12 + lBend * 0.3, -1, 7, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shorts
    ctx.fillStyle = opts.jersey;
    ctx.beginPath();
    ctx.roundRect(-13, -39 + lBend, 26, 17, 4);
    ctx.fill();
    ctx.strokeStyle = opts.trim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-12, -25 + lBend);
    ctx.lineTo(12, -25 + lBend);
    ctx.stroke();

    // Torso / Jersey
    ctx.fillStyle = opts.jersey;
    ctx.beginPath();
    ctx.roundRect(-12, -68 + lBend, 24, 31, 5);
    ctx.fill();
    ctx.strokeStyle = opts.trim;
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -67 + lBend, 22, 29);

    // Jersey number (flipped upright regardless of facing)
    ctx.save();
    ctx.scale(facing, 1);
    ctx.fillStyle = opts.numColor || COLORS.goldSoft;
    ctx.font = "700 12px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.number, 0, -52 + lBend);
    ctx.restore();

    // Arms
    ctx.strokeStyle = skin;
    ctx.lineWidth = 5.4;
    ctx.lineCap = "round";
    if (opts.pose === "shoot") {
      // High rainbow follow-through toward hoop
      ctx.beginPath();
      ctx.moveTo(8, -62 + lBend);
      ctx.lineTo(18, -88 + lBend);
      ctx.moveTo(-8, -62 + lBend);
      ctx.lineTo(4, -84 + lBend);
      ctx.stroke();
    } else if (opts.pose === "cheer") {
      ctx.beginPath();
      ctx.moveTo(-10, -62 + lBend);
      ctx.lineTo(-18, -88 + lBend);
      ctx.moveTo(10, -62 + lBend);
      ctx.lineTo(18, -88 + lBend);
      ctx.stroke();
    } else {
      // Dribble ready stance
      var dHand = opts.dribbleHandY || 0;
      ctx.beginPath();
      ctx.moveTo(9, -62 + lBend);
      ctx.lineTo(20, -40 + dHand + lBend);
      ctx.moveTo(-9, -62 + lBend);
      ctx.lineTo(-18, -48 + lBend);
      ctx.stroke();
    }

    // Head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -80 + lBend, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Playful Santa hat bobbing on the Saint's head!
    ctx.fillStyle = COLORS.crimson;
    ctx.beginPath();
    ctx.moveTo(-10, -86 + lBend);
    ctx.quadraticCurveTo(-4, -106 + lBend, -14, -99 + lBend + Math.sin(state.time * 5 + (opts.hatPhase || 0)) * 2);
    ctx.lineTo(11, -86 + lBend);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(-11.5, -89 + lBend, 23, 5, 2.5);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-14, -99 + lBend + Math.sin(state.time * 5 + (opts.hatPhase || 0)) * 2, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawBasketball(ctx, x, y, r, rot, glowing) {
    ctx.save();
    ctx.translate(x, y);
    if (glowing) {
      var g = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.4);
      g.addColorStop(0, "rgba(247, 220, 122, 0.52)");
      g.addColorStop(1, "rgba(247, 220, 122, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.rotate(rot);
    ctx.fillStyle = "#ea7926";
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

  /* =====================================================================
     UPDATE LOOP
     ===================================================================== */
  function updateParticles(dt) {
    var w = state.w;
    var h = state.h;

    // Update splash snow
    if (state.splashOpen) {
      for (var i = 0; i < state.snowSplash.length; i++) {
        var f = state.snowSplash[i];
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(state.time * f.swaySpd + f.phase) * f.swayAmp) * dt;
        f.rot += f.rotSpd * dt;
        if (f.y > h + 12) { f.y = -12; f.x = Math.random() * w; }
        if (f.x > w + 14) f.x = -12;
        if (f.x < -14) f.x = w + 12;
      }
    }

    // Update ambient snow
    if (state.enabled && !state.splashOpen) {
      for (var j = 0; j < state.snowAmbient.length; j++) {
        var af = state.snowAmbient[j];
        af.y += af.vy * 0.85 * dt;
        af.x += (af.vx + Math.sin(state.time * af.swaySpd + af.phase) * af.swayAmp * 0.8) * dt;
        af.rot += af.rotSpd * dt;
        if (af.y > h + 12) { af.y = -12; af.x = Math.random() * w; }
        if (af.x > w + 14) af.x = -12;
        if (af.x < -14) af.x = w + 12;
      }
    }

    // Sleigh motion
    if (state.splashOpen) {
      var sSpeed = clamp(w * 0.088, 72, 130);
      state.sleighX += sSpeed * dt;
      if (state.sleighX > w + 320) state.sleighX = -320;
      if (Math.random() < dt * 28) {
        state.sparkles.push({
          x: state.sleighX - 18 + rand(-8, 8),
          y: h * 0.19 + Math.sin(state.time * 1.6) * 14 + rand(-6, 18),
          vx: rand(-28, -8),
          vy: rand(12, 34),
          r: rand(1.2, 3.1),
          life: rand(0.5, 1.1),
          maxLife: 1.1,
          color: Math.random() < 0.7 ? COLORS.goldSoft : "#ffffff"
        });
      }
    } else if (state.enabled) {
      if (state.sleighAmbientWait > 0) {
        state.sleighAmbientWait -= dt;
      } else {
        state.sleighAmbientX += clamp(w * 0.1, 86, 145) * dt;
        if (state.sleighAmbientX > w + 320) {
          state.sleighAmbientX = -320;
          state.sleighAmbientWait = rand(14, 22);
        }
      }
    }

    // Sparkles
    for (var sp = state.sparkles.length - 1; sp >= 0; sp--) {
      var p = state.sparkles[sp];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.sparkles.splice(sp, 1);
    }

    // Confetti
    for (var c = state.confetti.length - 1; c >= 0; c--) {
      var cf = state.confetti[c];
      cf.vy += 320 * dt;
      cf.x += cf.vx * dt;
      cf.y += cf.vy * dt;
      cf.rot += cf.rotSpd * dt;
      cf.life -= dt;
      if (cf.life <= 0) state.confetti.splice(c, 1);
    }

    // Floating swish callouts
    for (var co = state.callouts.length - 1; co >= 0; co--) {
      var cl = state.callouts[co];
      cl.y += cl.vy * dt;
      cl.life -= dt;
      if (cl.life <= 0) state.callouts.splice(co, 1);
    }

    // Net spring physics
    state.netWhipVel += (-42 * state.netWhip - 5.2 * state.netWhipVel) * dt;
    state.netWhip += state.netWhipVel * dt;
    state.rimGlow = Math.max(0, state.rimGlow - dt * 1.4);
    state.cheerTimer = Math.max(0, state.cheerTimer - dt);

    // Main Saints Shooter cycle (dribble -> shoot -> swish -> reset)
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
        state.ballPeakY = m.rimY - 120 * m.scale;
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

    // Extra interactive bonus balls
    for (var eb = state.extraBalls.length - 1; eb >= 0; eb--) {
      var b = state.extraBalls[eb];
      if (b.phase === "shoot") {
        b.t += dt * 1.15;
        var u = Math.min(1, b.t);
        b.x = (1 - u) * (1 - u) * b.sx + 2 * (1 - u) * u * ((b.sx + b.tx) / 2) + u * u * b.tx;
        b.y = (1 - u) * (1 - u) * b.sy + 2 * (1 - u) * u * b.peak + u * u * b.ty;
        b.rot += dt * 10;
        if (Math.random() < dt * 36) {
          state.sparkles.push({
            x: b.x, y: b.y, vx: rand(-20, 20), vy: rand(-10, 25),
            r: rand(1.4, 2.8), life: 0.45, maxLife: 0.45, color: COLORS.goldSoft
          });
        }
        if (b.t >= 1) {
          b.phase = "drop";
          b.vy = 110 * m.scale;
          triggerSwish(m.rimX, m.rimY);
        }
      } else {
        b.vy += 580 * m.scale * dt;
        b.y += b.vy * dt;
        b.alpha -= dt * 1.3;
        if (b.alpha <= 0 || b.y > h + 20) state.extraBalls.splice(eb, 1);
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

    // 1. Render Full-Screen Splash Canvas
    if (state.splashOpen && els.splashCtx) {
      var ctx = els.splashCtx;
      ctx.clearRect(0, 0, w, h);

      // Night sky gradient
      var sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#030e08");
      sky.addColorStop(0.54, "#072317");
      sky.addColorStop(1, "#0f3724");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      drawStars(ctx, t);
      drawMoon(ctx, w, h);

      // Santa sleigh gliding smoothly across upper sky
      var sleighY = clamp(h * 0.17, 74, 155) + (REDUCED_MOTION ? 0 : Math.sin(t * 1.6) * 10);
      var sleighScale = clamp(w / 1180, 0.52, 0.96);
      drawSantaSleigh(ctx, REDUCED_MOTION ? w * 0.36 : state.sleighX, sleighY, sleighScale, t);

      // Stardust sparkles
      for (var sp = 0; sp < state.sparkles.length; sp++) {
        var p = state.sparkles[sp];
        ctx.save();
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      var m = getCourtMetrics();
      drawWinterHorizon(ctx, w, h, m.groundY);
      drawCourt(ctx, m);
      drawHolidayTree(ctx, m.treeX, m.groundY, m.scale, t);

      // Starting 5 Siena Saints players (#5, #12, #13, #21, #22)
      var shootJump = state.ballPhase === "shoot" && state.ballT < 0.35
        ? Math.sin((state.ballT / 0.35) * Math.PI) * 26
        : 0;
      var shooterCrouch = state.ballPhase === "dribble" && state.shotTimer > 1.85 ? 8 : 0;
      var dribY = Math.abs(Math.sin(t * 7.2)) * 18;
      var pSc = w < 620 ? m.scale * 0.78 : m.scale * 0.94;
      var cheerActive = state.cheerTimer > 0;

      var lineup = [
        {
          x: m.playersX[0], sc: pSc * 0.95, facing: 1,
          jersey: COLORS.emerald, trim: COLORS.gold, numColor: COLORS.goldSoft,
          number: "5", skin: "#c68b59",
          pose: cheerActive ? "cheer" : "dribble",
          jump: cheerActive ? Math.abs(Math.sin(t * 9.5 + 0.4)) * 18 : 0,
          crouch: 0, dribbleHandY: 3, hatPhase: 0.2
        },
        {
          x: m.playersX[1], sc: pSc * 1.03, facing: 1,
          jersey: COLORS.gold, trim: COLORS.emerald, numColor: COLORS.emeraldDark,
          number: "12", skin: "#d8a477",
          pose: state.ballPhase === "shoot" ? "shoot" : "dribble",
          jump: shootJump, crouch: shooterCrouch, dribbleHandY: dribY, hatPhase: 1.1
        },
        {
          x: m.playersX[2], sc: pSc * 0.94, facing: 1,
          jersey: "#f4f7f4", trim: COLORS.emerald, numColor: COLORS.emerald,
          number: "13", skin: "#8b5e3c",
          pose: cheerActive ? "cheer" : "dribble",
          jump: cheerActive ? Math.abs(Math.sin(t * 9 + 1.2)) * 16 : 0,
          crouch: 0, dribbleHandY: 5, hatPhase: 2.0
        },
        {
          x: m.playersX[3], sc: pSc * 0.96, facing: -1,
          jersey: COLORS.emerald, trim: COLORS.gold, numColor: COLORS.goldSoft,
          number: "21", skin: "#d9a679",
          pose: cheerActive ? "cheer" : "dribble",
          jump: cheerActive ? Math.abs(Math.sin(t * 10 + 1.8)) * 20 : 0,
          crouch: 0, dribbleHandY: 2, hatPhase: 3.1
        },
        {
          x: m.playersX[4], sc: pSc * 0.98, facing: -1,
          jersey: "#f4f7f4", trim: COLORS.emerald, numColor: COLORS.emerald,
          number: "22", skin: "#9f6b43",
          pose: cheerActive ? "cheer" : "dribble",
          jump: cheerActive ? Math.abs(Math.sin(t * 10.4 + 0.7)) * 22 : 0,
          crouch: 0, dribbleHandY: 0, hatPhase: 4.2
        }
      ];

      for (var lp = 0; lp < lineup.length; lp++) {
        var pl = lineup[lp];
        drawSaintPlayer(ctx, {
          x: pl.x,
          y: m.groundY,
          sc: pl.sc,
          facing: pl.facing,
          jersey: pl.jersey,
          trim: pl.trim,
          numColor: pl.numColor,
          number: pl.number,
          skin: pl.skin,
          pose: pl.pose,
          jump: pl.jump,
          crouch: pl.crouch,
          dribbleHandY: pl.dribbleHandY,
          hatPhase: pl.hatPhase
        });
      }

      // Active game basketball
      var br = 8.8 * m.scale;
      if (state.ballPhase === "dribble") {
        var bx = m.shooterX + 22 * m.scale;
        var by = m.groundY - 9 * m.scale - dribY * m.scale;
        drawBasketball(ctx, bx, by, br, t * 4, false);
      } else if (state.ballPhase === "shoot") {
        var u = clamp(state.ballT, 0, 1);
        var mx = (state.ballStartX + state.ballTargetX) / 2;
        var sbx = (1 - u) * (1 - u) * state.ballStartX + 2 * (1 - u) * u * mx + u * u * state.ballTargetX;
        var sby = (1 - u) * (1 - u) * state.ballStartY + 2 * (1 - u) * u * state.ballPeakY + u * u * state.ballTargetY;
        drawBasketball(ctx, sbx, sby, br, u * Math.PI * 4, true);
      } else {
        drawBasketball(ctx, state.ballDropX, state.ballDropY, br, t * 6, true);
      }

      // Bonus click-shot basketballs
      for (var eb = 0; eb < state.extraBalls.length; eb++) {
        var b = state.extraBalls[eb];
        ctx.save();
        ctx.globalAlpha = clamp(b.alpha, 0, 1);
        drawBasketball(ctx, b.x, b.y, br, b.rot, true);
        ctx.restore();
      }

      // Draw hoop in front of dropping balls for crisp swish depth
      drawHoop(ctx, m);

      // Confetti
      for (var c = 0; c < state.confetti.length; c++) {
        var cf = state.confetti[c];
        ctx.save();
        ctx.globalAlpha = clamp(cf.life / 0.8, 0, 1);
        ctx.translate(cf.x, cf.y);
        ctx.rotate(cf.rot);
        ctx.fillStyle = cf.color;
        ctx.fillRect(-cf.size / 2, -cf.size / 2, cf.size, cf.size * 0.6);
        ctx.restore();
      }

      // Floating callouts
      for (var co = 0; co < state.callouts.length; co++) {
        var cl = state.callouts[co];
        ctx.save();
        ctx.globalAlpha = clamp(cl.life / cl.maxLife, 0, 1);
        ctx.font = "800 " + Math.round(18 * m.scale) + "px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = COLORS.goldSoft;
        ctx.shadowColor = "rgba(0,0,0,0.7)";
        ctx.shadowBlur = 8;
        ctx.fillText(cl.text, cl.x, cl.y);
        ctx.restore();
      }

      // Falling snow on top + string lights framing the very top edge
      drawSnowflakes(ctx, state.snowSplash);
      drawStringLights(ctx, w, t, false);
    }

    // 2. Render Non-Blocking Ambient Page Overlay
    if (state.enabled && !state.splashOpen && els.ambientCtx) {
      var actx = els.ambientCtx;
      actx.clearRect(0, 0, w, h);
      drawSnowflakes(actx, state.snowAmbient);
      if (state.sleighAmbientWait <= 0 && !REDUCED_MOTION) {
        drawSantaSleigh(actx, state.sleighAmbientX, 66 + Math.sin(t * 1.8) * 6, clamp(w / 1700, 0.44, 0.64), t);
      }
      drawStringLights(actx, w, t, true);
    }
  }

  function loop(ts) {
    if (!state.enabled && !state.splashOpen) {
      state.rafId = 0;
      return;
    }
    var now = ts || performance.now();
    var dt = state.lastTs ? Math.min(0.05, (now - state.lastTs) / 1000) : 0.016;
    state.lastTs = now;
    state.time += dt;

    updateParticles(dt);
    drawFrame();
    state.rafId = window.requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (REDUCED_MOTION) {
      drawFrame();
      return;
    }
    if (!state.rafId && (state.enabled || state.splashOpen)) {
      state.lastTs = 0;
      state.rafId = window.requestAnimationFrame(loop);
    }
  }

  /* =====================================================================
     PUBLIC STATE CONTROLS
     ===================================================================== */
  function syncUi() {
    var lbl = document.getElementById("shh-toggle-label");
    if (lbl) lbl.textContent = state.enabled ? "Holiday: On" : "Holiday: Off";
    if (els.toggleBtn) els.toggleBtn.setAttribute("aria-pressed", String(state.enabled));
    if (els.ctrl) els.ctrl.classList.toggle("is-off", !state.enabled);
    if (els.ambient) els.ambient.classList.toggle("is-active", state.enabled && !state.splashOpen);
    if (els.splash) els.splash.classList.toggle("is-open", state.splashOpen);

    if (!state.enabled && els.ambientCtx) {
      els.ambientCtx.clearRect(0, 0, state.w, state.h);
    }
  }

  function openSplash() {
    state.splashOpen = true;
    state.sleighX = -220;
    state.shotTimer = 1.4;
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

    if (state.enabled && !hasSeenSplashThisSession()) {
      openSplash();
    } else {
      syncUi();
      ensureLoop();
    }

    window.SHHoliday = {
      openSplash: openSplash,
      closeSplash: closeSplash,
      setEnabled: setEnabled,
      toggle: function () { setEnabled(!state.enabled); },
      isEnabled: function () { return state.enabled; }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
