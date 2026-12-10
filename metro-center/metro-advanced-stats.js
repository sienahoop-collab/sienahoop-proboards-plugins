(function (window) {
    var CONFIG = {
        advancedStats: "https://script.google.com/macros/s/AKfycbwX2rdZOgfxZUNQ6hPYp2rvAnPxPhd20z9-CiU3w3IezaNYrWLkl1HEOlj1WFJxJuq8/exec"
    };

    var module = {
        install: function (Metro) {
            if (!Metro || Metro._advancedStatsModuleInstalled) {
                return;
            }

            Metro._advancedStatsModuleInstalled = true;
                        var standaloneMatch = (window.location.search || "").match(/[?&]section=([^&]*)/);
            var standaloneKey = standaloneMatch ? standaloneMatch[1] : "";

var standaloneSections = [
    "standings",
    "leaders",
    "siena-stats",
    "comparison",
    "team-rankings",
    "ranking-tracker",
    "games",
    "advanced-stats",
    "prediction-accuracy",
    "data-sources"
];
            Metro.standaloneSection =
                standaloneSections.indexOf(standaloneKey) !== -1
                    ? standaloneKey
                    : "";
            Metro.data.advancedStats = [];
            Metro.data.advancedStatsReady = false;
            Metro.data.advancedStatsError = null;
            Metro.data.advancedStatsMetric = "OffensiveRating";

 Metro.loadAdvancedStats = function () {
    var self = this;

    this.getJSON(CONFIG.advancedStats, function (error, data) {
        if (error) {
            self.data.advancedStatsError = error.message;
        } else if (!data || data.success !== true || !data.teams) {
            self.data.advancedStatsError =
                "Advanced statistics data is unavailable.";
       } else {
    self.data.advancedStats = data.teams;
    self.data.advancedStatsLastUpdated = data.lastUpdated || null;
    self.data.advancedStatsError = null;
}

        self.data.advancedStatsReady = true;
        self.update();
        self.updateAdvancedStatsTimestamp();
    });
};
 
            
Metro.data.predictionAccuracy = null;
Metro.data.predictionAccuracyReady = false;
Metro.data.predictionAccuracyError = null;

Metro.loadPredictionAccuracy = function () {
    var self = this;
    var url = CONFIG.advancedStats +
        "?view=predictionAccuracy";

    if ((!this.data.standings || !this.data.standings.length) &&
        !this.data.standingsReady &&
        typeof this.loadStandings === "function") {
        this.loadStandings();
    }

    this.getJSON(url, function (error, data) {
		if (error) {
            self.data.predictionAccuracyError = error.message;
        } else if (!data || data.success !== true) {
            self.data.predictionAccuracyError =
                "Prediction accuracy data is unavailable.";
        } else {
            self.data.predictionAccuracy = data;
            self.data.predictionAccuracyError = null;
        }

        self.data.predictionAccuracyReady = true;
        self.update();
    });
};

            
            Metro.updateAdvancedStatsTimestamp = function () {
    var element = document.getElementById(
        "metro-advanced-last-updated"
    );

    if (!element) {
        return;
    }

    var timestamp = this.data.advancedStatsLastUpdated;

    if (!timestamp) {
        element.textContent = "Not available";
        return;
    }

    var date = new Date(timestamp);

    if (isNaN(date.getTime())) {
        element.textContent = "Not available";
        return;
    }

    element.textContent = date.toLocaleString("en-US", {
        timeZone: "America/New_York",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short"
    });
};
            
Metro.renderAdvancedStats = function () {
    var html = '';

    html += '<section class="metro-section metro-advanced-stats" id="metro-section-8">';
    html += '<div class="metro-section-heading">';
    html += '<span class="metro-section-number">8</span>';
    html += '<h2>ADVANCED TEAM STATISTICS</h2>';
    html += '</div>';
    html += '<div class="metro-section-content">';

    if (this.data.advancedStatsError) {
        html += '<p class="metro-section-note">';
        html += this.escape(this.data.advancedStatsError);
        html += '</p>';
    } else {
        html += '<div class="metro-advanced-picker">';
        html += '<button type="button" id="metro-advanced-picker-button">';
        html += 'Offensive Rating</button>';
        html += '<div id="metro-advanced-picker-options" style="display:none;">';

        var metrics = [
            ["OffensiveRating", "Offensive Rating"],
            ["DefensiveRating", "Defensive Rating"],
            ["NetRating", "Net Rating"],
            ["Tempo", "Tempo"],
            ["EffectiveFGPct", "Effective Field Goal %"],
            ["TrueShootingPct", "True Shooting %"],
            ["ThreePointRate", "Three-Point Rate"],
            ["FreeThrowRate", "Free Throw Rate"],
            ["OffensiveReboundPct", "Offensive Rebound %"],
            ["DefensiveReboundPct", "Defensive Rebound %"],
            ["TurnoverPct", "Turnover %"],
            ["AssistToTurnoverRatio", "Assist-to-Turnover Ratio"],
            ["OpponentEffectiveFGPct", "Opponent Effective FG %"],
            ["DefensiveTurnoverPct", "Defensive Turnover %"],
            ["OpponentFreeThrowRate", "Opponent Free-Throw Rate"],
            ["PythagoreanWinPct", "Pythagorean Win %"],
            ["ActualWinPct", "Actual Win %"],
            ["LuckRating", "Luck Rating"],
            ["FieldGoalPct", "Field Goal %"],
            ["ThreePointPct", "Three-Point %"],
            ["TwoPointPct", "Two-Point %"],
            ["FreeThrowPct", "Free-Throw %"],
            ["PointsPerGame", "Points Per Game"],
            ["OpponentPointsPerGame", "Opponent Points Per Game"],
            ["AssistsPerGame", "Assists Per Game"],
            ["TurnoversPerGame", "Turnovers Per Game"]
        ];

        var i;

        for (i = 0; i < metrics.length; i++) {
            html += '<button type="button" data-metric="' +
                metrics[i][0] + '">' + metrics[i][1] + '</button>';
        }

        html += '</div></div>';
        html += '<div id="metro-advanced-stats-table">';

        if (!this.data.advancedStatsReady) {
            html += '<p>Loading advanced statistics...</p>';
        } else {
            html += this.renderAdvancedStatsTable();
        }

        html += '</div>';
    }

    html += '</div></section>';

    return html;
};


Metro.normalizePredictionAccuracy = function (rawData) {
    if (!rawData || !Array.isArray(rawData.outlets) || !rawData.outlets.length) {
        return rawData;
    }

    var standings = Array.isArray(this.data && this.data.standings) ? this.data.standings : [];
    if (!standings.length) {
        return rawData;
    }

    function normalizeName(name) {
        return String(name || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
    }

    var rankById = {};
    var rankByName = {};
    var i;

    for (i = 0; i < standings.length; i++) {
        var entry = standings[i] || {};
        var teamObj = entry.team || {};
        var rank = i + 1;
        if (teamObj.id != null) {
            rankById[String(teamObj.id)] = rank;
        }
        [teamObj.location, teamObj.shortDisplayName, teamObj.displayName, teamObj.name].forEach(function (label) {
            var key = normalizeName(label);
            if (key && !rankByName[key]) {
                rankByName[key] = rank;
            }
        });
    }

    var recalculatedOutlets = rawData.outlets.map(function (outlet) {
        var teams = Array.isArray(outlet.teams) ? outlet.teams : [];
        var totalAbs = 0;
        var exactMatches = 0;
        var topFourMatches = 0;
        var validCount = 0;

        var updatedTeams = teams.map(function (team) {
            var idKey = team.teamId != null ? String(team.teamId) : "";
            var nameKey = normalizeName(team.teamName);
            var actualRank = rankById[idKey] != null
                ? rankById[idKey]
                : (rankByName[nameKey] != null ? rankByName[nameKey] : Number(team.actualRank));
            var predictedRank = Number(team.predictedRank);
            var hasBoth = isFinite(predictedRank) && isFinite(actualRank);
            var rankingError = hasBoth ? (predictedRank - actualRank) : team.rankingError;
            var absoluteError = hasBoth ? Math.abs(rankingError) : Number(team.absoluteError);

            if (hasBoth) {
                validCount += 1;
                totalAbs += absoluteError;
                if (predictedRank === actualRank) {
                    exactMatches += 1;
                }
                if (predictedRank <= 4 && actualRank <= 4) {
                    topFourMatches += 1;
                }
            }

            return {
                teamId: team.teamId,
                teamName: team.teamName,
                predictedRank: team.predictedRank,
                actualRank: actualRank,
                rankingError: rankingError,
                absoluteError: absoluteError
            };
        });

        return {
            outlet: outlet.outlet,
            meanAbsoluteRankingError: validCount ? (totalAbs / validCount) : outlet.meanAbsoluteRankingError,
            exactPositionAccuracy: validCount ? ((exactMatches / validCount) * 100) : outlet.exactPositionAccuracy,
            topFourAccuracy: validCount ? topFourMatches : outlet.topFourAccuracy,
            totalRankingError: validCount ? totalAbs : outlet.totalRankingError,
            teams: updatedTeams
        };
    });

    recalculatedOutlets.sort(function (a, b) {
        var meanA = Number(a.meanAbsoluteRankingError);
        var meanB = Number(b.meanAbsoluteRankingError);
        if (isFinite(meanA) && isFinite(meanB) && meanA !== meanB) {
            return meanA - meanB;
        }
        var exactA = Number(a.exactPositionAccuracy);
        var exactB = Number(b.exactPositionAccuracy);
        if (isFinite(exactA) && isFinite(exactB) && exactA !== exactB) {
            return exactB - exactA;
        }
        var topA = Number(a.topFourAccuracy);
        var topB = Number(b.topFourAccuracy);
        if (isFinite(topA) && isFinite(topB) && topA !== topB) {
            return topB - topA;
        }
        return String(a.outlet || "").localeCompare(String(b.outlet || ""));
    });

    return {
        success: rawData.success,
        snapshotId: rawData.snapshotId,
        snapshotDate: rawData.snapshotDate,
        season: rawData.season,
        outletCount: rawData.outletCount,
        teamCount: rawData.teamCount,
        outlets: recalculatedOutlets,
        methodology: rawData.methodology
    };
};

Metro.renderPredictionAccuracy = function () {
    var html = '';
    var data = this.normalizePredictionAccuracy(this.data.predictionAccuracy);
    var waitingForStandings = !this.data.standingsReady &&
        typeof this.loadStandings === "function" &&
        (!this.standaloneSection || this.standaloneSection === "prediction-accuracy");
    var ready = this.data.predictionAccuracyReady && !waitingForStandings;
    var error = this.data.predictionAccuracyError;
	

    function safeText(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function numberValue(value, decimals) {
        var n = Number(value);
        return isFinite(n) ? n.toFixed(decimals) : "—";
    }

    function percentage(value) {
        var n = Number(value);

        if (!isFinite(n)) return "—";

        if (Math.abs(n) <= 1) {
            n = n * 100;
        }

        return n.toFixed(1) + "%";
    }

    html += '<section class="metro-section" id="metro-section-9">';
    html += '<div class="metro-section-heading">';
    html += '<span class="metro-section-number">9</span>';
    html += '<h2>PRESEASON PREDICTION ACCURACY</h2>';
    html += '</div>';
    html += '<div class="metro-section-content">';
    html += '<p>Comparing preseason Metro Conference predictions ';
    html += 'against actual conference standings.</p>';

    if (!ready) {
        html += '<div id="metro-prediction-accuracy-content">';
        html += '<p>Loading prediction accuracy...</p>';
        html += '</div>';
    } else if (error) {
        html += '<div id="metro-prediction-accuracy-content">';
        html += '<p>Unable to load prediction accuracy: ';
        html += safeText(error) + '</p>';
        html += '</div>';
    } else if (!data || !data.outlets || !data.outlets.length) {
        html += '<div id="metro-prediction-accuracy-content">';
        html += '<p>No prediction accuracy snapshot is available yet.</p>';
        html += '</div>';
    } else {
        html += '<div id="metro-prediction-accuracy-content">';

        html += '<p><strong>Season:</strong> ';
        html += safeText(data.season) + '</p>';

        if (data.snapshotDate) {
            html += '<p><strong>Latest snapshot:</strong> ';
            html += safeText(String(data.snapshotDate).substring(0, 10));
            html += '</p>';
        }

        html += '<div class="metro-table-wrap">';
        html += '<table class="metro-table">';
        html += '<thead><tr>';
        html += '<th>Rank</th>';
        html += '<th>Prediction Outlet</th>';
        html += '<th>Mean Error</th>';
        html += '<th>Exact Position</th>';
        html += '<th>Top-Four Hits</th>';
        html += '<th>Total Error</th>';
        html += '</tr></thead><tbody>';

        data.outlets.forEach(function (outlet, index) {
            html += '<tr>';
            html += '<td>' + (index + 1) + '</td>';
            html += '<td>' + safeText(outlet.outlet) + '</td>';
            html += '<td>' + numberValue(
                outlet.meanAbsoluteRankingError, 2
            ) + '</td>';
            html += '<td>' + percentage(
                outlet.exactPositionAccuracy
            ) + '</td>';
            html += '<td>' + numberValue(
                outlet.topFourAccuracy, 0
            ) + '</td>';
            html += '<td>' + numberValue(
                outlet.totalRankingError, 0
            ) + '</td>';
            html += '</tr>';
        });

        html += '</tbody></table></div>';

        html += '<h3>TEAM-BY-TEAM COMPARISONS</h3>';
        html += '<p>Expand an outlet to compare its preseason ';
        html += 'predictions with the latest conference standings.</p>';

        data.outlets.forEach(function (outlet) {
            html += '<details class="metro-prediction-outlet">';
            html += '<summary><strong>' + safeText(outlet.outlet);
            html += '</strong> — Mean error: ';
            html += numberValue(outlet.meanAbsoluteRankingError, 2);
            html += '</summary>';

            html += '<div class="metro-table-wrap">';
            html += '<table class="metro-table">';
            html += '<thead><tr>';
            html += '<th>Team</th>';
            html += '<th>Predicted</th>';
            html += '<th>Actual</th>';
            html += '<th>Ranking Error</th>';
            html += '</tr></thead><tbody>';

            (outlet.teams || []).forEach(function (team) {
                html += '<tr>';
                html += '<td>' + safeText(team.teamName) + '</td>';
                html += '<td>' + numberValue(team.predictedRank, 0) + '</td>';
                html += '<td>' + numberValue(team.actualRank, 0) + '</td>';
                html += '<td>' + numberValue(team.rankingError, 0) + '</td>';
                html += '</tr>';
            });

            html += '</tbody></table></div>';
            html += '</details>';
        });

        
if (data.methodology && data.methodology.length) {
    html += '<details class="metro-prediction-methodology">';
    html += '<summary><strong>HOW THE ACCURACY METRICS ARE CALCULATED</strong></summary>';
    html += '<div class="metro-prediction-methodology-content">';

    data.methodology.forEach(function (item) {
        html += '<div class="metro-prediction-method-card">';

        html += '<h4>';
        html += safeText(item.Metric);
        html += ' — HOW IT IS CALCULATED';
        html += '</h4>';

        if (item.Formula) {
            html += '<p><strong>Formula:</strong> ';
            html += safeText(item.Formula);
            html += '</p>';
        }

        if (item.Definition) {
            html += '<p>';
            html += safeText(item.Definition);
            html += '</p>';
        }

        if (item.Interpretation) {
            html += '<p><strong>Interpretation:</strong> ';
            html += safeText(item.Interpretation);
            html += '</p>';
        }

        html += '</div>';
    });

    html += '</div></details>';
}

        html += '</div>';
    }

    html += '</div></section>';

    return html;
};

            
 Metro.renderAdvancedStatsTable = function () {
    var teams = this.data.advancedStats || [];
    var metric = this.data.advancedStatsMetric || "OffensiveRating";

    var settings = {
        OffensiveRating: {
            label: "Offensive Rating",
            rank: "OffensiveRatingRank",
            decimals: 1,
            suffix: "",
            formula: "Points ÷ Estimated Possessions × 100.",
			explanation: "Measures points scored per 100 estimated team possessions. Higher is better."
        },
        DefensiveRating: {
            label: "Defensive Rating",
            rank: "DefensiveRatingRank",
            decimals: 1,
            suffix: "",
            formula: "Opponent Points ÷ Opponent Estimated Possessions × 100.",
			explanation: "Measures points allowed per 100 estimated opponent possessions. Lower is better."
        },
        NetRating: {
            label: "Net Rating",
            rank: "NetRatingRank",
            decimals: 1,
            suffix: "",
            formula: "Offensive Rating minus Defensive Rating.",
            explanation: "Measures overall efficiency differential."
        },
        Tempo: {
            label: "Tempo",
            rank: "TempoRank",
            decimals: 1,
            suffix: "",
			formula: "Estimated Possessions ÷ Total Game Minutes × 40.",
			explanation: "Estimates possessions per 40 minutes, accounting for overtime when applicable. Higher indicates a faster pace, not necessarily better performance."
        },
        EffectiveFGPct: {
            label: "Effective Field Goal %",
            rank: "EffectiveFGPctRank",
            decimals: 1,
            suffix: "%",
            formula: "(FGM + 0.5 × 3PM) / FGA × 100.",
            explanation: "Adjusts field goal percentage for the added value of three-pointers."
        },
        TrueShootingPct: {
            label: "True Shooting %",
            rank: "TrueShootingPctRank",
            decimals: 1,
            suffix: "%",
            formula: "PTS / (2 × (FGA + 0.44 × FTA)) × 100.",
            explanation: "Measures scoring efficiency while accounting for free throws."
        },
        ThreePointRate: {
            label: "Three-Point Rate",
            rank: "ThreePointRateRank",
            decimals: 1,
            suffix: "%",
            formula: "3PA / FGA × 100.",
            explanation: "Measures the share of field goal attempts taken from three-point range."
        },
        FreeThrowRate: {
            label: "Free Throw Rate",
            rank: "FreeThrowRateRank",
            decimals: 1,
            suffix: "%",
            formula: "FTA / FGA × 100.",
            explanation: "Measures free throw attempts relative to field goal attempts."
        },
        OffensiveReboundPct: {
            label: "Offensive Rebound %",
            rank: "OffensiveReboundPctRank",
            decimals: 1,
            suffix: "%",
            formula: "ORB / (ORB + Opponent DRB) × 100.",
            explanation: "Measures the percentage of available offensive rebounds collected."
        },
        DefensiveReboundPct: {
            label: "Defensive Rebound %",
            rank: "DefensiveReboundPctRank",
            decimals: 1,
            suffix: "%",
            formula: "DRB / (DRB + Opponent ORB) × 100.",
            explanation: "Measures the percentage of available defensive rebounds collected."
        },
        TurnoverPct: {
            label: "Turnover %",
            rank: "TurnoverPctRank",
            decimals: 1,
            suffix: "%",
            formula: "ESPN Total Turnovers ÷ Estimated Possessions × 100, where Estimated Possessions = FGA − ORB + Total Turnovers + (0.44 × FTA).",
			explanation: "Measures the percentage of estimated possessions ending in a turnover. Uses ESPN's explicit Total Turnovers value once; Turnovers and TeamTurnovers are not added together. Lower is better."
        },
        AssistToTurnoverRatio: {
            label: "Assist-to-Turnover Ratio",
            rank: "AssistToTurnoverRatioRank",
            decimals: 2,
            suffix: "",
            formula: "Assists ÷ ESPN Total Turnovers.",
            explanation: "Measures assists generated for every turnover committed, using ESPN's explicit Total Turnovers value. Higher is better."
        },
        OpponentEffectiveFGPct: {
            label: "Opponent Effective FG %",
            rank: "OpponentEffectiveFGPctRank",
            decimals: 1,
            suffix: "%",
            formula: "(Opponent FGM + 0.5 × Opponent 3PM) ÷ Opponent FGA × 100.",
            explanation: "Measures opponents' shooting efficiency after accounting for the added value of three-pointers. Lower is better."
        },
        DefensiveTurnoverPct: {
            label: "Defensive Turnover %",
            rank: "DefensiveTurnoverPctRank",
            decimals: 1,
            suffix: "%",
            formula: "Opponent Total Turnovers ÷ Opponent Estimated Possessions × 100.",
            explanation: "Measures the percentage of opponent possessions ending in a turnover. Higher is better."
        },
        OpponentFreeThrowRate: {
            label: "Opponent Free-Throw Rate",
            rank: "OpponentFreeThrowRateRank",
            decimals: 1,
            suffix: "%",
            formula: "Opponent FTA ÷ Opponent FGA × 100.",
            explanation: "Measures opponents' free-throw attempts relative to their field-goal attempts. Lower is better."
        },
        PythagoreanWinPct: {
            label: "Pythagorean Win %",
            rank: "PythagoreanWinPctRank",
            decimals: 1,
            suffix: "%",
            formula: "Points Scored^11.5 ÷ (Points Scored^11.5 + Points Allowed^11.5) × 100.",
            explanation: "Estimates expected winning percentage from points scored and allowed using an 11.5 exponent. Higher is better."
        },
        ActualWinPct: {
            label: "Actual Win %",
            rank: "ActualWinPctRank",
            decimals: 1,
            suffix: "%",
            formula: "Wins ÷ Completed Games × 100.",
            explanation: "Measures actual winning percentage based on completed games. Higher is better."
        },
        LuckRating: {
            label: "Luck Rating",
            rank: "LuckRatingRank",
            decimals: 1,
            suffix: " pp",
            formula: "Actual Win% − Pythagorean Win%.",
            explanation: "Shows the difference between actual and expected winning percentage, in percentage points. Positive values indicate more wins than the scoring margin predicts."
        },
        FieldGoalPct: {
            label: "Field Goal %",
            rank: "FieldGoalPctRank",
            decimals: 1,
            suffix: "%",
            formula: "FGM ÷ FGA × 100.",
            explanation: "Measures the percentage of field-goal attempts made. Higher is better."
        },
        ThreePointPct: {
            label: "Three-Point %",
            rank: "ThreePointPctRank",
            decimals: 1,
            suffix: "%",
            formula: "3PM ÷ 3PA × 100.",
            explanation: "Measures the percentage of three-point attempts made. Higher is better."
        },
        TwoPointPct: {
            label: "Two-Point %",
            rank: "TwoPointPctRank",
            decimals: 1,
            suffix: "%",
            formula: "(FGM − 3PM) ÷ (FGA − 3PA) × 100.",
            explanation: "Measures the percentage of two-point attempts made. Higher is better."
        },
        FreeThrowPct: {
            label: "Free-Throw %",
            rank: "FreeThrowPctRank",
            decimals: 1,
            suffix: "%",
            formula: "FTM ÷ FTA × 100.",
            explanation: "Measures the percentage of free-throw attempts made. Higher is better."
        },
        PointsPerGame: {
            label: "Points Per Game",
            rank: "PointsPerGameRank",
            decimals: 1,
            suffix: "",
            formula: "Points Scored ÷ Games Played.",
            explanation: "Measures average points scored per game. Higher is better."
        },
        OpponentPointsPerGame: {
            label: "Opponent Points Per Game",
            rank: "OpponentPointsPerGameRank",
            decimals: 1,
            suffix: "",
            formula: "Opponent Points Allowed ÷ Games Played.",
            explanation: "Measures average points allowed per game. Lower is better."
        },
        AssistsPerGame: {
            label: "Assists Per Game",
            rank: "AssistsPerGameRank",
            decimals: 1,
            suffix: "",
            formula: "Assists ÷ Games Played.",
            explanation: "Measures average assists per game. Higher is better."
        },
        TurnoversPerGame: {
            label: "Turnovers Per Game",
            rank: "TurnoversPerGameRank",
            decimals: 1,
            suffix: "",
            formula: "ESPN Total Turnovers ÷ Games Played.",
            explanation: "Measures average turnovers per game, using ESPN's explicit Total Turnovers value once. Lower is better."
        }
    };

    var setting = settings[metric] || settings.OffensiveRating;
    var html = "";
    var i;
    var team;
    var value;
    var rank;

    teams = teams.slice();

    teams.sort(function (a, b) {
        return Number(a[setting.rank]) - Number(b[setting.rank]);
    });

    html += '<div class="metro-advanced-table-wrap">';
    html += '<table class="metro-advanced-table">';
    html += '<thead><tr>';
    html += '<th>RANK</th><th>TEAM</th><th>' +
        this.escape(setting.label.toUpperCase()) + '</th>';
    html += '</tr></thead><tbody>';

    for (i = 0; i < teams.length; i++) {
        team = teams[i];
        value = Number(team[metric]);
        rank = Number(team[setting.rank]);

        html += '<tr' +
            (Number(team.TeamID) === 2561 ?
                ' class="metro-advanced-siena"' : '') + '>';
        html += '<td>' + (isFinite(rank) ? rank : '—') + '</td>';
        html += '<td>' + this.escape(team.TeamName) + '</td>';
        html += '<td>' + (isFinite(value) ?
            value.toFixed(setting.decimals) + setting.suffix : '—') + '</td>';
        html += '</tr>';
    }

    html += '</tbody></table></div>';
    html += '<div class="metro-advanced-explanation">';
    html += '<h3>' + this.escape(setting.label) +
        ' — HOW IT IS CALCULATED</h3>';
    html += '<p><strong>Formula:</strong> ' +
        this.escape(setting.formula) + '</p>';
    html += '<p>' + this.escape(setting.explanation) + '</p>';
    html += '<p><strong>Season methodology:</strong> Percentages and rates are calculated from combined season totals, not by averaging individual game percentages or rates.</p>';
    html += '</div>';

    return html;
};
            Metro.bindAdvancedStatsEvents = function () {
    var self = this;
    var pickerButton = document.getElementById("metro-advanced-picker-button");
    var options = document.getElementById("metro-advanced-picker-options");
    var container = document.getElementById("metro-advanced-stats-table");

    if (!pickerButton || !options || !container) {
        return;
    }

    var metricLabels = {
        OffensiveRating: "Offensive Rating",
        DefensiveRating: "Defensive Rating",
        NetRating: "Net Rating",
        Tempo: "Tempo",
        EffectiveFGPct: "Effective Field Goal %",
        TrueShootingPct: "True Shooting %",
        ThreePointRate: "Three-Point Rate",
        FreeThrowRate: "Free Throw Rate",
        OffensiveReboundPct: "Offensive Rebound %",
        DefensiveReboundPct: "Defensive Rebound %",
        TurnoverPct: "Turnover %",
                    AssistToTurnoverRatio: "Assist-to-Turnover Ratio",
            OpponentEffectiveFGPct: "Opponent Effective FG %",
            DefensiveTurnoverPct: "Defensive Turnover %",
            OpponentFreeThrowRate: "Opponent Free-Throw Rate",
            PythagoreanWinPct: "Pythagorean Win %",
            ActualWinPct: "Actual Win %",
            LuckRating: "Luck Rating",
            FieldGoalPct: "Field Goal %",
            ThreePointPct: "Three-Point %",
            TwoPointPct: "Two-Point %",
            FreeThrowPct: "Free-Throw %",
            PointsPerGame: "Points Per Game",
            OpponentPointsPerGame: "Opponent Points Per Game",
            AssistsPerGame: "Assists Per Game",
            TurnoversPerGame: "Turnovers Per Game"
    };

    var selectedMetric = this.data.advancedStatsMetric || "OffensiveRating";

    pickerButton.innerHTML = metricLabels[selectedMetric] || "Offensive Rating";

    if (this.data.advancedStatsReady &&
        !this.data.advancedStatsError &&
        this.data.advancedStats.length) {
        container.innerHTML = this.renderAdvancedStatsTable();
    }

    pickerButton.onclick = function () {
        if (options.style.display === "none") {
            options.style.display = "block";
        } else {
            options.style.display = "none";
        }
    };

    options.onclick = function (event) {
        var target = event.target;

        while (target && target !== options &&
            !target.getAttribute("data-metric")) {
            target = target.parentNode;
        }

        if (!target || target === options) {
            return;
        }

        var metric = target.getAttribute("data-metric");

        if (!metricLabels[metric]) {
            return;
        }

        self.data.advancedStatsMetric = metric;
        pickerButton.innerHTML = metricLabels[metric];
        options.style.display = "none";

        container.innerHTML = self.renderAdvancedStatsTable();
        var section = document.getElementById("metro-section-8");

        if (section) {
            section.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }
    };
};

            
            
/* =========================================
   METRO CENTER — SECTION COLLAPSE
========================================= */

Metro.sectionStorageKey = "sienahoopMetroSectionPrefs2026-27";

Metro.getSectionPreferences = function () {
    var preferences = {};

    try {
        var saved = window.localStorage.getItem(
            this.sectionStorageKey
        );

        if (saved) {
            preferences = JSON.parse(saved) || {};
        }
    } catch (error) {
        preferences = {};
    }

    return preferences;
};

Metro.saveSectionPreferences = function (preferences) {
    try {
        window.localStorage.setItem(
            this.sectionStorageKey,
            JSON.stringify(preferences)
        );
    } catch (error) {
        /* Continue if browser storage is unavailable. */
    }
};

Metro.getSectionHeading = function (section) {
    var children = section.children;
    var i;

    for (i = 0; i < children.length; i++) {
        if (children[i].classList.contains(
            "metro-section-heading"
        )) {
            return children[i];
        }
    }

    return null;
};

/* =========================================
   STANDALONE SECTION LINKS
========================================= */

Metro.applyStandaloneSectionLinks = function () {
    var target = document.getElementById(
        "metro-center-sections"
    );

    if (!target) {
        return;
    }

    var sectionLinks = {
        "metro-section-1": "standings",
        "metro-section-2": "leaders",
        "metro-section-3": "siena-stats",
        "metro-section-4": "comparison",
        "metro-section-5": "team-rankings",
        "metro-section-6": "ranking-tracker",
        "metro-section-7": "games",
"metro-section-8": "advanced-stats",
"metro-section-9": "prediction-accuracy",
"metro-section-10": "data-sources"
    };

    var sections = target.querySelectorAll(".metro-section");
    var i;
    var section;
    var heading;
    var link;
    var sectionKey;

    for (i = 0; i < sections.length; i++) {
        section = sections[i];
        sectionKey = sectionLinks[section.id];

        if (!sectionKey) {
            continue;
        }

heading = this.getSectionHeading(section);

if (!heading) {
    continue;
}

link = heading.querySelector(".metro-standalone-link");

if (!link) {
    link = document.createElement("a");
    link.className = "metro-standalone-link";

    link.addEventListener("click", function (event) {
        event.stopPropagation();
    });

    link.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.keyCode === 13) {
            event.stopPropagation();
        }
    });

    heading.appendChild(link);
}

/* Always refresh the destination using the section's current ID. */

link.href = "/page/metro-center?section=" + sectionKey;
link.target = "_blank";
link.rel = "noopener noreferrer";
link.textContent = "↗";
link.title = "Open this section in a new tab";
link.setAttribute("aria-label", "Open this section in a new tab");
 link.style.cssText =
    "display:inline-flex;" +
    "align-items:center;" +
    "justify-content:center;" +
    "width:30px;" +
    "height:30px;" +
    "margin-left:12px;" +
    "background:#C8102E;" +
    "border:1px solid #C8102E;" +
    "border-radius:4px;" +
    "color:#ffffff;" +
    "font-size:20px;" +
    "font-weight:700;" +
    "line-height:1;" +
    "text-decoration:none;" +
    "cursor:pointer;" +
    "flex:0 0 auto;";
        
        link.addEventListener("click", function (event) {
            event.stopPropagation();
        });

        link.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.keyCode === 13) {
                event.stopPropagation();
            }
        });

        heading.appendChild(link);
    }
};            


