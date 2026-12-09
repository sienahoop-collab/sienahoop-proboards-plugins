(function () {
    "use strict";
    if (window.SienaHoopModernEmojiPicker) return;

    var VERSION = "0.3.0";
    var GROUPS = [
        { id: "siena", label: "SienaHoop", items: [
            ["🏀","basketball"],["🏆","championship trophy"],["🥇","gold medal"],["🥈","silver medal"],["🥉","bronze medal"],
            ["💚","green"],["💛","gold yellow"],["☘️","clover"],["⚔️","saints"],["📣","cheer"],["💪","strong"],
            ["🔥","hot"],["💯","perfect"],["👏","applause"],["🙌","celebrate"],["😤","intense"],["🤝","handshake"],
            ["🏟️","arena stadium"],["🎟️","ticket"],["🏅","medal"],["⛹️","basketball player"],["🏀","hoops"],
            ["🐶","Saint Bernard dog mascot puppy"],["🐕","Saint Bernard dog"],["🐾","paw prints paws"],["🦴","dog bone"]
        ]},
        { id: "dogs", label: "Dogs", items: [
            ["🐶","dog face puppy Saint Bernard"],["🐕","dog Saint Bernard"],["🐕‍🦺","service dog"],["🦮","guide dog"],
            ["🐩","poodle"],["🐾","paw prints paws"],["🦴","dog bone"],["🦴","bone"],["❤️","love dogs"],
            ["🥰","adorable cute"],["😍","love"],["👏","good dog applause"]
        ]},
        { id: "faces", label: "Faces", items: [
            ["😀","grin happy"],["😃","smile"],["😄","laugh smile"],["😁","grin"],["😆","laugh"],["😅","sweat laugh"],
            ["😂","tears joy funny"],["🤣","rolling laugh"],["😊","blush happy"],["😇","angel"],["🙂","slight smile"],
            ["🙃","upside down"],["😉","wink"],["😍","love heart eyes"],["🥰","love hearts"],["😘","kiss"],
            ["😎","cool sunglasses"],["🤔","think thinking"],["🤨","skeptical"],["🙄","eye roll"],["😴","sleep"],
            ["😭","cry sad"],["😢","tear"],["😡","angry mad"],["🤯","mind blown"],["🥳","party"]
        ]},
        { id: "reactions", label: "Reactions", items: [
            ["👍","thumbs up like"],["👎","thumbs down dislike"],["👏","clap applause"],["🙌","raise hands"],["🙏","please thanks"],
            ["🤝","deal handshake"],["💪","muscle strong"],["✌️","peace"],["🤞","fingers crossed"],["👀","eyes watching"],
            ["💀","dead laughing"],["🤦","facepalm"],["🤷","shrug"],["💬","comment"],["❤️","heart"]
        ]},
        { id: "sports", label: "Sports", items: [
            ["🏀","basketball hoops"],["🏈","football"],["⚾","baseball"],["⚽","soccer"],["🏐","volleyball"],["🎾","tennis"],
            ["🏉","rugby"],["🏒","ice hockey"],["🥅","goal net"],["🏓","table tennis ping pong"],["🏸","badminton"],
            ["🥊","boxing"],["🥋","martial arts"],["⛳","golf"],["🎳","bowling"],["🏹","archery"],
            ["🏆","trophy championship"],["🥇","gold medal"],["🥈","silver medal"],["🥉","bronze medal"],["🏅","medal"],
            ["⛹️","basketball player"],["🏟️","stadium arena"],["🎽","jersey"],["📣","megaphone cheer"],["🎯","target"],
            ["🏀","basketball ball"],["🧢","cap"],["👟","sneaker shoe"],["📋","clipboard"],["⏱️","stopwatch timer"],
            ["📊","stats chart"],["📈","winning streak chart"],["🔔","buzzer bell"],["🎟️","game ticket"]
        ]},
        { id: "celebrations", label: "Party", items: [
            ["🎉","party celebration"],["🎊","confetti"],["🥳","party face"],["🎈","balloon"],["🎆","fireworks"],
            ["🎇","sparkler"],["🍾","celebrate"],["👏","clap"],["🙌","hooray"],["🥂","cheers"]
        ]},
        { id: "hearts", label: "Hearts", items: [
            ["❤️","red heart love"],["🧡","orange heart"],["💛","yellow gold heart"],["💚","green heart"],["💙","blue heart"],
            ["💜","purple heart"],["🖤","black heart"],["🤍","white heart"],["💔","broken heart"],["💕","two hearts"],
            ["💞","revolving hearts"],["💖","sparkling heart"],["💗","growing heart"],["💓","beating heart"],["♥️","heart suit"]
        ]},
        { id: "objects", label: "More", items: [
            ["🔥","fire hot"],["💯","hundred perfect"],["⭐","star"],["🌟","glowing star"],["☘️","clover luck"],
            ["⚡","lightning"],["📣","megaphone"],["📢","announcement"],["🎤","microphone"],["📸","camera"],
            ["💡","idea"],["📈","chart up"],["📰","news"],["🎟️","ticket"],["🚀","rocket"]
        ]}
    ];

    var state = { popup: null, button: null, activeGroup: "siena" };

    function isDesktop() {
        return window.matchMedia && window.matchMedia("(min-width: 768px) and (pointer: fine)").matches;
    }

    function getEditor(form) {
        var visible = form.querySelector(".bbcode-editor textarea") || form.querySelector('textarea[name="message"]');
        var message = form.querySelector('textarea[name="message"]') || visible;
        return { visible: visible, message: message };
    }

    function insertEmoji(form, emoji) {
        var fields = getEditor(form), editor = fields.visible, message = fields.message;
        if (!editor) return;
        editor.focus();
        var start = typeof editor.selectionStart === "number" ? editor.selectionStart : editor.value.length;
        var end = typeof editor.selectionEnd === "number" ? editor.selectionEnd : start;
        editor.value = editor.value.slice(0, start) + emoji + editor.value.slice(end);
        var cursor = start + emoji.length;
        if (typeof editor.setSelectionRange === "function") editor.setSelectionRange(cursor, cursor);
        if (message && message !== editor) {
            message.value = editor.value;
            message.dispatchEvent(new Event("input", { bubbles: true }));
            message.dispatchEvent(new Event("change", { bubbles: true }));
        }
        editor.dispatchEvent(new Event("input", { bubbles: true }));
        editor.dispatchEvent(new Event("change", { bubbles: true }));
        editor.focus();
    }

    function closePopup() {
        if (state.popup) {
            state.popup.remove();
            state.popup = null;
        }
    }

    function renderChoices(popup, form, groupId, query) {
        var grid = popup.querySelector(".sh-emoji-grid");
        var empty = popup.querySelector(".sh-emoji-empty");
        var tabs = popup.querySelectorAll(".sh-emoji-tab");
        var normalized = (query || "").trim().toLowerCase();
        var selected = GROUPS.filter(function (g) { return g.id === groupId; })[0] || GROUPS[0];
        var entries = normalized ? GROUPS.reduce(function (all, group) { return all.concat(group.items); }, []) : selected.items;
        grid.textContent = "";
        var seen = {};
        var count = 0;
        entries.forEach(function (item) {
            if (seen[item[0]]) return;
            seen[item[0]] = true;
            if (normalized && (item[0] + " " + item[1]).toLowerCase().indexOf(normalized) === -1) return;
            var choice = document.createElement("button");
            choice.type = "button";
            choice.className = "sh-emoji-choice";
            choice.textContent = item[0];
            choice.title = item[1];
            choice.setAttribute("aria-label", item[1]);
            choice.addEventListener("click", function () {
                insertEmoji(form, item[0]);
            });
            grid.appendChild(choice);
            count++;
        });
        empty.hidden = count !== 0;
        tabs.forEach(function (tab) {
            var active = !normalized && tab.getAttribute("data-group") === selected.id;
            tab.classList.toggle("is-active", active);
            tab.setAttribute("aria-pressed", active ? "true" : "false");
        });
    }

    function openPopup(button, form) {
        closePopup();
        var popup = document.createElement("div");
        popup.className = "sh-emoji-popup";
        popup.setAttribute("role", "dialog");
        popup.setAttribute("aria-label", "Choose an emoji");

        var top = document.createElement("div");
        top.className = "sh-emoji-top";
        var heading = document.createElement("div");
        heading.className = "sh-emoji-heading";
        heading.textContent = "Choose an emoji";
        var close = document.createElement("button");
        close.type = "button";
        close.className = "sh-emoji-close";
        close.textContent = "×";
        close.setAttribute("aria-label", "Close emoji picker");
        close.addEventListener("click", closePopup);
        top.appendChild(heading);
        top.appendChild(close);
        popup.appendChild(top);

        var search = document.createElement("input");
        search.type = "search";
        search.className = "sh-emoji-search";
        search.placeholder = "Search emojis (e.g. laugh, heart, basketball)";
        search.setAttribute("aria-label", "Search emojis");
        popup.appendChild(search);

        var tabs = document.createElement("div");
        tabs.className = "sh-emoji-tabs";
        GROUPS.forEach(function (group) {
            var tab = document.createElement("button");
            tab.type = "button";
            tab.className = "sh-emoji-tab";
            tab.textContent = group.label;
            tab.setAttribute("data-group", group.id);
            tab.addEventListener("click", function () {
                state.activeGroup = group.id;
                search.value = "";
                renderChoices(popup, form, group.id, "");
            });
            tabs.appendChild(tab);
        });
        popup.appendChild(tabs);

        var grid = document.createElement("div");
        grid.className = "sh-emoji-grid";
        popup.appendChild(grid);
        var empty = document.createElement("div");
        empty.className = "sh-emoji-empty";
        empty.textContent = "No matching emojis found.";
        empty.hidden = true;
        popup.appendChild(empty);

        search.addEventListener("input", function () {
            renderChoices(popup, form, state.activeGroup, search.value);
        });
        document.body.appendChild(popup);

        var rect = button.getBoundingClientRect();
        popup.style.position = "absolute";
        popup.style.top = (window.scrollY + rect.bottom + 6) + "px";
        popup.style.left = Math.max(8, Math.min(window.scrollX + rect.left, window.scrollX + window.innerWidth - 330)) + "px";
        state.popup = popup;
        renderChoices(popup, form, state.activeGroup, "");
        search.focus();
    }

    function addButton(form) {
        if (!isDesktop() || form.querySelector("#sh-modern-emoji-button")) return;
        var attachment = form.querySelector("#attachment-button");
        if (!attachment || !attachment.parentNode) return;
        var button = attachment.cloneNode(true);
        button.id = "sh-modern-emoji-button";
        button.removeAttribute("href");
        button.removeAttribute("onclick");
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "Open emoji picker");
        button.setAttribute("title", "Insert an emoji");
        button.textContent = "☺ Emoji";
        button.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            if (state.popup) closePopup();
            else openPopup(button, form);
        });
        attachment.parentNode.insertBefore(button, attachment.nextSibling);
        state.button = button;
    }

    function initialize() {
        if (!isDesktop()) return;
        document.querySelectorAll("form.form_post_new").forEach(addButton);
    }

    document.addEventListener("click", function (event) {
        if (state.popup && !state.popup.contains(event.target) && event.target !== state.button) closePopup();
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") closePopup();
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
    else initialize();

    var observer = new MutationObserver(initialize);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    window.SienaHoopModernEmojiPicker = {
        version: VERSION,
        initialize: initialize,
        close: closePopup
    };
})();