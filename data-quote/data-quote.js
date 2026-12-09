
(function () {
    "use strict";

    if (window.SienaHoopDataQuote && window.SienaHoopDataQuote.version === "1.0.9") return;

    var API =
        "https://site.web.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?region=us&lang=en&contentorigin=espn&season=2027&group=13&type=0&level=1";

    var LIVE_MARKER = "[[SH_METRO_STANDINGS_LIVE]]";
    var SNAPSHOT_PREFIX = "[[SH_METRO_STANDINGS_SNAPSHOT:";
    var REFRESH_MS = 300000;

    var cachedData = null;
    var lastFetch = 0;
    var loading = null;

    window.SienaHoopDataQuote = {
        version: "1.0.9"
    };

    /* --------------------------------------------------
       STANDINGS DATA
    -------------------------------------------------- */

    function getStat(entry, type) {
        var stats = entry && entry.stats ? entry.stats : [];

        for (var i = 0; i < stats.length; i++) {
            if (stats[i].type === type) {
                var value = stats[i].value;

                if (
                    value !== undefined &&
                    value !== null &&
                    value !== "" &&
                    !isNaN(Number(value))
                ) {
                    return Number(value);
                }
            }
        }

        return null;
    }

    function sortStandings(entries) {
        return (entries || []).slice().sort(function (a, b) {
            var seedA = getStat(a, "playoffseed");
            var seedB = getStat(b, "playoffseed");

            if (
                seedA !== null &&
                seedB !== null &&
                seedA > 0 &&
                seedB > 0 &&
                seedA !== seedB
            ) {
                return seedA - seedB;
            }

            var pctA = getStat(a, "vsconf_winpercent");
            var pctB = getStat(b, "vsconf_winpercent");

            if (pctA === null) {
                pctA = getStat(a, "leaguewinpercent");
            }

            if (pctB === null) {
                pctB = getStat(b, "leaguewinpercent");
            }

            pctA = pctA === null ? 0 : pctA;
            pctB = pctB === null ? 0 : pctB;

            if (pctA !== pctB) {
                return pctB - pctA;
            }

            var gbA = getStat(a, "vsconf_gamesbehind");
            var gbB = getStat(b, "vsconf_gamesbehind");

            gbA = gbA === null ? 0 : gbA;
            gbB = gbB === null ? 0 : gbB;

            if (gbA !== gbB) {
                return gbA - gbB;
            }

            var winA = getStat(a, "winpercent");
            var winB = getStat(b, "winpercent");

            winA = winA === null ? 0 : winA;
            winB = winB === null ? 0 : winB;

            if (winA !== winB) {
                return winB - winA;
            }

            var nameA =
                (a.team &&
                    (a.team.location ||
                        a.team.displayName ||
                        a.team.name)) ||
                "";

            var nameB =
                (b.team &&
                    (b.team.location ||
                        b.team.displayName ||
                        b.team.name)) ||
                "";

            return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
        });
    }

    function buildRows(data) {
        var entries = sortStandings(
            data &&
            data.standings &&
            data.standings.entries
                ? data.standings.entries
                : []
        );

        return entries.map(function (entry, index) {
            var team = entry.team || {};

            var wins = getStat(entry, "vsconf_wins");
            var losses = getStat(entry, "vsconf_losses");
            var pct = getStat(entry, "vsconf_winpercent");
            var gb = getStat(entry, "vsconf_gamesbehind");

            if (wins === null) {
                wins = getStat(entry, "leaguewins");
            }

            if (losses === null) {
                losses = getStat(entry, "leaguelosses");
            }

            if (pct === null) {
                pct = getStat(entry, "leaguewinpercent");
            }

            return {
                rank: index + 1,
                team:
                    team.location ||
                    team.displayName ||
                    team.name ||
                    "Unknown",
                wins: wins,
                losses: losses,
                pct: pct,
                gb: gb
            };
        });
    }

    function fetchStandings(force) {
        if (
            !force &&
            cachedData &&
            Date.now() - lastFetch < REFRESH_MS
        ) {
            return Promise.resolve(cachedData);
        }

        if (loading) {
            return loading;
        }

        loading = fetch(API)
            .then(function (response) {
                if (!response.ok) {
                    throw new Error(
                        "ESPN returned HTTP " + response.status
                    );
                }

                return response.json();
            })
            .then(function (json) {
                var rows = buildRows(json);

                if (!rows.length) {
                    throw new Error(
                        "No conference standings were returned."
                    );
                }

                cachedData = {
                    rows: rows,
                    capturedAt: new Date().toISOString(),
                    season: "2026-27",
                    title: "Metro Center Conference Standings"
                };

                lastFetch = Date.now();
                loading = null;

                return cachedData;
            })
            .catch(function (error) {
                loading = null;
                throw error;
            });

        return loading;
    }

    /* --------------------------------------------------
       SNAPSHOT ENCODING
    -------------------------------------------------- */

    function encodeSnapshot(data) {
        return btoa(
            unescape(
                encodeURIComponent(JSON.stringify(data))
            )
        );
    }

    function decodeSnapshot(value) {
        return JSON.parse(
            decodeURIComponent(
                escape(atob(value))
            )
        );
    }

    /* --------------------------------------------------
       TABLE RENDERING
    -------------------------------------------------- */

    function addCell(row, value, heading) {
        var cell = document.createElement(
            heading ? "th" : "td"
        );

        cell.textContent =
            value === null ||
            value === undefined ||
            value === ""
                ? "—"
                : String(value);

        row.appendChild(cell);
    }

    function formatPct(value) {
        if (value === null || value === undefined) {
            return "—";
        }

        if (value >= 0 && value <= 1) {
            return value.toFixed(3).replace(/^0/, "");
        }

        return value.toFixed(1) + "%";
    }

    function renderTable(container, data, isLive) {
        container.innerHTML = "";

        var heading = document.createElement("div");
        heading.className = "shdq-heading";
        heading.textContent =
            data.title ||
            "Metro Center Conference Standings";

        container.appendChild(heading);

        var tableWrap = document.createElement("div");
        tableWrap.className = "shdq-table-wrap";

        var table = document.createElement("table");
        table.className = "shdq-table";

        var thead = document.createElement("thead");
        var headerRow = document.createElement("tr");

        ["#", "Team", "W", "L", "Pct", "GB"].forEach(
            function (label) {
                addCell(headerRow, label, true);
            }
        );

        thead.appendChild(headerRow);
        table.appendChild(thead);

        var tbody = document.createElement("tbody");

        (data.rows || []).forEach(function (item) {
            var row = document.createElement("tr");

            addCell(row, item.rank);
            addCell(row, item.team);
            addCell(row, item.wins);
            addCell(row, item.losses);
            addCell(row, formatPct(item.pct));
            addCell(row, item.gb);

            tbody.appendChild(row);
        });

        table.appendChild(tbody);
        tableWrap.appendChild(table);
        container.appendChild(tableWrap);

        var footer = document.createElement("div");
        footer.className = "shdq-footer";

        var date = data.capturedAt
            ? new Date(data.capturedAt).toLocaleString()
            : "";

        footer.textContent =
            (isLive ? "Live standings" : "Snapshot") +
            (date ? " • Data captured " + date : "");

        container.appendChild(footer);
    }

    function showError(container, error) {
        container.textContent =
            "Metro standings could not be loaded: " +
            error.message;

        container.classList.add("shdq-error");
    }

    function renderLive(container) {
        container.className =
            "shdq-container shdq-live";

        container.textContent =
            "Loading Metro Center standings…";

        fetchStandings(false)
            .then(function (data) {
                renderTable(container, data, true);
            })
            .catch(function (error) {
                showError(container, error);
            });
    }

    function renderSnapshot(container, data) {
        container.className =
            "shdq-container shdq-snapshot";

        renderTable(container, data, false);
    }

    function makeWidget(mode, snapshot) {
        var wrapper = document.createElement("div");
        wrapper.className = "shdq-container";

        if (mode === "live") {
            renderLive(wrapper);
        } else {
            renderSnapshot(wrapper, snapshot);
        }

        return wrapper;
    }

    /* --------------------------------------------------
       POST MARKER RENDERING
    -------------------------------------------------- */

    function processTextNode(node) {
        var text = node.nodeValue;

        var pattern =
            /\[\[SH_METRO_STANDINGS_LIVE\]\]|\[\[SH_METRO_STANDINGS_SNAPSHOT:([A-Za-z0-9+/=]+)\]\]/g;

        if (!pattern.test(text)) {
            return;
        }

        pattern.lastIndex = 0;

        var fragment =
            document.createDocumentFragment();

        var lastIndex = 0;
        var match;

        while (
            (match = pattern.exec(text)) !== null
        ) {
            if (match.index > lastIndex) {
                fragment.appendChild(
                    document.createTextNode(
                        text.slice(lastIndex, match.index)
                    )
                );
            }

            if (match[0] === LIVE_MARKER) {
                fragment.appendChild(
                    makeWidget("live")
                );
            } else {
                try {
                    fragment.appendChild(
                        makeWidget(
                            "snapshot",
                            decodeSnapshot(match[1])
                        )
                    );
                } catch (error) {
                    fragment.appendChild(
                        document.createTextNode(
                            "[Metro standings snapshot unavailable]"
                        )
                    );
                }
            }

            lastIndex = pattern.lastIndex;
        }

        if (lastIndex < text.length) {
            fragment.appendChild(
                document.createTextNode(
                    text.slice(lastIndex)
                )
            );
        }

        if (node.parentNode) {
            node.parentNode.replaceChild(
                fragment,
                node
            );
        }
    }

    function scanPosts() {
        if (!document.body) {
            return;
        }

        var walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT,
            {
                acceptNode: function (node) {
                    var parent = node.parentElement;

                    if (!parent) {
                        return NodeFilter.FILTER_REJECT;
                    }

                    if (
                        parent.closest(
                            "script,style,textarea,input,select,button,iframe,.shdq-container"
                        )
                    ) {
                        return NodeFilter.FILTER_REJECT;
                    }

                    if (
                        node.nodeValue.indexOf(
                            "[[SH_METRO_STANDINGS_"
                        ) === -1
                    ) {
                        return NodeFilter.FILTER_REJECT;
                    }

                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );

        var nodes = [];
        var node;

        while ((node = walker.nextNode())) {
            nodes.push(node);
        }

        nodes.forEach(processTextNode);
    }

    /* --------------------------------------------------
       PROBOARDS EDITOR INSERTION
    -------------------------------------------------- */

    /*
     * Use the same Range insertion that was verified directly
     * in the ProBoards iframe console. Do not use execCommand,
     * focus changes, confirmation dialogs, or textarea rewriting.
     */
    function insertIntoProBoardsEditor(iframe, value, savedRange) {
        if (!iframe) {
            return false;
        }

        try {
            var doc =
                iframe.contentDocument ||
                iframe.contentWindow.document;

            var body = doc && doc.body;

            if (!body || !body.isContentEditable) {
                return false;
            }

            var range = null;

            if (
                savedRange &&
                body.contains(savedRange.commonAncestorContainer)
            ) {
                range = savedRange.cloneRange();
            } else {
                var selection = doc.getSelection();

                if (
                    selection &&
                    selection.rangeCount &&
                    body.contains(selection.getRangeAt(0).commonAncestorContainer)
                ) {
                    range = selection.getRangeAt(0).cloneRange();
                }
            }

            /*
             * If the editor has no saved caret, insert at the end
             * of the editable message body as a safe fallback.
             */
            if (!range) {
                range = doc.createRange();
                range.selectNodeContents(body);
                range.collapse(false);
            }

            var markerNode = doc.createTextNode(value);
            range.deleteContents();
            range.insertNode(markerNode);

            /*
             * Keep the caret immediately after the inserted marker
             * so the next insertion does not jump behind the controls.
             */
            range.setStartAfter(markerNode);
            range.collapse(true);

            var updatedSelection = doc.getSelection();
            if (updatedSelection) {
                updatedSelection.removeAllRanges();
                updatedSelection.addRange(range);
            }

            return true;
        } catch (error) {
            return false;
        }
    }

    function addEditorButtons() {
        /*
         * Only target the new-post form.
         * Never target the shoutbox.
         */
        var forms = document.querySelectorAll(
            "form.form_post_new"
        );

        forms.forEach(function (form) {
            if (form.querySelector(".shdq-insert-button")) {
                return;
            }

            var textarea = form.querySelector(
                'textarea[name="message"]'
            );
            var iframe = form.querySelector("iframe");

            if (!textarea || !iframe) {
                return;
            }

            /*
             * Preserve the editor caret before the user clicks an
             * external insert button, because that click can move focus.
             */
            var savedEditorRange = null;

            function rememberEditorCaret() {
                try {
                    var editorDoc =
                        iframe.contentDocument ||
                        iframe.contentWindow.document;
                    var editorBody = editorDoc && editorDoc.body;
                    var editorSelection =
                        editorDoc && editorDoc.getSelection();

                    if (
                        editorBody &&
                        editorSelection &&
                        editorSelection.rangeCount
                    ) {
                        var currentRange =
                            editorSelection.getRangeAt(0);

                        if (
                            editorBody.contains(
                                currentRange.commonAncestorContainer
                            )
                        ) {
                            savedEditorRange =
                                currentRange.cloneRange();
                        }
                    }
                } catch (error) {
                    /* Ignore transient iframe selection errors. */
                }
            }

            try {
                var editorDoc =
                    iframe.contentDocument ||
                    iframe.contentWindow.document;

                ["selectionchange", "mouseup", "keyup"].forEach(
                    function (eventName) {
                        editorDoc.addEventListener(
                            eventName,
                            rememberEditorCaret
                        );
                    }
                );

                rememberEditorCaret();
            } catch (error) {
                /* The insertion handler will report editor availability. */
            }

            var controls = document.createElement("div");
            controls.className = "shdq-insert-controls";

            var liveButton = document.createElement("button");
            liveButton.type = "button";
            liveButton.className =
                "shdq-insert-button shdq-insert-live";
            liveButton.textContent = "Insert LIVE Standings";

            var snapshotButton = document.createElement("button");
            snapshotButton.type = "button";
            snapshotButton.className =
                "shdq-insert-button shdq-insert-snapshot";
            snapshotButton.textContent = "Insert Standings Snapshot";

            var status = document.createElement("span");
            status.className = "shdq-insert-status";
            status.setAttribute("aria-live", "polite");

            liveButton.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();

                var inserted = insertIntoProBoardsEditor(
                    iframe,
                    LIVE_MARKER,
                    savedEditorRange
                );

                status.textContent = inserted
                    ? "Live standings marker inserted."
                    : "Insertion failed: ProBoards editor was unavailable.";
            });

            snapshotButton.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();

                snapshotButton.disabled = true;
                status.textContent = "Loading standings snapshot…";

                fetchStandings(true)
                    .then(function (data) {
                        var marker =
                            SNAPSHOT_PREFIX +
                            encodeSnapshot(data) +
                            "]]";

                        var inserted = insertIntoProBoardsEditor(
                            iframe,
                            marker,
                            savedEditorRange
                        );

                        status.textContent = inserted
                            ? "Standings snapshot marker inserted."
                            : "Insertion failed: ProBoards editor was unavailable.";
                    })
                    .catch(function (error) {
                        status.textContent =
                            "Standings could not be loaded: " +
                            error.message;
                    })
                    .finally(function () {
                        snapshotButton.disabled = false;
                    });
            });

            controls.appendChild(liveButton);
            controls.appendChild(snapshotButton);
            controls.appendChild(status);

            textarea.parentNode.insertBefore(
                controls,
                textarea
            );
        });
    }

    /* --------------------------------------------------
       REFRESH LIVE STANDINGS
    -------------------------------------------------- */

    function refreshLiveWidgets() {
        var widgets = document.querySelectorAll(
            ".shdq-live"
        );

        if (!widgets.length) {
            return;
        }

        fetchStandings(true)
            .then(function (data) {
                widgets.forEach(function (widget) {
                    renderTable(widget, data, true);
                });
            })
            .catch(function () {
                /* Keep the last displayed standings. */
            });
    }

    /* --------------------------------------------------
       INITIALIZATION
    -------------------------------------------------- */

    function initialize() {
        scanPosts();
        addEditorButtons();

        var observer = new MutationObserver(
            function () {
                scanPosts();
                addEditorButtons();
            }
        );

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        window.setInterval(
            refreshLiveWidgets,
            REFRESH_MS
        );
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initialize
        );
    } else {
        initialize();
    }
})();