/* =========================================
   STANDALONE SECTION DISPLAY
========================================= */

Metro.applyStandaloneSectionView = function () {
    var match = (window.location.search || "").match(/[?&]section=([^&]*)/);
    var sectionKey = match ? match[1] : "";

    if (!sectionKey) {
        return;
    }

    var sectionIds = {
        "standings": "metro-section-1",
        "leaders": "metro-section-2",
        "siena-stats": "metro-section-3",
        "comparison": "metro-section-4",
        "team-rankings": "metro-section-5",
        "ranking-tracker": "metro-section-6",
        "games": "metro-section-7",
"advanced-stats": "metro-section-8",
"prediction-accuracy": "metro-section-9",
"data-sources": "metro-section-10"
    };

    var selectedId = sectionIds[sectionKey];

    if (!selectedId) {
        return;
    }

    var root = document.getElementById("metro-center");
    var sectionsContainer = document.getElementById("metro-center-sections");

    if (!root || !sectionsContainer) {
        return;
    }

    var sections = sectionsContainer.querySelectorAll(".metro-section");
    var selectedSection = document.getElementById(selectedId);
    var i;
    var toggle;

    if (!selectedSection) {
        return;
    }
 
    /* Hide controls that are unnecessary in standalone view. */

    var sectionControls = sectionsContainer.querySelector(
        ".metro-section-controls"
    );

    if (sectionControls) {
        sectionControls.style.display = "none";
    }

    var allToggles = sectionsContainer.querySelectorAll(
        ".metro-section-toggle"
    );

    for (var j = 0; j < allToggles.length; j++) {
        allToggles[j].style.display = "none";
    }

    var allLinks = sectionsContainer.querySelectorAll(
        ".metro-standalone-link"
    );

    for (var k = 0; k < allLinks.length; k++) {
        allLinks[k].style.display = "none";
    }

    for (i = 0; i < sections.length; i++) {
        sections[i].style.display =
            sections[i].id === selectedId ? "" : "none";
    }

    selectedSection.classList.remove("is-collapsed");

    toggle = selectedSection.querySelector(".metro-section-toggle");

    if (toggle) {
        toggle.textContent = "−";
    }

    var status = document.getElementById("metro-center-status");
    var intro = root.querySelector(".metro-center-intro");
    var nav = root.querySelector(".metro-center-nav");

    if (status) {
        status.style.display = "none";
    }

    if (intro) {
        intro.style.display = "none";
    }

    if (nav) {
        nav.style.display = "none";
    }

    var content = root.querySelector(".metro-center-content");
    var backLink = content.querySelector(".metro-standalone-back");

    if (!backLink) {
        backLink = document.createElement("a");
        backLink.className = "metro-standalone-back";
        backLink.href = "/page/metro-center";
        backLink.textContent = "← BACK TO METRO CENTER";

        backLink.style.cssText =
            "display:inline-block;" +
            "margin:0 0 20px;" +
            "padding:9px 13px;" +
            "background:#003A70;" +
            "border:1px solid #C8102E;" +
            "border-radius:4px;" +
            "color:#ffffff;" +
            "font-size:11px;" +
            "font-weight:900;" +
            "letter-spacing:.5px;" +
            "text-decoration:none;";
        
        content.insertBefore(backLink, content.firstChild);
    }
};
                        
