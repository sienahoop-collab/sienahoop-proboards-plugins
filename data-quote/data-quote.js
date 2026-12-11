(function () {
    "use strict";

    if (window.SienaHoopDataQuote && window.SienaHoopDataQuote.version === "2.3.0") {
        return;
    }

    var VERSION = "2.3.0";
    var BUTTON_CLASS = "shdq-copy-btn";
    var SUB_BUTTON_CLASS = "shdq-sub-btn";
    var MODAL_ID = "shdq-fallback-modal";
    var refreshTimer = null;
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

    var CC_PANELS = [
        { id: "sh-command-scoreboard", title: "GAME SCOREBOARD", kind: "scoreboard" },
        { id: "sh-live-situation-panel", title: "LIVE GAME SITUATION", kind: "live-situation" },
        { id: "sh-command-period-stats", title: "SCORING & SHOOTING BY PERIOD", kind: "tables" },
        { id: "sh-command-game-flow", title: "GAME FLOW", kind: "game-flow" },
        { id: "sh-command-game-leaders", title: "GAME LEADERS", kind: "game-leaders" },
        { id: "sh-command-player-stats", title: "PLAYER BOX SCORE", kind: "player-box" },
        { id: "sh-command-stat-comparison", title: "SIENA VS. OPPONENT — SEASON COMPARISON", kind: "stat-comparison" },
        { id: "sh-command-players-to-watch", title: "PLAYERS TO WATCH", kind: "players-to-watch" },
        { id: "sh-command-pregame-rotation", title: "LAST GAME ROTATION & STARTERS", kind: "rotations" },
        { id: "sh-command-pregame", title: "PREGAME MATCHUP", kind: "generic" },
        { id: "sh-pregame-overview", title: "PREGAME OVERVIEW", kind: "generic" },
        { id: "sh-pregame-first-five", title: "FIRST FIVE MINUTES", kind: "first-five" },
        { id: "sh-pregame-last-five", title: "LAST FIVE GAMES", kind: "last-five" },
        { id: "sh-pregame-intelligence-suite", title: "SIENAHOOP PREGAME INTELLIGENCE", kind: "pregame-suite" },
        { id: "sh-home-away", title: "HOME & AWAY PERFORMANCE", kind: "home-away" }
    ];

    // Exact 12 columns kept for PLAYER BOX SCORE (compact desktop + mobile friendly, includes +/-)
    var BOX_SCORE_COLUMNS = ["PLAYER", "MIN", "PTS", "FG", "3PT", "FT", "REB", "AST", "STL", "BLK", "TO", "+/-"];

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
            ".metro-siena-history-controls, .sh-cc-jump-bar, .sh-cc-empty, .sh-ls-loading"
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

    function getThemePalette(theme, compact) {
        var padHead = compact ? "4px 5px" : "4px 7px";
        var padCell = compact ? "3px 5px" : "4px 7px";
        var fontSize = compact ? "11px" : "12px";
        if (theme === "metro") {
            return {
                thStyle: "background-color:#003A70;color:#ffffff;padding:" + padHead + ";border:1px solid #cfd8d3;text-align:left;font-weight:bold;font-size:" + fontSize + ";",
                tdStyle: "background-color:#ffffff;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
                tdAltStyle: "background-color:#f4f7f5;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
                tdHighlightStyle: "background-color:#e9f4ee;color:#062F22;padding:" + padCell + ";border:1px solid #b9d5c6;font-weight:bold;font-size:" + fontSize + ";"
            };
        }
        return {
            thStyle: "background-color:#062F22;color:#E8C75A;padding:" + padHead + ";border:1px solid #cfd8d3;text-align:left;font-weight:bold;font-size:" + fontSize + ";",
            tdStyle: "background-color:#ffffff;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
            tdAltStyle: "background-color:#f4f7f5;color:#17231d;padding:" + padCell + ";border:1px solid #d9e2dc;font-size:" + fontSize + ";",
            tdHighlightStyle: "background-color:#eef6e8;color:#062F22;padding:" + padCell + ";border:1px solid #b9d5c6;font-weight:bold;font-size:" + fontSize + ";"
        };
    }

    function buildBBTable(headers, rows, theme, highlightRowCheck, compactMode) {
        if ((!headers || !headers.length) && (!rows || !rows.length)) {
            return "";
        }
        var colCount = headers && headers.length ? headers.length : (rows[0] && (Array.isArray(rows[0]) ? rows[0].length : rows[0].cells.length)) || 0;
        var isCompact = compactMode === true || colCount >= 7;
        var pal = getThemePalette(theme, isCompact);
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

    function tableElementToBB(tableEl, theme, headerMap) {
        var raw = extractRawTableData(tableEl);
        var headers = raw.headers;
        if (headerMap && headers.length) {
            headers = headers.map(function (h) {
                var key = cleanText(h).toUpperCase();
                return headerMap[key] || h;
            });
        }
        return buildBBTable(headers, raw.rows, theme);
    }

    function boxScoreTableToBB(tableEl) {
        var raw = extractRawTableData(tableEl);
        if (!raw.headers.length || !raw.rows.length) {
            return buildBBTable(raw.headers, raw.rows, "cc", null, true);
        }

        var indexByHeader = {};
        for (var i = 0; i < raw.headers.length; i++) {
            indexByHeader[cleanText(raw.headers[i]).toUpperCase()] = i;
        }

        var keptHeaders = [];
        var keptIndices = [];
        for (var c = 0; c < BOX_SCORE_COLUMNS.length; c++) {
            var colName = BOX_SCORE_COLUMNS[c];
            if (typeof indexByHeader[colName] === "number") {
                keptHeaders.push(colName === "PLAYER" ? "Player" : colName);
                keptIndices.push(indexByHeader[colName]);
            }
        }

        if (keptIndices.length < 4) {
            return buildBBTable(raw.headers, raw.rows, "cc", null, true);
        }

        var filteredRows = raw.rows.map(function (row) {
            var newCells = keptIndices.map(function (idx, pos) {
                var val = row.cells[idx] != null ? row.cells[idx] : "—";
                if (pos === 0) {
                    val = cleanText(val.replace(/\s*\([A-Z\/]{1,5}\)\s*$/, ""));
                }
                return val;
            });
            return {
                cells: newCells,
                highlight: row.highlight
            };
        });

        return buildBBTable(keptHeaders, filteredRows, "cc", null, true);
    }

    function getPanelUrl(theme, sectionId) {
        if (theme === "metro") {
            var key = METRO_SECTION_KEYS[sectionId];
            if (key) {
                return window.location.origin + "/page/metro-center?section=" + encodeURIComponent(key);
            }
        }
        try {
            var url = new URL(window.location.href);
            var hash = sectionId ? "#" + encodeURIComponent(sectionId) : "";
            return url.origin + url.pathname + url.search + hash;
        } catch (e) {
            return window.location.href + (sectionId ? "#" + encodeURIComponent(sectionId) : "");
        }
    }

    function wrapBBPost(title, subtitle, bodyBB, theme, sectionId) {
        var header = "[b]SIENAHOOP • " + escapeBB(title) + "[/b]";
        var linkUrl = getPanelUrl(theme, sectionId);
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
        var tbl = buildBBTable(["#", "Player / Team", "Stat"], rows, "metro");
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
        return rows.length ? buildBBTable(["Statistic", "Siena", "Nat. Rank"], rows, "metro") : "";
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
        var tbl = buildBBTable(["#", "Team", "Value"], rRows, "metro");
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
                var sbb = tableElementToBB(sTables[st], "metro", standingsHeaderMap);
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
                parts.push(buildBBTable(["Category", "MAAC Rank", "Value", "Move"], trackerRows, "metro"));
            }
        } else if (id === "metro-section-9") {
            var outlets = section.querySelectorAll(".metro-prediction-outlet");
            if (outlets.length) {
                for (var o = 0; o < outlets.length; o++) {
                    var oHead = nodeText(outlets[o].querySelector("summary, h3, h4"));
                    if (oHead) parts.push("[b]" + escapeBB(oHead) + "[/b]");
                    var oTables = outlets[o].querySelectorAll("table");
                    for (var ot = 0; ot < oTables.length; ot++) {
                        parts.push(tableElementToBB(oTables[ot], "metro"));
                    }
                }
            }
            if (!parts.length) {
                var pTables = section.querySelectorAll("table");
                for (var pt = 0; pt < pTables.length; pt++) {
                    parts.push(tableElementToBB(pTables[pt], "metro"));
                }
            }
        } else {
            var tables = section.querySelectorAll("table");
            for (var tb = 0; tb < tables.length; tb++) {
                var bb = tableElementToBB(tables[tb], "metro");
                if (bb) parts.push(bb);
            }
        }

        if (!parts.length) return "";
        return wrapBBPost(title, subtitle, parts.join("\n\n"), "metro", id);
    }

    /* --------------------------------------------------
       COMMAND CENTER EXTRACTORS (PANELS & SUB-SETS)
    -------------------------------------------------- */

    function getCCMatchupSubtitle() {
        var sb = document.getElementById("sh-command-scoreboard");
        if (!sb) return "";
        var names = sb.querySelectorAll(".sh-cc-team-name");
        var scores = sb.querySelectorAll(".sh-cc-score");
        var status = nodeText(sb.querySelector(".sh-cc-status"));
        if (names.length >= 2) {
            var t1 = nodeText(names[0]) + (scores[0] && nodeText(scores[0]) ? " " + nodeText(scores[0]) : "");
            var t2 = nodeText(names[1]) + (scores[1] && nodeText(scores[1]) ? " " + nodeText(scores[1]) : "");
            return t1 + " vs. " + t2 + (status ? " (" + status + ")" : "");
        }
        return "";
    }

    function splitNoteLines(el) {
        if (!el) return [];
        var clone = cloneClean(el);
        var html = clone.innerHTML || "";
        var chunks = html.split(/<br\s*\/?>/i);
        var lines = [];
        var tmp = document.createElement("div");
        for (var i = 0; i < chunks.length; i++) {
            tmp.innerHTML = chunks[i];
            var txt = cleanText(tmp.textContent);
            if (!txt) continue;
            var colonIdx = txt.indexOf(":");
            if (colonIdx > 0 && colonIdx <= 32) {
                lines.push("[b]" + escapeBB(txt.slice(0, colonIdx + 1)) + "[/b] " + escapeBB(txt.slice(colonIdx + 1).trim()));
            } else {
                lines.push(escapeBB(txt));
            }
        }
        return lines;
    }

    function extractBreakdownBlockBB(block) {
        var subParts = [];
        var cards = block.querySelectorAll(".sh-breakdown-card");
        if (cards.length) {
            var rows = [];
            for (var i = 0; i < cards.length; i++) {
                var title = nodeText(cards[i].querySelector("strong"));
                var desc = nodeText(cards[i].querySelector("p"));
                if (title || desc) rows.push({ cells: [title || "Factor", desc || "—"] });
            }
            if (rows.length) subParts.push(buildBBTable(["Factor", "Matchup Breakdown"], rows, "cc"));
        }

        var verdictEl = block.querySelector(".sh-verdict");
        if (verdictEl) {
            var vTitle = nodeText(verdictEl.querySelector(".sh-verdict-title")) || "MATCHUP VERDICT";
            var vBody = nodeText(verdictEl.querySelector("p"));
            if (vBody) {
                subParts.push("[b]" + escapeBB(vTitle) + "[/b]\n" + escapeBB(vBody));
            }
        }

        var edgeSections = block.querySelectorAll(".sh-edge-section");
        if (edgeSections.length) {
            for (var e = 0; e < edgeSections.length; e++) {
                var eHead = nodeText(edgeSections[e].querySelector(".sh-edge-heading"));
                var eItems = edgeSections[e].querySelectorAll(".sh-edge-item, li");
                var eLines = [];
                for (var ei = 0; ei < eItems.length; ei++) {
                    var labelEl = eItems[ei].querySelector("strong");
                    var valEl = eItems[ei].querySelector(".sh-edge-values");
                    if (labelEl && valEl) {
                        eLines.push("• [b]" + escapeBB(nodeText(labelEl)) + ":[/b] " + escapeBB(nodeText(valEl)));
                    } else {
                        var txt = nodeText(eItems[ei]);
                        if (txt) eLines.push("• " + escapeBB(txt));
                    }
                }
                if (!eLines.length) {
                    var fallbackTxt = cleanText(nodeText(edgeSections[e]).replace(eHead, ""));
                    if (fallbackTxt) eLines.push(escapeBB(fallbackTxt));
                }
                if (eHead || eLines.length) {
                    subParts.push((eHead ? "[b]" + escapeBB(eHead) + "[/b]\n" : "") + eLines.join("\n"));
                }
            }
        }

        if (!subParts.length) {
            var bTitle = nodeText(block.querySelector(".sh-stat-title"));
            var bSub = nodeText(block.querySelector(".sh-stat-subtitle"));
            var raw = cleanText(nodeText(block).replace(bTitle, "").replace(bSub, ""));
            if (raw) subParts.push(escapeBB(raw));
        }
        return subParts.join("\n\n");
    }

    function extractRecentTendenciesBB(container) {
        var teamEls = container.querySelectorAll(".sh-pi-trend-team");
        var rows = [];
        var notes = [];
        for (var i = 0; i < teamEls.length; i++) {
            var teamEl = teamEls[i];
            var tName = nodeText(teamEl.querySelector("h4"));
            var rec = nodeText(teamEl.querySelector(".sh-pi-trend-record")).replace(/\s*LAST FIVE$/i, "").trim();
            var statDivs = teamEl.querySelectorAll(".sh-pi-trend-stats > div");
            var ppg = statDivs[0] ? nodeText(statDivs[0].querySelector("b")) : "—";
            var papg = statDivs[1] ? nodeText(statDivs[1].querySelector("b")) : "—";
            var margin = statDivs[2] ? nodeText(statDivs[2].querySelector("b")) : "—";
            rows.push({
                cells: [tName || "Team", rec || "—", ppg || "—", papg || "—", margin || "—"],
                highlight: /\bsiena\b/i.test(tName)
            });

            var tNotes = [];
            var pNotes = teamEl.querySelectorAll("p.sh-pi-trend-note");
            for (var n = 0; n < pNotes.length; n++) {
                var nt = nodeText(pNotes[n]);
                if (nt) tNotes.push("• " + escapeBB(nt));
            }
            var extraEl = teamEl.querySelector(".sh-pi-trend-extra");
            if (extraEl) {
                var exParts = [];
                var exSpans = extraEl.querySelectorAll("span");
                for (var es = 0; es < exSpans.length; es++) {
                    var ext = nodeText(exSpans[es]);
                    if (ext) exParts.push(ext);
                }
                if (exParts.length) tNotes.push("• " + escapeBB(exParts.join(" · ")));
            }
            if (tNotes.length) {
                notes.push("[b]" + escapeBB(tName) + " Recent Notes[/b]\n" + tNotes.join("\n"));
            }
        }
        var parts = [];
        if (rows.length) {
            parts.push(buildBBTable(["Team", "Last 5", "PPG", "PAPG", "Margin"], rows, "cc"));
        }
        if (notes.length) {
            parts.push(notes.join("\n\n"));
        }
        if (!parts.length) {
            var heading = nodeText(container.querySelector(".sh-pi-redesign-heading"));
            var raw = cleanText(nodeText(container).replace(heading, ""));
            if (raw) parts.push(escapeBB(raw));
        }
        return parts.join("\n\n");
    }

    function extractRematchFactorBB(container) {
        var parts = [];
        var sub = nodeText(container.querySelector(".sh-pi-rematch-subtitle"));
        var dt = nodeText(container.querySelector(".sh-pi-rematch-date"));
        if (sub || dt) {
            parts.push("[b]" + escapeBB([sub, dt].filter(Boolean).join(" — ")) + "[/b]");
        }
        var teams = container.querySelectorAll(".sh-pi-rematch-team");
        if (teams.length >= 2) {
            var rows = [];
            for (var i = 0; i < teams.length; i++) {
                var tName = nodeText(teams[i].querySelector("span"));
                var tScore = nodeText(teams[i].querySelector("strong"));
                var tTag = nodeText(teams[i].querySelector("small"));
                rows.push({
                    cells: [tName || "Team", tScore || "—", tTag || "—"],
                    highlight: /\bsiena\b/i.test(tName)
                });
            }
            parts.push(buildBBTable(["Team", "Score", "Result"], rows, "cc"));
        }
        var recEl = container.querySelector(".sh-pi-rematch-record");
        if (recEl) {
            var rLbl = nodeText(recEl.querySelector("span"));
            var rVal = nodeText(recEl.querySelector("strong"));
            var rSub = nodeText(recEl.querySelector("small"));
            if (rVal) parts.push("[b]" + escapeBB(rLbl || "Recent Series") + ":[/b] " + escapeBB(rVal + (rSub ? " (" + rSub + ")" : "")));
        }
        var paras = container.querySelectorAll("p");
        for (var p = 0; p < paras.length; p++) {
            var pt = nodeText(paras[p]);
            if (pt) parts.push(escapeBB(pt));
        }
        if (!parts.length) {
            var kicker = nodeText(container.querySelector(".sh-pi-analysis-kicker"));
            var raw = cleanText(nodeText(container).replace(kicker, ""));
            if (raw) parts.push(escapeBB(raw));
        }
        return parts.join("\n\n");
    }

    function extractSuiteCardBB(suiteCard) {
        var kicker = nodeText(suiteCard.querySelector(".sh-pi-analysis-kicker"));
        var out = [];

        // 1. Postgame Predictor Recap
        var recapCompare = suiteCard.querySelector(".sh-pi-recap-compare");
        if (recapCompare) {
            var badge = nodeText(suiteCard.querySelector(".sh-pi-recap-badge"));
            var src = nodeText(suiteCard.querySelector(".sh-pi-recap-source"));
            if (badge || src) {
                out.push("[b]" + escapeBB(badge || "RECAP") + "[/b]" + (src ? " (" + escapeBB(src) + ")" : ""));
            }

            var compBoxes = recapCompare.querySelectorAll(".sh-pi-recap-box");
            var compRows = [];
            for (var cb = 0; cb < compBoxes.length; cb++) {
                compRows.push({
                    cells: [
                        nodeText(compBoxes[cb].querySelector("span")),
                        nodeText(compBoxes[cb].querySelector("strong")),
                        nodeText(compBoxes[cb].querySelector("small"))
                    ],
                    highlight: compBoxes[cb].classList.contains("is-actual")
                });
            }
            if (compRows.length) {
                out.push(buildBBTable(["Comparison", "Score", "Matchup"], compRows, "cc"));
            }

            var metricDivs = suiteCard.querySelectorAll(".sh-pi-recap-metrics > div");
            var mRows = [];
            for (var md = 0; md < metricDivs.length; md++) {
                mRows.push({
                    cells: [
                        nodeText(metricDivs[md].querySelector("span")),
                        nodeText(metricDivs[md].querySelector("b"))
                    ]
                });
            }
            if (mRows.length) {
                out.push(buildBBTable(["Accuracy Metric", "Result"], mRows, "cc"));
            }

            var whyItems = suiteCard.querySelectorAll(".sh-pi-recap-why li");
            if (whyItems.length) {
                var whyLines = [];
                for (var wi = 0; wi < whyItems.length; wi++) {
                    var wt = nodeText(whyItems[wi]);
                    if (wt) whyLines.push("• " + escapeBB(wt));
                }
                if (whyLines.length) {
                    out.push("[b]What Drove the Difference[/b]\n" + whyLines.join("\n"));
                }
            }
            return { title: kicker || "PREGAME PREDICTOR VS. FINAL SCORE", body: out.join("\n\n") };
        }

        // 2. What Could Decide This Game (Factors)
        var factors = suiteCard.querySelectorAll(".sh-pi-factor");
        if (factors.length) {
            for (var fi = 0; fi < factors.length; fi++) {
                var fHead = nodeText(factors[fi].querySelector("h4"));
                var fLvl = nodeText(factors[fi].querySelector(".sh-pi-factor-top span"));
                var fEdge = nodeText(factors[fi].querySelector(".sh-pi-factor-edge"));
                var fDesc = nodeText(factors[fi].querySelector("p"));
                out.push(
                    (fi + 1) + ". [b]" + escapeBB(fHead) + "[/b]" + (fLvl ? " (" + escapeBB(fLvl) + ")" : "") +
                    (fEdge ? " — [i]" + escapeBB(fEdge) + "[/i]" : "") +
                    (fDesc ? "\n" + escapeBB(fDesc) : "")
                );
            }
            return { title: kicker || "WHAT COULD DECIDE THIS GAME?", body: out.join("\n\n") };
        }

        // 3. The Deciding Factor (Verdict)
        var verdictCols = suiteCard.querySelector(".sh-pi-verdict-columns");
        if (verdictCols) {
            var vHead = nodeText(suiteCard.querySelector("h3"));
            var vPara = nodeText(suiteCard.querySelector(":scope > p"));
            if (vHead) out.push("[b]" + escapeBB(vHead) + "[/b]");
            if (vPara) out.push(escapeBB(vPara));
            var cols = verdictCols.querySelectorAll(":scope > div");
            for (var vc = 0; vc < cols.length; vc++) {
                var cLbl = nodeText(cols[vc].querySelector("b"));
                var cTxt = nodeText(cols[vc].querySelector("p"));
                if (cLbl || cTxt) {
                    out.push((cLbl ? "[b]" + escapeBB(cLbl) + "[/b]\n" : "") + escapeBB(cTxt));
                }
            }
            return { title: kicker || "THE DECIDING FACTOR", body: out.join("\n\n") };
        }

        // 4. Game-Winning Predictor
        var predGrids = suiteCard.querySelectorAll(".sh-pi-predictor-grid");
        if (predGrids.length) {
            var pStatus = nodeText(suiteCard.querySelector(".sh-pi-predictor-status"));
            var pHeadline = nodeText(suiteCard.querySelector("h3"));
            if (pStatus || pHeadline) {
                out.push("[b]" + escapeBB([pStatus, pHeadline].filter(Boolean).join(" — ")) + "[/b]");
            }
            var predRows = [];
            var firstGridCols = predGrids[0].querySelectorAll(":scope > div");
            for (var pg = 0; pg < firstGridCols.length; pg++) {
                var tLabel = nodeText(firstGridCols[pg].querySelector("b"));
                var tPts = nodeText(firstGridCols[pg].querySelector("strong"));
                var tSub = nodeText(firstGridCols[pg].querySelector("span"));
                predRows.push({
                    cells: [tLabel || "Team", tPts || "—", tSub || "Projected points"],
                    highlight: /\bsiena\b/i.test(tLabel)
                });
            }
            if (predRows.length) {
                out.push(buildBBTable(["Team", "Projected", "Note"], predRows, "cc"));
            }
            var notes = suiteCard.querySelectorAll(".sh-pi-analysis-note");
            for (var nn = 0; nn < notes.length; nn++) {
                var noteLines = splitNoteLines(notes[nn]);
                if (noteLines.length) out.push(noteLines.join("\n"));
            }
            return { title: kicker || "GAME-WINNING PREDICTOR", body: out.join("\n\n") };
        }

        // 5. Fallback for any tables or structured paragraphs inside suite card
        var sTables = suiteCard.querySelectorAll("table");
        if (sTables.length) {
            for (var stI = 0; stI < sTables.length; stI++) {
                out.push(tableElementToBB(sTables[stI], "cc"));
            }
        } else {
            var paras = suiteCard.querySelectorAll("h3, h4, p, li");
            for (var pa = 0; pa < paras.length; pa++) {
                var pt = nodeText(paras[pa]);
                if (pt) out.push(escapeBB(pt));
            }
            if (!out.length) {
                var bodyTxt = cleanText(nodeText(suiteCard).replace(kicker, ""));
                if (bodyTxt) out.push(escapeBB(bodyTxt));
            }
        }
        return { title: kicker || "PREGAME ANALYSIS", body: out.join("\n\n") };
    }

    function extractFirstFiveBB(panel) {
        var out = [];
        var cards = panel.querySelectorAll(".sh-pi-opening-grid article, .sh-pi-opening-card");
        for (var i = 0; i < cards.length; i++) {
            var lbl = nodeText(cards[i].querySelector("span, .sh-pi-key-title"));
            var txt = nodeText(cards[i].querySelector("p"));
            if (lbl || txt) {
                out.push((lbl ? "[b]" + escapeBB(lbl) + "[/b]\n" : "") + escapeBB(txt));
            }
        }
        var matchupBox = panel.querySelector(".sh-pi-player-matchup");
        if (matchupBox) {
            var mLbl = nodeText(matchupBox.querySelector("b"));
            var mTxt = nodeText(matchupBox.querySelector("p"));
            if (mLbl || mTxt) {
                out.push((mLbl ? "[b]" + escapeBB(mLbl) + ":[/b] " : "") + escapeBB(mTxt));
            }
        }
        var indBox = panel.querySelector(".sh-pi-early-indicators");
        if (indBox) {
            var iLbl = nodeText(indBox.querySelector("b")) || "CHECKPOINTS";
            var items = indBox.querySelectorAll("li");
            var lines = [];
            for (var k = 0; k < items.length; k++) {
                var it = nodeText(items[k]);
                if (it) lines.push("• " + escapeBB(it));
            }
            if (lines.length) {
                out.push("[b]" + escapeBB(iLbl) + "[/b]\n" + lines.join("\n"));
            }
        }
        return out.join("\n\n");
    }

    function extractLastFiveBB(panel) {
        var blocks = panel.querySelectorAll(".sh-pi-team-block");
        var out = [];
        for (var i = 0; i < blocks.length; i++) {
            var teamName = nodeText(blocks[i].querySelector(".sh-pi-team-name")) || "Team";
            var form = nodeText(blocks[i].querySelector(".sh-pi-form"));
            var rows = [];
            var games = blocks[i].querySelectorAll(".sh-pi-game-row");
            for (var g = 0; g < games.length; g++) {
                rows.push({
                    cells: [
                        nodeText(games[g].querySelector(".sh-pi-result")) || "—",
                        nodeText(games[g].querySelector(".sh-pi-game-opponent")) || "—",
                        nodeText(games[g].querySelector(".sh-pi-game-score")) || "—",
                        nodeText(games[g].querySelector(".sh-pi-game-date")) || "—"
                    ]
                });
            }
            if (rows.length) {
                var head = "[b]" + escapeBB(teamName) + (form ? " (" + escapeBB(form) + ")" : "") + "[/b]";
                out.push(head + "\n" + buildBBTable(["Res", "Matchup", "Score", "Date"], rows, "cc"));
            }
        }
        return out.join("\n\n");
    }

    function extractCCLeaderTeamBB(teamBlock) {
        var lName = nodeText(teamBlock.querySelector(".sh-cc-leader-heading"));
        var items = teamBlock.querySelectorAll(".sh-cc-leader-item");
        var lRows = [];
        for (var li = 0; li < items.length; li++) {
            lRows.push({
                cells: [
                    nodeText(items[li].querySelector("span")),
                    nodeText(items[li].querySelector("strong")),
                    nodeText(items[li].querySelector("b"))
                ]
            });
        }
        return {
            title: lName || "GAME LEADERS",
            table: lRows.length ? buildBBTable(["Category", "Player", "Stat"], lRows, "cc") : ""
        };
    }

    function extractPWTeamBB(pwTeam) {
        var pwTeamName = nodeText(pwTeam.querySelector(".sh-pw-team-name"));
        var players = pwTeam.querySelectorAll(".sh-pw-player");
        var pwRows = [];
        for (var pl = 0; pl < players.length; pl++) {
            var pName = nodeText(players[pl].querySelector(".sh-pw-player-name"));
            var pPos = nodeText(players[pl].querySelector(".sh-pw-position"));
            var pStats = [];
            var spans = players[pl].querySelectorAll(".sh-pw-stat, .sh-pw-splits span");
            for (var sp = 0; sp < spans.length; sp++) {
                var txt = nodeText(spans[sp]);
                if (txt) pStats.push(txt);
            }
            pwRows.push({
                cells: [pName + (pPos ? " (" + pPos + ")" : ""), pStats.join(" · ") || "—"]
            });
        }
        return {
            title: pwTeamName || "PLAYERS TO WATCH",
            table: pwRows.length ? buildBBTable(["Player", "Season Averages"], pwRows, "cc") : ""
        };
    }

    function extractRotCardBB(rotCard) {
        var rotHead = nodeText(rotCard.querySelector(".sh-rot-team-head"));
        var subParts = [];
        var rotTable = rotCard.querySelector("table");
        if (rotTable) {
            subParts.push(tableElementToBB(rotTable, "cc"));
        } else {
            var rItems = rotCard.querySelectorAll("li, .sh-rot-row, .sh-rot-player");
            var rLines = [];
            for (var ri = 0; ri < rItems.length; ri++) {
                var rt = nodeText(rItems[ri]);
                if (rt) rLines.push("• " + escapeBB(rt));
            }
            if (rLines.length) subParts.push(rLines.join("\n"));
        }
        return { title: rotHead || "ROTATION & STARTERS", body: subParts.join("\n\n") };
    }

    function extractCCPanel(panel, config) {
        var id = panel.id || "";
        var title = config.title;
        var subtitle = id === "sh-command-scoreboard" ? "" : getCCMatchupSubtitle();
        var parts = [];

        if (config.kind === "scoreboard") {
            var teams = panel.querySelectorAll(".sh-cc-team");
            var vs = nodeText(panel.querySelector(".sh-cc-versus")) || "vs.";
            var status = nodeText(panel.querySelector(".sh-cc-status"));
            var detail = nodeText(panel.querySelector(".sh-cc-detail"));
            var venue = nodeText(panel.querySelector(".sh-cc-venue"));
            var rows = [];
            for (var t = 0; t < teams.length; t++) {
                var tName = nodeText(teams[t].querySelector(".sh-cc-team-name"));
                var tRec = nodeText(teams[t].querySelector(".sh-cc-team-record")) || "—";
                var tScore = nodeText(teams[t].querySelector(".sh-cc-score")) || "—";
                rows.push({
                    cells: [tName, tRec, tScore],
                    highlight: /\bsiena\b/i.test(tName)
                });
            }
            if (rows.length) {
                parts.push(buildBBTable(["Team", "Record", "Score"], rows, "cc"));
            }
            var infoLine = [status, detail, venue].filter(Boolean).join(" • ");
            if (infoLine) parts.push("[b]Status:[/b] " + escapeBB(infoLine));
            var sbHeading = nodeText(panel.querySelector(".sh-cc-kicker"));
            if (sbHeading) title = sbHeading + " (" + vs + ")";
        } else if (config.kind === "live-situation") {
            var lsCards = panel.querySelectorAll(".sh-ls-team");
            var lsRows = [];
            for (var i = 0; i < lsCards.length; i++) {
                var card = lsCards[i];
                var team = nodeText(card.querySelector(".sh-ls-team-name"));
                var stats = card.querySelectorAll(".sh-ls-stat");
                var fouls = stats[0] ? nodeText(stats[0].querySelector("strong")) : "—";
                var bonus = stats[1] ? nodeText(stats[1].querySelector("strong")) : "—";
                var timeouts = stats[2] ? nodeText(stats[2].querySelector("strong")) : "—";
                lsRows.push({
                    cells: [team, fouls, bonus, timeouts],
                    highlight: /\bsiena\b/i.test(team)
                });
            }
            if (lsRows.length) {
                parts.push(buildBBTable(["Team", "Team Fouls", "Bonus", "Timeouts"], lsRows, "cc"));
            }
            var lastPlay = nodeText(panel.querySelector(".sh-ls-last-play strong"));
            if (lastPlay) {
                parts.push("[b]Last Play:[/b] " + escapeBB(lastPlay));
            }
        } else if (config.kind === "game-flow") {
            var flowRows = [];
            var flowStats = panel.querySelectorAll(".sh-cc-flow-summary .sh-cc-flow-stat, .sh-cc-flow-momentum .sh-cc-flow-stat");
            if (!flowStats.length) flowStats = panel.querySelectorAll(".sh-cc-flow-stat");
            for (var f = 0; f < flowStats.length; f++) {
                var fLbl = nodeText(flowStats[f].querySelector("span"));
                var fVal = nodeText(flowStats[f].querySelector("strong"));
                var fDetail = nodeText(flowStats[f].querySelector("small"));
                if (fLbl || fVal) {
                    flowRows.push({
                        cells: [fLbl || "Metric", fVal || "—", fDetail || "—"]
                    });
                }
            }
            if (flowRows.length) {
                parts.push(buildBBTable(["Game Flow Metric", "Value", "Context"], flowRows, "cc"));
            }
            var scoringTimeline = panel.querySelector(".sh-cc-flow-details .sh-cc-flow-timeline");
            var plays = scoringTimeline ? scoringTimeline.querySelectorAll(".sh-cc-flow-play") : [];
            if (plays.length) {
                var playRows = [];
                var start = Math.max(0, plays.length - 8);
                for (var p = start; p < plays.length; p++) {
                    var time = nodeText(plays[p].querySelector(".sh-cc-flow-time"));
                    var pTeam = nodeText(plays[p].querySelector(".sh-cc-flow-detail strong"));
                    var pPts = nodeText(plays[p].querySelector(".sh-cc-flow-points"));
                    var pDesc = nodeText(plays[p].querySelector(".sh-cc-flow-detail div"));
                    var sc = nodeText(plays[p].querySelector(".sh-cc-flow-score"));
                    var playTxt = [pTeam + (pPts ? " (" + pPts + ")" : ""), pDesc].filter(Boolean).join(": ");
                    if (playTxt) {
                        playRows.push({
                            cells: [time || "—", playTxt, sc || "—"],
                            highlight: /\bsiena\b/i.test(pTeam)
                        });
                    }
                }
                if (playRows.length) {
                    parts.push("[b]Latest Scoring Plays[/b]\n" + buildBBTable(["Time", "Scoring Play", "Score"], playRows, "cc"));
                }
            }
        } else if (config.kind === "game-leaders") {
            var leaderTeams = panel.querySelectorAll(".sh-cc-leader-team");
            for (var lt = 0; lt < leaderTeams.length; lt++) {
                var resL = extractCCLeaderTeamBB(leaderTeams[lt]);
                if (resL.table) {
                    parts.push("[b]" + escapeBB(resL.title) + "[/b]\n" + resL.table);
                }
            }
        } else if (config.kind === "player-box") {
            var groups = panel.querySelectorAll(".sh-cc-player-group, .sh-cc-box-team");
            if (groups.length) {
                for (var g = 0; g < groups.length; g++) {
                    var gHead = nodeText(groups[g].querySelector(".sh-cc-subtitle, .sh-cc-box-header, h3, h4"));
                    var gTable = groups[g].querySelector("table");
                    if (gHead) parts.push("[b]" + escapeBB(gHead) + "[/b]");
                    if (gTable) parts.push(boxScoreTableToBB(gTable));
                }
            } else {
                var boxTables = panel.querySelectorAll("table");
                for (var bt = 0; bt < boxTables.length; bt++) {
                    parts.push(boxScoreTableToBB(boxTables[bt]));
                }
            }
        } else if (config.kind === "stat-comparison") {
            var heads = panel.querySelectorAll(".sh-stat-team-head > div");
            var leftName = heads[0] ? nodeText(heads[0]) : "Siena";
            var rightName = heads[2] ? nodeText(heads[2]) : "Opponent";
            var compRows = [];
            var sRows = panel.querySelectorAll(".sh-stat-row");
            for (var sr = 0; sr < sRows.length; sr++) {
                var vals = sRows[sr].querySelectorAll(".sh-stat-value");
                var lbl = nodeText(sRows[sr].querySelector(".sh-stat-label"));
                compRows.push({
                    cells: [
                        lbl,
                        vals[0] ? nodeText(vals[0]) : "—",
                        vals[1] ? nodeText(vals[1]) : "—"
                    ]
                });
            }
            if (compRows.length) {
                parts.push(buildBBTable(["Statistic", leftName, rightName], compRows, "cc"));
            }
            var ffTables = panel.querySelectorAll(".sh-stat-ff-wrap table, table");
            for (var fft = 0; fft < ffTables.length; fft++) {
                parts.push("[b]Pre-Game Four Factors & Shot Profile[/b]\n" + tableElementToBB(ffTables[fft], "cc"));
            }
            var breakdowns = panel.querySelectorAll(".sh-breakdown");
            for (var bd = 0; bd < breakdowns.length; bd++) {
                var bdTitle = nodeText(breakdowns[bd].querySelector(".sh-stat-title")) || "MATCHUP ANALYSIS";
                var bdBody = extractBreakdownBlockBB(breakdowns[bd]);
                if (bdBody) parts.push("[b]" + escapeBB(bdTitle) + "[/b]\n" + bdBody);
            }
        } else if (config.kind === "players-to-watch") {
            var pwTeams = panel.querySelectorAll(".sh-pw-team");
            for (var pw = 0; pw < pwTeams.length; pw++) {
                var resPW = extractPWTeamBB(pwTeams[pw]);
                if (resPW.table) {
                    parts.push("[b]" + escapeBB(resPW.title) + "[/b]\n" + resPW.table);
                }
            }
        } else if (config.kind === "rotations") {
            var rotCards = panel.querySelectorAll(".sh-rot-card");
            for (var rcI = 0; rcI < rotCards.length; rcI++) {
                var resRot = extractRotCardBB(rotCards[rcI]);
                if (resRot.body) {
                    parts.push("[b]" + escapeBB(resRot.title) + "[/b]\n" + resRot.body);
                }
            }
        } else if (config.kind === "home-away") {
            var splitCols = panel.querySelectorAll(".sh-cc-split-grid > div");
            var haRows = [];
            for (var ha = 0; ha < splitCols.length; ha++) {
                var splitTitle = nodeText(splitCols[ha].querySelector(".sh-cc-subtitle"));
                var splitRec = nodeText(splitCols[ha].querySelector(".sh-cc-record"));
                var subStats = [];
                var sRowsHA = splitCols[ha].querySelectorAll(".sh-cc-stat-row");
                for (var hsr = 0; hsr < sRowsHA.length; hsr++) {
                    subStats.push(nodeText(sRowsHA[hsr].querySelector("span")) + ": " + nodeText(sRowsHA[hsr].querySelector("strong")));
                }
                haRows.push({
                    cells: [splitTitle, splitRec, subStats.join(" · ")]
                });
            }
            if (haRows.length) parts.push(buildBBTable(["Split", "Record", "Averages"], haRows, "cc"));
        } else if (config.kind === "first-five") {
            var ffBB = extractFirstFiveBB(panel);
            if (ffBB) parts.push(ffBB);
        } else if (config.kind === "last-five") {
            var lfBB = extractLastFiveBB(panel);
            if (lfBB) parts.push(lfBB);
        } else if (config.kind === "pregame-suite") {
            var suiteHeadEl = panel.querySelector(".sh-pi-suite-header > div");
            if (suiteHeadEl) title = nodeText(suiteHeadEl) || title;
            var suiteCards = panel.querySelectorAll(".sh-pi-suite-card");
            for (var scI = 0; scI < suiteCards.length; scI++) {
                var suiteRes = extractSuiteCardBB(suiteCards[scI]);
                if (suiteRes.body) {
                    parts.push("[b]" + escapeBB(suiteRes.title) + "[/b]\n" + suiteRes.body);
                }
            }
        } else {
            var tables = panel.querySelectorAll("table");
            for (var gt = 0; gt < tables.length; gt++) {
                var gbb = tableElementToBB(tables[gt], "cc");
                if (gbb) parts.push(gbb);
            }

            if (!parts.length) {
                var contentEl = panel.querySelector(".sh-cc-section-content, .sh-pi-content") || panel;
                var blocks = contentEl.querySelectorAll("h3, h4, p, li, article, .sh-cc-pregame-row, .sh-cc-overview-row");
                if (blocks.length) {
                    var bLines = [];
                    for (var bi = 0; bi < blocks.length; bi++) {
                        if (blocks[bi].querySelector("p, li, h4")) continue;
                        var btTxt = nodeText(blocks[bi]);
                        if (btTxt) {
                            var isLi = blocks[bi].tagName === "LI";
                            bLines.push((isLi ? "• " : "") + escapeBB(btTxt));
                        }
                    }
                    if (bLines.length) parts.push(bLines.join("\n\n"));
                }
                if (!parts.length) {
                    var raw = nodeText(contentEl);
                    if (raw) parts.push(escapeBB(raw));
                }
            }
        }

        if (!parts.length) return "";
        return wrapBBPost(title, subtitle, parts.join("\n\n"), "cc", id);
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
                    '<button type="button" class="shdq-copy-btn shdq-copy-btn--cc shdq-copy-btn--inline shdq-modal__copy">Select &amp; Copy</button>' +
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
       BUTTON CREATION & ATTACHMENT
    -------------------------------------------------- */

    function createCopyButton(theme, ownerId, onClick, label, isSub) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = (isSub ? SUB_BUTTON_CLASS + " " + SUB_BUTTON_CLASS + "--" + theme : BUTTON_CLASS + " " + BUTTON_CLASS + "--" + theme);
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

    function hasRealContent(container) {
        if (!container) return false;
        if (container.style && container.style.display === "none") return false;
        if (container.querySelector(".sh-ls-loading")) return false;
        var text = cleanText(container.textContent);
        if (!text) return false;
        if (/^(loading|connecting|no .* available|waiting for)/i.test(text) && text.length < 90) {
            return false;
        }
        return true;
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
                    var btn = createCopyButton("metro", "", function (button) {
                        var bb = extractMetroLeaderCardBB(card, false);
                        if (bb) {
                            copyText(wrapBBPost("METRO PLAYER LEADERS — " + title, s2Note, bb, "metro", "metro-section-2"), button);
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
                    var btn = createCopyButton("metro", "", function (button) {
                        var bb = extractMetroSienaCardBB(card);
                        if (bb) {
                            copyText(wrapBBPost("SIENA TEAM STATISTICS — " + title, s3Note, bb, "metro", "metro-section-3"), button);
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
                    var btn = createCopyButton("metro", "", function (button) {
                        var bb = extractMetroTeamRankCardBB(rc, false);
                        if (bb) {
                            copyText(wrapBBPost("MAAC TEAM RANKINGS — " + title, s5Note, bb, "metro", "metro-section-5"), button);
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
                    var btn = createCopyButton("metro", "", function (button) {
                        var tables = outlet.querySelectorAll("table");
                        var parts = [];
                        for (var t = 0; t < tables.length; t++) {
                            var bb = tableElementToBB(tables[t], "metro");
                            if (bb) parts.push(bb);
                        }
                        if (parts.length) {
                            copyText(wrapBBPost("PRESEASON PREDICTION ACCURACY — " + oTitle, "Metro Center", parts.join("\n\n"), "metro", "metro-section-9"), button);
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
                var btn = createCopyButton("metro", sid, function (button) {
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

    function attachCommandCenterSubButtons(root) {
        var matchup = getCCMatchupSubtitle();

        // 1. Period Stats cards
        var periodCards = root.querySelectorAll("#sh-command-period-stats .sh-cc-period-card");
        for (var pc = 0; pc < periodCards.length; pc++) {
            (function (card) {
                var head = card.querySelector(".sh-cc-period-heading");
                if (!head || head.querySelector("." + SUB_BUTTON_CLASS)) return;
                var title = nodeText(head) || "PERIOD STATS";
                var btn = createCopyButton("cc", "", function (btnEl) {
                    var tbl = card.querySelector("table");
                    if (tbl) copyText(wrapBBPost(title, matchup, tableElementToBB(tbl, "cc"), "cc", "sh-command-period-stats"), btnEl);
                }, "Copy", true);
                head.appendChild(btn);
            })(periodCards[pc]);
        }

        // 2. Game Leaders team blocks
        var leaderTeams = root.querySelectorAll("#sh-command-game-leaders .sh-cc-leader-team");
        for (var lt = 0; lt < leaderTeams.length; lt++) {
            (function (teamBlock) {
                var head = teamBlock.querySelector(".sh-cc-leader-heading");
                if (!head || head.querySelector("." + SUB_BUTTON_CLASS)) return;
                var btn = createCopyButton("cc", "", function (btnEl) {
                    var res = extractCCLeaderTeamBB(teamBlock);
                    if (res.table) copyText(wrapBBPost(res.title + " — GAME LEADERS", matchup, res.table, "cc", "sh-command-game-leaders"), btnEl);
                }, "Copy", true);
                head.appendChild(btn);
            })(leaderTeams[lt]);
        }

        // 3. Player Box Score team blocks (12 selected columns including +/-)
        var playerGroups = root.querySelectorAll("#sh-command-player-stats .sh-cc-player-group, #sh-command-player-stats .sh-cc-box-team");
        for (var pg = 0; pg < playerGroups.length; pg++) {
            (function (grp) {
                var head = grp.querySelector(".sh-cc-subtitle, .sh-cc-box-header, h3, h4");
                if (!head || head.querySelector("." + SUB_BUTTON_CLASS)) return;
                var title = nodeText(head) || "PLAYER BOX SCORE";
                var btn = createCopyButton("cc", "", function (btnEl) {
                    var tbl = grp.querySelector("table");
                    if (tbl) copyText(wrapBBPost(title + " — BOX SCORE", matchup, boxScoreTableToBB(tbl), "cc", "sh-command-player-stats"), btnEl);
                }, "Copy", true);
                head.appendChild(btn);
            })(playerGroups[pg]);
        }

        // 4. Team Statistics categories (sub-section copy ONLY; top-level button omitted)
        var statCats = root.querySelectorAll("#sh-command-team-stats .sh-cc-stat-category");
        for (var scCat = 0; scCat < statCats.length; scCat++) {
            (function (cat) {
                var head = cat.querySelector("h3");
                if (!head || head.querySelector("." + SUB_BUTTON_CLASS)) return;
                var title = nodeText(head) || "TEAM STATISTICS";
                var btn = createCopyButton("cc", "", function (btnEl) {
                    var rows = [];
                    var sRows = cat.querySelectorAll(".sh-cc-stat-row");
                    for (var sr = 0; sr < sRows.length; sr++) {
                        rows.push({
                            cells: [
                                nodeText(sRows[sr].querySelector("span")),
                                nodeText(sRows[sr].querySelector("strong"))
                            ]
                        });
                    }
                    if (!rows.length) {
                        var tbl = cat.querySelector("table");
                        if (tbl) {
                            copyText(wrapBBPost("TEAM STATISTICS — " + title, matchup, tableElementToBB(tbl, "cc"), "cc", "sh-command-team-stats"), btnEl);
                            return;
                        }
                    }
                    if (rows.length) {
                        copyText(wrapBBPost("TEAM STATISTICS — " + title, matchup, buildBBTable(["Statistic", "Teams"], rows, "cc"), "cc", "sh-command-team-stats"), btnEl);
                    }
                }, "Copy", true);
                head.appendChild(btn);
            })(statCats[scCat]);
        }

        // 5. Stat Comparison sub-cards: Pre-Game Four Factors & Shot Profile
        var ffWrap = root.querySelector("#sh-command-stat-comparison .sh-stat-ff-wrap");
        if (ffWrap) {
            ffWrap.classList.add("shdq-cc-subhost");
            var ffHead = ffWrap.querySelector(".sh-stat-ff-head");
            if (ffHead && !ffHead.querySelector("." + SUB_BUTTON_CLASS)) {
                var ffBtn = createCopyButton("cc", "", function (btn) {
                    var tbl = ffWrap.querySelector("table");
                    if (tbl) copyText(wrapBBPost("PRE-GAME FOUR FACTORS & SHOT PROFILE", matchup, tableElementToBB(tbl, "cc"), "cc", "sh-command-stat-comparison"), btn);
                }, "Copy", true);
                ffHead.appendChild(ffBtn);
            }
        }

        // 6. Stat Comparison sub-cards: Matchup Breakdown AND Matchup Advantages
        var breakdowns = root.querySelectorAll("#sh-command-stat-comparison .sh-breakdown");
        for (var b = 0; b < breakdowns.length; b++) {
            (function (bd) {
                if (bd.querySelector("." + SUB_BUTTON_CLASS)) return;
                bd.classList.add("shdq-cc-subhost");
                var bdTitleEl = bd.querySelector(".sh-stat-title");
                var bdTitle = nodeText(bdTitleEl) || "MATCHUP ANALYSIS";
                var bdBtn = createCopyButton("cc", "", function (btn) {
                    var bb = extractBreakdownBlockBB(bd);
                    if (bb) copyText(wrapBBPost(bdTitle, matchup, bb, "cc", "sh-command-stat-comparison"), btn);
                }, "Copy", true);
                if (bdTitleEl && bdTitleEl.parentNode === bd) {
                    bd.insertBefore(bdBtn, bdTitleEl.nextSibling);
                } else {
                    bd.appendChild(bdBtn);
                }
            })(breakdowns[b]);
        }

        // 7. Players to Watch per-team blocks
        var pwTeams = root.querySelectorAll("#sh-command-players-to-watch .sh-pw-team");
        for (var pw = 0; pw < pwTeams.length; pw++) {
            (function (teamEl) {
                if (teamEl.querySelector("." + SUB_BUTTON_CLASS)) return;
                teamEl.classList.add("shdq-cc-subhost");
                var pwBtn = createCopyButton("cc", "", function (btn) {
                    var res = extractPWTeamBB(teamEl);
                    if (res.table) copyText(wrapBBPost("PLAYERS TO WATCH — " + res.title, matchup, res.table, "cc", "sh-command-players-to-watch"), btn);
                }, "Copy", true);
                var nameHead = teamEl.querySelector(".sh-pw-team-name");
                if (nameHead && nameHead.parentNode === teamEl) {
                    teamEl.insertBefore(pwBtn, nameHead.nextSibling);
                } else {
                    teamEl.appendChild(pwBtn);
                }
            })(pwTeams[pw]);
        }

        // 8. Last Game Rotation per-team cards
        var rotCards = root.querySelectorAll("#sh-command-pregame-rotation .sh-rot-card");
        for (var rc = 0; rc < rotCards.length; rc++) {
            (function (card) {
                var head = card.querySelector(".sh-rot-team-head");
                if (!head || head.querySelector("." + SUB_BUTTON_CLASS)) return;
                var rotBtn = createCopyButton("cc", "", function (btn) {
                    var res = extractRotCardBB(card);
                    if (res.body) copyText(wrapBBPost("LAST GAME ROTATION — " + res.title, matchup, res.body, "cc", "sh-command-pregame-rotation"), btn);
                }, "Copy", true);
                head.appendChild(rotBtn);
            })(rotCards[rc]);
        }

        // 9a. Recent Team Tendencies inside #sh-pregame-last-five
        var tendencies = root.querySelectorAll("#sh-pregame-last-five .sh-pi-recent-tendencies");
        for (var rt = 0; rt < tendencies.length; rt++) {
            (function (tend) {
                if (tend.querySelector("." + SUB_BUTTON_CLASS)) return;
                tend.classList.add("shdq-cc-subhost");
                var tendBtn = createCopyButton("cc", "", function (btn) {
                    var bb = extractRecentTendenciesBB(tend);
                    if (bb) copyText(wrapBBPost("RECENT TEAM TENDENCIES", matchup, bb, "cc", "sh-pregame-last-five"), btn);
                }, "Copy", true);
                var tHead = tend.querySelector(".sh-pi-redesign-heading");
                if (tHead && tHead.parentNode === tend) {
                    tend.insertBefore(tendBtn, tHead.nextSibling);
                } else {
                    tend.appendChild(tendBtn);
                }
            })(tendencies[rt]);
        }

        // 9b. The Rematch Factor inside #sh-pregame-series
        var rematches = root.querySelectorAll("#sh-pregame-series .sh-pi-rematch-insight");
        for (var rm = 0; rm < rematches.length; rm++) {
            (function (rem) {
                if (rem.querySelector("." + SUB_BUTTON_CLASS)) return;
                rem.classList.add("shdq-cc-subhost");
                var rmBtn = createCopyButton("cc", "", function (btn) {
                    var bb = extractRematchFactorBB(rem);
                    if (bb) copyText(wrapBBPost("THE REMATCH FACTOR", matchup, bb, "cc", "sh-pregame-series"), btn);
                }, "Copy", true);
                var rmHead = rem.querySelector(".sh-pi-analysis-kicker");
                if (rmHead && rmHead.parentNode === rem) {
                    rem.insertBefore(rmBtn, rmHead.nextSibling);
                } else {
                    rem.appendChild(rmBtn);
                }
            })(rematches[rm]);
        }

        // 10. Pregame Intelligence Suite sub-panels (Factors, Verdict, Predictor) — pregame only
        var suiteCards = root.querySelectorAll("#sh-pregame-intelligence-suite:not(.sh-pi-is-postgame) .sh-pi-suite-card");
        for (var sc = 0; sc < suiteCards.length; sc++) {
            (function (card) {
                if (card.querySelector("." + SUB_BUTTON_CLASS)) return;
                card.classList.add("shdq-cc-subhost");
                var scBtn = createCopyButton("cc", "", function (btn) {
                    var res = extractSuiteCardBB(card);
                    if (res.body) copyText(wrapBBPost(res.title, matchup, res.body, "cc", "sh-pregame-intelligence-suite"), btn);
                }, "Copy", true);
                var scHead = card.querySelector(".sh-pi-analysis-kicker");
                if (scHead && scHead.parentNode === card) {
                    card.insertBefore(scBtn, scHead.nextSibling);
                } else {
                    card.appendChild(scBtn);
                }
            })(suiteCards[sc]);
        }
    }

    function attachCommandCenterButtons() {
        var root = document.getElementById("sh-command-center");
        if (!root) return;

        for (var i = 0; i < CC_PANELS.length; i++) {
            var cfg = CC_PANELS[i];
            var panel = document.getElementById(cfg.id);
            if (!panel) continue;

            var existing = panel.querySelector("." + BUTTON_CLASS + '[data-shdq-owner="' + cfg.id + '"]');
            if (!hasRealContent(panel)) {
                if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
                continue;
            }
            if (existing) continue;

            panel.classList.add("shdq-cc-host");

            (function (p, c) {
                var btn = createCopyButton("cc", c.id, function (button) {
                    var bb = extractCCPanel(p, c);
                    copyText(bb, button);
                }, "Copy for Thread", false);

                var kickerRow = p.querySelector(".sh-cc-kicker-row");
                var lsHeading = p.querySelector(".sh-ls-heading");
                var headingBlock = p.querySelector(".sh-pw-title, .sh-stat-title, .sh-pi-heading, .sh-pi-redesign-heading, .sh-pi-suite-header");

                if (kickerRow) {
                    var badge = kickerRow.querySelector(".sh-cc-state-badge");
                    btn.classList.add("shdq-copy-btn--inline");
                    if (badge && badge.parentNode === kickerRow) {
                        kickerRow.insertBefore(btn, badge);
                    } else {
                        kickerRow.appendChild(btn);
                    }
                } else if (lsHeading) {
                    var updated = lsHeading.querySelector(".sh-ls-updated");
                    btn.classList.add("shdq-copy-btn--inline");
                    if (updated && updated.parentNode === lsHeading) {
                        lsHeading.insertBefore(btn, updated);
                    } else {
                        lsHeading.appendChild(btn);
                    }
                } else if (headingBlock && headingBlock.parentNode === p) {
                    p.insertBefore(btn, headingBlock.nextSibling);
                } else {
                    p.appendChild(btn);
                }
            })(panel, cfg);
        }

        attachCommandCenterSubButtons(root);
    }

    function wrapPostTables() {
        if (document.getElementById("metro-center-sections") || document.getElementById("sh-command-center")) {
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
        if (!/^(sh-|metro-section-)/.test(targetId)) {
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

    function scan() {
        attachMetroButtons();
        attachCommandCenterButtons();
        wrapPostTables();
        tryHashDeepLinkScroll();
    }

    function scheduleScan() {
        if (refreshTimer) return;
        refreshTimer = setTimeout(function () {
            refreshTimer = null;
            scan();
        }, 120);
    }

    function initialize() {
        hashScrollStartedAt = Date.now();
        scan();
        var observer = new MutationObserver(scheduleScan);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["style", "class"]
        });
    }

    window.SienaHoopDataQuote = {
        version: VERSION,
        scan: scan,
        extractMetroPanel: extractMetroPanel,
        extractCCPanel: extractCCPanel
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
})();
