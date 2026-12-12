(function () {
    "use strict";

    if (window.SienaHoopDataQuote && window.SienaHoopDataQuote.version === "2.4.0") {
        return;
    }

    var VERSION = "2.4.0";
    var BUTTON_CLASS = "shdq-copy-btn";
    var SUB_BUTTON_CLASS = "shdq-sub-btn";
    var MODAL_ID = "shdq-fallback-modal";
    var refreshTimer = null;
    var activeObserver = null;
    var hashScrollDone = false;
    var hashScrollStartedAt = 0;

    var METRO_SECTION_KEYS = {
        "metro-section-1": "standings",
        "metro-section-2": "leaders",
        "metro-section-3": "siena-stats",
        "metro-section-4": "comparison",
        "metro-section-5": "team-rankings",
        "metro-section-6": "ranking-tracker",
        "metro-section-7": "games",
        "metro-section-8": "advanced-stats",
        "metro-section-9": "prediction-accuracy"
    };

    // Metro sections that ONLY use sub-section buttons (no top-level button) or are excluded completely
    var METRO_NO_MAIN_BUTTON = {
        "metro-section-2": true,
        "metro-section-3": true,
        "metro-section-5": true,
        "metro-section-7": true,
        "metro-section-10": true
    };

    /* --------------------------------------------------
       TEXT & BBCODE UTILITIES
    -------------------------------------------------- */

    function cleanText(value) {
        return String(value || "")
            .replace(/\u00a0/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function escapeBB(value) {
        return cleanText(value)
            .replace(/\[/g, "&#91;")
            .replace(/\]/g, "&#93;");
    }

    function cloneClean(element) {
        var clone = element.cloneNode(true);
        var remove = clone.querySelectorAll(
            "button, svg, .shdq-copy-btn, .shdq-sub-btn, .metro-section-toggle, .metro-standalone-link, " +
            ".metro-sort-indicator, .metro-advanced-tooltip, .metro-tooltip, " +
            ".metro-siena-history-controls"
        );
        for (var i = 0; i < remove.length; i++) {
            if (remove[i].parentNode) {
                remove[i].parentNode.removeChild(remove[i]);
            }
        }
        return clone;
    }

    function nodeText(element) {
        if (!element) return "";
        return cleanText(cloneClean(element).textContent);
    }

    function formatTimestamp() {
        try {
            return new Date().toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit"
            });
        } catch (e) {
            return new Date().toLocaleString();
        }
    }

    function getThemePalette(compact) {
        var padHead = compact ? "4px 5px" : "4px 7px";
        var padCell = compact ? "3px 5px" : "4px 7px";
        var fontSize = compact ? "11px" : "12px";
        return {
            thStyle: "background-color:#003A70;color:#ffffff;padding:" + padHead + ";border:1px solid #cfd8d3;text-align:left;font-weight:bold;font-size:" + fontSize + ";",
            tdStyle: "background-color:#ffffff;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
            tdAltStyle: "background-color:#f4f7f5;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
            tdHighlightStyle: "background-color:#e9f4ee;color:#062F22;padding:" + padCell + ";border:1px solid #b9d5c6;font-weight:bold;font-size:" + fontSize + ";"
        };
    }

    function buildBBTable(headers, rows, highlightRowCheck, compactMode) {
        if ((!headers || !headers.length) && (!rows || !rows.length)) {
            return "";
        }
        var colCount = headers && headers.length ? headers.length : (rows[0] && (Array.isArray(rows[0]) ? rows[0].length : rows[0].cells.length)) || 0;
        var isCompact = compactMode === true || colCount >= 7;
        var pal = getThemePalette(isCompact);
        var lines = [];
        lines.push('[table style="border-collapse:collapse;width:100%;max-width:100%;font-size:' + (isCompact ? "11px" : "12px") + ';line-height:1.35;margin:6px 0;"][tbody]');

        if (headers && headers.length) {
            lines.push("[tr]" + headers.map(function (h) {
                return '[th style="' + pal.thStyle + '"]' + escapeBB(h || "") + "[/th]";
            }).join("") + "[/tr]");
        }

        for (var r = 0; r < rows.length; r++) {
            var rowObj = rows[r];
            var cells = Array.isArray(rowObj) ? rowObj : rowObj.cells;
            var isHighlight = (!Array.isArray(rowObj) && rowObj.highlight) ||
                (typeof highlightRowCheck === "function" && highlightRowCheck(cells, r));
            var cellStyle = isHighlight ? pal.tdHighlightStyle : (r % 2 === 1 ? pal.tdAltStyle : pal.tdStyle);
            lines.push("[tr]" + cells.map(function (c) {
                var text = (c === "" || c === null || c === undefined) ? "—" : c;
                return '[td style="' + cellStyle + '"]' + escapeBB(text) + "[/td]";
            }).join("") + "[/tr]");
        }

        lines.push("[/tbody][/table]");
        return lines.join("\n");
    }

    function extractRawTableData(tableEl) {
        var clean = cloneClean(tableEl);
        var headers = [];
        var theadRows = clean.querySelectorAll("thead tr");
        if (theadRows.length) {
            var ths = theadRows[theadRows.length - 1].querySelectorAll("th, td");
            for (var h = 0; h < ths.length; h++) {
                headers.push(cleanText(ths[h].textContent));
            }
        }

        var rows = [];
        var bodyRows = clean.querySelectorAll("tbody tr");
        if (!bodyRows.length) {
            bodyRows = clean.querySelectorAll("tr");
        }
        for (var i = 0; i < bodyRows.length; i++) {
            var tr = bodyRows[i];
            if (tr.closest && tr.closest("thead")) continue;
            var cells = tr.querySelectorAll("th, td");
            if (!cells.length) continue;

            if (!headers.length && i === 0 && tr.querySelectorAll("th").length === cells.length) {
                for (var j = 0; j < cells.length; j++) {
                    headers.push(cleanText(cells[j].textContent));
                }
                continue;
            }

            var rowCells = [];
            for (var k = 0; k < cells.length; k++) {
                rowCells.push(cleanText(cells[k].textContent));
            }
            var isSienaRow = (tr.classList && (
                tr.classList.contains("metro-team-rank-siena") ||
                tr.classList.contains("metro-advanced-siena") ||
                tr.classList.contains("is-siena")
            )) || /\bsiena\b/i.test((rowCells[0] || "") + " " + (rowCells[1] || ""));
            rows.push({
                cells: rowCells,
                highlight: isSienaRow
            });
        }
        return { headers: headers, rows: rows };
    }

    function tableElementToBB(tableEl, headerMap) {
        var raw = extractRawTableData(tableEl);
        var headers = raw.headers;
        if (headerMap && headers.length) {
            headers = headers.map(function (h) {
                var key = cleanText(h).toUpperCase();
                return headerMap[key] || h;
            });
        }
        return buildBBTable(headers, raw.rows);
    }

    function getPanelUrl(sectionId) {
        var key = METRO_SECTION_KEYS[sectionId];
        if (key) {
            return window.location.origin + "/page/metro-center?section=" + encodeURIComponent(key);
        }
        try {
            var url = new URL(window.location.href);
            var hash = sectionId ? "#" + encodeURIComponent(sectionId) : "";
            return url.origin + url.pathname + url.search + hash;
        } catch (e) {
            return window.location.href + (sectionId ? "#" + encodeURIComponent(sectionId) : "");
        }
    }

    function wrapBBPost(title, subtitle, bodyBB, sectionId) {
        var header = "[b]SIENAHOOP • " + escapeBB(title) + "[/b]";
        var linkUrl = getPanelUrl(sectionId);
        var meta = "[i]" + (subtitle ? escapeBB(subtitle) + " • " : "") +
            "Snapshot: " + escapeBB(formatTimestamp()) +
            " • [url=" + linkUrl + "]View Live Panel[/url][/i]";

        return [header, meta, "", cleanText(bodyBB) ? bodyBB.trim() : ""].join("\n").trim();
    }

    /* --------------------------------------------------
       METRO CENTER EXTRACTORS (SECTIONS & SUB-SETS)
    -------------------------------------------------- */

    function extractMetroLeaderCardBB(card, includeHeading) {
        var catTitle = nodeText(card.querySelector("h3"));
        var rows = [];
        var items = card.querySelectorAll(".metro-leader-row");
        for (var r = 0; r < items.length; r++) {
            var row = items[r];
            var nameEl = row.querySelector(".metro-player-info strong");
            var teamEl = row.querySelector(".metro-player-info span");
            var pName = nodeText(nameEl);
            var pTeam = nodeText(teamEl);
            var playerCell = pName ? (pName + (pTeam ? " / " + pTeam : "")) : nodeText(row.querySelector(".metro-player-info")) || nodeText(row);

            var statStrong = row.querySelector(".metro-player-stat strong");
            var stat = statStrong ? nodeText(statStrong) : nodeText(row.querySelector(".metro-player-stat")).replace(/\bRank\s*\d+\b/gi, "").trim();

            rows.push({
                cells: [String(r + 1), playerCell || "—", stat || "—"],
                highlight: (row.classList && row.classList.contains("metro-team-rank-siena")) || /\bsiena\b/i.test(playerCell)
            });
        }
        var tbl = buildBBTable(["#", "Player / Team", "Stat"], rows);
        if (!tbl) return "";
        return (includeHeading && catTitle ? "[b]" + escapeBB(catTitle) + "[/b]\n" : "") + tbl;
    }

    function extractMetroSienaCardBB(card) {
        var rows = [];
        var statRows = card.querySelectorAll(".metro-siena-stat-row");
        for (var r = 0; r < statRows.length; r++) {
            rows.push({
                cells: [
                    nodeText(statRows[r].querySelector(".metro-siena-stat-name")),
                    nodeText(statRows[r].querySelector(".metro-siena-stat-value")),
                    nodeText(statRows[r].querySelector(".metro-siena-stat-rank")) || "—"
                ]
            });
        }
        if (!rows.length) {
            var name = nodeText(card.querySelector(".metro-siena-stat-name"));
            var val = nodeText(card.querySelector(".metro-siena-stat-value"));
            var rank = nodeText(card.querySelector(".metro-siena-stat-rank")) || "—";
            if (name || val) rows.push({ cells: [name || "Stat", val || "—", rank] });
        }
        return rows.length ? buildBBTable(["Statistic", "Siena", "Nat. Rank"], rows) : "";
    }

    function extractMetroTeamRankCardBB(rc, includeHeading) {
        var rTitle = nodeText(rc.querySelector("h3"));
        var rRows = [];
        var rankRows = rc.querySelectorAll(".metro-team-rank-row");
        for (var rr = 0; rr < rankRows.length; rr++) {
            var rankRow = rankRows[rr];
            rRows.push({
                cells: [
                    nodeText(rankRow.querySelector(".metro-team-rank-number")) || String(rr + 1),
                    nodeText(rankRow.querySelector(".metro-team-rank-name")),
                    nodeText(rankRow.querySelector(".metro-team-rank-value"))
                ],
                highlight: (rankRow.classList && rankRow.classList.contains("metro-team-rank-siena")) || /\bsiena\b/i.test(nodeText(rankRow))
            });
        }
        var tbl = buildBBTable(["#", "Team", "Value"], rRows);
        if (!tbl) return "";
        return (includeHeading && rTitle ? "[b]" + escapeBB(rTitle) + "[/b]\n" : "") + tbl;
    }

    function extractMetroPanel(section) {
        var headingEl = section.querySelector(".metro-section-heading h2");
        var title = headingEl ? cleanText(headingEl.textContent) : "METRO CENTER";
        var noteEl = section.querySelector(".metro-section-note");
        var subtitle = noteEl ? cleanText(noteEl.textContent) : "";
        var id = section.id || "";
        var parts = [];

        if (id === "metro-section-1") {
            var standingsHeaderMap = {
                "MOVEMENT": "MV",
                "TEAM": "Team",
                "OVERALL": "OVR",
                "CONFERENCE": "CONF",
                "HOME": "HOME",
                "AWAY": "AWAY",
                "STREAK": "STRK"
            };
            var sTables = section.querySelectorAll("table");
            for (var st = 0; st < sTables.length; st++) {
                var sbb = tableElementToBB(sTables[st], standingsHeaderMap);
                if (sbb) parts.push(sbb);
            }
        } else if (id === "metro-section-6") {
            var trackerCards = section.querySelectorAll(".metro-siena-rank-card");
            var trackerRows = [];
            for (var t = 0; t < trackerCards.length; t++) {
                var tc = trackerCards[t];
                trackerRows.push({
                    cells: [
                        nodeText(tc.querySelector(".metro-siena-rank-label")),
                        nodeText(tc.querySelector(".metro-siena-rank-position")),
                        nodeText(tc.querySelector(".metro-siena-rank-value")),
                        nodeText(tc.querySelector(".metro-siena-rank-movement")) || "—"
                    ]
                });
            }
            if (trackerRows.length) {
                parts.push(buildBBTable(["Category", "MAAC Rank", "Value", "Move"], trackerRows));
            }
        } else if (id === "metro-section-9") {
            var outlets = section.querySelectorAll(".metro-prediction-outlet");
            if (outlets.length) {
                for (var o = 0; o < outlets.length; o++) {
                    var oHead = nodeText(outlets[o].querySelector("summary, h3, h4"));
                    if (oHead) parts.push("[b]" + escapeBB(oHead) + "[/b]");
                    var oTables = outlets[o].querySelectorAll("table");
                    for (var ot = 0; ot < oTables.length; ot++) {
                        parts.push(tableElementToBB(oTables[ot]));
                    }
                }
            }
            if (!parts.length) {
                var pTables = section.querySelectorAll("table");
                for (var pt = 0; pt < pTables.length; pt++) {
                    parts.push(tableElementToBB(pTables[pt]));
                }
            }
        } else {
            var tables = section.querySelectorAll("table");
            for (var tb = 0; tb < tables.length; tb++) {
                var bb = tableElementToBB(tables[tb]);
                if (bb) parts.push(bb);
            }
        }

        if (!parts.length) return "";
        return wrapBBPost(title, subtitle, parts.join("\n\n"), id);
    }

    /* --------------------------------------------------
       CLIPBOARD + UI FEEDBACK (NO window.alert)
    -------------------------------------------------- */

    function copyViaTextarea(text) {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "-9999px";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, area.value.length);
        var ok = false;
        try {
            ok = document.execCommand("copy");
        } catch (e) {
            ok = false;
        }
        document.body.removeChild(area);
        return ok;
    }

    function openFallbackModal(bbcode) {
        var existing = document.getElementById(MODAL_ID);
        if (existing && existing.parentNode) {
            existing.parentNode.removeChild(existing);
        }

        var overlay = document.createElement("div");
        overlay.id = MODAL_ID;
        overlay.className = "shdq-modal-overlay";
        overlay.innerHTML =
            '<div class="shdq-modal" role="dialog" aria-modal="true" aria-label="Copy Thread BBCode">' +
                '<div class="shdq-modal__header">' +
                    '<h3 class="shdq-modal__title">Copy BBCode for Forum Thread</h3>' +
                    '<button type="button" class="shdq-modal__close">Close</button>' +
                "</div>" +
                '<p class="shdq-modal__hint">Press Ctrl+C (Cmd+C on Mac) and paste directly into your ProBoards reply.</p>' +
                '<textarea class="shdq-modal__textarea" readonly></textarea>' +
                '<div class="shdq-modal__actions">' +
                    '<button type="button" class="shdq-copy-btn shdq-copy-btn--metro shdq-modal__copy">Select &amp; Copy</button>' +
                "</div>" +
            "</div>";

        document.body.appendChild(overlay);
        var textarea = overlay.querySelector(".shdq-modal__textarea");
        textarea.value = bbcode;
        textarea.focus();
        textarea.select();

        overlay.querySelector(".shdq-modal__close").addEventListener("click", function () {
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        });
        overlay.addEventListener("click", function (ev) {
            if (ev.target === overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        });
        overlay.querySelector(".shdq-modal__copy").addEventListener("click", function () {
            textarea.focus();
            textarea.select();
            copyViaTextarea(bbcode);
        });
    }

    function flashCopied(btn, ok) {
        if (!btn) return;
        var orig = btn.getAttribute("data-orig-label") || btn.textContent;
        btn.setAttribute("data-orig-label", orig);
        btn.textContent = ok ? "Copied BBCode!" : "Open Copy Box";
        btn.classList.add("is-copied");
        setTimeout(function () {
            btn.textContent = orig;
            btn.classList.remove("is-copied");
        }, 2000);
    }

    function copyText(bbcode, btn) {
        if (!bbcode) return;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(bbcode).then(function () {
                flashCopied(btn, true);
            }, function () {
                var ok = copyViaTextarea(bbcode);
                if (ok) flashCopied(btn, true);
                else openFallbackModal(bbcode);
            });
            return;
        }
        var ok = copyViaTextarea(bbcode);
        if (ok) flashCopied(btn, true);
        else openFallbackModal(bbcode);
    }

    /* --------------------------------------------------
       BUTTON CREATION & ATTACHMENT (METRO CENTER ONLY)
    -------------------------------------------------- */

    function createCopyButton(ownerId, onClick, label, isSub) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = isSub
            ? SUB_BUTTON_CLASS + " " + SUB_BUTTON_CLASS + "--metro"
            : BUTTON_CLASS + " " + BUTTON_CLASS + "--metro";
        if (ownerId) {
            btn.setAttribute("data-shdq-owner", ownerId);
        }
        if (isSub) {
            btn.setAttribute("data-shdq-sub", "1");
        }
        btn.textContent = label || (isSub ? "Copy" : "Copy for Thread");
        btn.title = "Copy this data as formatted BBCode for a forum thread";
        btn.setAttribute("aria-label", btn.title);
        btn.addEventListener("click", function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            onClick(btn);
        });
        btn.addEventListener("keydown", function (ev) {
            if (ev.key === "Enter" || ev.key === " " || ev.keyCode === 13 || ev.keyCode === 32) {
                ev.stopPropagation();
            }
        });
        return btn;
    }

    function attachMetroSubButtons(root) {
        // Section 2: Player Leaders cards
        var sec2 = root.querySelector("#metro-section-2");
        if (sec2) {
            var s2Note = nodeText(sec2.querySelector(".metro-section-note")) || "Top five qualified players";
            var cards = sec2.querySelectorAll(".metro-leader-card");
            for (var i = 0; i < cards.length; i++) {
                (function (card) {
                    var h3 = card.querySelector("h3");
                    if (!h3 || h3.querySelector("." + SUB_BUTTON_CLASS)) return;
                    var title = nodeText(h3) || "PLAYER LEADERS";
                    var btn = createCopyButton("", function (button) {
                        var bb = extractMetroLeaderCardBB(card, false);
                        if (bb) {
                            copyText(wrapBBPost("METRO PLAYER LEADERS — " + title, s2Note, bb, "metro-section-2"), button);
                        }
                    }, "Copy", true);
                    h3.appendChild(btn);
                })(cards[i]);
            }
        }

        // Section 3: Siena Team Statistics sub-cards
        var sec3 = root.querySelector("#metro-section-3");
        if (sec3) {
            var s3Note = nodeText(sec3.querySelector(".metro-section-note")) || "Siena Saints · 2026–27 season · National rankings where available";
            var statCards = sec3.querySelectorAll(".metro-siena-stat-card");
            for (var s = 0; s < statCards.length; s++) {
                (function (card) {
                    var h3 = card.querySelector("h3");
                    if (!h3 || h3.querySelector("." + SUB_BUTTON_CLASS)) return;
                    var title = nodeText(h3) || "SIENA TEAM STATS";
                    var btn = createCopyButton("", function (button) {
                        var bb = extractMetroSienaCardBB(card);
                        if (bb) {
                            copyText(wrapBBPost("SIENA TEAM STATISTICS — " + title, s3Note, bb, "metro-section-3"), button);
                        }
                    }, "Copy", true);
                    h3.appendChild(btn);
                })(statCards[s]);
            }
        }

        // Section 5: Team Statistical Rankings cards
        var sec5 = root.querySelector("#metro-section-5");
        if (sec5) {
            var s5Note = nodeText(sec5.querySelector(".metro-section-note")) || "Conference team statistical rankings";
            var rankCards = sec5.querySelectorAll(".metro-team-rank-card");
            for (var r = 0; r < rankCards.length; r++) {
                (function (rc) {
                    var h3 = rc.querySelector("h3");
                    if (!h3 || h3.querySelector("." + SUB_BUTTON_CLASS)) return;
                    var title = nodeText(h3) || "TEAM RANKINGS";
                    var btn = createCopyButton("", function (button) {
                        var bb = extractMetroTeamRankCardBB(rc, false);
                        if (bb) {
                            copyText(wrapBBPost("MAAC TEAM RANKINGS — " + title, s5Note, bb, "metro-section-5"), button);
                        }
                    }, "Copy", true);
                    h3.appendChild(btn);
                })(rankCards[r]);
            }
        }

        // Section 9: Per-outlet Preseason Prediction Accuracy sub-buttons
        var sec9 = root.querySelector("#metro-section-9");
        if (sec9) {
            var outlets = sec9.querySelectorAll(".metro-prediction-outlet");
            for (var o = 0; o < outlets.length; o++) {
                (function (outlet) {
                    var sum = outlet.querySelector("summary, h3, h4");
                    if (!sum || sum.querySelector("." + SUB_BUTTON_CLASS)) return;
                    var oTitle = nodeText(sum) || "PREDICTION OUTLET";
                    var btn = createCopyButton("", function (button) {
                        var tables = outlet.querySelectorAll("table");
                        var parts = [];
                        for (var t = 0; t < tables.length; t++) {
                            var bb = tableElementToBB(tables[t]);
                            if (bb) parts.push(bb);
                        }
                        if (parts.length) {
                            copyText(wrapBBPost("PRESEASON PREDICTION ACCURACY — " + oTitle, "Metro Center", parts.join("\n\n"), "metro-section-9"), button);
                        }
                    }, "Copy Table", true);
                    sum.appendChild(btn);
                })(outlets[o]);
            }
        }
    }

    function attachMetroButtons() {
        var root = document.getElementById("metro-center-sections");
        if (!root) return;

        var sections = root.querySelectorAll(".metro-section");
        for (var i = 0; i < sections.length; i++) {
            var sec = sections[i];
            var secId = sec.id || "";
            var heading = sec.querySelector(".metro-section-heading");
            if (!heading) continue;

            var existingMain = heading.querySelector("." + BUTTON_CLASS + '[data-shdq-owner="' + secId + '"]');
            if (METRO_NO_MAIN_BUTTON[secId] || sec.classList.contains("metro-data-sources")) {
                if (existingMain && existingMain.parentNode) existingMain.parentNode.removeChild(existingMain);
                continue;
            }
            if (existingMain) continue;
            if (!sec.querySelector("table, .metro-siena-rank-card")) continue;

            (function (sectionEl, sid, headingEl) {
                var btn = createCopyButton(sid, function (button) {
                    var bb = extractMetroPanel(sectionEl);
                    copyText(bb, button);
                }, "Copy for Thread", false);

                var toggle = headingEl.querySelector(".metro-section-toggle");
                if (toggle && toggle.parentNode === headingEl) {
                    headingEl.insertBefore(btn, toggle);
                } else {
                    headingEl.appendChild(btn);
                }
            })(sec, secId, heading);
        }

        attachMetroSubButtons(root);
    }

    function wrapPostTables() {
        if (document.getElementById("metro-center-sections")) {
            return;
        }
        var tables = document.querySelectorAll('.message table[style*="border-collapse"], .post .message table[style*="border-collapse"]');
        for (var i = 0; i < tables.length; i++) {
            var tbl = tables[i];
            if (tbl.parentNode && tbl.parentNode.classList && tbl.parentNode.classList.contains("shdq-post-table-wrap")) {
                continue;
            }
            var wrap = document.createElement("div");
            wrap.className = "shdq-post-table-wrap";
            tbl.parentNode.insertBefore(wrap, tbl);
            wrap.appendChild(tbl);
        }
    }

    function tryHashDeepLinkScroll() {
        if (hashScrollDone) return;
        var hash = window.location.hash || "";
        if (!hash || hash.length < 2) {
            hashScrollDone = true;
            return;
        }
        if (Date.now() - hashScrollStartedAt > 15000) {
            hashScrollDone = true;
            return;
        }
        var targetId = decodeURIComponent(hash.slice(1));
        if (!/^metro-section-/.test(targetId)) {
            hashScrollDone = true;
            return;
        }
        var target = document.getElementById(targetId);
        if (!target) return;
        if (target.style && target.style.display === "none") return;
        if (target.classList && target.classList.contains("is-collapsed")) {
            target.classList.remove("is-collapsed");
        }
        if (target.offsetParent === null && target.getBoundingClientRect().height === 0) return;

        hashScrollDone = true;
        setTimeout(function () {
            try {
                target.scrollIntoView({ behavior: "smooth", block: "start" });
            } catch (e) {
                target.scrollIntoView();
            }
        }, 80);
    }

    function stopObserverIfCommandCenter() {
        if (document.getElementById("sh-command-center")) {
            if (activeObserver) {
                activeObserver.disconnect();
                activeObserver = null;
            }
            return true;
        }
        return false;
    }

    function scan() {
        if (stopObserverIfCommandCenter()) return;
        attachMetroButtons();
        wrapPostTables();
        tryHashDeepLinkScroll();
    }

    function scheduleScan() {
        if (stopObserverIfCommandCenter()) return;
        if (refreshTimer) return;
        refreshTimer = setTimeout(function () {
            refreshTimer = null;
            scan();
        }, 120);
    }

    function initialize() {
        if (stopObserverIfCommandCenter()) return;
        hashScrollStartedAt = Date.now();
        scan();
        activeObserver = new MutationObserver(scheduleScan);
        activeObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["style", "class"]
        });
    }

    window.SienaHoopDataQuote = {
        version: VERSION,
        scan: scan,
        extractMetroPanel: extractMetroPanel
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
})();