Metro.setSectionCollapsed = function (section, collapsed) {
    var heading;
    var toggle;

    if (!section || !section.id) {
        return;
    }

    heading = this.getSectionHeading(section);

    if (!heading) {
        return;
    }

    section.classList.toggle("is-collapsed", collapsed);

    heading.setAttribute(
        "aria-expanded",
        collapsed ? "false" : "true"
    );

    toggle = heading.querySelector(".metro-section-toggle");

    if (toggle) {
        toggle.textContent = collapsed ? "+" : "−";
    }

    var preferences = this.getSectionPreferences();

    preferences[section.id] = collapsed;

    this.saveSectionPreferences(preferences);
};

Metro.applySectionCollapse = function () {
    var target = document.getElementById(
        "metro-center-sections"
    );

    if (!target) {
        return;
    }

    var preferences = this.getSectionPreferences();
    var sections = target.querySelectorAll(".metro-section");
    var i;
    var section;
    var heading;
    var toggle;
    var collapsed;

    /* Add the Expand All and Collapse All controls. */

    var controls = target.querySelector(
    ".metro-section-controls"
);

if (!controls) {
    controls = document.createElement("div");

    controls.className = "metro-section-controls";
    controls.innerHTML =
        '<button type="button" data-section-action="expand">' +
        'EXPAND ALL</button>' +
        '<button type="button" data-section-action="collapse">' +
        'COLLAPSE ALL</button>';

    target.insertBefore(controls, target.firstChild);
}
    
    /* Restore each section's saved preference. */

    for (i = 0; i < sections.length; i++) {
        section = sections[i];
        heading = this.getSectionHeading(section);

        if (!heading) {
            continue;
        }

        collapsed = preferences[section.id] === true;

        section.classList.toggle("is-collapsed", collapsed);

        heading.setAttribute("role", "button");
        heading.setAttribute("tabindex", "0");
        heading.setAttribute(
            "aria-expanded",
            collapsed ? "false" : "true"
        );

        toggle = heading.querySelector(".metro-section-toggle");

        if (!toggle) {
            toggle = document.createElement("span");
            toggle.className = "metro-section-toggle";
            heading.appendChild(toggle);
        }

        toggle.textContent = collapsed ? "+" : "−";
        toggle.setAttribute("aria-hidden", "true");
    }

    this.bindSectionCollapseEvents();
    this.applyStandaloneSectionLinks();
    this.applyStandaloneSectionView();
};

