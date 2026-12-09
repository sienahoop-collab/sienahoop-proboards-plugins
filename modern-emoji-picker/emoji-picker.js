(function () {
    "use strict";

    if (window.SienaHoopModernEmojiPicker) return;

    var VERSION = "0.1.1";
    var EMOJIS = [
        "😀","😂","🤣","😊","😍","🥰","😎","🤔","🙄","😭",
        "👏","🙌","👍","👎","❤️","🔥","💯","🎉","🏀","🏆",
        "🥇","💚","💛","☘️","⚔️","📣","💪","😤","🤝","🙏"
    ];

    var state = { popup: null, button: null, form: null };

    function isDesktop() {
        return window.matchMedia &&
            window.matchMedia("(min-width: 768px) and (pointer: fine)").matches;
    }

    function getEditor(form) {
        var visible = form.querySelector(".bbcode-editor textarea") ||
            form.querySelector('textarea[name="message"]');
        var message = form.querySelector('textarea[name="message"]') || visible;
        return { visible: visible, message: message };
    }

    function insertEmoji(form, emoji) {
        var fields = getEditor(form);
        var editor = fields.visible;
        var message = fields.message;

        if (!editor) return;

        editor.focus();

        var start = typeof editor.selectionStart === "number" ?
            editor.selectionStart : editor.value.length;
        var end = typeof editor.selectionEnd === "number" ?
            editor.selectionEnd : start;

        editor.value = editor.value.slice(0, start) + emoji +
            editor.value.slice(end);

        var cursor = start + emoji.length;
        if (typeof editor.setSelectionRange === "function") {
            editor.setSelectionRange(cursor, cursor);
        }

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

    function openPopup(button, form) {
        closePopup();

        var popup = document.createElement("div");
        popup.className = "sh-emoji-popup";
        popup.setAttribute("role", "dialog");
        popup.setAttribute("aria-label", "Choose an emoji");

        var heading = document.createElement("div");
        heading.className = "sh-emoji-heading";
        heading.textContent = "Choose an emoji";
        popup.appendChild(heading);

        var grid = document.createElement("div");
        grid.className = "sh-emoji-grid";

        EMOJIS.forEach(function (emoji) {
            var choice = document.createElement("button");
            choice.type = "button";
            choice.className = "sh-emoji-choice";
            choice.textContent = emoji;
            choice.setAttribute("aria-label", emoji);
            choice.addEventListener("click", function () {
                insertEmoji(form, emoji);
                closePopup();
            });
            grid.appendChild(choice);
        });

        popup.appendChild(grid);
        document.body.appendChild(popup);

        var rect = button.getBoundingClientRect();
        popup.style.position = "absolute";
        popup.style.top = (window.scrollY + rect.bottom + 6) + "px";
        popup.style.left = Math.max(8, Math.min(
            window.scrollX + rect.left,
            window.scrollX + window.innerWidth - 250
        )) + "px";

        state.popup = popup;
        state.form = form;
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
            if (state.popup) {
                closePopup();
            } else {
                openPopup(button, form);
            }
        });

        attachment.parentNode.insertBefore(button, attachment.nextSibling);
        state.button = button;
    }

    function initialize() {
        if (!isDesktop()) return;
        document.querySelectorAll("form.form_post_new").forEach(addButton);
    }

    document.addEventListener("click", function (event) {
        if (state.popup &&
            !state.popup.contains(event.target) &&
            event.target !== state.button) {
            closePopup();
        }
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") closePopup();
    });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }

    var observer = new MutationObserver(initialize);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    window.SienaHoopModernEmojiPicker = {
        version: VERSION,
        initialize: initialize,
        close: closePopup
    };
})();