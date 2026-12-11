(function () {
    "use strict";

    if (window.SienaHoopDataQuote && window.SienaHoopDataQuote.version === "2.0.0") {
        return;
    }

    var VERSION = "2.0.0";
    var BUTTON_CLASS = "shdq-copy-btn";
    var MODAL_ID = "shdq-fallback-modal";
    var refreshTimer = null;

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

    var CC_PANELS = [
        { id: "sh-command-scoreboard", title: "GAME SCOREBOARD", kind: "scoreboard" },
        { id: "sh-live-situation-panel", title: "LIVE GAME SITUATION", kind: "live-situation" },
        { id: "sh-command-team-stats", title: "TEAM STATISTICS", kind: "cc-team-stats" },
        { id: "sh-command-period-stats", title: "SCORING & SHOOTING BY PERIOD", kind: "tables" },
        { id: "sh-command-game-flow", title: "GAME FLOW", kind: "game-flow" },
        { id: "sh-command-game-leaders", title: "GAME LEADERS", kind: "game-leaders" },
        { id: "sh-command-player-stats", title: "PLAYER BOX SCORE", kind: "player-box" },
        { id: "sh-command-stat-comparison", title: "SIENA VS. OPPONENT — SEASON COMPARISON", kind: "stat-comparison" },
        { id: "sh-command-players-to-watch", title: "PLAYERS TO WATCH", kind: "players-to-watch" },
        { id: "sh-command-pregame-rotations", title: "LAST GAME ROTATION & STARTERS", kind: "rotations" },
        { id: "sh-pregame-keys", title: "THREE KEYS TO VICTORY", kind: "pregame-keys" },
        { id: "sh-pregame-first-five", title: "FIRST FIVE MINUTES", kind: "pregame-first-five" },
        { id: "sh-pregame-series", title: "THE REMATCH FACTOR", kind: "pregame-series" },
        { id: "sh-pregame-last-five", title: "RECENT TEAM TENDENCIES", kind: "pregame-last-five" },
        { id: "sh-pregame-intelligence-suite", title: "SIENAHOOP PREGAME INTELLIGENCE", kind: "pregame-suite" },
        { id: "sh-home-away", title: "HOME & AWAY PERFORMANCE", kind: "home-away" },
        { id: "sh-command-season-results", title: "SEASON OVERVIEW & RECENT FORM", kind: "season-results" }
    ];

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
            "button, svg, .shdq-copy-btn, .metro-section-toggle, .metro-standalone-link, " +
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

    function getThemePalette(theme) {
        if (theme === "metro") {
            return {
                thStyle: "background-color:#003A70;color:#ffffff;padding:6px 10px;border:1px solid #cfd8d3;text-align:left;font-weight:bold;",
                tdStyle: "background-color:#ffffff;color:#17231d;padding:5px 10px;border:1px solid #d9e2dc;",
                tdAltStyle: "background-color:#f4f7f5;color:#17231d;padding:5px 10px;border:1px solid #d9e2dc;",
                tdHighlightStyle: "background-color:#e9f4ee;color:#062F22;padding:5px 10px;border:1px solid #b9d5c6;font-weight:bold;"
            };
        }
        return {
            thStyle: "background-color:#062F22;color:#E8C75A;padding:6px 10px;border:1px solid #cfd8d3;text-align:left;font-weight:bold;",
            tdStyle: "background-color:#ffffff;color:#17231d;padding:5px 10px;border:1px solid #d9e2dc;",
            tdAltStyle: "background-color:#f4f7f5;color:#17231d;padding:5px 10px;border:1px solid #d9e2dc;",
            tdHighlightStyle: "background-color:#eef6e8;color:#062F22;padding:5px 10px;border:1px solid #b9d5c6;font-weight:bold;"
        };
    }

    function buildBBTable(headers, rows, theme, highlightRowCheck) {
        if ((!headers || !headers.length) && (!rows || !rows.length)) {
            return "";
        }
        var pal = getThemePalette(theme);
        var lines = [];
        lines.push('[table style="border-collapse:collapse;width:100%;max-width:780px;margin:6px 0;"][tbody]');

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

    function tableElementToBB(tableEl, theme) {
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

        return buildBBTable(headers, rows, theme);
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
            return url.origin + url.pathname + url.search;
        } catch (e) {
            return window.location.href;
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
       METRO CENTER EXTRACTORS
    -------------------------------------------------- */

    function extractMetroPanel(section) {
        var headingEl = section.querySelector(".metro-section-heading h2");
        var title = headingEl ? cleanText(headingEl.textContent) : "METRO CENTER";
        var noteEl = section.querySelector(".metro-section-note");
        var subtitle = noteEl ? cleanText(noteEl.textContent) : "";
        var id = section.id || "";
        var parts = [];

        if (id === "metro-section-2") {
            var leaderCards = section.querySelectorAll(".metro-leader-card");
            for (var i = 0; i < leaderCards.length; i++) {
                var card = leaderCards[i];
                var catTitle = nodeText(card.querySelector("h3"));
                var rows = [];
                var items = card.querySelectorAll(".metro-leader-row");
                for (var r = 0; r < items.length; r++) {
                    var row = items[r];
                    var info = nodeText(row.querySelector(".metro-player-info")) || nodeText(row);
                    var stat = nodeText(row.querySelector(".metro-player-stat"));
                    if (stat && info.slice(-stat.length) === stat) {
                        info = cleanText(info.slice(0, info.length - stat.length));
                    }
                    rows.push({
                        cells: [String(r + 1), info || "—", stat || "—"],
                        highlight: (row.classList && row.classList.contains("metro-team-rank-siena")) || /siena/i.test(info)
                    });
                }
                if (catTitle) parts.push("[b]" + escapeBB(catTitle) + "[/b]");
                parts.push(buildBBTable(["#", "Player / Team", "Stat"], rows, "metro"));
            }
        } else if (id === "metro-section-3") {
            var statCards = section.querySelectorAll(".metro-siena-stat-card");
            var statRows = [];
            for (var s = 0; s < statCards.length; s++) {
                var sc = statCards[s];
                statRows.push({
                    cells: [
                        nodeText(sc.querySelector(".metro-siena-stat-name")),
                        nodeText(sc.querySelector(".metro-siena-stat-value")),
                        nodeText(sc.querySelector(".metro-siena-stat-rank")) || "—"
                    ]
                });
            }
            if (statRows.length) {
                parts.push(buildBBTable(["Statistic", "Siena", "Rank"], statRows, "metro"));
            }
        } else if (id === "metro-section-5") {
            var rankCards = section.querySelectorAll(".metro-team-rank-card");
            for (var c = 0; c < rankCards.length; c++) {
                var rc = rankCards[c];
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
                        highlight: (rankRow.classList && rankRow.classList.contains("metro-team-rank-siena")) || /siena/i.test(nodeText(rankRow))
                    });
                }
                if (rTitle) parts.push("[b]" + escapeBB(rTitle) + "[/b]");
                parts.push(buildBBTable(["#", "Team", "Value"], rRows, "metro"));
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
        } else if (id === "metro-section-7") {
            var children = section.querySelectorAll(".metro-games-subheading, .metro-games-grid");
            for (var g = 0; g < children.length; g++) {
                var child = children[g];
                if (child.classList.contains("metro-games-subheading")) {
                    parts.push("[b]" + escapeBB(nodeText(child)) + "[/b]");
                } else {
                    var gameCards = child.querySelectorAll(".metro-game-card");
                    var gRows = [];
                    for (var gc = 0; gc < gameCards.length; gc++) {
                        var gameCard = gameCards[gc];
                        var teams = gameCard.querySelectorAll(".metro-game-team");
                        var status = nodeText(gameCard.querySelector(".metro-game-status")) || "—";
                        var lineParts = [];
                        for (var tm = 0; tm < teams.length; tm++) {
                            var tName = nodeText(teams[tm].querySelector(".metro-game-team-name"));
                            var tScore = nodeText(teams[tm].querySelector(".metro-game-score"));
                            lineParts.push(tScore ? (tName + " " + tScore) : tName);
                        }
                        gRows.push({
                            cells: [lineParts.join(" vs. "), status],
                            highlight: gameCard.classList.contains("metro-game-siena") || /siena/i.test(lineParts.join(" "))
                        });
                    }
                    if (gRows.length) {
                        parts.push(buildBBTable(["Matchup", "Status"], gRows, "metro"));
                    }
                }
            }
        } else if (id === "metro-section-9") {
            var outlets = section.querySelectorAll(".metro-prediction-outlet");
            if (outlets.length) {
                for (var o = 0; o < outlets.length; o++) {
                    var oHead = nodeText(outlets[o].querySelector("h3, h4"));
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
       COMMAND CENTER EXTRACTORS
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
                    highlight: /siena/i.test(tName)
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
                    highlight: /siena/i.test(team)
                });
            }
            if (lsRows.length) {
                parts.push(buildBBTable(["Team", "Team Fouls", "Bonus", "Timeouts"], lsRows, "cc"));
            }
            var lastPlay = nodeText(panel.querySelector(".sh-ls-last-play strong"));
            if (lastPlay) {
                parts.push("[b]Last Play:[/b] " + escapeBB(lastPlay));
            }
        } else if (config.kind === "cc-team-stats") {
            var cats = panel.querySelectorAll(".sh-cc-stat-category");
            for (var c = 0; c < cats.length; c++) {
                var catTitle = nodeText(cats[c].querySelector(".sh-cc-stat-category-title"));
                var catTable = cats[c].querySelector("table");
                if (catTitle) parts.push("[b]" + escapeBB(catTitle) + "[/b]");
                if (catTable) parts.push(tableElementToBB(catTable, "cc"));
            }
        } else if (config.kind === "game-flow") {
            var flowStats = panel.querySelectorAll(".sh-cc-flow-stat");
            var flowRows = [];
            for (var f = 0; f < flowStats.length; f++) {
                flowRows.push({
                    cells: [
                        nodeText(flowStats[f].querySelector("span")),
                        nodeText(flowStats[f].querySelector("strong"))
                    ]
                });
            }
            if (flowRows.length) {
                parts.push(buildBBTable(["Game Flow Metric", "Value"], flowRows, "cc"));
            }
            var plays = panel.querySelectorAll(".sh-cc-flow-timeline .sh-cc-flow-play");
            if (plays.length) {
                var recentLines = [];
                var start = Math.max(0, plays.length - 8);
                for (var p = start; p < plays.length; p++) {
                    var time = nodeText(plays[p].querySelector(".sh-cc-flow-time"));
                    var det = nodeText(plays[p].querySelector(".sh-cc-flow-detail"));
                    var sc = nodeText(plays[p].querySelector(".sh-cc-flow-score"));
                    if (det) {
                        recentLines.push("• [" + escapeBB(time) + "] " + escapeBB(det) + (sc ? " (" + escapeBB(sc) + ")" : ""));
                    }
                }
                if (recentLines.length) {
                    parts.push("[b]Latest Scoring Plays[/b]\n" + recentLines.join("\n"));
                }
            }
        } else if (config.kind === "game-leaders") {
            var leaderTeams = panel.querySelectorAll(".sh-cc-leader-team");
            for (var lt = 0; lt < leaderTeams.length; lt++) {
                var lName = nodeText(leaderTeams[lt].querySelector(".sh-cc-leader-heading"));
                var items = leaderTeams[lt].querySelectorAll(".sh-cc-leader-item");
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
                if (lName) parts.push("[b]" + escapeBB(lName) + "[/b]");
                if (lRows.length) parts.push(buildBBTable(["Category", "Player", "Stat"], lRows, "cc"));
            }
        } else if (config.kind === "player-box") {
            var groups = panel.querySelectorAll(".sh-cc-player-group, .sh-cc-box-team");
            if (groups.length) {
                for (var g = 0; g < groups.length; g++) {
                    var gHead = nodeText(groups[g].querySelector(".sh-cc-subtitle, .sh-cc-box-header, h3, h4"));
                    var gTable = groups[g].querySelector("table");
                    if (gHead) parts.push("[b]" + escapeBB(gHead) + "[/b]");
                    if (gTable) parts.push(tableElementToBB(gTable, "cc"));
                }
            } else {
                var boxTables = panel.querySelectorAll("table");
                for (var bt = 0; bt < boxTables.length; bt++) {
                    parts.push(tableElementToBB(boxTables[bt], "cc"));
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
            var ffTables = panel.querySelectorAll("table");
            for (var fft = 0; fft < ffTables.length; fft++) {
                parts.push("[b]Pre-Game Four Factors & Shot Profile[/b]");
                parts.push(tableElementToBB(ffTables[fft], "cc"));
            }
        } else if (config.kind === "players-to-watch") {
            var pwTeams = panel.querySelectorAll(".sh-pw-team");
            for (var pw = 0; pw < pwTeams.length; pw++) {
                var pwTeamName = nodeText(pwTeams[pw].querySelector(".sh-pw-team-name"));
                var players = pwTeams[pw].querySelectorAll(".sh-pw-player");
                var pwRows = [];
                for (var pl = 0; pl < players.length; pl++) {
                    var pName = nodeText(players[pl].querySelector(".sh-pw-player-name"));
                    var pPos = nodeText(players[pl].querySelector(".sh-pw-position"));
                    var pStats = [];
                    var spans = players[pl].querySelectorAll(".sh-pw-stat");
                    for (var sp = 0; sp < spans.length; sp++) {
                        pStats.push(nodeText(spans[sp]));
                    }
                    pwRows.push({
                        cells: [pName + (pPos ? " (" + pPos + ")" : ""), pStats.join(" · ")]
                    });
                }
                if (pwTeamName) parts.push("[b]" + escapeBB(pwTeamName) + "[/b]");
                if (pwRows.length) parts.push(buildBBTable(["Player", "Season Averages"], pwRows, "cc"));
            }
        } else if (config.kind === "rotations") {
            var rotCards = panel.querySelectorAll(".sh-rot-card");
            for (var rcI = 0; rcI < rotCards.length; rcI++) {
                var rotHead = nodeText(rotCards[rcI].querySelector(".sh-rot-team-head"));
                if (rotHead) parts.push("[b]" + escapeBB(rotHead) + "[/b]");
                var rotTables = rotCards[rcI].querySelectorAll("table");
                if (rotTables.length) {
                    for (var rt = 0; rt < rotTables.length; rt++) {
                        parts.push(tableElementToBB(rotTables[rt], "cc"));
                    }
                } else {
                    var rotRows = rotCards[rcI].querySelectorAll(".sh-rot-row, li");
                    for (var rrI = 0; rrI < rotRows.length; rrI++) {
                        parts.push("• " + escapeBB(nodeText(rotRows[rrI])));
                    }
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
        } else if (config.kind === "season-results") {
            var gridDivs = panel.querySelectorAll(".sh-cc-record-grid > div");
            var sumParts = [];
            for (var gd = 0; gd < gridDivs.length; gd++) {
                sumParts.push(nodeText(gridDivs[gd].querySelector("span")) + ": [b]" + escapeBB(nodeText(gridDivs[gd].querySelector("strong"))) + "[/b]");
            }
            if (sumParts.length) parts.push(sumParts.join("  |  "));
            var trendRows = panel.querySelectorAll(".sh-cc-trend-row");
            if (trendRows.length) {
                var recentRows = [];
                for (var trI = 0; trI < trendRows.length; trI++) {
                    var opp = nodeText(trendRows[trI].querySelector(".sh-cc-trend-label"));
                    var res = nodeText(trendRows[trI].querySelector("strong"));
                    if (opp || res) {
                        recentRows.push({ cells: [opp || "—", res || "—"] });
                    }
                }
                if (recentRows.length) {
                    parts.push("[b]Recent Games[/b]");
                    parts.push(buildBBTable(["Opponent", "Result"], recentRows, "cc"));
                }
            }
        } else if (config.kind === "pregame-suite") {
            var suiteCards = panel.querySelectorAll(".sh-pi-suite-card");
            for (var scI = 0; scI < suiteCards.length; scI++) {
                var kicker = nodeText(suiteCards[scI].querySelector(".sh-pi-analysis-kicker"));
                if (kicker) parts.push("[b]" + escapeBB(kicker) + "[/b]");
                var factors = suiteCards[scI].querySelectorAll(".sh-pi-factor");
                if (factors.length) {
                    for (var fi = 0; fi < factors.length; fi++) {
                        var fHead = nodeText(factors[fi].querySelector("h4"));
                        var fLvl = nodeText(factors[fi].querySelector(".sh-pi-factor-top span"));
                        var fEdge = nodeText(factors[fi].querySelector(".sh-pi-factor-edge"));
                        var fDesc = nodeText(factors[fi].querySelector("p"));
                        parts.push("• [b]" + escapeBB(fHead) + "[/b]" + (fLvl ? " (" + escapeBB(fLvl) + ")" : "") +
                            (fEdge ? " — " + escapeBB(fEdge) : "") + (fDesc ? "\n  " + escapeBB(fDesc) : ""));
                    }
                } else {
                    var sTables = suiteCards[scI].querySelectorAll("table");
                    if (sTables.length) {
                        for (var stI = 0; stI < sTables.length; stI++) {
                            parts.push(tableElementToBB(sTables[stI], "cc"));
                        }
                    } else {
                        var bodyTxt = cleanText(nodeText(suiteCards[scI]).replace(kicker, ""));
                        if (bodyTxt) parts.push(escapeBB(bodyTxt));
                    }
                }
            }
        } else {
            var tables = panel.querySelectorAll("table");
            for (var gt = 0; gt < tables.length; gt++) {
                var gbb = tableElementToBB(tables[gt], "cc");
                if (gbb) parts.push(gbb);
            }

            if (!parts.length) {
                var cardSelectors = ".sh-pi-key-card, .sh-pi-opening-card article, .sh-pi-trend-team, .sh-pi-rematch-insight";
                var cards = panel.querySelectorAll(cardSelectors);
                if (cards.length) {
                    for (var ci = 0; ci < cards.length; ci++) {
                        var cardTxt = nodeText(cards[ci]);
                        if (cardTxt) parts.push("• " + escapeBB(cardTxt));
                    }
                } else {
                    var contentEl = panel.querySelector(".sh-cc-section-content, .sh-pi-content") || panel;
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
            '<div class="shdq-modal" role="dialog" aria-modal="true" aria-label="Copy BBCode for Thread">' +
            '  <div class="shdq-modal-head">' +
            '    <span>Copy BBCode for Thread</span>' +
            '    <button type="button" class="shdq-modal-close" aria-label="Close">×</button>' +
            "  </div>" +
            '  <p class="shdq-modal-note">Press Ctrl+C (or Cmd+C) to copy, then paste into your ProBoards thread or reply.</p>' +
            '  <textarea class="shdq-modal-text" readonly></textarea>' +
            "</div>";

        var area = overlay.querySelector(".shdq-modal-text");
        area.value = bbcode;

        function close() {
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        }

        overlay.querySelector(".shdq-modal-close").addEventListener("click", close);
        overlay.addEventListener("click", function (e) {
            if (e.target === overlay) close();
        });

        document.body.appendChild(overlay);
        area.focus();
        area.select();
    }

    function flashCopied(btn) {
        if (!btn) return;
        btn.classList.add("is-copied");
        btn.textContent = "Copied!";
        if (btn._shdqTimer) clearTimeout(btn._shdqTimer);
        btn._shdqTimer = setTimeout(function () {
            btn.classList.remove("is-copied");
            btn.textContent = "Copy for Thread";
        }, 2000);
    }

    function copyText(bbcode, btn) {
        if (!bbcode) return;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(bbcode).then(function () {
                flashCopied(btn);
            }).catch(function () {
                if (copyViaTextarea(bbcode)) {
                    flashCopied(btn);
                } else {
                    openFallbackModal(bbcode);
                }
            });
            return;
        }
        if (copyViaTextarea(bbcode)) {
            flashCopied(btn);
        } else {
            openFallbackModal(bbcode);
        }
    }

    /* --------------------------------------------------
       BUTTON ATTACHMENT
    -------------------------------------------------- */

    function createCopyButton(variant, ownerId, onClick) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = BUTTON_CLASS + " " + BUTTON_CLASS + "--" + variant;
        btn.setAttribute("data-shdq-owner", ownerId);
        btn.textContent = "Copy for Thread";
        btn.title = "Copy this panel as clean BBCode for a forum thread";
        btn.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            onClick(btn);
        });
        btn.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.key === " " || event.keyCode === 13 || event.keyCode === 32) {
                event.stopPropagation();
            }
        });
        return btn;
    }

    function hasRealContent(el) {
        if (!el || (el.style && el.style.display === "none")) return false;
        return Boolean(el.querySelector(
            "table, .metro-leader-card, .metro-siena-stat-card, .metro-team-rank-card, " +
            ".metro-siena-rank-card, .metro-game-card, .metro-prediction-outlet, " +
            ".sh-cc-scorecard, .sh-ls-team, .sh-cc-stat-category, .sh-cc-flow-stat, " +
            ".sh-cc-leader-team, .sh-stat-row, .sh-pw-player, .sh-cc-split-grid, " +
            ".sh-cc-record-grid, .sh-pi-factor, .sh-pi-key-card, .sh-pi-opening-card, " +
            ".sh-pi-trend-team, .sh-pi-rematch-insight, .sh-pi-suite-card, .sh-rot-card"
        ));
    }

    function attachMetroButtons() {
        var root = document.getElementById("metro-center-sections");
        if (!root) return;

        var sections = root.querySelectorAll(".metro-section");
        for (var i = 0; i < sections.length; i++) {
            var section = sections[i];
            if (section.classList.contains("metro-data-sources") || section.id === "metro-section-10") {
                continue;
            }
            var heading = section.querySelector(".metro-section-heading");
            if (!heading) continue;
            if (/DATA SOURCES/i.test(heading.textContent || "")) continue;

            var existing = heading.querySelector("." + BUTTON_CLASS);
            if (!hasRealContent(section)) {
                if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
                continue;
            }
            if (existing) continue;

            (function (sec, head) {
                var btn = createCopyButton("metro", sec.id || ("metro-" + i), function (button) {
                    var bb = extractMetroPanel(sec);
                    copyText(bb, button);
                });
                var toggle = head.querySelector(".metro-section-toggle");
                var standaloneLink = head.querySelector(".metro-standalone-link");
                var anchor = toggle || standaloneLink;
                if (anchor && anchor.parentNode === head) {
                    head.insertBefore(btn, anchor);
                } else {
                    head.appendChild(btn);
                }
            })(section, heading);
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
                });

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
    }

    function scan() {
        attachMetroButtons();
        attachCommandCenterButtons();
    }

    function scheduleScan() {
        if (refreshTimer) return;
        refreshTimer = setTimeout(function () {
            refreshTimer = null;
            scan();
        }, 120);
    }

    function initialize() {
        if (!document.getElementById("metro-center-sections") && !document.getElementById("sh-command-center")) {
            return;
        }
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
