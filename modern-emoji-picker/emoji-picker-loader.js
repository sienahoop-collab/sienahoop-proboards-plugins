(function () {
    "use strict";

    if (window.SienaHoopModernEmojiPickerLoader) return;
    window.SienaHoopModernEmojiPickerLoader = true;

    var base =
        "https://cdn.jsdelivr.net/gh/sienahoop-collab/sienahoop-proboards-plugins@modern-emoji-picker-test/modern-emoji-picker/";

    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = base + "emoji-picker.css?v=0.2.0";
    document.head.appendChild(css);

    var script = document.createElement("script");
    script.src = base + "emoji-picker.js?v=0.2.0";
    script.async = true;
    document.head.appendChild(script);
})();