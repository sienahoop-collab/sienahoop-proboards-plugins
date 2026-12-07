/*
(function () {
  "use strict";

  function initSienaHoopTheme() {
    if (!document.body) return;
*/
    /* Preserve the existing SienaHoop theme behavior */
/*    document.body.classList.add("siena-modern");

    var banners = document.querySelectorAll("#sh-modern-theme");

    for (var i = 0; i < banners.length; i++) {
      banners[i].setAttribute("role", "region");
      banners[i].setAttribute(
        "aria-label",
        "Siena Saints basketball banner"
      );
    }
*/
    /* SienaHoop custom navigation links */
/*   var customLinks = [
      {
        name: "Resources",
        href: "/page/resources",
        label: "SienaHoop Resources"
      },
      {
        name: "About",
        href: "/page/about",
        label: "About SienaHoop"
      }
    ];

    var navigation = document.querySelector(
      "#navigation-menu ul[role='navigation']"
    );

    if (!navigation) return;

    customLinks.forEach(function (item) {
 */   
      /* Prevent duplicate links */
 /*     if (
        navigation.querySelector(
          '[data-sh-custom-nav="' + item.name + '"]'
        )
      ) {
        return;
      }

      var listItem = document.createElement("li");
      listItem.setAttribute("data-sh-custom-nav", item.name);

      var link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.name;
      link.setAttribute("aria-label", item.label);
*/      

      /* Highlight the link when its page is open */
/*      var currentPath = window.location.pathname.replace(/\/$/, "");
      var linkPath = item.href.replace(/\/$/, "");

      if (currentPath === linkPath) {
        link.classList.add("state-active");
      }

      listItem.appendChild(link);
      navigation.appendChild(listItem);
    });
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
*/



/*####################################################################*/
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

