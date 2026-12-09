(function () {
    "use strict";
    if (window.SienaHoopModernEmojiPicker) return;

    var VERSION = "0.5.0";
    var ADMIN_MODE = new URLSearchParams(window.location.search).get("shEmojiAdmin") === "1";
    var GROUPS =     [
        {
            "id": "siena",
            "label": "Saints",
            "items": [
                [
                    "🐶",
                    "Saint Bernard dog mascot puppy"
                ],
                [
                    "🐕",
                    "Saint Bernard dog"
                ],
                [
                    "🐾",
                    "paw prints paws"
                ],
                [
                    "🦴",
                    "dog bone"
                ],
                [
                    "🐕‍🦺",
                    "working service dog"
                ],
                [
                    "🦮",
                    "guide dog"
                ],
                [
                    "🐩",
                    "poodle dog"
                ],
                [
                    "🐺",
                    "wolf"
                ],
                [
                    "🦊",
                    "fox"
                ],
                [
                    "🦝",
                    "raccoon"
                ],
                [
                    "🦫",
                    "beaver"
                ],
                [
                    "🐻",
                    "bear"
                ],
                [
                    "🐻‍❄️",
                    "polar bear"
                ],
                [
                    "🐼",
                    "panda"
                ],
                [
                    "🦁",
                    "lion"
                ],
                [
                    "🐯",
                    "tiger"
                ],
                [
                    "🦮",
                    "Saint Bernard helper dog"
                ],
                [
                    "🏀",
                    "Saints basketball hoops"
                ],
                [
                    "🏆",
                    "championship trophy"
                ],
                [
                    "🥇",
                    "gold medal winner"
                ],
                [
                    "🥈",
                    "silver medal"
                ],
                [
                    "🥉",
                    "bronze medal"
                ],
                [
                    "💚",
                    "Siena green heart"
                ],
                [
                    "💛",
                    "Siena gold heart"
                ],
                [
                    "☘️",
                    "clover luck"
                ],
                [
                    "⚔️",
                    "Saints swords"
                ],
                [
                    "📣",
                    "cheer megaphone"
                ],
                [
                    "🙌",
                    "raise hands celebration"
                ],
                [
                    "🏟️",
                    "arena stadium"
                ],
                [
                    "🎟️",
                    "game ticket"
                ],
                [
                    "🏅",
                    "medal"
                ],
                [
                    "⛹️",
                    "basketball player"
                ],
                [
                    "🔥",
                    "fire hot"
                ],
                [
                    "💯",
                    "perfect hundred"
                ],
                [
                    "🤝",
                    "handshake sportsmanship"
                ],
                [
                    "💪",
                    "strong muscle"
                ]
            ]
        },
        {
            "id": "sports",
            "label": "Sports",
            "items": [
                [
                    "🏀",
                    "basketball ball hoops"
                ],
                [
                    "⛹️",
                    "basketball player dribble"
                ],
                [
                    "🏟️",
                    "basketball arena stadium"
                ],
                [
                    "🥅",
                    "basketball hoop goal net"
                ],
                [
                    "🎽",
                    "jersey uniform"
                ],
                [
                    "👟",
                    "basketball sneakers shoes"
                ],
                [
                    "🧢",
                    "team cap hat"
                ],
                [
                    "📋",
                    "coach clipboard playbook"
                ],
                [
                    "⏱️",
                    "shot clock stopwatch timer"
                ],
                [
                    "📊",
                    "basketball stats chart"
                ],
                [
                    "📈",
                    "winning stats rising"
                ],
                [
                    "📉",
                    "losing stats falling"
                ],
                [
                    "🔔",
                    "buzzer bell"
                ],
                [
                    "📣",
                    "crowd megaphone"
                ],
                [
                    "🎟️",
                    "basketball game ticket"
                ],
                [
                    "🏆",
                    "championship trophy"
                ],
                [
                    "🥇",
                    "first place gold medal"
                ],
                [
                    "🥈",
                    "second place silver medal"
                ],
                [
                    "🥉",
                    "third place bronze medal"
                ],
                [
                    "🏅",
                    "sports medal"
                ],
                [
                    "🎖️",
                    "award decoration"
                ],
                [
                    "🤾",
                    "handball player"
                ],
                [
                    "🏃",
                    "player running fast break"
                ],
                [
                    "🧍",
                    "standing player"
                ],
                [
                    "🧑‍⚖️",
                    "referee official judge"
                ],
                [
                    "🤼",
                    "players wrestling rebound"
                ],
                [
                    "💺",
                    "arena seat"
                ],
                [
                    "🎫",
                    "admission ticket"
                ],
                [
                    "📺",
                    "game broadcast television"
                ],
                [
                    "🎥",
                    "game film video"
                ],
                [
                    "📝",
                    "score sheet notes"
                ],
                [
                    "🗣️",
                    "coach shouting talk"
                ],
                [
                    "🏈",
                    "American football"
                ],
                [
                    "🏉",
                    "rugby football"
                ],
                [
                    "⚾",
                    "baseball"
                ],
                [
                    "🥎",
                    "softball"
                ],
                [
                    "⚽",
                    "soccer football"
                ],
                [
                    "🏐",
                    "volleyball"
                ],
                [
                    "🎾",
                    "tennis"
                ],
                [
                    "🏓",
                    "ping pong table tennis"
                ],
                [
                    "🏸",
                    "badminton"
                ],
                [
                    "🏒",
                    "ice hockey"
                ],
                [
                    "🥍",
                    "lacrosse"
                ],
                [
                    "🏑",
                    "field hockey"
                ],
                [
                    "🏏",
                    "cricket"
                ],
                [
                    "🥊",
                    "boxing glove"
                ],
                [
                    "🥋",
                    "martial arts uniform"
                ],
                [
                    "⛳",
                    "golf flag hole"
                ],
                [
                    "🏌️",
                    "golfer"
                ],
                [
                    "🎳",
                    "bowling"
                ],
                [
                    "🏹",
                    "archery bow"
                ],
                [
                    "🎯",
                    "target bullseye"
                ],
                [
                    "🤺",
                    "fencing"
                ],
                [
                    "🤽",
                    "water polo"
                ],
                [
                    "🏊",
                    "swimming"
                ],
                [
                    "🚴",
                    "cycling"
                ],
                [
                    "🚵",
                    "mountain biking"
                ],
                [
                    "🏋️",
                    "weightlifting gym"
                ],
                [
                    "🤸",
                    "gymnastics"
                ],
                [
                    "⛸️",
                    "ice skating"
                ],
                [
                    "🎿",
                    "skiing"
                ],
                [
                    "🏂",
                    "snowboarding"
                ],
                [
                    "🛹",
                    "skateboarding"
                ],
                [
                    "🥌",
                    "curling stone"
                ]
            ]
        },
        {
            "id": "reactions",
            "label": "Fans",
            "items": [
                [
                    "😀",
                    "happy grin smile"
                ],
                [
                    "😃",
                    "big smile"
                ],
                [
                    "😄",
                    "laughing smile"
                ],
                [
                    "😁",
                    "beaming grin"
                ],
                [
                    "😆",
                    "laugh hard"
                ],
                [
                    "😅",
                    "nervous laugh sweat"
                ],
                [
                    "😂",
                    "tears of joy laughing"
                ],
                [
                    "🤣",
                    "rolling on floor laughing"
                ],
                [
                    "🥹",
                    "holding back tears moved"
                ],
                [
                    "😊",
                    "pleased happy blush"
                ],
                [
                    "😇",
                    "angel innocent"
                ],
                [
                    "🙂",
                    "slight smile"
                ],
                [
                    "🙃",
                    "upside down sarcastic"
                ],
                [
                    "😉",
                    "wink"
                ],
                [
                    "😏",
                    "smirk"
                ],
                [
                    "😍",
                    "heart eyes love"
                ],
                [
                    "🥰",
                    "smiling hearts adore"
                ],
                [
                    "😘",
                    "kiss"
                ],
                [
                    "😎",
                    "cool sunglasses"
                ],
                [
                    "🤓",
                    "nerd glasses"
                ],
                [
                    "🤔",
                    "thinking"
                ],
                [
                    "🧐",
                    "examining curious"
                ],
                [
                    "🤨",
                    "skeptical raised eyebrow"
                ],
                [
                    "🙄",
                    "eye roll"
                ],
                [
                    "😬",
                    "grimace awkward"
                ],
                [
                    "😱",
                    "screaming shocked"
                ],
                [
                    "🤯",
                    "mind blown"
                ],
                [
                    "🥶",
                    "freezing cold"
                ],
                [
                    "🥵",
                    "overheated"
                ],
                [
                    "😴",
                    "sleepy bored"
                ],
                [
                    "😭",
                    "sobbing crying"
                ],
                [
                    "😢",
                    "sad tear"
                ],
                [
                    "😤",
                    "frustrated huff"
                ],
                [
                    "😡",
                    "angry mad"
                ],
                [
                    "🤬",
                    "cursing furious"
                ],
                [
                    "🤮",
                    "disgusted"
                ],
                [
                    "🤢",
                    "nauseated"
                ],
                [
                    "🤦",
                    "facepalm"
                ],
                [
                    "🤷",
                    "shrug"
                ],
                [
                    "💀",
                    "dead laughing shocked"
                ]
            ]
        },
        {
            "id": "gameday",
            "label": "Game Day",
            "items": [
                [
                    "🎉",
                    "party celebration"
                ],
                [
                    "🎊",
                    "confetti"
                ],
                [
                    "🥳",
                    "party face"
                ],
                [
                    "🎈",
                    "balloon"
                ],
                [
                    "🎆",
                    "fireworks"
                ],
                [
                    "🎇",
                    "sparkler"
                ],
                [
                    "🪅",
                    "pinata party"
                ],
                [
                    "🪩",
                    "disco ball"
                ],
                [
                    "🎤",
                    "microphone"
                ],
                [
                    "🎧",
                    "headphones music"
                ],
                [
                    "🥁",
                    "drum band"
                ],
                [
                    "🎺",
                    "trumpet pep band"
                ],
                [
                    "🎷",
                    "saxophone"
                ],
                [
                    "🎸",
                    "guitar"
                ],
                [
                    "🎹",
                    "piano keyboard"
                ],
                [
                    "🪇",
                    "maracas"
                ],
                [
                    "🎼",
                    "music score"
                ],
                [
                    "🎵",
                    "music note"
                ],
                [
                    "🎶",
                    "musical notes"
                ],
                [
                    "🥂",
                    "cheers toast"
                ],
                [
                    "🍾",
                    "celebration bottle"
                ],
                [
                    "🎁",
                    "gift"
                ],
                [
                    "🎀",
                    "ribbon"
                ],
                [
                    "🏵️",
                    "rosette award"
                ],
                [
                    "🎗️",
                    "ribbon support"
                ],
                [
                    "🧨",
                    "firecracker"
                ],
                [
                    "🪄",
                    "magic wand"
                ],
                [
                    "✨",
                    "sparkles"
                ],
                [
                    "🌟",
                    "glowing star"
                ],
                [
                    "🚩",
                    "red flag foul"
                ]
            ]
        },
        {
            "id": "symbols",
            "label": "Hearts",
            "items": [
                [
                    "❤️",
                    "red heart love"
                ],
                [
                    "🧡",
                    "orange heart"
                ],
                [
                    "💛",
                    "yellow gold heart"
                ],
                [
                    "💚",
                    "green heart Siena"
                ],
                [
                    "💙",
                    "blue heart"
                ],
                [
                    "💜",
                    "purple heart"
                ],
                [
                    "🤎",
                    "brown heart"
                ],
                [
                    "🖤",
                    "black heart"
                ],
                [
                    "🩶",
                    "gray heart"
                ],
                [
                    "🤍",
                    "white heart"
                ],
                [
                    "🩷",
                    "pink heart"
                ],
                [
                    "🩵",
                    "light blue heart"
                ],
                [
                    "💔",
                    "broken heart"
                ],
                [
                    "❤️‍🔥",
                    "heart on fire"
                ],
                [
                    "❤️‍🩹",
                    "mending heart"
                ],
                [
                    "💕",
                    "two hearts"
                ],
                [
                    "💞",
                    "revolving hearts"
                ],
                [
                    "💓",
                    "beating heart"
                ],
                [
                    "💗",
                    "growing heart"
                ],
                [
                    "💖",
                    "sparkling heart"
                ],
                [
                    "💘",
                    "heart arrow"
                ],
                [
                    "💝",
                    "heart gift"
                ],
                [
                    "💟",
                    "heart decoration"
                ],
                [
                    "♥️",
                    "heart suit"
                ],
                [
                    "⭐",
                    "star"
                ],
                [
                    "⚡",
                    "lightning bolt"
                ],
                [
                    "☀️",
                    "sun"
                ],
                [
                    "❄️",
                    "snowflake"
                ],
                [
                    "☘️",
                    "four leaf clover luck"
                ],
                [
                    "♻️",
                    "recycle"
                ],
                [
                    "❗",
                    "exclamation mark"
                ],
                [
                    "❓",
                    "question mark"
                ],
                [
                    "‼️",
                    "double exclamation"
                ],
                [
                    "⁉️",
                    "exclamation question"
                ],
                [
                    "✅",
                    "check mark yes"
                ],
                [
                    "❌",
                    "cross mark no"
                ]
            ]
        },
        {
            "id": "food",
            "label": "Food",
            "items": [
                [
                    "🍕",
                    "pizza"
                ],
                [
                    "🍔",
                    "hamburger burger"
                ],
                [
                    "🍟",
                    "french fries"
                ],
                [
                    "🌭",
                    "hot dog"
                ],
                [
                    "🍿",
                    "popcorn"
                ],
                [
                    "🥨",
                    "pretzel"
                ],
                [
                    "🧀",
                    "cheese"
                ],
                [
                    "🥪",
                    "sandwich"
                ],
                [
                    "🌮",
                    "taco"
                ],
                [
                    "🌯",
                    "burrito"
                ],
                [
                    "🥙",
                    "stuffed flatbread"
                ],
                [
                    "🧆",
                    "falafel"
                ],
                [
                    "🍗",
                    "chicken leg"
                ],
                [
                    "🍖",
                    "meat bone"
                ],
                [
                    "🥓",
                    "bacon"
                ],
                [
                    "🍳",
                    "cooking egg"
                ],
                [
                    "🥞",
                    "pancakes"
                ],
                [
                    "🧇",
                    "waffle"
                ],
                [
                    "🥯",
                    "bagel"
                ],
                [
                    "🍩",
                    "donut"
                ],
                [
                    "🍪",
                    "cookie"
                ],
                [
                    "🎂",
                    "birthday cake"
                ],
                [
                    "🧁",
                    "cupcake"
                ],
                [
                    "🍦",
                    "ice cream"
                ],
                [
                    "🍨",
                    "ice cream sundae"
                ],
                [
                    "🍫",
                    "chocolate"
                ],
                [
                    "🍬",
                    "candy"
                ],
                [
                    "🍎",
                    "apple"
                ],
                [
                    "🍌",
                    "banana"
                ],
                [
                    "🍉",
                    "watermelon"
                ],
                [
                    "☕",
                    "coffee"
                ],
                [
                    "🧋",
                    "bubble tea"
                ],
                [
                    "🥤",
                    "soft drink cup"
                ],
                [
                    "🧃",
                    "juice box"
                ],
                [
                    "🍺",
                    "beer mug"
                ]
            ]
        },
        {
            "id": "nature",
            "label": "Nature",
            "items": [
                [
                    "🌞",
                    "sun face sunny"
                ],
                [
                    "🌤️",
                    "sun behind small cloud"
                ],
                [
                    "⛅",
                    "partly cloudy"
                ],
                [
                    "🌥️",
                    "sun behind large cloud"
                ],
                [
                    "☁️",
                    "cloud cloudy"
                ],
                [
                    "🌦️",
                    "sun rain"
                ],
                [
                    "🌧️",
                    "rain cloud"
                ],
                [
                    "⛈️",
                    "thunderstorm lightning"
                ],
                [
                    "🌩️",
                    "lightning cloud"
                ],
                [
                    "🌨️",
                    "snow cloud"
                ],
                [
                    "❄️",
                    "snowflake winter"
                ],
                [
                    "☃️",
                    "snowman"
                ],
                [
                    "⛄",
                    "snowman without snow"
                ],
                [
                    "🌬️",
                    "wind blowing"
                ],
                [
                    "💨",
                    "gust wind"
                ],
                [
                    "🌪️",
                    "tornado"
                ],
                [
                    "🌫️",
                    "fog"
                ],
                [
                    "🌈",
                    "rainbow"
                ],
                [
                    "☂️",
                    "umbrella"
                ],
                [
                    "☔",
                    "umbrella rain"
                ],
                [
                    "🌊",
                    "ocean wave"
                ],
                [
                    "🔥",
                    "fire"
                ],
                [
                    "🌲",
                    "evergreen tree"
                ],
                [
                    "🌳",
                    "deciduous tree"
                ],
                [
                    "🌴",
                    "palm tree"
                ],
                [
                    "🌵",
                    "cactus"
                ],
                [
                    "🌻",
                    "sunflower"
                ],
                [
                    "🌹",
                    "rose"
                ],
                [
                    "🌷",
                    "tulip"
                ],
                [
                    "🍀",
                    "four leaf clover"
                ],
                [
                    "🍁",
                    "maple leaf"
                ],
                [
                    "🍂",
                    "fallen leaves"
                ],
                [
                    "🌱",
                    "seedling"
                ],
                [
                    "🌼",
                    "blossom"
                ],
                [
                    "🌺",
                    "hibiscus"
                ]
            ]
        },
        {
            "id": "travel",
            "label": "Travel",
            "items": [
                [
                    "🚗",
                    "car automobile"
                ],
                [
                    "🚕",
                    "taxi cab"
                ],
                [
                    "🚙",
                    "sport utility vehicle"
                ],
                [
                    "🚌",
                    "bus"
                ],
                [
                    "🚎",
                    "trolleybus"
                ],
                [
                    "🏎️",
                    "racing car"
                ],
                [
                    "🚓",
                    "police car"
                ],
                [
                    "🚑",
                    "ambulance"
                ],
                [
                    "🚒",
                    "fire engine truck"
                ],
                [
                    "🚐",
                    "minibus van"
                ],
                [
                    "🚚",
                    "delivery truck"
                ],
                [
                    "🚛",
                    "articulated truck"
                ],
                [
                    "🚜",
                    "tractor"
                ],
                [
                    "🏍️",
                    "motorcycle"
                ],
                [
                    "🛵",
                    "scooter"
                ],
                [
                    "🚲",
                    "bicycle bike"
                ],
                [
                    "🛴",
                    "kick scooter"
                ],
                [
                    "🚂",
                    "locomotive train"
                ],
                [
                    "🚆",
                    "train"
                ],
                [
                    "🚇",
                    "metro subway"
                ],
                [
                    "🚊",
                    "tram"
                ],
                [
                    "✈️",
                    "airplane"
                ],
                [
                    "🛫",
                    "airplane departure"
                ],
                [
                    "🛬",
                    "airplane arrival"
                ],
                [
                    "🛩️",
                    "small airplane"
                ],
                [
                    "🚁",
                    "helicopter"
                ],
                [
                    "🚀",
                    "rocket space"
                ],
                [
                    "🛸",
                    "flying saucer"
                ],
                [
                    "⛵",
                    "sailboat"
                ],
                [
                    "🚤",
                    "speedboat"
                ],
                [
                    "🛳️",
                    "passenger ship"
                ],
                [
                    "⛴️",
                    "ferry"
                ],
                [
                    "🗺️",
                    "world map"
                ],
                [
                    "🧭",
                    "compass"
                ],
                [
                    "🧳",
                    "luggage suitcase"
                ]
            ]
        }
    ];

    var state = { popup: null, button: null, activeGroup: "siena" };
    var SAINTS_DRAFT_KEY = "sienahoopModernEmojiSaintsDraftV1";
    var saintsDraft = null;

    try {
        var savedSaintsDraft = localStorage.getItem(SAINTS_DRAFT_KEY);
        if (savedSaintsDraft) {
            var parsedSaintsDraft = JSON.parse(savedSaintsDraft);
            if (Array.isArray(parsedSaintsDraft) && parsedSaintsDraft.every(function (item) {
                return Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string";
            })) saintsDraft = parsedSaintsDraft;
        }
    } catch (ignore) {}

    function saveSaintsDraft() {
        try {
            localStorage.setItem(SAINTS_DRAFT_KEY, JSON.stringify(saintsDraft || []));
        } catch (ignore) {}
    }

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

    function groupItems(group) {
        return group.id === "siena" && saintsDraft ? saintsDraft : group.items;
    }

    function renderChoices(popup, form, groupId, query) {
        var grid = popup.querySelector(".sh-emoji-grid");
        var empty = popup.querySelector(".sh-emoji-empty");
        var tabs = popup.querySelectorAll(".sh-emoji-tab");
        var normalized = (query || "").trim().toLowerCase();
        var selected = GROUPS.filter(function (g) { return g.id === groupId; })[0] || GROUPS[0];
        var entries = normalized ? GROUPS.reduce(function (all, group) { return all.concat(groupItems(group)); }, []) : groupItems(selected);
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


    function renderSaintsEditor(popup, panel, form) {
        var saints = GROUPS.filter(function (g) { return g.id === "siena"; })[0];
        if (!saintsDraft) {
            saintsDraft = saints.items.map(function (item) { return item.slice(); });
            saveSaintsDraft();
        }
        var draft = saintsDraft;
        panel.textContent = "";
        panel.addEventListener("click", function (event) { event.stopPropagation(); });

        var title = document.createElement("div");
        title.className = "sh-emoji-admin-title";
        title.textContent = "Customize the Saints category";
        panel.appendChild(title);

        var note = document.createElement("p");
        note.className = "sh-emoji-admin-note";
        note.textContent = "Add emojis from the other categories, remove ones you don't want, and move them into your preferred order. When finished, export the list and send it back to have the shared list updated for everyone.";
        panel.appendChild(note);

        var selectedTitle = document.createElement("div");
        selectedTitle.className = "sh-emoji-admin-subtitle";
        selectedTitle.textContent = "Current Saints emojis";
        panel.appendChild(selectedTitle);

        var selectedList = document.createElement("div");
        selectedList.className = "sh-emoji-admin-selected";
        panel.appendChild(selectedList);

        function drawSelected() {
            selectedList.textContent = "";
            draft.forEach(function (item, index) {
                var row = document.createElement("div");
                row.className = "sh-emoji-admin-row";
                var face = document.createElement("span");
                face.className = "sh-emoji-admin-face";
                face.textContent = item[0];
                var desc = document.createElement("span");
                desc.className = "sh-emoji-admin-desc";
                desc.textContent = item[1];
                row.appendChild(face);
                row.appendChild(desc);
                [["↑", -1, "Move up"], ["↓", 1, "Move down"], ["×", 0, "Remove"]].forEach(function (action) {
                    var control = document.createElement("button");
                    control.type = "button";
                    control.className = "sh-emoji-admin-action";
                    control.textContent = action[0];
                    control.title = action[2];
                    control.disabled = action[1] === -1 ? index === 0 : action[1] === 1 ? index === draft.length - 1 : false;
                    control.addEventListener("click", function () {
                        if (action[1] === 0) draft.splice(index, 1);
                        else {
                            var target = index + action[1];
                            var swap = draft[index];
                            draft[index] = draft[target];
                            draft[target] = swap;
                        }
                        saveSaintsDraft();
                        drawSelected();
                        drawAvailable(availableSearch.value);
                        renderChoices(popup, form, "siena", "");
                    });
                    row.appendChild(control);
                });
                selectedList.appendChild(row);
            });
            if (!draft.length) {
                var none = document.createElement("div");
                none.className = "sh-emoji-admin-note";
                none.textContent = "No emojis selected yet. Add some below.";
                selectedList.appendChild(none);
            }
        }

        var availableTitle = document.createElement("div");
        availableTitle.className = "sh-emoji-admin-subtitle";
        availableTitle.textContent = "Add emojis";
        panel.appendChild(availableTitle);

        var availableSearch = document.createElement("input");
        availableSearch.type = "search";
        availableSearch.className = "sh-emoji-search sh-emoji-admin-search";
        availableSearch.placeholder = "Find an emoji to add";
        panel.appendChild(availableSearch);

        var availableGrid = document.createElement("div");
        availableGrid.className = "sh-emoji-admin-available";
        panel.appendChild(availableGrid);

        function drawAvailable(query) {
            var term = (query || "").trim().toLowerCase();
            availableGrid.textContent = "";
            var seen = {};
            GROUPS.forEach(function (group) {
                if (group.id === "siena") return;
                group.items.forEach(function (item) {
                    if (seen[item[0]]) return;
                    seen[item[0]] = true;
                    if (draft.some(function (chosen) { return chosen[0] === item[0]; })) return;
                    if (term && (item[0] + " " + item[1]).toLowerCase().indexOf(term) === -1) return;
                    var add = document.createElement("button");
                    add.type = "button";
                    add.className = "sh-emoji-choice";
                    add.textContent = item[0];
                    add.title = "Add " + item[1];
                    add.addEventListener("click", function () {
                        draft.push(item.slice());
                        saveSaintsDraft();
                        drawSelected();
                        drawAvailable(availableSearch.value);
                        renderChoices(popup, form, "siena", "");
                    });
                    availableGrid.appendChild(add);
                });
            });
        }

        availableSearch.addEventListener("input", function () { drawAvailable(availableSearch.value); });
        var exportButton = document.createElement("button");
        exportButton.type = "button";
        exportButton.className = "sh-emoji-admin-export";
        exportButton.textContent = "Export Saints list";
        panel.appendChild(exportButton);

        var output = document.createElement("textarea");
        output.className = "sh-emoji-admin-output";
        output.readOnly = true;
        output.rows = 7;
        output.setAttribute("aria-label", "Exported Saints emoji list");
        output.hidden = true;
        panel.appendChild(output);

        var copyButton = document.createElement("button");
        copyButton.type = "button";
        copyButton.className = "sh-emoji-admin-export";
        copyButton.textContent = "Copy exported list";
        copyButton.hidden = true;
        panel.appendChild(copyButton);

        exportButton.addEventListener("click", function () {
            output.value = JSON.stringify(draft, null, 2);
            output.hidden = false;
            copyButton.hidden = false;
            output.focus();
            output.select();
        });
        copyButton.addEventListener("click", function () {
            output.focus();
            output.select();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(output.value).then(function () {
                    copyButton.textContent = "Copied — send the list back to update everyone";
                }).catch(function () {
                    copyButton.textContent = "Selected — press Ctrl+C to copy";
                });
            } else {
                copyButton.textContent = "Selected — press Ctrl+C to copy";
            }
        });

        drawSelected();
        drawAvailable("");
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

        if (ADMIN_MODE) {
            var adminToggle = document.createElement("button");
            adminToggle.type = "button";
            adminToggle.className = "sh-emoji-admin-toggle";
            adminToggle.textContent = "Customize Saints";
            var adminPanel = document.createElement("div");
            adminPanel.className = "sh-emoji-admin-panel";
            adminPanel.hidden = true;
            adminToggle.addEventListener("click", function () {
                adminPanel.hidden = !adminPanel.hidden;
                adminToggle.textContent = adminPanel.hidden ? "Customize Saints" : "Close Saints editor";
                if (!adminPanel.hidden && !adminPanel.getAttribute("data-ready")) {
                    renderSaintsEditor(popup, adminPanel, form);
                    adminPanel.setAttribute("data-ready", "true");
                }
            });
            popup.appendChild(adminToggle);
            popup.appendChild(adminPanel);
        }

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
        adminMode: ADMIN_MODE,
        close: closePopup
    };
})();