Metro.bindSectionCollapseEvents = function () {
    var target = document.getElementById(
        "metro-center-sections"
    );

    var self = this;

    if (!target || target.metroCollapseEventsBound) {
        return;
    }

    target.addEventListener("click", function (event) {
        var element = event.target;
        var action = null;
        var heading = null;
        var section;
        var sections;
        var preferences;
        var i;

        /* Check for an Expand All / Collapse All click. */

        while (element && element !== target) {
            if (element.getAttribute &&
                element.getAttribute("data-section-action")) {
                action = element.getAttribute("data-section-action");
                break;
            }

            element = element.parentNode;
        }

        if (action) {
            sections = target.querySelectorAll(".metro-section");
            preferences = self.getSectionPreferences();

            for (i = 0; i < sections.length; i++) {
                section = sections[i];

                self.setSectionCollapsed(
                    section,
                    action === "collapse"
                );

                preferences[section.id] = action === "collapse";
            }

            self.saveSectionPreferences(preferences);
            return;
        }

        /* Otherwise, check whether a section heading was clicked. */

        element = event.target;

        while (element && element !== target) {
            if (element.classList &&
                element.classList.contains("metro-section-heading")) {
                heading = element;
                break;
            }

            element = element.parentNode;
        }

        if (!heading) {
            return;
        }

        section = heading.parentNode;

        if (!section.classList.contains("metro-section")) {
            return;
        }

        self.setSectionCollapsed(
            section,
            !section.classList.contains("is-collapsed")
        );
    });

    target.addEventListener("keydown", function (event) {
        var element = event.target;
        var heading = null;
        var section;

        while (element && element !== target) {
            if (element.classList &&
                element.classList.contains("metro-section-heading")) {
                heading = element;
                break;
            }

            element = element.parentNode;
        }

        if (!heading) {
            return;
        }

        if (event.key !== "Enter" &&
            event.key !== " " &&
            event.keyCode !== 13 &&
            event.keyCode !== 32) {
            return;
        }

        event.preventDefault();

        section = heading.parentNode;

        if (!section.classList.contains("metro-section")) {
            return;
        }

        self.setSectionCollapsed(
            section,
            !section.classList.contains("is-collapsed")
        );
    });

    target.metroCollapseEventsBound = true;
};

            
/* Section 10 — Methodology & Data Quality */

