(function () {
  "use strict";

  var sliderEl = document.getElementById("delay-slider");
  var readoutEl = document.getElementById("delay-readout");
  var btnStart = document.getElementById("btn-start");
  var btnStop = document.getElementById("btn-stop");
  var btnOpenRadio = document.getElementById("btn-open-radio");
  var statusEl = document.getElementById("capture-status");
  var espnPillEl = document.getElementById("espn-pill");
  var btnEspnMute = document.getElementById("btn-espn-mute");
  var pauseSecInput = document.getElementById("espn-pause-sec");
  var btnEspnPause = document.getElementById("btn-espn-pause");
  var feedbackEl = document.getElementById("feedback-msg");

  var currentDelay = 12.0;

  function setFeedback(text) {
    feedbackEl.textContent = text || "";
  }

  function renderDelay(sec) {
    currentDelay = Math.max(0, Math.min(120, Math.round((Number(sec) || 0) * 2) / 2));
    readoutEl.textContent = currentDelay.toFixed(1) + "s";
    if (Number(sliderEl.value) !== currentDelay) {
      sliderEl.value = String(currentDelay);
    }
  }

  function applyStatus(res) {
    if (!res || !res.ok) return;
    renderDelay(res.delaySeconds);

    if (res.active) {
      btnStart.hidden = true;
      btnStop.hidden = false;
      statusEl.className = "sh-sync-status is-live";
      statusEl.textContent = "Delay active (" + currentDelay.toFixed(1) + "s) on: " + (res.tabTitle || "Radio Tab");
    } else {
      btnStart.hidden = false;
      btnStop.hidden = true;
      statusEl.className = "sh-sync-status";
      statusEl.textContent = "Switch to your JAMZ 96.3 tab, press Delay This Tab, then adjust until the call matches ESPN+.";
    }

    if (res.espnFound) {
      espnPillEl.className = "sh-sync-pill is-ready";
      espnPillEl.textContent = res.espnMuted ? "ESPN+ Muted" : "ESPN+ Open";
      btnEspnMute.disabled = false;
      btnEspnPause.disabled = false;
      btnEspnMute.textContent = res.espnMuted ? "Unmute ESPN+" : "Mute ESPN+";
    } else {
      espnPillEl.className = "sh-sync-pill";
      espnPillEl.textContent = "No ESPN Tab";
      btnEspnMute.disabled = true;
      btnEspnPause.disabled = true;
      btnEspnMute.textContent = "Mute ESPN+";
    }
  }

  function refreshStatus() {
    chrome.runtime.sendMessage({ type: "GET_STATUS" }, function (res) {
      if (chrome.runtime.lastError) return;
      applyStatus(res);
    });
  }

  function pushDelay(nextSec) {
    renderDelay(nextSec);
    chrome.runtime.sendMessage({ type: "SET_DELAY", delaySeconds: currentDelay }, function () {
      if (!btnStop.hidden) {
        statusEl.textContent = "Delay active (" + currentDelay.toFixed(1) + "s)";
      }
    });
  }

  sliderEl.addEventListener("input", function () {
    pushDelay(sliderEl.value);
  });

  document.querySelectorAll("[data-nudge]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var delta = Number(btn.getAttribute("data-nudge")) || 0;
      pushDelay(currentDelay + delta);
    });
  });

  btnStart.addEventListener("click", function () {
    setFeedback("");
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var activeTab = tabs && tabs[0];
      if (!activeTab) {
        setFeedback("Could not detect the active tab.");
        return;
      }
      if (/espn\.com/i.test(activeTab.url || "")) {
        setFeedback("Switch to your JAMZ 96.3 radio tab first, then click Delay This Tab.");
        return;
      }
      chrome.tabCapture.getMediaStreamId({ targetTabId: activeTab.id }, function (streamId) {
        if (chrome.runtime.lastError || !streamId) {
          setFeedback((chrome.runtime.lastError && chrome.runtime.lastError.message) || "Could not capture tab audio.");
          return;
        }
        chrome.runtime.sendMessage({
          type: "START_SYNC",
          streamId: streamId,
          tabId: activeTab.id,
          tabTitle: activeTab.title || "Radio Tab",
          delaySeconds: currentDelay
        }, function (res) {
          if (!res || !res.ok) {
            setFeedback((res && res.error) || "Failed to start audio delay.");
            return;
          }
          setFeedback("Audio delay active!");
          refreshStatus();
        });
      });
    });
  });

  btnStop.addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "STOP_SYNC" }, function () {
      setFeedback("Delay stopped.");
      refreshStatus();
    });
  });

  btnOpenRadio.addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "OPEN_RADIO" }, function () {
      window.close();
    });
  });

  btnEspnMute.addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "TOGGLE_ESPN_MUTE" }, function (res) {
      if (!res || !res.ok) {
        setFeedback((res && res.error) || "No open ESPN tab found.");
        return;
      }
      setFeedback(res.muted ? "ESPN+ tab muted." : "ESPN+ tab unmuted.");
      refreshStatus();
    });
  });

  btnEspnPause.addEventListener("click", function () {
    var sec = Math.max(0.5, Math.min(60, Number(pauseSecInput.value) || 5));
    btnEspnPause.disabled = true;
    chrome.runtime.sendMessage({ type: "DELAY_ESPN_VIDEO", seconds: sec }, function (res) {
      if (!res || !res.ok) {
        btnEspnPause.disabled = false;
        setFeedback((res && res.error) || "Could not pause ESPN+ video.");
        return;
      }
      setFeedback("ESPN+ paused for " + res.seconds + "s — will auto-resume.");
      window.setTimeout(function () {
        btnEspnPause.disabled = false;
      }, Math.round(res.seconds * 1000));
    });
  });

  refreshStatus();
})();
