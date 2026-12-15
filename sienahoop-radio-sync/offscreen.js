(function () {
  "use strict";

  var MAX_DELAY_SECONDS = 120;
  var audioCtx = null;
  var sourceNode = null;
  var delayNode = null;
  var activeStream = null;

  function cleanupAudio() {
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (e) {}
      sourceNode = null;
    }
    if (delayNode) {
      try { delayNode.disconnect(); } catch (e) {}
      delayNode = null;
    }
    if (activeStream) {
      try {
        activeStream.getTracks().forEach(function (t) { t.stop(); });
      } catch (e) {}
      activeStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch (e) {}
      audioCtx = null;
    }
  }

  function applyDelayValue(seconds) {
    if (!delayNode || !audioCtx) return;
    var clamped = Math.max(0, Math.min(MAX_DELAY_SECONDS, Number(seconds) || 0));
    delayNode.delayTime.setTargetAtTime(clamped, audioCtx.currentTime, 0.04);
  }

  async function startCapture(streamId, delaySeconds) {
    cleanupAudio();

    var stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: streamId
        }
      },
      video: false
    });

    activeStream = stream;
    audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    sourceNode = audioCtx.createMediaStreamSource(stream);
    delayNode = audioCtx.createDelay(MAX_DELAY_SECONDS);
    var clamped = Math.max(0, Math.min(MAX_DELAY_SECONDS, Number(delaySeconds) || 0));
    delayNode.delayTime.value = clamped;

    sourceNode.connect(delayNode);
    delayNode.connect(audioCtx.destination);

    var tracks = stream.getAudioTracks();
    if (tracks && tracks[0]) {
      tracks[0].addEventListener("ended", function () {
        cleanupAudio();
        chrome.runtime.sendMessage({ type: "CAPTURE_ENDED" }).catch(function () {});
      });
    }
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.target !== "offscreen") return false;

    if (msg.type === "OFFSCREEN_START") {
      startCapture(msg.streamId, msg.delaySeconds)
        .then(function () {
          sendResponse({ ok: true });
        })
        .catch(function (err) {
          cleanupAudio();
          sendResponse({ ok: false, error: (err && err.message) || String(err) });
        });
      return true;
    }

    if (msg.type === "OFFSCREEN_SET_DELAY") {
      applyDelayValue(msg.delaySeconds);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === "OFFSCREEN_STOP") {
      cleanupAudio();
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