Metro.applyMethodologySection = function () {
    var section = document.getElementById("metro-section-10");

    if (!section) {
        return;
    }

    var content = section.querySelector(".metro-section-content");

    if (!content ||
        content.querySelector("#metro-methodology-content")) {
        return;
    }

    var methodology = document.createElement("div");

    methodology.id = "metro-methodology-content";

    methodology.innerHTML =
        '<hr>' +

        '<h3>CALCULATION STANDARDS</h3>' +
        '<ul>' +
            '<li><strong>Season percentages and rates:</strong> Calculated from combined season totals, not by averaging individual game percentages or rates.</li>' +
            '<li><strong>Estimated possessions:</strong> FGA − ORB + Total Turnovers + (0.44 × FTA).</li>' +
            '<li><strong>Offensive Rating:</strong> Points divided by estimated possessions, multiplied by 100.</li>' +
            '<li><strong>Defensive Rating:</strong> Opponent points divided by opponent estimated possessions, multiplied by 100.</li>' +
            '<li><strong>Tempo:</strong> Estimated possessions divided by total game minutes, multiplied by 40. Game minutes include overtime.</li>' +
            '<li><strong>Ranking method:</strong> Competition ranking. Tied teams receive the same rank, and the next rank is skipped.</li>' +
            '<li><strong>Metric direction:</strong> Lower values are better for Defensive Rating, Turnover Percentage, Opponent Effective FG %, Opponent Free-Throw Rate, Opponent Points Per Game, and Turnovers Per Game. Higher values are better for the other ranked metrics. Tempo measures pace, not quality.</li>' +
        '</ul>' +

        '<h3>ADVANCED METRIC DEFINITIONS</h3>' +
        '<p>The formulas, inputs, explanations, and metric interpretations for all 26 advanced statistics are provided in <a href="#metro-section-8">Section 8 — Advanced Team Statistics</a>. Those explanations are the reference for how each metric is calculated.</p>' +

'<h3>METHODOLOGY CHANGE LOG</h3>' +
        '<p><strong>December 10, 2026 — Preseason prediction accuracy standings correction</strong></p>' +
        '<ul>' +
            '<li><strong>Previous method:</strong> Used the raw team order returned by ESPN’s conference standings feed as each team’s actual conference rank.</li>' +
            '<li><strong>Corrected method:</strong> Maps each team’s actual rank from the sorted live conference standings in Section 1 (conference seed, conference win percentage, games behind, and overall win percentage) and recalculates all error metrics and outlet rankings.</li>' +
            '<li><strong>Reason:</strong> ESPN’s standings feed returns teams in ascending worst-to-first order rather than standings order, which temporarily inverted top and bottom teams in Section 9.</li>' +
            '<li><strong>Affected calculations:</strong> Actual conference rank, team ranking errors, Mean Absolute Ranking Error, Exact Position Accuracy, Top-Four Accuracy, Total Ranking Error, and prediction outlet rankings in Section 9.</li>' +
        '</ul>' +
        '<p><strong>November 20, 2026 — Turnover calculation correction</strong></p>' +
		'<ul>' +
            '<li><strong>Previous method:</strong> Turnovers + TeamTurnovers.</li>' +
            '<li><strong>Corrected method:</strong> ESPN explicit TotalTurnovers field, counted once.</li>' +
            '<li><strong>Reason:</strong> The previous method could double-count turnovers already included in ESPN total turnovers.</li>' +
            '<li><strong>Historical correction:</strong> 70 records corrected after all 132 team-game records were checked against ESPN.</li>' +
            '<li><strong>Affected calculations:</strong> Estimated possessions, Offensive Rating, Defensive Rating, Tempo, Turnover Percentage, Assist-to-Turnover Ratio, and rankings dependent on those calculations.</li>' +
        '</ul>' +

        '<h3>DATA COVERAGE &amp; QUALITY</h3>' +
        '<ul>' +
            '<li><strong>Conference coverage:</strong> 13 active Metro teams.</li>' +
            '<li><strong>Completed games audited:</strong> 66 unique ESPN games.</li>' +
            '<li><strong>Team-game statistical records:</strong> 132.</li>' +
            '<li><strong>Missing game records:</strong> 0.</li>' +
            '<li><strong>Duplicate game records:</strong> 0.</li>' +
            '<li><strong>Incomplete team-stat records:</strong> 0.</li>' +
            '<li><strong>Team or game-status mismatches:</strong> 0.</li>' +
            '<li><strong>Incomplete ESPN schedule records:</strong> 0.</li>' +
            '<li><strong>Audit result:</strong> All 13 teams matched their completed ESPN game coverage at the time of the November 20, 2026 audit.</li>' +
        '</ul>' +

        '<h3>KNOWN LIMITATIONS</h3>' +
        '<ul>' +
            '<li>Early-season statistics are based on smaller samples and may change substantially as more games are played.</li>' +
            '<li>Estimated possessions are calculated estimates, not official play-by-play possession counts.</li>' +
            '<li>ESPN is the primary source for game results and team statistics. Changes or corrections to ESPN data may affect subsequent calculations.</li>' +
            '<li>Advanced statistics are recalculated when the automated processor runs. The update timestamp above indicates the last successful advanced-statistics update.</li>' +
        '</ul>';

    content.appendChild(methodology);
};

            
   
