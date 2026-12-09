
(function () {
    "use strict";

    if (window.SienaHoopDataQuote && window.SienaHoopDataQuote.version === "1.1.8") return;

    var API =
        "https://site.web.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?region=us&lang=en&contentorigin=espn&season=2027&group=13&type=0&level=1";

    var LIVE_MARKER = "[[SH_METRO_STANDINGS_LIVE]]";
    var SNAPSHOT_PREFIX = "[[SH_METRO_STANDINGS_SNAPSHOT:";
    var REFRESH_MS = 300000;

    var cachedData = null;
    var lastFetch = 0;
    var loading = null;

    window.SienaHoopDataQuote = {
        version: "1.1.8"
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
        var compact = {
            v: 2,
            c: data.capturedAt,
            s: data.season,
            t: data.title,
            r: (data.rows || []).map(function (item) {
                return [
                    item.rank,
                    item.team,
                    item.wins,
                    item.losses,
                    item.pct,
                    item.gb
                ];
            })
        };

        var json = JSON.stringify(compact);

        // Fall back to the compact uncompressed format in older browsers.
        if (typeof CompressionStream === "undefined") {
            return Promise.resolve(
                btoa(unescape(encodeURIComponent(json)))
            );
        }

        var input = new TextEncoder().encode(json);
        var stream = new Blob([input])
            .stream()
            .pipeThrough(new CompressionStream("gzip"));

        return new Response(stream).arrayBuffer().then(function (buffer) {
            var bytes = new Uint8Array(buffer);
            var binary = "";
            var chunkSize = 0x8000;

            for (var i = 0; i < bytes.length; i += chunkSize) {
                binary += String.fromCharCode.apply(
                    null,
                    bytes.subarray(i, i + chunkSize)
                );
            }

            return btoa(binary);
        });
    }

    function decodeSnapshot(value) {
        var binary = atob(value);
        var bytes = new Uint8Array(binary.length);

        for (var i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }

        // Gzip starts with the fixed bytes 1F 8B. Older snapshots are
        // plain Base64-encoded UTF-8 JSON and remain supported.
        if (bytes.length > 2 && bytes[0] === 31 && bytes[1] === 139) {
            if (typeof DecompressionStream === "undefined") {
                return Promise.reject(
                    new Error("This browser cannot decompress this snapshot.")
                );
            }

            var stream = new Blob([bytes])
                .stream()
                .pipeThrough(new DecompressionStream("gzip"));

            return new Response(stream).text().then(function (json) {
                return restoreSnapshot(JSON.parse(json));
            });
        }

        return Promise.resolve(
            restoreSnapshot(
                JSON.parse(decodeURIComponent(escape(binary)))
            )
        );
    }

    function restoreSnapshot(data) {
        if (data && data.v === 2) {
            return {
                capturedAt: data.c,
                season: data.s,
                title: data.t,
                rows: (data.r || []).map(function (item) {
                    return {
                        rank: item[0],
                        team: item[1],
                        wins: item[2],
                        losses: item[3],
                        pct: item[4],
                        gb: item[5]
                    };
                })
            };
        }

        // Keep previously published full-format snapshots compatible.
        return data;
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

    function renderSnapshot(container, encoded) {
        container.className =
            "shdq-container shdq-snapshot";

        container.textContent = "Loading standings snapshot…";

        decodeSnapshot(encoded)
            .then(function (data) {
                renderTable(container, data, false);
            })
            .catch(function (error) {
                showError(container, error);
            });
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
                fragment.appendChild(
                    makeWidget(
                        "snapshot",
                        match[1]
                    )
                );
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
    function insertIntoProBoardsEditor(form, visibleEditor, messageField, value) {
        if (!form || !visibleEditor || !messageField) {
            return false;
        }

        try {
            var start = typeof visibleEditor.selectionStart === "number"
                ? visibleEditor.selectionStart
                : visibleEditor.value.length;
            var end = typeof visibleEditor.selectionEnd === "number"
                ? visibleEditor.selectionEnd
                : start;

            var current = visibleEditor.value || "";
            var updated =
                current.slice(0, start) +
                value +
                current.slice(end);

            visibleEditor.value = updated;
            messageField.value = updated;

            var caret = start + value.length;

            if (typeof visibleEditor.setSelectionRange === "function") {
                visibleEditor.setSelectionRange(caret, caret);
            }

            [visibleEditor, messageField].forEach(function (field) {
                field.dispatchEvent(new Event("input", { bubbles: true }));
                field.dispatchEvent(new Event("change", { bubbles: true }));
            });

            return true;
        } catch (error) {
            return false;
        }
    }

    function addEditorButtons() {
        var forms = document.querySelectorAll("form.form_post_new");

        forms.forEach(function (form) {
            if (form.querySelector(".shdq-insert-panels")) {
                return;
            }

            var attachmentButton = form.querySelector("#attachment-button");
            var controls = attachmentButton && attachmentButton.closest(".controls");

            if (!attachmentButton || !controls) {
                return;
            }

            var panelButton = attachmentButton.cloneNode(true);
            panelButton.removeAttribute("id");
            panelButton.removeAttribute("name");
            panelButton.setAttribute("href", "#");
            panelButton.setAttribute("title", "SienaHoop Panels");
            panelButton.setAttribute("aria-label", "SienaHoop Panels");
            panelButton.className = "button shdq-insert-button shdq-insert-panels";
            panelButton.textContent = "SienaHoop Panels";

            panelButton.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();

                var messageField = form.querySelector('textarea[name="message"]');
                var visibleEditor = form.querySelector(".bbcode-editor textarea");

                if (panelButton.disabled) {
                    return;
                }

                panelButton.disabled = true;

                fetchStandings(true)
                    .then(function (data) {
                        return encodeSnapshot(data).then(function (encoded) {
                            var marker =
                                SNAPSHOT_PREFIX +
                                encoded +
                                "]]";

                            var inserted = insertIntoProBoardsEditor(
                                form,
                                visibleEditor,
                                messageField,
                                marker
                            );

                            if (!inserted) {
                                window.alert("Snapshot insertion failed: ProBoards editor was unavailable.");
                            }
                        });
                    })
                    .catch(function (error) {
                        window.alert("Metro standings snapshot could not be created: " + error.message);
                    })
                    .finally(function () {
                        panelButton.disabled = false;
                    });
            });

            panelButton.addEventListener("mousedown", function (event) {
                event.preventDefault();
            });

            attachmentButton.insertAdjacentElement("afterend", panelButton);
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
