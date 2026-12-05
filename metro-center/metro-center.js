(function () {
    var CONFIG = {
        standings: "https://site.web.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?region=us&lang=en&contentorigin=espn&season=2027&group=13&type=0&level=1",
        leaders: "https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byathlete?region=us&lang=en&season=2027&seasontype=2&isqualified=true&limit=50&conference=13&sort=offensive.avgPoints%3Adesc",
        siena: "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/seasons/2027/types/2/teams/2561/statistics/0",
        scoreboard: "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard"
    };

    var Metro = {
        data: {
            standings: [],
            athletes: [],
            sienaStats: [],
            categories: [],
            errors: [],
            comparison: [],
            games: [],
            gameDetails: {},
            expandedGameId: null,
            gamesReady: false,
            comparisonReady: false,
            standingsReady: false,
            athletesReady: false,
            sienaReady: false
        },

        init: function () {
            var self = this;
            var section = this.standaloneSection || "";

            if (!section || section === "standings") {
                this.loadStandings();
            }

            if (!section || section === "leaders") {
                this.loadLeaders(1);
            }

            if (!section || section === "siena-stats") {
                this.loadSienaStats();
            }

            if (
                !section ||
                section === "comparison" ||
                section === "team-rankings" ||
                section === "ranking-tracker"
            ) {
                this.loadComparison();
            }

            if (!section || section === "games") {
                this.loadGames();
            }

            if (!section || section === "games") {
                window.setInterval(function () {
                    self.refreshTodayGames();
                }, 60000);
            }

            if (section === "data-sources") {
                this.update();
            }
        },

        getJSON: function (url, callback) {
            fetch(url)
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error("HTTP " + response.status);
                    }
                    return response.json();
                })
                .then(function (data) {
                    callback(null, data);
                })
                .catch(function (error) {
                    callback(error, null);
                });
        },

        getStandingsStat: function (entry, type) {
            var stats = (entry && entry.stats) ? entry.stats : [];
            var i;

            for (i = 0; i < stats.length; i++) {
                if (stats[i].type === type) {
                    var val = stats[i].value;
                    if (val !== undefined && val !== null && val !== "" && !isNaN(Number(val))) {
                        return Number(val);
                    }
                }
            }

            return null;
        },

        sortStandings: function (entries) {
            var self = this;

            return (entries || []).slice().sort(function (a, b) {
                var seedA = self.getStandingsStat(a, "playoffseed");
                var seedB = self.getStandingsStat(b, "playoffseed");
                if (seedA !== null && seedB !== null && seedA > 0 && seedB > 0 && seedA !== seedB) {
                    return seedA - seedB;
                }

                var confWinA = self.getStandingsStat(a, "vsconf_winpercent");
                if (confWinA === null) confWinA = self.getStandingsStat(a, "leaguewinpercent");
                var confWinB = self.getStandingsStat(b, "vsconf_winpercent");
                if (confWinB === null) confWinB = self.getStandingsStat(b, "leaguewinpercent");
                confWinA = confWinA !== null ? confWinA : 0;
                confWinB = confWinB !== null ? confWinB : 0;
                if (confWinB !== confWinA) {
                    return confWinB - confWinA;
                }

                var gbA = self.getStandingsStat(a, "vsconf_gamesbehind");
                var gbB = self.getStandingsStat(b, "vsconf_gamesbehind");
                gbA = gbA !== null ? gbA : 0;
                gbB = gbB !== null ? gbB : 0;
                if (gbA !== gbB) {
                    return gbA - gbB;
                }

                var winA = self.getStandingsStat(a, "winpercent");
                var winB = self.getStandingsStat(b, "winpercent");
                winA = winA !== null ? winA : 0;
                winB = winB !== null ? winB : 0;
                if (winB !== winA) {
                    return winB - winA;
                }

                var nameA = (a.team && (a.team.location || a.team.displayName || a.team.name)) || "";
                var nameB = (b.team && (b.team.location || b.team.displayName || b.team.name)) || "";
                return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
            });
        },

        loadStandings: function () {
            var self = this;
            this.getJSON(CONFIG.standings, function (error, data) {
                if (error) {
                    self.data.errors.push("Standings: " + error.message);
                } else {
                    var raw = (data && data.standings && data.standings.entries) ? data.standings.entries : [];
                    self.data.standings = self.sortStandings(raw);
                }
                self.data.standingsReady = true;
                self.update();
            });
        },

        loadLeaders: function (page) {
            var self = this;
            this.getJSON(CONFIG.leaders + "&page=" + page, function (error, data) {
                if (error) {
                    self.data.errors.push("Player leaders: " + error.message);
                    self.data.athletesReady = true;
                    self.update();
                    return;
                }

                var list = data.athletes || [];
                var i;

                for (i = 0; i < list.length; i++) {
                    self.data.athletes.push(list[i]);
                }

                self.data.categories = data.categories || [];

                if (data.pagination && page < data.pagination.pages) {
                    self.loadLeaders(page + 1);
                } else {
                    self.data.athletesReady = true;
                    self.update();
                }
            });
        },

        loadSienaStats: function () {
            var self = this;
            this.getJSON(CONFIG.siena, function (error, data) {
                if (error) {
                    self.data.errors.push("Siena statistics: " + error.message);
                } else {
                    self.data.sienaStats =
                        data.splits && data.splits.categories ?
                        data.splits.categories : [];
                }
                self.data.sienaReady = true;
                self.update();
            });
        },

        loadComparison: function () {
            var self = this;

            var teams = [
                { name: "Siena Saints", id: "2561" },
                { name: "Fairfield Stags", id: "2217" },
                { name: "Sacred Heart Pioneers", id: "2529" },
                { name: "Canisius Golden Griffins", id: "2099" },
                { name: "Quinnipiac Bobcats", id: "2514" },
                { name: "Iona Gaels", id: "314" },
                { name: "Mount St. Mary's", id: "116" },
                { name: "Manhattan Jaspers", id: "2363" },
                { name: "Marist Red Foxes", id: "2368" },
                { name: "Merrimack Warriors", id: "2771" },
                { name: "Rider Broncs", id: "2520" },
                { name: "Niagara Purple Eagles", id: "315" },
                { name: "Saint Peter's Peacocks", id: "2612" }
            ];

            var targets = [
                "Points Per Game",
                "Field Goal Percentage",
                "3-Point Field Goal Percentage",
                "Free Throw Percentage",
                "Rebounds Per Game",
                "Assists Per Game",
                "Steals Per Game",
                "Blocks Per Game",
                "Turnovers Per Game"
            ];

            var requests = [];

            for (var i = 0; i < teams.length; i++) {
                (function (team) {
                    var url =
                        "https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/seasons/2027/types/2/teams/" +
                        team.id + "/statistics/0";

                    var request = fetch(url)
                        .then(function (response) {
                            if (!response.ok) {
                                throw new Error(
                                    team.name + ": HTTP " + response.status
                                );
                            }
                            return response.json();
                        })
                        .then(function (data) {
                            var result = {
                                id: team.id,
                                name: team.name,
                                stats: {}
                            };

                            var categories =
                                data.splits && data.splits.categories ?
                                data.splits.categories : [];

                            for (var c = 0; c < categories.length; c++) {
                                var stats = categories[c].stats || [];

                                for (var s = 0; s < stats.length; s++) {
                                    var stat = stats[s];
                                    var name = stat.displayName || stat.name;

                                    if (targets.indexOf(name) !== -1) {
                                        result.stats[name] = stat.displayValue;
                                    }
                                }
                            }

                            return result;
                        })
                        .catch(function (error) {
                            console.warn(
                                "Metro comparison unavailable:",
                                team.name,
                                error
                            );

                            return {
                                id: team.id,
                                name: team.name,
                                stats: {},
                                failed: true
                            };
                        });

                    requests.push(request);
                })(teams[i]);
            }

            Promise.all(requests).then(function (results) {
                self.data.comparison = results;
                self.data.comparisonReady = true;
                var successful = 0;

                for (var i = 0; i < results.length; i++) {
                    if (!results[i].failed) {
                        successful++;
                    }
                }

                console.log(
                    "Metro comparison teams loaded:",
                    successful,
                    "of",
                    results.length
                );

                if (!successful) {
                    self.data.errors.push(
                        "Metro comparison statistics could not be loaded."
                    );
                }

                if (successful === teams.length) {
                    self.saveSienaRankingSnapshot();
                }
                self.update();
            });
        },

        loadGames: function () {
            var self = this;

            var metroIds = [
                "2561", "2217", "2529", "2099",
                "2514", "314", "116", "2363",
                "2368", "2771", "2520", "315", "2612"
            ];

            var today = new Date();
            var dates = [];

            for (var i = -7; i <= 14; i++) {
                var date = new Date(today);
                date.setDate(today.getDate() + i);

                var year = date.getFullYear();
                var month = String(date.getMonth() + 1);
                var day = String(date.getDate());

                if (month.length < 2) {
                    month = "0" + month;
                }

                if (day.length < 2) {
                    day = "0" + day;
                }

                dates.push("" + year + month + day);
            }

            var requests = [];

            for (var d = 0; d < dates.length; d++) {
                (function (dateString) {
                    var url = CONFIG.scoreboard +
                        "?dates=" + dateString +
                        "&groups=50&limit=500";

                    var timeoutId;

                    var timeout = new Promise(function (resolve) {
                        timeoutId = window.setTimeout(function () {
                            console.warn(
                                "Metro scoreboard request timed out:",
                                dateString
                            );
                            resolve([]);
                        }, 20000);
                    });

                    var request = Promise.race([
                        fetch(url)
                            .then(function (response) {
                                if (!response.ok) {
                                    throw new Error("HTTP " + response.status);
                                }
                                return response.json();
                            })
                            .then(function (data) {
                                var events = data.events || [];

                                return events.filter(function (game) {
                                    var competition =
                                        game.competitions &&
                                        game.competitions[0];

                                    if (!competition || !competition.competitors) {
                                        return false;
                                    }

                                    return competition.competitors.some(
                                        function (team) {
                                            return metroIds.indexOf(team.id) !== -1;
                                        }
                                    );
                                });
                            }),

                        timeout
                    ])
                        .then(function (result) {
                            window.clearTimeout(timeoutId);
                            return result;
                        })
                        .catch(function (error) {
                            window.clearTimeout(timeoutId);

                            console.warn(
                                "Metro scoreboard unavailable for " +
                                dateString,
                                error
                            );

                            return [];
                        });

                    requests.push(request);

                })(dates[d]);
            }

            Promise.all(requests).then(function (results) {
                var games = [];
                var seen = {};

                for (var r = 0; r < results.length; r++) {
                    for (var g = 0; g < results[r].length; g++) {
                        var game = results[r][g];

                        if (!seen[game.id]) {
                            seen[game.id] = true;
                            games.push(game);
                        }
                    }
                }

                games.sort(function (a, b) {
                    return new Date(a.date) - new Date(b.date);
                });

                self.data.games = games;
                self.data.gamesReady = true;

                console.log(
                    "SienaHoop Metro Center: Metro games loaded:",
                    games.length
                );

                self.update();
            });
        },

        refreshTodayGames: function () {
            var self = this;

            var metroIds = [
                "2561", "2217", "2529", "2099",
                "2514", "314", "116", "2363",
                "2368", "2771", "2520", "315", "2612"
            ];

            var today = new Date();
            var year = today.getFullYear();
            var month = String(today.getMonth() + 1);
            var day = String(today.getDate());

            if (month.length < 2) {
                month = "0" + month;
            }

            if (day.length < 2) {
                day = "0" + day;
            }

            var dateString = "" + year + month + day;

            var url = CONFIG.scoreboard +
                "?dates=" + dateString +
                "&groups=50&limit=500";

            fetch(url)
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error("HTTP " + response.status);
                    }
                    return response.json();
                })
                .then(function (data) {
                    var events = data.events || [];
                    var updatedGames = {};
                    var existing = self.data.games || [];

                    for (var i = 0; i < existing.length; i++) {
                        updatedGames[existing[i].id] = existing[i];
                    }

                    for (var e = 0; e < events.length; e++) {
                        var game = events[e];
                        var competition = game.competitions &&
                            game.competitions[0];

                        if (!competition || !competition.competitors) {
                            continue;
                        }

                        var isMetroGame = competition.competitors.some(
                            function (team) {
                                return metroIds.indexOf(team.id) !== -1;
                            }
                        );

                        if (isMetroGame) {
                            updatedGames[game.id] = game;
                        }
                    }

                    var games = [];

                    for (var id in updatedGames) {
                        if (updatedGames.hasOwnProperty(id)) {
                            games.push(updatedGames[id]);
                        }
                    }

                    games.sort(function (a, b) {
                        return new Date(a.date) - new Date(b.date);
                    });

                    self.data.games = games;
                    self.update();

                    console.log(
                        "Metro Center: Today's games refreshed:",
                        dateString
                    );
                })
                .catch(function (error) {
                    console.warn(
                        "Metro live refresh unavailable:",
                        error
                    );
                });
        },

        update: function () {
            var status = document.getElementById("metro-center-status");
            var section = this.standaloneSection || "";
            var ready;

            if (!section) {
                ready =
                    this.data.standingsReady &&
                    this.data.athletesReady &&
                    this.data.sienaReady &&
                    this.data.comparisonReady &&
                    this.data.gamesReady;
            } else if (section === "standings") {
                ready = this.data.standingsReady;
            } else if (section === "leaders") {
                ready = this.data.athletesReady;
            } else if (section === "siena-stats") {
                ready = this.data.sienaReady;
            } else if (
                section === "comparison" ||
                section === "team-rankings" ||
                section === "ranking-tracker"
            ) {
                ready = this.data.comparisonReady;
            } else if (section === "games") {
                ready = this.data.gamesReady;
            } else {
                ready = true;
            }
            if (ready && !this.data.errors.length && !this.data.lastUpdated) this.data.lastUpdated = new Date();
            if (status) {
                if (this.data.errors.length) {
                    status.textContent = "Some data sources reported an error: " +
                        this.data.errors.join(" | ");
                } else if (
                    this.data.standingsReady &&
                    this.data.athletesReady &&
                    this.data.sienaReady &&
                    this.data.comparisonReady &&
                    this.data.gamesReady
                ) {
                    status.textContent = "Metro data retrieved: " +
                        this.data.lastUpdated.toLocaleString("en-US", {
                            timeZone: "America/New_York"
                        });
                } else {
                    status.innerHTML = "Loading Metro Conference data...";
                }
            }

            if (ready) {
                this.render();
            }

        },

        escape: function (value) {
            return String(value === undefined || value === null ? "" : value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        },

        getTeamRecord: function (entry, type) {
            var stats = entry.stats || [];
            var i;
            for (i = 0; i < stats.length; i++) {
                if (stats[i].type === type) {
                    return stats[i].summary ||
                        stats[i].displayValue || "";
                }
            }
            return "—";
        },

        getStreak: function (entry) {
            var stats = entry.stats || [];
            var i;
            for (i = 0; i < stats.length; i++) {
                if (stats[i].type === "streak") {
                    return stats[i].displayValue || "—";
                }
            }
            return "—";
        },

        getAthleteStat: function (athlete, categoryName, statName) {
            var definitions = this.data.categories || [];
            var athleteCategories = athlete.categories || [];
            var definition = null;
            var category = null;
            var i;
            var index;

            for (i = 0; i < definitions.length; i++) {
                if (definitions[i].name === categoryName) {
                    definition = definitions[i];
                    break;
                }
            }

            for (i = 0; i < athleteCategories.length; i++) {
                if (athleteCategories[i].name === categoryName) {
                    category = athleteCategories[i];
                    break;
                }
            }

            if (!definition || !category) {
                return null;
            }

            index = (definition.names || []).indexOf(statName);
            if (index < 0) {
                return null;
            }

            return {
                value: category.values ? category.values[index] : "",
                rank: category.ranks ? category.ranks[index] : ""
            };
        },

        numericValue: function (value) {
            var number = parseFloat(String(value).replace(/[^0-9.-]/g, ""));
            return isNaN(number) ? -1 : number;
        },

        getLeaders: function (category, stat) {
            var results = [];
            var i;

            for (i = 0; i < this.data.athletes.length; i++) {
                var athlete = this.data.athletes[i];
                var statData = this.getAthleteStat(athlete, category, stat);

                if (!statData || statData.value === undefined ||
                    statData.value === null || statData.value === "") {
                    continue;
                }

                results.push({
                    athlete: athlete.athlete || {},
                    value: statData.value,
                    rank: statData.rank
                });
            }

            results.sort(function (a, b) {
                return Metro.numericValue(b.value) -
                    Metro.numericValue(a.value);
            });

            return results.slice(0, 5);
        },

        getStandingsMovement: function () {
            var key = proboards.plugin.key("metro_standings_history");
            var history = key.get() || {};
            var today = new Date();
            var date = today.getFullYear() + "-" +
                ("0" + (today.getMonth() + 1)).slice(-2) + "-" +
                ("0" + today.getDate()).slice(-2);

            var current = {};
            var movement = {};
            var i;

            for (i = 0; i < this.data.standings.length; i++) {
                var entry = this.data.standings[i];
                var teamId = entry.team.id;

                current[teamId] = i + 1;
            }

            if (history.season !== "2026-27" || history.sortVersion !== 2 || !history.positions) {
                for (i = 0; i < this.data.standings.length; i++) {
                    movement[this.data.standings[i].team.id] = 0;
                }

                history.season = "2026-27";
                history.sortVersion = 2;
                history.snapshotDate = date;
                history.positions = current;
                history.movement = movement;

                key.set_new({
                    value: history,
                    success: function () {
                        console.log("Metro Center: Initial standings baseline saved.");
                    },
                    error: function (error) {
                        console.log("Metro Center: History save failed.", error);
                    }
                });

                return movement;
            }

            if (history.snapshotDate === date) {
                return history.movement || {};
            }

            for (i = 0; i < this.data.standings.length; i++) {
                var id = this.data.standings[i].team.id;
                var oldPosition = history.positions[id];
                var newPosition = current[id];

                movement[id] = oldPosition ? oldPosition - newPosition : 0;
            }

            history.season = "2026-27";
            history.sortVersion = 2;
            history.snapshotDate = date;
            history.positions = current;
            history.movement = movement;

            key.set_new({
                value: history,
                success: function () {
                    console.log("Metro Center: Daily standings movement saved.");
                },
                error: function (error) {
                    console.log("Metro Center: History save failed.", error);
                }
            });

            return movement;
        },

        renderStandings: function () {
            var html = "";
            var movement = this.getStandingsMovement();
            var i;

            for (i = 0; i < this.data.standings.length; i++) {
                var entry = this.data.standings[i];
                var team = entry.team || {};

                html +=
                    '<tr>' +
                    '<td class="metro-movement">' +
                    (movement[team.id] > 0
                        ? '<span class="metro-movement-up">&#9650; ' + movement[team.id] + '</span>'
                        : movement[team.id] < 0
                            ? '<span class="metro-movement-down">&#9660; ' + Math.abs(movement[team.id]) + '</span>'
                            : '<span class="metro-movement-none">&mdash;</span>') +
                    '</td>' +
                    '<td class="metro-team-name">' +
                    this.escape(team.location || team.displayName || team.name) +
                    '</td>' +
                    '<td>' + this.escape(this.getTeamRecord(entry, "total")) + '</td>' +
                    '<td>' + this.escape(this.getTeamRecord(entry, "vsconf")) + '</td>' +
                    '<td>' + this.escape(this.getTeamRecord(entry, "home")) + '</td>' +
                    '<td>' + this.escape(this.getTeamRecord(entry, "road")) + '</td>' +
                    '<td>' + this.escape(this.getStreak(entry)) + '</td>' +
                    '</tr>';
            }

            return '<div class="metro-section" id="metro-section-1">' +
                '<div class="metro-section-heading">' +
                '<span>01</span><h2>METRO TEAM STANDINGS</h2>' +
                '</div>' +
                '<p class="metro-section-note">Overall, conference, home and away records for all 13 member schools.</p>' +
                '<div class="metro-table-wrap"><table class="metro-table">' +
                '<thead><tr>' +
                '<th>MOVEMENT</th>' +
                '<th>TEAM</th>' +
                '<th>OVERALL</th>' +
                '<th>CONFERENCE</th>' +
                '<th>HOME</th>' +
                '<th>AWAY</th>' +
                '<th>STREAK</th>' +
                '</tr></thead>' +
                '<tbody>' + html + '</tbody>' +
                '</table></div>' +
                '</div>';
        },

        renderLeaderCard: function (title, category, stat) {
            var leaders = this.getLeaders(category, stat);
            var html = "";
            var i;

            for (i = 0; i < leaders.length; i++) {
                var item = leaders[i];
                var athlete = item.athlete;
                var teamId = String(athlete.teamId || "");
                var isSiena = teamId === "2561";

                var logo = teamId ?
                    "https://a.espncdn.com/i/teamlogos/ncaa/500/" +
                    teamId + ".png" : "";

                var image = logo ?
                    '<img src="' + this.escape(logo) +
                    '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' :
                    '<span class="metro-player-placeholder">M</span>';

                var value = this.numericValue(item.value);
                var formatted = value < 0 ? item.value : value.toFixed(1);

                if (stat === "fieldGoalPct" ||
                    stat === "threePointFieldGoalPct" ||
                    stat === "freeThrowPct") {
                    formatted += "%";
                }

                html +=
                    '<div class="metro-leader-row' +
                    (isSiena ? ' metro-team-rank-siena' : '') + '">' +
                    '<div class="metro-player-image">' + image + '</div>' +
                    '<div class="metro-player-info">' +
                    '<strong>' + this.escape(athlete.displayName || athlete.fullName || "Player") + '</strong>' +
                    '<span>' + this.escape(athlete.teamShortName || athlete.teamName || "") + '</span>' +
                    '</div>' +
                    '<div class="metro-player-stat">' +
                    '<strong>' + this.escape(formatted) + '</strong>' +
                    (item.rank && item.rank !== "-" ?
                        '<span>Rank ' + this.escape(item.rank) + '</span>' : '') +
                    '</div>' +
                    '</div>';
            }

            if (!leaders.length) {
                html = '<p class="metro-empty">No qualified statistics available.</p>';
            }

            return '<div class="metro-leader-card">' +
                '<h3>' + title + '</h3>' + html +
                '</div>';
        },

        renderLeaders: function () {
            return '<div class="metro-section" id="metro-section-2">' +
                '<div class="metro-section-heading">' +
                '<span>02</span><h2>METRO PLAYER LEADERS</h2>' +
                '</div>' +
                '<p class="metro-section-note">Top five qualified players in each statistical category.</p>' +
                '<div class="metro-leader-grid">' +
                this.renderLeaderCard("SCORING", "offensive", "avgPoints") +
                this.renderLeaderCard("REBOUNDING", "general", "avgRebounds") +
                this.renderLeaderCard("ASSISTS", "offensive", "avgAssists") +
                this.renderLeaderCard("STEALS", "defensive", "avgSteals") +
                this.renderLeaderCard("BLOCKS", "defensive", "avgBlocks") +
                this.renderLeaderCard("FIELD GOAL %", "offensive", "fieldGoalPct") +
                this.renderLeaderCard("3-POINT %", "offensive", "threePointFieldGoalPct") +
                this.renderLeaderCard("FREE THROW %", "offensive", "freeThrowPct") +
                '</div>' +
                '</div>';
        },

        renderSienaStats: function () {
            var targets = [
                "Points Per Game",
                "Points Off Turnovers",
                "Points Per Estimated Possession",
                "Field Goal Percentage",
                "2-Point Field Goal Percentage",
                "3-Point Field Goal Percentage",
                "Free Throw Percentage",
                "Average 3-Point Field Goals Made",
                "Average 3-Point Field Goals Attempted",
                "Rebounds Per Game",
                "Offensive Rebounds Per Game",
                "Defensive Rebounds Per Game",
                "Team Rebounds Per Game",
                "Assists Per Game",
                "Turnovers Per Game",
                "Assist To Turnover Ratio",
                "Steals Per Game",
                "Blocks Per Game",
                "Steal To Turnover Ratio",
                "Steal To Foul Ratio",
                "Block To Foul Ratio",
                "Estimated Possessions Per Game",
                "Shooting Efficiency",
                "Scoring Efficiency"
            ];

            var groups = {};
            var i;
            var j;

            for (i = 0; i < this.data.sienaStats.length; i++) {
                var category = this.data.sienaStats[i];
                var stats = category.stats || [];

                for (j = 0; j < stats.length; j++) {
                    var stat = stats[j];
                    var label = stat.displayName || stat.name;

                    if (targets.indexOf(label) !== -1 &&
                        !groups[label]) {
                        groups[label] = {
                            value: stat.displayValue,
                            rank: stat.rankDisplayValue || ""
                        };
                    }
                }
            }

            var sections = [
                {
                    title: "SCORING",
                    items: [
                        { key: "scoring", name: "Points Per Game", label: "Points Per Game" },
                        { name: "Points Off Turnovers", label: "Points Off Turnovers (Season Total)" },
                        { name: "Points Per Estimated Possession", label: "Points Per Estimated Possession" },
                        { name: "Scoring Efficiency", label: "Scoring Efficiency" }
                    ]
                },
                {
                    title: "SHOOTING",
                    items: [
                        { key: "fieldGoal", name: "Field Goal Percentage", label: "Field Goal Percentage", suffix: "%" },
                        { name: "2-Point Field Goal Percentage", label: "2-Point Field Goal Percentage", suffix: "%" },
                        { key: "threePoint", name: "3-Point Field Goal Percentage", label: "3-Point Field Goal Percentage", suffix: "%" },
                        { key: "freeThrow", name: "Free Throw Percentage", label: "Free Throw Percentage", suffix: "%" },
                        { name: "Average 3-Point Field Goals Made", label: "3-Pointers Made Per Game" },
                        { name: "Average 3-Point Field Goals Attempted", label: "3-Pointers Attempted Per Game" }
                    ]
                },
                {
                    title: "REBOUNDING",
                    items: [
                        { key: "rebounds", name: "Rebounds Per Game", label: "Total Rebounds Per Game" },
                        { name: "Offensive Rebounds Per Game", label: "Offensive Rebounds Per Game" },
                        { name: "Defensive Rebounds Per Game", label: "Defensive Rebounds Per Game" },
                        { name: "Team Rebounds Per Game", label: "Team Rebounds Per Game" }
                    ]
                },
                {
                    title: "BALL CONTROL & DEFENSE",
                    items: [
                        { key: "assists", name: "Assists Per Game", label: "Assists Per Game" },
                        { key: "turnovers", name: "Turnovers Per Game", label: "Turnovers Per Game" },
                        { name: "Assist To Turnover Ratio", label: "Assist-to-Turnover Ratio" },
                        { key: "steals", name: "Steals Per Game", label: "Steals Per Game" },
                        { key: "blocks", name: "Blocks Per Game", label: "Blocks Per Game" },
                        { name: "Steal To Turnover Ratio", label: "Steal-to-Turnover Ratio" },
                        { name: "Steal To Foul Ratio", label: "Steal-to-Foul Ratio" },
                        { name: "Block To Foul Ratio", label: "Block-to-Foul Ratio" }
                    ]
                },
                {
                    title: "TEMPO & EFFICIENCY",
                    items: [
                        { name: "Estimated Possessions Per Game", label: "Estimated Possessions Per Game" },
                        { name: "Shooting Efficiency", label: "Shooting Efficiency" }
                    ]
                }
            ];

            var html = "";

            for (i = 0; i < sections.length; i++) {
                var section = sections[i];
                var rows = "";

                for (j = 0; j < section.items.length; j++) {
                    var entry = section.items[j];
                    var item = groups[entry.name];

                    if (!item) {
                        continue;
                    }

                    rows +=
                        '<div class="metro-siena-stat-row">' +
                        '<span class="metro-siena-stat-name">' +
                        this.escape(entry.label) +
                        '</span>' +
                        '<strong class="metro-siena-stat-value">' +
                        this.escape(item.value) +
                        (entry.suffix || '') +
                        '</strong>' +
                        '<span class="metro-siena-stat-rank">' +
                        (item.rank ? this.escape(item.rank) : '') +
                        '</span>' +
                        '</div>';
                }

                if (rows) {
                    html +=
                        '<div class="metro-siena-stat-card">' +
                        '<h3>' + section.title + '</h3>' +
                        rows +
                        '</div>';
                }
            }

            return '<div class="metro-section" id="metro-section-3">' +
                '<div class="metro-section-heading">' +
                '<span>03</span><h2>SIENA TEAM STATISTICS</h2>' +
                '</div>' +
                '<p class="metro-section-note">' +
                'Siena Saints · 2026–27 season · National rankings where available' +
                '</p>' +
                '<div class="metro-siena-grid">' + html + '</div>' +
                '</div>';
        },

        renderComparison: function () {
            var metrics = [
                { name: "Points Per Game", label: "Points Per Game" },
                { name: "Field Goal Percentage", label: "Field Goal Percentage", percent: true },
                { name: "3-Point Field Goal Percentage", label: "3-Point Percentage", percent: true },
                { name: "Free Throw Percentage", label: "Free Throw Percentage", percent: true },
                { name: "Rebounds Per Game", label: "Rebounds Per Game" },
                { name: "Assists Per Game", label: "Assists Per Game" },
                { name: "Steals Per Game", label: "Steals Per Game" },
                { name: "Turnovers Per Game", label: "Turnovers Per Game" }
            ];

            var siena = null;
            var html = "";

            for (var i = 0; i < this.data.comparison.length; i++) {
                if (this.data.comparison[i].id === "2561") {
                    siena = this.data.comparison[i];
                    break;
                }
            }

            if (!siena) {
                return "";
            }

            for (var m = 0; m < metrics.length; m++) {
                var metric = metrics[m];
                var total = 0;
                var count = 0;

                for (var t = 0; t < this.data.comparison.length; t++) {
                    var raw = this.data.comparison[t].stats[metric.name];

                    if (raw !== undefined && raw !== null && raw !== "") {
                        var value = parseFloat(
                            String(raw).replace(/[^0-9.-]/g, "")
                        );

                        if (!isNaN(value)) {
                            total += value;
                            count++;
                        }
                    }
                }

                var sienaRaw = siena.stats[metric.name];
                var sienaValue = parseFloat(
                    String(sienaRaw).replace(/[^0-9.-]/g, "")
                );

                if (!count || isNaN(sienaValue)) {
                    continue;
                }

                var average = total / count;
                var difference = sienaValue - average;
                var suffix = metric.percent ? "%" : "";

                html +=
                    '<tr>' +
                    '<td>' + this.escape(metric.label) + '</td>' +
                    '<td class="metro-comparison-siena">' +
                    sienaValue.toFixed(1) + suffix +
                    '</td>' +
                    '<td>' + average.toFixed(1) + suffix + '</td>' +
                    '<td>' +
                    (difference > 0 ? "+" : "") +
                    difference.toFixed(1) + suffix +
                    '</td>' +
                    '</tr>';
            }

            return '<div class="metro-section" id="metro-section-4">' +
                '<div class="metro-section-heading">' +
                '<span>04</span><h2>SIENA vs. THE METRO</h2>' +
                '</div>' +
                '<p class="metro-section-note">' +
                '2026–27 overall team statistics · Metro average across available team data' +
                '</p>' +
                '<div class="metro-comparison-wrap">' +
                '<table class="metro-comparison-table">' +
                '<thead><tr>' +
                '<th>STATISTIC</th>' +
                '<th>SIENA</th>' +
                '<th>METRO AVG.</th>' +
                '<th>DIFFERENCE</th>' +
                '</tr></thead>' +
                '<tbody>' + html + '</tbody>' +
                '</table>' +
                '</div>' +
                '</div>';
        },

      renderTeamRankings: function () {
            var metrics = [
                { name: "Points Per Game", label: "Scoring", lower: false },
                { name: "Rebounds Per Game", label: "Rebounding", lower: false },
                { name: "Assists Per Game", label: "Assists", lower: false },
                { name: "Steals Per Game", label: "Steals", lower: false },
                { name: "Blocks Per Game", label: "Blocked Shots", lower: false },
                { name: "Field Goal Percentage", label: "Field Goal Percentage", lower: false },
                { name: "3-Point Field Goal Percentage", label: "3-Point Percentage", lower: false },
                { name: "Free Throw Percentage", label: "Free Throw Percentage", lower: false },
                { name: "Turnovers Per Game", label: "Fewest Turnovers", lower: true }
            ];

            var html = "";

            for (var m = 0; m < metrics.length; m++) {
                var metric = metrics[m];
                var teams = [];

                for (var t = 0; t < this.data.comparison.length; t++) {
                    var team = this.data.comparison[t];
                    var raw = team.stats[metric.name];

                    if (raw === undefined || raw === null || raw === "") {
                        continue;
                    }

                    var value = parseFloat(
                        String(raw).replace(/[^0-9.-]/g, "")
                    );

                    if (!isNaN(value)) {
                        teams.push({
                            name: team.name,
                            id: team.id,
                            value: value
                        });
                    }
                }

                teams.sort(function (a, b) {
                    return metric.lower ?
                        a.value - b.value :
                        b.value - a.value;
                });

                if (!teams.length) {
                    continue;
                }

                var rows = "";

                for (var r = 0; r < teams.length; r++) {
                    var item = teams[r];
                    var isSiena = item.id === "2561";
                    var suffix = metric.name.indexOf("Percentage") !== -1 ?
                        "%" : "";

                    rows +=
                        '<div class="metro-team-rank-row' +
                        (isSiena ? ' metro-team-rank-siena' : '') + '">' +
                        '<span class="metro-team-rank-number">' +
                        (r + 1) +
                        '</span>' +
                        '<span class="metro-team-rank-name">' +
                        this.escape(item.name) +
                        '</span>' +
                        '<strong class="metro-team-rank-value">' +
                        item.value.toFixed(1) + suffix +
                        '</strong>' +
                        '</div>';
                }

                html +=
                    '<div class="metro-team-rank-card">' +
                    '<h3>' + this.escape(metric.label) + '</h3>' +
                    rows +
                    '</div>';
            }

            return '<div class="metro-section" id="metro-section-5">' +
                '<div class="metro-section-heading">' +
                '<span>05</span><h2>METRO TEAM STATISTICAL RANKINGS</h2>' +
                '</div>' +
                '<p class="metro-section-note">' +
                '2026–27 overall season statistics · All available Metro teams · Siena highlighted' +
                '</p>' +
                '<div class="metro-team-rank-grid">' +
                html +
                '</div>' +
                '</div>';
        },

        buildSienaRankingSnapshot: function () {
            var metrics = [
                { key: "scoring", name: "Points Per Game", lower: false },
                { key: "rebounds", name: "Rebounds Per Game", lower: false },
                { key: "assists", name: "Assists Per Game", lower: false },
                { key: "steals", name: "Steals Per Game", lower: false },
                { key: "blocks", name: "Blocks Per Game", lower: false },
                { key: "fieldGoal", name: "Field Goal Percentage", lower: false },
                { key: "threePoint", name: "3-Point Field Goal Percentage", lower: false },
                { key: "freeThrow", name: "Free Throw Percentage", lower: false },
                { key: "turnovers", name: "Turnovers Per Game", lower: true }
            ];

            if (!this.data.comparison || !this.data.comparison.length) {
                return null;
            }

            var now = new Date();
            var weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            var day = weekStart.getDay();

            weekStart.setDate(weekStart.getDate() - ((day + 6) % 7));

            var weekKey = weekStart.getFullYear() + "-" +
                ("0" + (weekStart.getMonth() + 1)).slice(-2) + "-" +
                ("0" + weekStart.getDate()).slice(-2);

            var snapshot = {
                week: weekKey,
                capturedAt: now.getTime(),
                rankings: {},
                values: {}
            };

            for (var m = 0; m < metrics.length; m++) {
                var metric = metrics[m];
                var teams = [];
                var sienaValue = null;

                for (var t = 0; t < this.data.comparison.length; t++) {
                    var team = this.data.comparison[t];
                    var raw = team.stats[metric.name];

                    if (raw === undefined || raw === null || raw === "") {
                        continue;
                    }

                    var value = parseFloat(
                        String(raw).replace(/[^0-9.-]/g, "")
                    );

                    if (isNaN(value)) {
                        continue;
                    }

                    teams.push({
                        id: team.id,
                        value: value
                    });

                    if (team.id === "2561") {
                        sienaValue = value;
                    }
                }

                if (sienaValue === null || !teams.length) {
                    continue;
                }

                teams.sort(function (a, b) {
                    return metric.lower ?
                        a.value - b.value :
                        b.value - a.value;
                });

                var rank = 1;

                for (var r = 0; r < teams.length; r++) {
                    if (teams[r].id === "2561") {
                        rank = r + 1;

                        while (r > 0 && teams[r - 1].value === sienaValue) {
                            rank--;
                            r--;
                        }

                        break;
                    }
                }

                snapshot.rankings[metric.key] = rank;
                snapshot.values[metric.key] = sienaValue;
            }

            return snapshot;
        },

        saveSienaRankingSnapshot: function () {
            var snapshot = this.buildSienaRankingSnapshot();

            if (!snapshot) {
                console.log("Metro Center: Siena snapshot unavailable.");
                return null;
            }

            var key = proboards.plugin.key("metro_standings_history");
            var history = key.get() || {};

            if (!history.sienaRankingHistory) {
                history.sienaRankingHistory = {
                    season: "2026-27",
                    snapshots: []
                };
            }

            var sienaHistory = history.sienaRankingHistory;

            if (sienaHistory.season !== "2026-27") {
                sienaHistory = {
                    season: "2026-27",
                    snapshots: []
                };
            }

            for (var i = 0; i < sienaHistory.snapshots.length; i++) {
                if (sienaHistory.snapshots[i].week === snapshot.week) {
                    console.log("Metro Center: Siena snapshot already exists for this week.");
                    return sienaHistory.snapshots[i];
                }
            }

            sienaHistory.snapshots.push(snapshot);
            history.sienaRankingHistory = sienaHistory;

            key.set_new({
                value: history,
                success: function () {
                    console.log("Metro Center: Siena weekly ranking snapshot saved.");
                },
                error: function (error) {
                    console.log("Metro Center: Siena history save failed.", error);
                }
            });

            return snapshot;
        },

        renderSienaRankingHistory: function () {
            var key = proboards.plugin.key("metro_standings_history");
            var savedData = key.get() || {};
            var sienaHistory = savedData.sienaRankingHistory || {};
            var snapshots = sienaHistory.snapshots || [];

            var chart = document.getElementById("metro-siena-history-chart");
            var selector = document.getElementById("metro-siena-history-stat");

            if (!chart || !selector) {
                return;
            }

            var metric = selector.value || "scoring";

            if (!snapshots.length) {
                chart.innerHTML = "<p>No ranking history is available yet.</p>";
                return;
            }

            var validSnapshots = [];

            for (var i = 0; i < snapshots.length; i++) {
                var rank = snapshots[i].rankings ?
                    snapshots[i].rankings[metric] : null;

                if (rank !== undefined && rank !== null) {
                    validSnapshots.push({
                        week: snapshots[i].week,
                        rank: rank
                    });
                }
            }

            validSnapshots.sort(function (a, b) {
                return a.week < b.week ? -1 : a.week > b.week ? 1 : 0;
            });

            if (!validSnapshots.length) {
                chart.innerHTML = "<p>No data for this category yet.</p>";
                return;
            }

            var width = 600;
            var height = 260;
            var left = 48;
            var right = 24;
            var top = 25;
            var bottom = 48;
            var plotHeight = height - top - bottom;
            var plotWidth = width - left - right;

            var points = [];
            var html = "";

            for (var r = 1; r <= 13; r++) {
                var y = top + ((r - 1) / 12) * plotHeight;

                html +=
                    '<line x1="' + left + '" y1="' + y +
                    '" x2="' + (width - right) + '" y2="' + y +
                    '" stroke="#D9DEE5" stroke-width="1"/>' +
                    '<text x="34" y="' + (y + 4) +
                    '" text-anchor="end" fill="#555555" font-size="11">#' +
                    r + '</text>';
            }

            for (var p = 0; p < validSnapshots.length; p++) {
                var item = validSnapshots[p];

                var x = validSnapshots.length === 1 ?
                    width / 2 :
                    left + (p / (validSnapshots.length - 1)) * plotWidth;

                var pointY = top + ((item.rank - 1) / 12) * plotHeight;

                points.push(x + "," + pointY);

                var pointColor = "#003A70";

                if (p > 0 && item.rank > validSnapshots[p - 1].rank) {
                    pointColor = "#C8102E";
                }

                html +=
                    '<circle cx="' + x + '" cy="' + pointY +
                    '" r="5" fill="' + pointColor + '"/>' +
                    '<text x="' + x + '" y="' + (pointY - 10) +
                    '" text-anchor="middle" fill="#252525" font-size="12" font-weight="bold">#' +
                    item.rank + '</text>' +
                    '<text x="' + x + '" y="' + (height - 20) +
                    '" text-anchor="middle" fill="#555555" font-size="10">' +
                    item.week.substring(5) + '</text>';
            }

            var line = points.length > 1 ?
                '<polyline points="' + points.join(" ") +
                '" fill="none" stroke="#003A70" stroke-width="3" ' +
                'stroke-linecap="round" stroke-linejoin="round"/>' : "";

            chart.innerHTML =
                '<svg viewBox="0 0 ' + width + ' ' + height +
                '" role="img" aria-label="Siena weekly conference ranking history">' +
                html + line +
                '</svg>' +
                '<p class="metro-siena-history-note">' +
                (validSnapshots.length === 1 ?
                    'First weekly snapshot saved. The trend line will develop as new weekly rankings are recorded.' :
                    validSnapshots.length + ' weekly snapshots recorded.') +
                '</p>';
        },

        renderSienaRankingTracker: function () {
            var metrics = [
                { key: "scoring", name: "Points Per Game", label: "Scoring Offense", lower: false },
                { key: "rebounds", name: "Rebounds Per Game", label: "Rebounds", lower: false },
                { key: "assists", name: "Assists Per Game", label: "Assists", lower: false },
                { key: "steals", name: "Steals Per Game", label: "Steals", lower: false },
                { key: "blocks", name: "Blocks Per Game", label: "Blocked Shots", lower: false },
                { key: "fieldGoal", name: "Field Goal Percentage", label: "Field Goal %", lower: false },
                { key: "threePoint", name: "3-Point Field Goal Percentage", label: "3-Point %", lower: false },
                { key: "freeThrow", name: "Free Throw Percentage", label: "Free Throw %", lower: false },
                { key: "turnovers", name: "Turnovers Per Game", label: "Fewest Turnovers", lower: true }
            ];
            var savedKey = proboards.plugin.key("metro_standings_history");
            var savedData = savedKey.get() || {};
            var sienaHistory = savedData.sienaRankingHistory || {};
            var snapshots = sienaHistory.snapshots || [];

            var previousSnapshot = snapshots.length > 1 ?
                snapshots[snapshots.length - 2] : null;

            var html = "";
            var sienaId = "2561";

            for (var m = 0; m < metrics.length; m++) {
                var metric = metrics[m];
                var teams = [];
                var sienaValue = null;

                for (var t = 0; t < this.data.comparison.length; t++) {
                    var team = this.data.comparison[t];
                    var raw = team.stats[metric.name];

                    if (raw === undefined || raw === null || raw === "") {
                        continue;
                    }

                    var value = parseFloat(
                        String(raw).replace(/[^0-9.-]/g, "")
                    );

                    if (isNaN(value)) {
                        continue;
                    }

                    teams.push({
                        id: team.id,
                        value: value
                    });

                    if (team.id === sienaId) {
                        sienaValue = value;
                    }
                }

                if (sienaValue === null || !teams.length) {
                    continue;
                }

                teams.sort(function (a, b) {
                    return metric.lower ?
                        a.value - b.value :
                        b.value - a.value;
                });

                var rank = 1;

                for (var r = 0; r < teams.length; r++) {
                    if (teams[r].id === sienaId) {
                        rank = r + 1;

                        while (r > 0 && teams[r - 1].value === sienaValue) {
                            rank--;
                            r--;
                        }

                        break;
                    }
                }

                var movementHtml = '<span class="metro-siena-rank-movement">—</span>';

                if (previousSnapshot &&
                    previousSnapshot.rankings &&
                    previousSnapshot.rankings[metric.key] !== undefined) {

                    var previousRank = previousSnapshot.rankings[metric.key];
                    var movement = previousRank - rank;

                    if (movement > 0) {
                        movementHtml =
                            '<span class="metro-siena-rank-movement metro-rank-up">' +
                            '&#8593; ' + movement +
                            '</span>';
                    } else if (movement < 0) {
                        movementHtml =
                            '<span class="metro-siena-rank-movement metro-rank-down">' +
                            '&#8595; ' + Math.abs(movement) +
                            '</span>';
                    }
                }

                var suffix = metric.name.indexOf("Percentage") !== -1 ?
                    "%" : "";

                html +=
                    '<div class="metro-siena-rank-card">' +
                    '<div class="metro-siena-rank-label">' +
                    this.escape(metric.label) +
                    '</div>' +
                    '<div class="metro-siena-rank-position">' +
                    '<span class="metro-siena-rank-number">#' +
                    rank +
                    '</span>' +
                    '<span class="metro-siena-rank-movement-wrap">' +
                    movementHtml +
                    '</span>' +
                    '</div>' +
                    '<div class="metro-siena-rank-value">' +
                    sienaValue.toFixed(1) + suffix +
                    '</div>' +
                    '</div>';
            }

            return '<div class="metro-section" id="metro-section-6">' +
                '<div class="metro-section-heading">' +
                '<span>06</span><h2>SIENA CONFERENCE RANKING TRACKER</h2>' +
                '</div>' +
                '<p class="metro-section-note">' +
                '2026–27 MEN’S BASKETBALL · 13 TEAMS · LIVE DATA' +
                '</p>' +
                '<div class="metro-siena-rank-grid">' +
                html +
                '</div>' +

                '<div class="metro-siena-history">' +
                '<div class="metro-siena-history-heading">' +
                '<h3>SEASON-LONG RANKING HISTORY</h3>' +
                '<p>WEEKLY CONFERENCE RANKINGS</p>' +
                '</div>' +

                '<div class="metro-siena-history-controls">' +
                '<label for="metro-siena-history-stat">SELECT CATEGORY</label>' +
                '<select id="metro-siena-history-stat">' +
                '<option value="scoring">Scoring Offense</option>' +
                '<option value="rebounds">Rebounds</option>' +
                '<option value="assists">Assists</option>' +
                '<option value="steals">Steals</option>' +
                '<option value="blocks">Blocked Shots</option>' +
                '<option value="fieldGoal">Field Goal %</option>' +
                '<option value="threePoint">3-Point %</option>' +
                '<option value="freeThrow">Free Throw %</option>' +
                '<option value="turnovers">Fewest Turnovers</option>' +
                '</select>' +
                '</div>' +

                '<div id="metro-siena-history-chart">' +
                '<p>Loading ranking history...</p>' +
                '</div>' +
                '</div>' +

                '</div>';
        },

        renderGames: function () {
            var games = this.data.games || [];
            var recent = [];
            var todayGames = [];
            var upcoming = [];
            var live = [];

            var today = new Date();
            today.setHours(0, 0, 0, 0);

            var yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);

            var tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);

            function getDateKey(date) {
                var year = date.getFullYear();
                var month = String(date.getMonth() + 1);
                var day = String(date.getDate());

                if (month.length < 2) {
                    month = "0" + month;
                }

                if (day.length < 2) {
                    day = "0" + day;
                }

                return "" + year + month + day;
            }

            var todayKey = getDateKey(today);
            var yesterdayKey = getDateKey(yesterday);
            var tomorrowKey = getDateKey(tomorrow);

            for (var i = 0; i < games.length; i++) {
                var game = games[i];
                var status = game.status && game.status.type ?
                    game.status.type : {};
                var gameDate = new Date(game.date);

                if (isNaN(gameDate.getTime())) {
                    continue;
                }

                var gameDateKey = getDateKey(gameDate);
                var isCompleted =
                    status.state === "post" || status.completed;

                if (gameDateKey === todayKey && status.state === "in") {
                    live.push(game);
                } else if (gameDateKey === todayKey) {
                    todayGames.push(game);
                } else if (gameDateKey === yesterdayKey && isCompleted) {
                    recent.push(game);
                } else if (gameDateKey === tomorrowKey && !isCompleted) {
                    upcoming.push(game);
                }
            }

            recent.reverse();
            function formatDate(dateString) {
                var date = new Date(dateString);

                return date.toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric"
                });
            }

            function formatTime(dateString) {
                var date = new Date(dateString);

                return date.toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit"
                });
            }

            function renderGame(game, isLive) {
                var competition = game.competitions[0];
                var competitors = competition.competitors || [];
                var status = game.status.type;
                var isSiena = false;
                var winnerId = null;
                var teamsHtml = "";

                for (var t = 0; t < competitors.length; t++) {
                    if (competitors[t].id === "2561") {
                        isSiena = true;
                    }

                    if (competitors[t].winner) {
                        winnerId = competitors[t].id;
                    }
                }

                for (var t = 0; t < competitors.length; t++) {
                    var team = competitors[t];
                    var score = team.score || "";
                    var isWinner = winnerId === team.id;
                    var logo = team.team.logo || "";

                    var logoHtml = logo ?
                        '<img class="metro-game-team-logo" src="' +
                        Metro.escape(logo) +
                        '" alt="" loading="lazy">' :
                        '';

                    teamsHtml +=
                        '<div class="metro-game-team' +
                        (isWinner ? ' metro-game-winner' : '') + '">' +
                        '<span class="metro-game-team-info">' +
                        logoHtml +
                        '<span class="metro-game-team-name">' +
                        Metro.escape(team.team.displayName) +
                        '</span>' +
                        '</span>' +
                        '<strong class="metro-game-score">' +
                        Metro.escape(score) +
                        '</strong>' +
                        '</div>';
                }

                var statusText = status.description || "Scheduled";
                var detail = "";
                var periodText = "";

                if (status.completed) {
                    detail = status.shortDetail || "FINAL";
                } else if (isLive) {
                    var period = game.status.period || 0;
                    var clock = game.status.displayClock || "";

                    if (period === 1) {
                        periodText = "1ST HALF";
                    } else if (period === 2) {
                        periodText = "2ND HALF";
                    } else if (period > 2) {
                        periodText = "OVERTIME " + (period - 2);
                    }

                    detail = "LIVE";
                    if (periodText) {
                        detail += " · " + periodText;
                    }
                    if (clock && clock !== "0:00") {
                        detail += " · " + clock;
                    }
                } else {
                    detail = formatTime(game.date);
                }

                return '<div class="metro-game-card' +
                    (isSiena ? ' metro-game-siena' : '') +
                    (isLive ? ' metro-game-live' : '') + '">' +
                    '<div class="metro-game-card-top">' +
                    '<span>' + formatDate(game.date) + '</span>' +
                    '<span class="metro-game-status' +
                    (isLive ? ' metro-live-indicator' : '') + '">' +
                    (isLive ? '<span class="metro-live-dot"></span>' : '') +
                    Metro.escape(detail) +
                    '</span>' +
                    '</div>' +
                    teamsHtml +
                    (isSiena ?
                        '<div class="metro-game-siena-label">SIENA SAINTS</div>' :
                        '') +
                    '<button type="button" class="metro-game-details-toggle" data-game-id="' +
                    Metro.escape(game.id) +
                    '">+ GAME DETAILS</button>' +
                    '<div class="metro-game-details" id="metro-game-details-' +
                    Metro.escape(game.id) +
                    '" style="display:none;"></div>' +
                    '</div>';
            }

            var liveHtml = "";

            for (var i = 0; i < live.length; i++) {
                liveHtml += renderGame(live[i], true);
            }

            var recentHtml = "";

            for (var i = 0; i < recent.length; i++) {
                recentHtml += renderGame(recent[i], false);
            }
            var todayHtml = "";

            for (var i = 0; i < todayGames.length; i++) {
                todayHtml += renderGame(todayGames[i], false);
            }
            var upcomingHtml = "";

            for (var i = 0; i < upcoming.length; i++) {
                upcomingHtml += renderGame(upcoming[i], false);
            }

            return '<div class="metro-section" id="metro-section-7">' +
                '<div class="metro-section-heading">' +
                '<span>07</span>' +
                '<h2>METRO GAME RESULTS &amp; SCHEDULE</h2>' +
                '</div>' +

                (live.length ?
                    '<h3 class="metro-games-subheading">LIVE NOW</h3>' +
                    '<div class="metro-games-grid">' + liveHtml + '</div>' :
                    '') +

                '<h3 class="metro-games-subheading">RECENT RESULTS</h3>' +
                (recent.length ?
                    '<div class="metro-games-grid">' + recentHtml + '</div>' :
                    '<p class="metro-section-note">No completed games yesterday.</p>') +

                '<h3 class="metro-games-subheading">TODAY\'S GAMES</h3>' +
                (todayGames.length ?
                    '<div class="metro-games-grid">' + todayHtml + '</div>' :
                    '<p class="metro-section-note">No other games scheduled for today.</p>') +

                '<h3 class="metro-games-subheading">UPCOMING GAMES</h3>' +
                (upcoming.length ?
                    '<div class="metro-games-grid">' + upcomingHtml + '</div>' :
                    '<p class="metro-section-note">No upcoming games currently listed.</p>') +

                '<p class="metro-section-note">' +
                'Scores and schedules provided by ESPN · Times displayed in your local time zone' +
                '</p>' +
                '</div>';
        },

        loadGameDetails: function (gameId) {
            var self = this;

            if (self.data.gameDetails[gameId]) {
                return Promise.resolve(self.data.gameDetails[gameId]);
            }

            var url =
                "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=" +
                encodeURIComponent(gameId);

            return fetch(url)
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error("ESPN HTTP " + response.status);
                    }

                    return response.json();
                })
                .then(function (data) {
                    if (!data.boxscore || !data.header) {
                        throw new Error("ESPN game details are unavailable.");
                    }

                    self.data.gameDetails[gameId] = data;

                    console.log("Metro Center: Game details loaded:", gameId);

                    return data;
                });
        },

        renderGameDetails: function (data) {
            if (!data || !data.boxscore) {
                return '<p class="metro-section-note">Game details are not available yet.</p>';
            }
            var html = "";
            var competitors = data.header &&
                data.header.competitions &&
                data.header.competitions[0] ?
                data.header.competitions[0].competitors : [];
            html += '<div class="metro-game-detail-content">';
            html += '<h4>SCORING BY HALF</h4>';
            html += '<div class="metro-game-detail-scoring">';
            for (var i = 0; i < competitors.length; i++) {
                var team = competitors[i];
                var periods = team.linescores || [];

                html += '<div class="metro-game-detail-row">';
                html += '<strong>' + this.escape(team.team.displayName) + '</strong>';

                for (var p = 0; p < periods.length; p++) {
                    html += '<span>' + this.escape(periods[p].displayValue || "") + '</span>';
                }

                html += '<strong>' + this.escape(team.score || "") + '</strong>';
                html += '</div>';
            }

            html += '</div>';

            var teams = data.boxscore.teams || [];
            html += '<h4>TEAM STATISTICS</h4>';
            html += '<div class="metro-game-detail-stats">';
            for (var t = 0; t < teams.length; t++) {
                var teamStats = teams[t];
                var stats = teamStats.statistics || [];

                html += '<div class="metro-game-detail-team">';
                html += '<strong>' + this.escape(teamStats.team.displayName) + '</strong>';
                for (var s = 0; s < stats.length; s++) {
                    html += '<div class="metro-game-detail-stat">';
                    html += '<span>' + this.escape(stats[s].label || stats[s].name || "") + '</span>';
                    html += '<span>' + this.escape(stats[s].displayValue || stats[s].value || "") + '</span>';
                    html += '</div>';
                }

                html += '</div>';
            }

            html += '</div>';
            var teamLeaders = data.leaders || [];
            if (teamLeaders.length) {
                html += '<h4>GAME LEADERS</h4>';
                html += '<div class="metro-game-detail-leaders">';

                for (var i = 0; i < teamLeaders.length; i++) {
                    var teamEntry = teamLeaders[i];
                    var categories = teamEntry.leaders || [];

                    html += '<div class="metro-game-detail-leader-team">';
                    html += '<strong>' +
                        this.escape(teamEntry.team.displayName) +
                        '</strong>';

                    for (var j = 0; j < categories.length; j++) {
                        var category = categories[j];
                        var leader = category.leaders && category.leaders.length ?
                            category.leaders[0] : null;

                        if (!leader || !leader.athlete) {
                            continue;
                        }
                        var categoryName = category.displayName ||
                            category.name || "Leader";
                        var playerName = leader.athlete.displayName || "Player";
                        var initials = playerName.split(" ").length > 1 ?
                            playerName.split(" ")[0].charAt(0) +
                            playerName.split(" ").slice(-1)[0].charAt(0) :
                            playerName.substring(0, 2);

                        var headshot = leader.athlete.headshot &&
                            leader.athlete.headshot.href ?
                            '<img src="' + this.escape(leader.athlete.headshot.href) +
                            '" alt="" loading="lazy">' :
                            '<span class="metro-game-detail-avatar">' +
                            this.escape(initials.toUpperCase()) +
                            '</span>';

                        html += '<div class="metro-game-detail-leader">';
                        html += headshot;
                        html += '<div class="metro-game-detail-leader-info">';
                        html += '<span>' + this.escape(categoryName) + '</span>';
                        html += '<strong>' +
                            this.escape(leader.athlete.displayName) +
                            '</strong>';
                        html += '</div>';
                        html += '<b>' +
                            this.escape(leader.displayValue || leader.mainStat || "") +
                            '</b>';
                        html += '</div>';
                    }

                    html += '</div>';
                }

                html += '</div>';
            }
            html += '</div>';
            var playerTeams = data.boxscore.players || [];

            if (playerTeams.length) {
                html += '<h4>FULL PLAYER BOX SCORE</h4>';
                html += '<div class="metro-game-detail-boxscore">';

                for (var pt = 0; pt < playerTeams.length; pt++) {
                    var playerTeam = playerTeams[pt];
                    var categories = playerTeam.statistics || [];
                    var playerCategory = categories.length ? categories[0] : {};
                    var labels = playerCategory.labels || [];
                    var athletes = playerCategory.athletes || [];

                    html += '<div class="metro-game-detail-boxscore-team">';
                    html += '<h5>' +
                        this.escape(playerTeam.team.displayName) +
                        '</h5>';

                    html += '<div class="metro-game-detail-table-wrap">';
                    html += '<table class="metro-game-detail-table">';
                    html += '<thead><tr>';
                    html += '<th>PLAYER</th>';

                    for (var l = 0; l < labels.length; l++) {
                        html += '<th>' + this.escape(labels[l]) + '</th>';
                    }

                    html += '</tr></thead><tbody>';

                    for (var a = 0; a < athletes.length; a++) {
                        var player = athletes[a];
                        var athlete = player.athlete || {};
                        var playerStats = player.stats || [];

                        if (player.didNotPlay || !playerStats.length) {
                            continue;
                        }

                        html += '<tr>';
                        html += '<td class="metro-boxscore-player">';
                        html += this.escape(athlete.displayName || "Unknown Player");

                        if (player.starter) {
                            html += '<span class="metro-boxscore-starter">STARTER</span>';
                        }

                        html += '</td>';

                        if (player.didNotPlay) {
                            html += '<td colspan="' + labels.length + '">DNP</td>';
                        } else {
                            for (var ps = 0; ps < labels.length; ps++) {
                                html += '<td>' +
                                    this.escape(playerStats[ps] || "-") +
                                    '</td>';
                            }
                        }

                        html += '</tr>';
                    }

                    html += '</tbody></table></div></div>';
                }

                html += '</div>';
            }
            return html;
        },

        bindGameDetailEvents: function () {
            var self = this;
            var target = document.getElementById("metro-center-sections");

            if (!target || target.metroGameDetailsBound) {
                return;
            }

            target.metroGameDetailsBound = true;

            target.addEventListener("click", function (event) {
                var button = event.target;

                while (button && button !== target &&
                    !button.classList.contains("metro-game-details-toggle")) {
                    button = button.parentNode;
                }

                if (!button || button === target) {
                    return;
                }

                var gameId = button.getAttribute("data-game-id");
                var panel = document.getElementById("metro-game-details-" + gameId);

                if (!gameId || !panel) {
                    return;
                }

                if (panel.style.display !== "none") {
                    panel.style.display = "none";
                    button.innerHTML = "+ GAME DETAILS";
                    self.data.expandedGameId = null;
                    return;
                }

                var openPanels = target.querySelectorAll(".metro-game-details");

                for (var i = 0; i < openPanels.length; i++) {
                    openPanels[i].style.display = "none";
                }

                var openButtons = target.querySelectorAll(".metro-game-details-toggle");

                for (var b = 0; b < openButtons.length; b++) {
                    openButtons[b].innerHTML = "+ GAME DETAILS";
                }

                panel.style.display = "block";
                button.innerHTML = "− HIDE DETAILS";
                self.data.expandedGameId = gameId;

                panel.innerHTML = '<p class="metro-section-note">Loading game details...</p>';

                self.loadGameDetails(gameId)
                    .then(function (data) {
                        if (self.data.expandedGameId === gameId &&
                            panel.isConnected) {
                            panel.innerHTML = self.renderGameDetails(data);
                        }
                    })
                    .catch(function (error) {
                        console.error("Metro Center game details error:", error);

                        if (self.data.expandedGameId === gameId &&
                            panel.isConnected) {
                            panel.innerHTML =
                                '<p class="metro-section-note">Game details could not be loaded. Please try again.</p>';
                        }
                    });
            });
        },

        renderDataSources: function () {
            return (
                '<section class="metro-section metro-data-sources" id="metro-section-9">' +
                '<div class="metro-section-heading">' +
                '<span class="metro-section-number">9</span>' +
                '<h2>DATA SOURCES &amp; UPDATES</h2>' +
                '</div>' +
                '<div class="metro-section-content">' +
                '<ul>' +
                '<li><strong>Conference standings and player statistics:</strong> ESPN data feeds.</li>' +
                '<li><strong>Team statistics and comparisons:</strong> ESPN team statistics.</li>' +
                '<li><strong>Schedules and game scores:</strong> ESPN scoreboard and schedule data.</li>' +
                '<li><strong>Advanced statistics:</strong> Calculated by the SienaHoop Metro Advanced Stats Processor using completed-game box scores.</li>' +
                '<li><strong>Update frequency:</strong> ESPN data may change throughout the day. Advanced statistics are recalculated when the processor runs.</li>' +
                '<li><strong>Last advanced statistics update:</strong> <span id="metro-advanced-last-updated">Checking update time...</span></li>' +
                '<li><strong>Game details:</strong> Retrieved when expanded and cached during the page session.</li>' +
                '</ul>' +
                '</div>' +
                '</section>'
            );
        },

        render: function () {
            var target = document.getElementById("metro-center-sections");

            if (!target) {
                return;
            }

            target.innerHTML =
                this.renderStandings() +
                this.renderLeaders() +
                this.renderSienaStats() +
                this.renderComparison() +
                this.renderTeamRankings() +
                this.renderSienaRankingTracker() +
                this.renderGames() +
                (typeof this.renderAdvancedStats === "function" ?
                    this.renderAdvancedStats() : "") +
                this.renderDataSources();

            if (typeof this.applySectionCollapse === "function") {
                this.applySectionCollapse();
            }

            if (typeof this.bindGameDetailEvents === "function") {
                this.bindGameDetailEvents();
            }

            if (typeof this.bindAdvancedStatsEvents === "function") {
                this.bindAdvancedStatsEvents();
            }

            var historySelector = document.getElementById(
                "metro-siena-history-stat"
            );

            var self = this;

            if (historySelector) {
                historySelector.onchange = function () {
                    self.renderSienaRankingHistory();
                };
            }

            if (typeof this.renderSienaRankingHistory === "function") {
                this.renderSienaRankingHistory();
            }

            var intro = document.querySelector(
                "#metro-center .metro-center-intro p"
            );
            if (intro) {
                intro.innerHTML = "Live conference data · 13 teams · " +
                    this.data.athletes.length + " qualified players";
            }
        }
    };
    window.SienaHoopMetroCenter = Metro;
    if (window.SienaHoopMetroCenterAdvancedStatsModule &&
        typeof window.SienaHoopMetroCenterAdvancedStatsModule.install === "function") {
        window.SienaHoopMetroCenterAdvancedStatsModule.install(Metro);
    }

    function createMetroPage() {
        if (document.getElementById("metro-center")) {
            return;
        }

        var page = document.createElement("div");
        page.id = "metro-center";
        page.className = "metro-center";

        var target = document.querySelector(".page-content") ||
            document.querySelector("#content") ||
            document.querySelector("main");

        if (target) {
            target.appendChild(page);
        } else {
            document.body.appendChild(page);
        }

        page.innerHTML =
            '<div class="metro-center-header">' +
            '<div class="metro-center-kicker">METRO CONFERENCE</div>' +
            '<h1>MEN’S BASKETBALL CENTER</h1>' +
            '<p>STANDINGS · PLAYER LEADERS · TEAM STATISTICS</p>' +
            '</div>' +
            '<div class="metro-center-content">' +
            '<div id="metro-center-status">Connecting to conference data...</div>' +
            '<div class="metro-center-intro">' +
            '<h2>2026–27 SEASON</h2>' +
            '<p>Loading conference information...</p>' +
            '</div>' +
            '<nav class="metro-center-nav" aria-label="Metro Center Sections">' +
            '<a href="#metro-section-1">STANDINGS</a>' +
            '<a href="#metro-section-2">LEADERS</a>' +
            '<a href="#metro-section-3">SIENA STATS</a>' +
            '<a href="#metro-section-4">COMPARISON</a>' +
            '<a href="#metro-section-5">TEAM RANKINGS</a>' +
            '<a href="#metro-section-6">RANKING TRACKER</a>' +
            '<a href="#metro-section-7">GAMES</a>' +
            '<a href="#metro-section-8">ADVANCED STATS</a>' +
            '<a href="#metro-section-9">DATA SOURCES</a>' +
            '</nav>' +
            '<div id="metro-center-sections">' +
            '<div class="metro-center-placeholder">Loading Metro Conference data...</div>' +
            '</div>' +
            '</div>';

        Metro.init();
    }

    function startMetroCenter() {
        if (window.location.pathname.indexOf("/page/metro-center") === -1) {
            return;
        }

        createMetroPage();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startMetroCenter);
    } else {
        startMetroCenter();
    }

})();