/* Preseason Prediction Accuracy section integration */

if (!Metro._predictionAccuracyRenderHookInstalled &&
    typeof Metro.render === "function") {

    var originalMetroRender = Metro.render;

    Metro.render = function () {
        var result = originalMetroRender.apply(this, arguments);

        var target = document.getElementById(
            "metro-center-sections"
        );

        if (!target) {
            return result;
        }

        /* Find the existing Data Sources section. */

        var sections = target.querySelectorAll(".metro-section");
        var dataSources = null;
        var i;
        var heading;

        for (i = 0; i < sections.length; i++) {
            heading = sections[i].querySelector("h2");

          if (sections[i].classList.contains("metro-data-sources")) {
                dataSources = sections[i];
                break;
            }
        }

        /* Move Data Sources to Section 10. */

        if (dataSources) {
            dataSources.id = "metro-section-10";

            var number = dataSources.querySelector(
                ".metro-section-number"
            );

            if (number) {
                number.textContent = "10";
                var sectionHeading = dataSources.querySelector("h2");

if (sectionHeading) {
    sectionHeading.textContent = "METHODOLOGY & DATA QUALITY";
}
            }
        }

                /* Add methodology content to the existing Section 10. */

        this.applyMethodologySection();
        
        /* Insert the new Section 9. */

        if (!document.getElementById("metro-section-9")) {
            var holder = document.createElement("div");
            holder.innerHTML = this.renderPredictionAccuracy();

            var newSection = holder.firstElementChild;

            if (newSection) {
                if (dataSources) {
                    target.insertBefore(newSection, dataSources);
                } else {
                    target.appendChild(newSection);
                }
            }
        }

        /* Update the navigation without changing JS1. */

 
/* Update navigation safely on repeated renders. */

var nav = document.querySelector(
    "#metro-center .metro-center-nav"
);

if (nav) {
    var links = nav.querySelectorAll("a");
    var dataLink = null;
    var predictionLink = null;

    /* Find the two intended links and remove duplicates. */
    for (var i = 0; i < links.length; i++) {
        var linkText = (links[i].textContent || "")
            .replace(/\s+/g, " ")
            .trim();

        if (linkText === "DATA SOURCES" ||
    linkText === "METHODOLOGY & DATA QUALITY") {
            if (!dataLink) {
                dataLink = links[i];
            } else if (links[i].parentNode) {
                links[i].parentNode.removeChild(links[i]);
            }
        }

        if (linkText === "PRESEASON PREDICTION ACCURACY") {
            if (!predictionLink) {
                predictionLink = links[i];
            } else if (links[i].parentNode) {
                links[i].parentNode.removeChild(links[i]);
            }
        }
    }

    /* Update the existing Data Sources link. */
    if (dataLink) {
        dataLink.href = "#metro-section-10";
        dataLink.textContent = "METHODOLOGY & DATA QUALITY";

        /* Create the prediction link only if it doesn't exist. */
        if (!predictionLink) {
            predictionLink = dataLink.cloneNode(true);
        }

        predictionLink.href = "#metro-section-9";
        predictionLink.textContent =
            "PRESEASON PREDICTION ACCURACY";

        /* Keep the prediction link immediately before Data Sources. */
        nav.insertBefore(predictionLink, dataLink);
    }
}

        /* Apply collapse and standalone-link behavior to the new section. */

        if (typeof this.applySectionCollapse === "function") {
            this.applySectionCollapse();
        }
        /* Refresh the Advanced Stats timestamp after rendering. */

        if (typeof this.updateAdvancedStatsTimestamp === "function") {
            this.updateAdvancedStatsTimestamp();
        }
        return result;
    };

    Metro._predictionAccuracyRenderHookInstalled = true;
}
             

if (!Metro.standaloneSection ||
    Metro.standaloneSection === "advanced-stats") {
    Metro.loadAdvancedStats();
}
if (!Metro.standaloneSection ||
    Metro.standaloneSection === "prediction-accuracy") {
    Metro.loadPredictionAccuracy();
}

        }
    };

    window.SienaHoopMetroCenterAdvancedStatsModule = module;
    if (window.SienaHoopMetroCenter) {
        module.install(window.SienaHoopMetroCenter);
    }
})(window);

