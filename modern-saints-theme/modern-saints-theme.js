(function () {
  "use strict";

  function initSienaHoopTheme() {
    if (!document.body) return;

    document.body.classList.add("siena-modern");

    var banners = document.querySelectorAll(
      "#sh-modern-theme"
    );

    /* Avoid duplicate IDs if a template is reused. */
    for (var i = 0; i < banners.length; i++) {
      banners[i].setAttribute("role", "region");
      banners[i].setAttribute(
        "aria-label",
        "Siena Saints basketball banner"
      );
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initSienaHoopTheme
    );
  } else {
    initSienaHoopTheme();
  }
})();


/* =========================================================
   SIENAHOOP SAINTS FAN ZONE - CAROUSEL CONTROLS
   ========================================================= */

(function () {
  "use strict";

  function initSaintsFanZoneCarousel() {
    var carousels = document.querySelectorAll("[data-sh-carousel]");

    carousels.forEach(function (carousel) {
      if (carousel.dataset.shCarouselReady === "true") return;

      var track = carousel.querySelector("[data-sh-track]");
      var previous = carousel.querySelector("[data-sh-prev]");
      var next = carousel.querySelector("[data-sh-next]");

      if (!track || !previous || !next) return;

      carousel.dataset.shCarouselReady = "true";

      function getScrollAmount() {
        var card = track.querySelector(".sh-home-card");
        if (!card) return track.clientWidth;

        var styles = window.getComputedStyle(track);
        var gap = parseFloat(styles.columnGap) || 0;

        return card.getBoundingClientRect().width + gap;
      }

      function updateButtons() {
        var maxScroll = track.scrollWidth - track.clientWidth;

        previous.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= maxScroll - 2;
      }

      previous.addEventListener("click", function () {
        track.scrollBy({
          left: -getScrollAmount(),
          behavior: "smooth"
        });
      });

      next.addEventListener("click", function () {
        track.scrollBy({
          left: getScrollAmount(),
          behavior: "smooth"
        });
      });

      track.addEventListener("scroll", updateButtons, { passive: true });
      window.addEventListener("resize", updateButtons);

      updateButtons();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSaintsFanZoneCarousel);
  } else {
    initSaintsFanZoneCarousel();
  }
})();
