(function () {
  "use strict";

  var OFFSCREEN_URL = "offscreen.html";
  var JAMZ_URL = "https://www.jamz963.com/player";
  var DELAY_STORAGE_KEY = "sh_radio_delay_seconds";
  var SESSION_STATE_KEY = "sh_sync_state";
  var creatingOffscreen = null;

  function getSavedState() {
    return chrome.storage.session.get(SESSION_STATE_KEY).then(function (res) {
      return (res && res[SESSION_STATE_KEY]) || {
        active: false,
        tabId: null,
        tabTitle: ""
      };
    }).catch(function () {
      return { active: false, tabId: null, tabTitle: "" };
    });
  }

  function setSavedState(next) {
    return chrome.storage.session.set({ sh_sync_state: next }).catch(function () {});
  }

  function getSavedDelay() {
    return chrome.storage.local.get(DELAY_STORAGE_KEY).then(function (res) {
      var val = res && Number(res[DELAY_STORAGE_KEY]);
      return isFinite(val) && val >= 0 ? Math.min(120, val) : 12.0;
    }).catch(function () {
      return 12.0;
    });
  }

  async function ensureOffscreenDocument() {
    if (chrome.runtime.getContexts) {
      var existing = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
      });
      if (existing && existing.length > 0) return;
    } else if (chrome.offscreen && chrome.offscreen.hasDocument) {
      var hasDoc = await chrome.offscreen.hasDocument();
      if (hasDoc) return;
    }

    if (creatingOffscreen) {
      await creatingOffscreen;
      return;
    }

    creatingOffscreen = chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
      justification: "Apply adjustable audio delay to the captured radio broadcast tab."
    });

    try {
      await creatingOffscreen;
    } finally {
      creatingOffscreen = null;
    }
  }

  async function findEspnTab() {
    var tabs = await chrome.tabs.query({ url: ["https://*.espn.com/*"] });
    if (!tabs || !tabs.length) return null;
    return tabs.find(function (t) { return t.audible; }) ||
      tabs.find(function (t) { return /espn\+|watch|basketball|siena/i.test(t.url || t.title || ""); }) ||
      tabs[0];
  }

  async function openOrFocusRadioTab() {
    var tabs = await chrome.tabs.query({ url: ["https://*.jamz963.com/*"] });
    if (tabs && tabs.length) {
      var target = tabs[0];
      await chrome.tabs.update(target.id, { active: true });
      if (target.windowId != null) {
        await chrome.windows.update(target.windowId, { focused: true }).catch(function () {});
      }
      return { ok: true, tabId: target.id, reused: true };
    }
    var created = await chrome.tabs.create({ url: JAMZ_URL });
    return { ok: true, tabId: created.id, reused: false };
  }

  async function toggleEspnMute() {
    var tab = await findEspnTab();
    if (!tab) return { ok: false, error: "No open ESPN tab found." };
    var nextMuted = !(tab.mutedInfo && tab.mutedInfo.muted);
    await chrome.tabs.update(tab.id, { muted: nextMuted });
    return { ok: true, muted: nextMuted, title: tab.title || "ESPN" };
  }

  async function delayEspnVideo(seconds) {
    var sec = Math.max(0.5, Math.min(60, Number(seconds) || 0));
    var tab = await findEspnTab();
    if (!tab) return { ok: false, error: "No open ESPN tab found." };

    var results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: function (delaySec) {
        var videos = Array.prototype.slice.call(document.querySelectorAll("video"));
        var affected = 0;
        videos.forEach(function (v) {
          if (!v || v.ended) return;
          if (!v.paused) {
            v.pause();
            affected++;
            window.setTimeout(function () {
              try { v.play(); } catch (e) {}
            }, Math.round(delaySec * 1000));
          }
        });
        return affected;
      },
      args: [sec]
    });

    var total = (results || []).reduce(function (sum, item) {
      return sum + (Number(item && item.result) || 0);
    }, 0);

    if (total === 0) {
      return { ok: false, error: "No active ESPN+ video player found on that tab." };
    }
    return { ok: true, pausedVideos: total, seconds: sec };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.target === "offscreen") return false;

    (async function () {
      try {
        if (msg.type === "GET_STATUS") {
          var saved = await getSavedState();
          var delay = await getSavedDelay();
          var espn = await findEspnTab();
          sendResponse({
            ok: true,
            active: Boolean(saved.active),
            tabId: saved.tabId,
            tabTitle: saved.tabTitle || "",
            delaySeconds: delay,
            espnFound: Boolean(espn),
            espnMuted: Boolean(espn && espn.mutedInfo && espn.mutedInfo.muted)
          });
          return;
        }

        if (msg.type === "START_SYNC") {
          var delaySeconds = Math.max(0, Math.min(120, Number(msg.delaySeconds) || 0));
          await chrome.storage.local.set({ sh_radio_delay_seconds: delaySeconds });
          await ensureOffscreenDocument();
          var res = await chrome.runtime.sendMessage({
            target: "offscreen",
            type: "OFFSCREEN_START",
            streamId: msg.streamId,
            delaySeconds: delaySeconds
          });
          if (!res || !res.ok) {
            sendResponse({ ok: false, error: (res && res.error) || "Could not start audio delay." });
            return;
          }
          await setSavedState({
            active: true,
            tabId: msg.tabId || null,
            tabTitle: msg.tabTitle || "Radio Tab"
          });
          sendResponse({ ok: true, active: true, delaySeconds: delaySeconds });
          return;
        }

        if (msg.type === "SET_DELAY") {
          var nextDelay = Math.max(0, Math.min(120, Number(msg.delaySeconds) || 0));
          await chrome.storage.local.set({ sh_radio_delay_seconds: nextDelay });
          var cur = await getSavedState();
          if (cur.active) {
            await chrome.runtime.sendMessage({
              target: "offscreen",
              type: "OFFSCREEN_SET_DELAY",
              delaySeconds: nextDelay
            }).catch(function () {});
          }
          sendResponse({ ok: true, delaySeconds: nextDelay });
          return;
        }

        if (msg.type === "STOP_SYNC") {
          await chrome.runtime.sendMessage({
            target: "offscreen",
            type: "OFFSCREEN_STOP"
          }).catch(function () {});
          await setSavedState({ active: false, tabId: null, tabTitle: "" });
          sendResponse({ ok: true, active: false });
          return;
        }

        if (msg.type === "CAPTURE_ENDED") {
          await setSavedState({ active: false, tabId: null, tabTitle: "" });
          sendResponse({ ok: true });
          return;
        }

        if (msg.type === "TOGGLE_ESPN_MUTE") {
          sendResponse(await toggleEspnMute());
          return;
        }

        if (msg.type === "DELAY_ESPN_VIDEO") {
          sendResponse(await delayEspnVideo(msg.seconds));
          return;
        }

        if (msg.type === "OPEN_RADIO") {
          sendResponse(await openOrFocusRadioTab());
          return;
        }

        sendResponse({ ok: false, error: "Unknown command." });
      } catch (err) {
        sendResponse({ ok: false, error: (err && err.message) || String(err) });
      }
    })();

    return true;
  });

  chrome.tabs.onRemoved.addListener(async function (closedTabId) {
    var saved = await getSavedState();
    if (saved.active && saved.tabId === closedTabId) {
      await chrome.runtime.sendMessage({
        target: "offscreen",
        type: "OFFSCREEN_STOP"
      }).catch(function () {});
      await setSavedState({ active: false, tabId: null, tabTitle: "" });
    }
  });
})();
