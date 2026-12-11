(function () {
    "use strict";
    if (window.SienaHoopModernEmojiPicker) return;

    var VERSION = "1.0.0";
    var ADMIN_MODE = new URLSearchParams(window.location.search).get("shEmojiAdmin") === "1";
    var SAINTS_DRAFT_KEY = "sienahoopModernEmojiSaintsDraftV2";
    var RECENT_KEY = "sienahoopModernEmojiRecentV1";
    var MAX_RECENT = 24;
    var STYLE_ID = "sh-modern-emoji-style";
    var POPUP_ID = "sh-emoji-popup";
    var POPUP_WIDTH = 340;
    var FORM_SELECTOR = [
        "form.form_post_new",
        "form.form_post_edit",
        "form.form_post_quick_reply",
        "form.form_conversation_new",
        "form.form_message_new"
    ].join(", ");

    var GROUPS = [
        {
            id: "siena",
            label: "Saints",
            icon: "🐶",
            items: [
                ["🐶", "Saint Bernard dog mascot puppy"],
                ["🐕", "Saint Bernard dog"],
                ["🐾", "paw prints paws"],
                ["🦴", "dog bone"],
                ["🦮", "Saint Bernard helper dog"],
                ["🏀", "Saints basketball hoops"],
                ["⛹️", "basketball player dribble"],
                ["🏆", "championship trophy"],
                ["🥇", "first place gold medal champion"],
                ["🏅", "medal award"],
                ["💚", "Siena green heart"],
                ["💛", "Siena gold heart"],
                ["☘️", "clover luck"],
                ["🍀", "four leaf clover luck"],
                ["📣", "cheer megaphone"],
                ["🙌", "raise hands celebration"],
                ["👏", "clap applause"],
                ["🏟️", "arena stadium MVP"],
                ["🎟️", "game ticket"],
                ["⏱️", "shot clock stopwatch timer"],
                ["🔔", "buzzer bell"],
                ["🔥", "fire hot streak"],
                ["💯", "perfect hundred"],
                ["💪", "strong muscle"],
                ["😇", "angel saint halo"],
                ["👼", "cherub angel"],
                ["👑", "crown king queen"],
                ["🐐", "goat greatest of all time"],
                ["🎉", "party celebration"],
                ["🎊", "confetti"],
                ["🥳", "party celebration face"],
                ["⚡", "lightning bolt"],
                ["🧨", "firecracker"],
                ["🚀", "rocket takeoff"],
                ["🛸", "flying saucer"],
                ["⭐", "star"],
                ["🌟", "glowing star"],
                ["✨", "sparkles magic"],
                ["🎯", "bullseye three pointer"],
                ["📊", "stats chart box score"],
                ["📈", "trending up win streak"]
            ]
        },
        {
            id: "faces",
            label: "Faces",
            icon: "😀",
            items: [
                ["😀", "happy grin smile"],
                ["😃", "big smile"],
                ["😄", "laughing smile"],
                ["😁", "beaming grin"],
                ["😆", "laugh hard"],
                ["😅", "nervous laugh sweat"],
                ["😂", "tears of joy laughing"],
                ["🤣", "rolling on floor laughing"],
                ["🥹", "holding back tears moved"],
                ["😊", "pleased happy blush"],
                ["😇", "angel innocent halo"],
                ["🙂", "slight smile"],
                ["🙃", "upside down sarcastic"],
                ["😉", "wink"],
                ["😌", "relieved calm"],
                ["😍", "heart eyes love"],
                ["🥰", "smiling hearts adore"],
                ["😘", "kiss blow"],
                ["😗", "kissing"],
                ["😋", "yummy delicious"],
                ["😛", "tongue playful"],
                ["😜", "wink tongue crazy"],
                ["🤪", "zany goofy wild"],
                ["😝", "squinting tongue"],
                ["🤑", "money eyes rich"],
                ["🤗", "hugging warm"],
                ["🤭", "hand over mouth giggle"],
                ["🤫", "shushing quiet shh"],
                ["🤔", "thinking hmm"],
                ["🫡", "salute respect"],
                ["🤐", "zipper mouth quiet"],
                ["🤨", "skeptical raised eyebrow"],
                ["😐", "neutral straight face"],
                ["😑", "expressionless blank"],
                ["😶", "no mouth speechless"],
                ["😶‍🌫️", "head in clouds dazed"],
                ["😏", "smirk"],
                ["😒", "unamused annoyed"],
                ["🙄", "eye roll"],
                ["😬", "grimace awkward"],
                ["😮‍💨", "exhale sigh relief"],
                ["🤥", "lying pinocchio"],
                ["🫠", "melting embarrassed"],
                ["😴", "sleepy bored"],
                ["🥱", "yawn tired"],
                ["😵", "dizzy knocked out"],
                ["🤯", "mind blown"],
                ["🤠", "cowboy yeehaw"],
                ["🥳", "party celebrating"],
                ["🥸", "disguise glasses"],
                ["😎", "cool sunglasses"],
                ["🤓", "nerd glasses stats"],
                ["🧐", "monocle examining"],
                ["😕", "confused"],
                ["😟", "worried"],
                ["🙁", "frown slight"],
                ["😮", "open mouth surprised"],
                ["😯", "hushed shocked"],
                ["😲", "astonished amazed"],
                ["😳", "flushed embarrassed"],
                ["🥺", "pleading puppy eyes"],
                ["😦", "frowning open mouth"],
                ["😨", "fearful scared"],
                ["😰", "anxious sweat"],
                ["😥", "sad relieved"],
                ["😢", "sad tear"],
                ["😭", "sobbing crying"],
                ["😱", "screaming shocked"],
                ["😖", "confounded frustrated"],
                ["😞", "disappointed"],
                ["😩", "weary exhausted"],
                ["😫", "tired fed up"],
                ["😤", "frustrated huff"],
                ["😡", "angry mad"],
                ["😠", "angry grumpy"],
                ["🤬", "cursing furious"],
                ["🤢", "nauseated sick"],
                ["🤮", "vomiting disgusted"],
                ["🤧", "sneezing tissue"],
                ["🥵", "hot overheated"],
                ["🥶", "freezing cold"],
                ["😈", "smiling devil"],
                ["👿", "angry devil"],
                ["🤡", "clown"],
                ["💩", "poop"],
                ["👻", "ghost boo"],
                ["💀", "skull dead laughing"],
                ["👽", "alien"],
                ["🤖", "robot"]
            ]
        },
        {
            id: "hands",
            label: "Hands",
            icon: "🙌",
            items: [
                ["👍", "thumbs up yes good agree"],
                ["👎", "thumbs down no boo"],
                ["👏", "clap applause bravo"],
                ["🙌", "raising hands celebration"],
                ["🫶", "heart hands love"],
                ["👐", "open hands"],
                ["🤲", "palms up together"],
                ["🤝", "handshake deal agree"],
                ["🙏", "folded hands please thank pray"],
                ["✊", "raised fist power"],
                ["👊", "fist bump"],
                ["🤛", "left fist bump"],
                ["🤜", "right fist bump"],
                ["🤞", "crossed fingers luck"],
                ["✌️", "peace victory"],
                ["🫰", "snap fingers money"],
                ["🤟", "love you gesture"],
                ["🤘", "rock on horns"],
                ["🤙", "call me shaka"],
                ["👌", "ok perfect"],
                ["🤌", "pinched fingers italian"],
                ["🤏", "pinching tiny close"],
                ["👋", "wave hello goodbye"],
                ["🤚", "raised back of hand"],
                ["🖐️", "hand five"],
                ["✋", "stop high five"],
                ["🖖", "vulcan salute"],
                ["👈", "point left"],
                ["👉", "point right"],
                ["👆", "point up"],
                ["👇", "point down"],
                ["☝️", "index pointing up number one"],
                ["🫵", "pointing at you"],
                ["💪", "flexed bicep strong"],
                ["👀", "eyes looking watching"],
                ["👁️", "eye"],
                ["🧠", "brain smart"],
                ["🗣️", "speaking shouting coach"],
                ["🤦", "facepalm disbelief"],
                ["🤷", "shrug dunno"],
                ["🙋", "raising hand volunteer"],
                ["🙅", "no gesture stop"],
                ["🙆", "ok gesture"],
                ["🙇", "bowing respect"]
            ]
        },
        {
            id: "sports",
            label: "Sports",
            icon: "🏀",
            items: [
                ["🏀", "basketball ball hoops"],
                ["⛹️", "basketball player dribble"],
                ["🏟️", "basketball arena stadium"],
                ["🥅", "goal net hoop"],
                ["🎽", "jersey uniform"],
                ["👟", "basketball sneakers shoes"],
                ["🧢", "team cap hat"],
                ["📋", "coach clipboard playbook"],
                ["⏱️", "shot clock stopwatch timer"],
                ["📊", "stats chart box score"],
                ["📈", "winning stats rising"],
                ["📉", "losing stats falling"],
                ["🔔", "buzzer bell"],
                ["📣", "crowd megaphone"],
                ["📢", "loudspeaker announcer"],
                ["🎟️", "game ticket"],
                ["🎫", "admission ticket"],
                ["🏆", "championship trophy"],
                ["🥇", "first place gold medal"],
                ["🥈", "second place silver medal"],
                ["🥉", "third place bronze medal"],
                ["🏅", "sports medal"],
                ["🎖️", "award decoration"],
                ["🏃", "player running fast break"],
                ["🧑‍⚖️", "referee official whistle"],
                ["🤼", "players wrestling rebound"],
                ["💺", "arena seat bench"],
                ["📺", "game broadcast television"],
                ["🎥", "game film video"],
                ["📻", "radio broadcast"],
                ["📝", "score sheet notes"],
                ["🏈", "American football"],
                ["🏉", "rugby football"],
                ["⚾", "baseball"],
                ["🥎", "softball"],
                ["⚽", "soccer football"],
                ["🏐", "volleyball"],
                ["🎾", "tennis"],
                ["🏓", "ping pong table tennis"],
                ["🏸", "badminton"],
                ["🏒", "ice hockey"],
                ["🥍", "lacrosse"],
                ["🏑", "field hockey"],
                ["🏏", "cricket"],
                ["🥊", "boxing glove"],
                ["🥋", "martial arts uniform"],
                ["⛳", "golf flag hole"],
                ["🏌️", "golfer"],
                ["🎳", "bowling"],
                ["🏹", "archery bow"],
                ["🎯", "target bullseye"],
                ["🤺", "fencing"],
                ["🤽", "water polo"],
                ["🏊", "swimming"],
                ["🚴", "cycling"],
                ["🚵", "mountain biking"],
                ["🏋️", "weightlifting gym"],
                ["🤸", "gymnastics"],
                ["⛸️", "ice skating"],
                ["🎿", "skiing"],
                ["🏂", "snowboarding"],
                ["🛹", "skateboarding"],
                ["🥌", "curling stone"]
            ]
        },
        {
            id: "gameday",
            label: "Game Day",
            icon: "🎉",
            items: [
                ["🎉", "party celebration"],
                ["🎊", "confetti"],
                ["🥳", "party face"],
                ["🎈", "balloon"],
                ["🎆", "fireworks"],
                ["🎇", "sparkler"],
                ["🪅", "pinata party"],
                ["🪩", "disco ball"],
                ["🎤", "microphone"],
                ["🎧", "headphones music"],
                ["🥁", "drum pep band"],
                ["🎺", "trumpet pep band"],
                ["🎷", "saxophone"],
                ["🎸", "guitar"],
                ["🎹", "piano keyboard"],
                ["🪇", "maracas"],
                ["🎼", "music score"],
                ["🎵", "music note"],
                ["🎶", "musical notes"],
                ["🥂", "cheers toast"],
                ["🍾", "champagne bottle"],
                ["🍻", "clinking beer mugs"],
                ["🍺", "beer mug"],
                ["🎁", "gift"],
                ["🎀", "ribbon"],
                ["🏵️", "rosette award"],
                ["🎗️", "ribbon support"],
                ["🧨", "firecracker"],
                ["🪄", "magic wand"],
                ["✨", "sparkles"],
                ["🌟", "glowing star"],
                ["🚩", "red flag foul penalty"],
                ["🏁", "checkered flag finish"],
                ["📸", "camera flash photo"],
                ["🔊", "loud sound volume"],
                ["🗣️", "cheering shouting"],
                ["👑", "crown champion"]
            ]
        },
        {
            id: "symbols",
            label: "Hearts & Symbols",
            icon: "❤️",
            items: [
                ["❤️", "red heart love"],
                ["🧡", "orange heart"],
                ["💛", "yellow gold heart Siena"],
                ["💚", "green heart Siena"],
                ["💙", "blue heart"],
                ["💜", "purple heart"],
                ["🤎", "brown heart"],
                ["🖤", "black heart"],
                ["🩶", "gray heart"],
                ["🤍", "white heart"],
                ["🩷", "pink heart"],
                ["🩵", "light blue heart"],
                ["💔", "broken heart"],
                ["❤️‍🔥", "heart on fire"],
                ["❤️‍🩹", "mending heart"],
                ["💕", "two hearts"],
                ["💞", "revolving hearts"],
                ["💓", "beating heart"],
                ["💗", "growing heart"],
                ["💖", "sparkling heart"],
                ["💘", "heart arrow"],
                ["💝", "heart gift"],
                ["💟", "heart decoration"],
                ["♥️", "heart suit"],
                ["⭐", "star"],
                ["💫", "dizzy star"],
                ["⚡", "lightning bolt"],
                ["🔥", "fire lit"],
                ["💥", "boom collision impact"],
                ["💯", "100 percent perfect"],
                ["✅", "check mark yes"],
                ["❌", "cross mark no"],
                ["⭕", "circle ring"],
                ["❗", "exclamation mark"],
                ["❓", "question mark"],
                ["‼️", "double exclamation"],
                ["⁉️", "exclamation question"],
                ["⚠️", "warning alert"],
                ["🚨", "siren alert emergency"],
                ["🛑", "stop sign"],
                ["♻️", "recycle"],
                ["1️⃣", "one number 1"],
                ["2️⃣", "two number 2"],
                ["3️⃣", "three number 3"],
                ["🔟", "ten number 10"],
                ["🔝", "top arrow"],
                ["🆕", "new badge"],
                ["🔒", "locked"],
                ["🔓", "unlocked"],
                ["📌", "pushpin pinned"],
                ["💡", "lightbulb idea"],
                ["💰", "money bag"]
            ]
        },
        {
            id: "food",
            label: "Food & Drink",
            icon: "🍕",
            items: [
                ["🍕", "pizza"],
                ["🍔", "hamburger burger"],
                ["🍟", "french fries"],
                ["🌭", "hot dog"],
                ["🍿", "popcorn"],
                ["🥨", "pretzel"],
                ["🧀", "cheese"],
                ["🥪", "sandwich"],
                ["🌮", "taco"],
                ["🌯", "burrito"],
                ["🥙", "stuffed flatbread"],
                ["🧆", "falafel"],
                ["🍗", "chicken wing drumstick"],
                ["🍖", "meat bone ribs"],
                ["🥩", "steak cut"],
                ["🥓", "bacon"],
                ["🍳", "cooking egg"],
                ["🥞", "pancakes"],
                ["🧇", "waffle"],
                ["🥯", "bagel"],
                ["🥐", "croissant"],
                ["🥖", "baguette bread"],
                ["🍝", "spaghetti pasta"],
                ["🍜", "ramen noodles"],
                ["🍣", "sushi"],
                ["🍤", "fried shrimp"],
                ["🥗", "green salad"],
                ["🍩", "donut"],
                ["🍪", "cookie"],
                ["🎂", "birthday cake"],
                ["🧁", "cupcake"],
                ["🍰", "cake slice"],
                ["🥧", "pie"],
                ["🍦", "ice cream"],
                ["🍨", "ice cream sundae"],
                ["🍫", "chocolate"],
                ["🍬", "candy"],
                ["🍎", "apple"],
                ["🍌", "banana"],
                ["🍉", "watermelon"],
                ["🍓", "strawberry"],
                ["🍇", "grapes"],
                ["🌶️", "hot pepper spicy"],
                ["☕", "coffee"],
                ["🧋", "bubble tea"],
                ["🥤", "soft drink soda cup"],
                ["🧃", "juice box"],
                ["🍺", "beer mug"],
                ["🍻", "cheers beers"],
                ["🍷", "wine glass"],
                ["🥃", "whiskey tumbler"],
                ["🍸", "cocktail martini"],
                ["🍹", "tropical drink"]
            ]
        },
        {
            id: "nature",
            label: "Nature & Animals",
            icon: "🌲",
            items: [
                ["🐶", "dog puppy"],
                ["🐱", "cat kitty"],
                ["🐻", "bear"],
                ["🦁", "lion"],
                ["🐯", "tiger"],
                ["🦊", "fox"],
                ["🐺", "wolf"],
                ["🐴", "horse bronc"],
                ["🦅", "eagle hawk"],
                ["🦉", "owl"],
                ["🦆", "duck"],
                ["🦈", "shark"],
                ["🐍", "snake"],
                ["🐝", "bee"],
                ["🦋", "butterfly"],
                ["🐐", "goat"],
                ["🐎", "racehorse"],
                ["🌞", "sun face sunny"],
                ["☀️", "sun bright"],
                ["🌤️", "sun behind small cloud"],
                ["⛅", "partly cloudy"],
                ["☁️", "cloud cloudy"],
                ["🌦️", "sun rain"],
                ["🌧️", "rain cloud"],
                ["⛈️", "thunderstorm lightning"],
                ["🌩️", "lightning cloud"],
                ["🌨️", "snow cloud"],
                ["❄️", "snowflake winter"],
                ["☃️", "snowman"],
                ["⛄", "snowman without snow"],
                ["🌬️", "wind blowing"],
                ["💨", "gust wind fast"],
                ["🌪️", "tornado"],
                ["🌈", "rainbow"],
                ["☔", "umbrella rain"],
                ["🌊", "ocean wave"],
                ["🌲", "evergreen tree"],
                ["🌳", "deciduous tree"],
                ["🌴", "palm tree"],
                ["🌵", "cactus"],
                ["🌻", "sunflower"],
                ["🌹", "rose"],
                ["🌷", "tulip"],
                ["🍀", "four leaf clover"],
                ["🍁", "maple leaf"],
                ["🍂", "fallen leaves"],
                ["🌱", "seedling"],
                ["🌼", "blossom"],
                ["🌺", "hibiscus"]
            ]
        },
        {
            id: "travel",
            label: "Travel & Objects",
            icon: "🚗",
            items: [
                ["🚗", "car automobile"],
                ["🚕", "taxi cab"],
                ["🚙", "sport utility vehicle"],
                ["🚌", "team bus"],
                ["🏎️", "racing car fast"],
                ["🚓", "police car"],
                ["🚑", "ambulance"],
                ["🚒", "fire engine truck"],
                ["🚚", "delivery truck"],
                ["🚜", "tractor"],
                ["🏍️", "motorcycle"],
                ["🚲", "bicycle bike"],
                ["🚂", "locomotive train"],
                ["🚆", "train"],
                ["🚇", "metro subway"],
                ["✈️", "airplane"],
                ["🛫", "airplane departure"],
                ["🛬", "airplane arrival"],
                ["🚁", "helicopter"],
                ["🚀", "rocket space"],
                ["🛸", "flying saucer"],
                ["⛵", "sailboat"],
                ["🚤", "speedboat"],
                ["🗺️", "world map"],
                ["🧭", "compass"],
                ["🧳", "luggage road trip"],
                ["📱", "smartphone mobile"],
                ["💻", "laptop computer"],
                ["📷", "camera photo"],
                ["📅", "calendar schedule"],
                ["⏰", "alarm clock"],
                ["⌛", "hourglass waiting"],
                ["🔑", "key"],
                ["🔨", "hammer"],
                ["🧹", "broom sweep"],
                ["🗑️", "trash can"],
                ["✏️", "pencil write"]
            ]
        }
    ];

    var state = {
        popup: null,
        activeButton: null,
        activeForm: null,
        activeGroup: "siena",
        rafPending: false
    };

    var saintsDraft = loadJsonArray(SAINTS_DRAFT_KEY);
    var recentEmojis = loadRecentEmojis();

    function loadJsonArray(key) {
        try {
            var raw = localStorage.getItem(key);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.every(function (item) {
                return Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string";
            })) {
                return parsed;
            }
        } catch (ignore) {}
        return null;
    }

    function loadRecentEmojis() {
        try {
            var raw = localStorage.getItem(RECENT_KEY);
            if (!raw) return [];
            var parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed.filter(function (item) {
                    return Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string";
                }).slice(0, MAX_RECENT);
            }
        } catch (ignore) {}
        return [];
    }

    function saveSaintsDraft() {
        try {
            localStorage.setItem(SAINTS_DRAFT_KEY, JSON.stringify(saintsDraft || []));
        } catch (ignore) {}
    }

    function recordRecent(item) {
        if (!item || !item[0]) return;
        recentEmojis = [item].concat(recentEmojis.filter(function (existing) {
            return existing[0] !== item[0];
        })).slice(0, MAX_RECENT);
        try {
            localStorage.setItem(RECENT_KEY, JSON.stringify(recentEmojis));
        } catch (ignore) {}
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = [
            ".sh-modern-emoji-button { margin-left: 6px; cursor: pointer; }",
            "#" + POPUP_ID + " { position: fixed; z-index: 99999; width: " + POPUP_WIDTH + "px; max-width: calc(100vw - 16px); box-sizing: border-box; background: #ffffff; border: 1px solid #b99a45; border-radius: 8px; box-shadow: 0 12px 28px rgba(3, 30, 22, 0.28); font-family: Arial, Helvetica, sans-serif; color: #23372d; overflow: hidden; }",
            "#" + POPUP_ID + " * { box-sizing: border-box; }",
            "#" + POPUP_ID + " .sh-emoji-top { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; background: #062f22; border-bottom: 2px solid #e8c75a; color: #ffffff; }",
            "#" + POPUP_ID + " .sh-emoji-heading { font-size: 12px; font-weight: 800; letter-spacing: 0.7px; text-transform: uppercase; color: #e8c75a; }",
            "#" + POPUP_ID + " .sh-emoji-close { background: transparent; border: 1px solid rgba(232, 199, 90, 0.45); border-radius: 4px; color: #ffffff; width: 24px; height: 24px; padding: 0; font-size: 16px; line-height: 22px; text-align: center; cursor: pointer; }",
            "#" + POPUP_ID + " .sh-emoji-close:hover { background: #006b3f; color: #e8c75a; }",
            "#" + POPUP_ID + " .sh-emoji-search-wrap { padding: 8px 8px 6px; background: #f4f6f4; border-bottom: 1px solid #d9e2dc; }",
            "#" + POPUP_ID + " .sh-emoji-search { width: 100%; height: 30px; padding: 4px 9px; border: 1px solid #c6d2cb; border-radius: 4px; font-size: 12.5px; color: #23372d; background: #ffffff; outline: none; }",
            "#" + POPUP_ID + " .sh-emoji-search:focus { border-color: #006b3f; box-shadow: 0 0 0 2px rgba(0, 107, 63, 0.15); }",
            "#" + POPUP_ID + " .sh-emoji-tabs { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 2px; padding: 4px 6px; background: #f4f6f4; border-bottom: 1px solid #d9e2dc; }",
            "#" + POPUP_ID + " .sh-emoji-tab { display: flex; align-items: center; justify-content: center; height: 28px; padding: 0; margin: 0; border: 1px solid transparent; border-radius: 4px; background: transparent; font-size: 15px; line-height: 1; cursor: pointer; transition: background-color 0.12s ease, border-color 0.12s ease; }",
            "#" + POPUP_ID + " .sh-emoji-tab:hover { background: #e3ece6; }",
            "#" + POPUP_ID + " .sh-emoji-tab.is-active { background: #006b3f; border-color: #e8c75a; box-shadow: inset 0 -2px 0 #e8c75a; }",
            "#" + POPUP_ID + " .sh-emoji-group-bar { display: flex; align-items: center; justify-content: space-between; padding: 5px 10px 3px; font-size: 10.5px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; color: #54665c; }",
            "#" + POPUP_ID + " .sh-emoji-grid { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; max-height: 232px; overflow-y: auto; overflow-x: hidden; padding: 4px 8px 8px; }",
            "#" + POPUP_ID + " .sh-emoji-choice { display: flex; align-items: center; justify-content: center; width: 100%; min-width: 0; height: 34px; padding: 0; margin: 0; border: 1px solid transparent; border-radius: 5px; background: transparent; font-size: 20px; line-height: 1; overflow: hidden; cursor: pointer; }",
            "#" + POPUP_ID + " .sh-emoji-choice:hover { background: #e8f0eb; border-color: #b7cbc0; }",
            "#" + POPUP_ID + " .sh-emoji-empty { padding: 18px 12px; text-align: center; font-size: 12.5px; color: #647169; }",
            "#" + POPUP_ID + " .sh-emoji-admin-toggle { background: transparent; border: none; padding: 0; color: #006b3f; font-size: 11px; font-weight: 700; text-decoration: underline; cursor: pointer; text-transform: none; letter-spacing: 0; }",
            "#" + POPUP_ID + " .sh-emoji-admin-panel { padding: 8px; max-height: 260px; overflow-y: auto; background: #f8faf8; border-bottom: 1px solid #d9e2dc; font-size: 12px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-title { font-weight: 800; color: #062f22; margin-bottom: 4px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-subtitle { font-weight: 700; color: #23372d; margin: 8px 0 4px; font-size: 11px; text-transform: uppercase; }",
            "#" + POPUP_ID + " .sh-emoji-admin-note { margin: 0 0 6px; color: #54665c; font-size: 11px; line-height: 1.4; }",
            "#" + POPUP_ID + " .sh-emoji-admin-selected { max-height: 120px; overflow-y: auto; border: 1px solid #d9e2dc; border-radius: 4px; background: #ffffff; }",
            "#" + POPUP_ID + " .sh-emoji-admin-row { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-bottom: 1px solid #eef2ef; }",
            "#" + POPUP_ID + " .sh-emoji-admin-face { font-size: 16px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-desc { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-action { padding: 2px 6px; border: 1px solid #c6d2cb; border-radius: 3px; background: #f4f6f4; color: #23372d; cursor: pointer; font-size: 11px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-available { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; max-height: 100px; overflow-y: auto; margin-top: 4px; }",
            "#" + POPUP_ID + " .sh-emoji-admin-export { margin-top: 8px; margin-right: 6px; padding: 5px 9px; border: 1px solid #e8c75a; border-radius: 4px; background: #006b3f; color: #ffffff; font-size: 11px; font-weight: 700; cursor: pointer; }",
            "#" + POPUP_ID + " .sh-emoji-admin-output { width: 100%; margin-top: 6px; font-family: monospace; font-size: 11px; }"
        ].join("\n");
        document.head.appendChild(style);
    }

    function isDesktop() {
        return window.matchMedia && window.matchMedia("(min-width: 768px) and (pointer: fine)").matches;
    }

    function isElementVisible(el) {
        if (!el) return false;
        if (el.offsetParent !== null) return true;
        var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        return Boolean(rect && rect.width > 0 && rect.height > 0);
    }

    function getEditor(form) {
        var bbcode = form.querySelector(".bbcode-editor textarea");
        var message = form.querySelector('textarea[name="message"]');
        var visualFrame = form.querySelector(".ui-wysiwyg iframe, .wysiwyg-editor iframe, iframe");
        var visibleTextarea = isElementVisible(bbcode) ? bbcode : (isElementVisible(message) ? message : null);
        return {
            visibleTextarea: visibleTextarea,
            fallbackTextarea: bbcode || message,
            message: message || bbcode,
            visualFrame: isElementVisible(visualFrame) ? visualFrame : null
        };
    }

    function insertIntoVisualFrame(frame, emoji) {
        try {
            var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
            var win = frame.contentWindow;
            if (!doc || !doc.body) return false;
            win.focus();
            var sel = win.getSelection ? win.getSelection() : null;
            if (doc.queryCommandSupported && doc.queryCommandSupported("insertText")) {
                if (doc.execCommand("insertText", false, emoji)) return true;
            }
            if (sel && sel.rangeCount > 0) {
                var range = sel.getRangeAt(0);
                if (doc.body.contains(range.commonAncestorContainer)) {
                    range.deleteContents();
                    var textNode = doc.createTextNode(emoji);
                    range.insertNode(textNode);
                    range.setStartAfter(textNode);
                    range.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(range);
                    return true;
                }
            }
            doc.body.appendChild(doc.createTextNode(emoji));
            return true;
        } catch (ignore) {
            return false;
        }
    }

    function insertEmoji(form, emoji) {
        var fields = getEditor(form);
        if (fields.visualFrame && !fields.visibleTextarea) {
            if (window.tinyMCE && window.tinyMCE.activeEditor && !window.tinyMCE.activeEditor.isHidden()) {
                try {
                    window.tinyMCE.activeEditor.execCommand("mceInsertContent", false, emoji);
                    return;
                } catch (ignore) {}
            }
            if (insertIntoVisualFrame(fields.visualFrame, emoji)) return;
        }

        var editor = fields.visibleTextarea || fields.fallbackTextarea;
        var message = fields.message;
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
        state.activeButton = null;
        state.activeForm = null;
    }

    function allGroupsWithRecent() {
        return [{ id: "recent", label: "Recent", icon: "🕒", items: recentEmojis }].concat(GROUPS);
    }

    function groupItems(group) {
        if (group.id === "recent") return recentEmojis;
        return group.id === "siena" && saintsDraft ? saintsDraft : group.items;
    }

function positionPopup(popup, button) {
        if (!popup || !button) return;
        var rect = button.getBoundingClientRect();
        var vw = document.documentElement.clientWidth || window.innerWidth;
        var vh = document.documentElement.clientHeight || window.innerHeight;
        var popupWidth = Math.min(popup.offsetWidth || POPUP_WIDTH, vw - 16);
        var popupHeight = popup.offsetHeight || 360;
        var preferredLeft = rect.left + popupWidth > vw - 8 ? rect.right - popupWidth : rect.left;
        var left = Math.max(8, Math.min(preferredLeft, vw - popupWidth - 8));
        var spaceBelow = vh - rect.bottom;
        var top = spaceBelow < popupHeight + 12 && rect.top > popupHeight + 12
            ? rect.top - popupHeight - 6
            : rect.bottom + 6;
        top = Math.max(8, Math.min(top, Math.max(8, vh - popupHeight - 8)));
        popup.style.top = Math.round(top) + "px";
        popup.style.left = Math.round(left) + "px";
    }

    function renderChoices(popup, form, groupId, query) {
        var grid = popup.querySelector(".sh-emoji-grid");
        var empty = popup.querySelector(".sh-emoji-empty");
        var labelEl = popup.querySelector(".sh-emoji-group-label");
        var tabs = popup.querySelectorAll(".sh-emoji-tab");
        var normalized = (query || "").trim().toLowerCase();
        var groups = allGroupsWithRecent();
        var selected = groups.filter(function (g) { return g.id === groupId; })[0] || GROUPS[0];
        var entries = normalized
            ? GROUPS.reduce(function (all, group) { return all.concat(groupItems(group)); }, [])
            : groupItems(selected);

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
                recordRecent(item);
                insertEmoji(form, item[0]);
            });
            grid.appendChild(choice);
            count++;
        });

        if (labelEl) {
            labelEl.textContent = (normalized ? "SEARCH RESULTS" : selected.label) + " · " + count;
        }
        empty.textContent = !normalized && selected.id === "recent" && count === 0
            ? "No recently used emojis yet — pick one from another category."
            : "No matching emojis found.";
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
        note.textContent = "Add emojis from the other categories, remove ones you don't want, and reorder them. Export the list when finished.";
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
        availableSearch.className = "sh-emoji-search";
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
        output.rows = 6;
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
                    copyButton.textContent = "Copied to clipboard";
                }).catch(function () {
                    copyButton.textContent = "Selected — press Ctrl+C";
                });
            } else {
                copyButton.textContent = "Selected — press Ctrl+C";
            }
        });

        drawSelected();
        drawAvailable("");
    }

    function openPopup(button, form) {
        closePopup();
        injectStyles();
        var popup = document.createElement("div");
        popup.id = POPUP_ID;
        popup.className = "sh-emoji-popup";
        popup.setAttribute("role", "dialog");
        popup.setAttribute("aria-label", "Choose an emoji");

        var top = document.createElement("div");
        top.className = "sh-emoji-top";
        var heading = document.createElement("div");
        heading.className = "sh-emoji-heading";
        heading.textContent = "Saints Emoji Picker";
        var close = document.createElement("button");
        close.type = "button";
        close.className = "sh-emoji-close";
        close.textContent = "×";
        close.setAttribute("aria-label", "Close emoji picker");
        close.addEventListener("click", closePopup);
        top.appendChild(heading);
        top.appendChild(close);
        popup.appendChild(top);

        var searchWrap = document.createElement("div");
        searchWrap.className = "sh-emoji-search-wrap";
        var search = document.createElement("input");
        search.type = "search";
        search.className = "sh-emoji-search";
        search.placeholder = "Search emojis (e.g. basketball, laugh, heart)";
        search.setAttribute("aria-label", "Search emojis");
        searchWrap.appendChild(search);
        popup.appendChild(searchWrap);

        var tabs = document.createElement("div");
        tabs.className = "sh-emoji-tabs";
        allGroupsWithRecent().forEach(function (group) {
            var tab = document.createElement("button");
            tab.type = "button";
            tab.className = "sh-emoji-tab";
            tab.textContent = group.icon;
            tab.title = group.label;
            tab.setAttribute("aria-label", group.label);
            tab.setAttribute("data-group", group.id);
            tab.addEventListener("click", function () {
                state.activeGroup = group.id;
                search.value = "";
                renderChoices(popup, form, group.id, "");
                positionPopup(popup, button);
            });
            tabs.appendChild(tab);
        });
        popup.appendChild(tabs);

        var groupBar = document.createElement("div");
        groupBar.className = "sh-emoji-group-bar";
        var groupLabel = document.createElement("span");
        groupLabel.className = "sh-emoji-group-label";
        groupBar.appendChild(groupLabel);
        var adminPanel = null;
        if (ADMIN_MODE) {
            var adminToggle = document.createElement("button");
            adminToggle.type = "button";
            adminToggle.className = "sh-emoji-admin-toggle";
            adminToggle.textContent = "Customize Saints";
            adminPanel = document.createElement("div");
            adminPanel.className = "sh-emoji-admin-panel";
            adminPanel.hidden = true;
            adminToggle.addEventListener("click", function () {
                adminPanel.hidden = !adminPanel.hidden;
                adminToggle.textContent = adminPanel.hidden ? "Customize Saints" : "Close editor";
                if (!adminPanel.hidden && !adminPanel.getAttribute("data-ready")) {
                    renderSaintsEditor(popup, adminPanel, form);
                    adminPanel.setAttribute("data-ready", "true");
                }
                positionPopup(popup, button);
            });
            groupBar.appendChild(adminToggle);
        }
        popup.appendChild(groupBar);
        if (adminPanel) popup.appendChild(adminPanel);

        var grid = document.createElement("div");
        grid.className = "sh-emoji-grid";
        popup.appendChild(grid);

        var empty = document.createElement("div");
        empty.className = "sh-emoji-empty";
        empty.hidden = true;
        popup.appendChild(empty);

        search.addEventListener("input", function () {
            renderChoices(popup, form, state.activeGroup, search.value);
            positionPopup(popup, button);
        });

        document.body.appendChild(popup);
        state.popup = popup;
        state.activeButton = button;
        state.activeForm = form;
        renderChoices(popup, form, state.activeGroup, "");
        positionPopup(popup, button);
        search.focus();
    }

    function addButton(form) {
        if (!isDesktop() || form.querySelector(".sh-modern-emoji-button")) return;
        var attachment = form.querySelector("#attachment-button");
        if (!attachment || !attachment.parentNode) return;

        var button = attachment.cloneNode(true);
        button.removeAttribute("id");
        button.removeAttribute("name");
        button.removeAttribute("onclick");
        button.setAttribute("href", "#");
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "Open emoji picker");
        button.setAttribute("title", "Insert an emoji");
        var baseClass = (attachment.className || "").replace(/\bsh-modern-emoji-button\b/g, "").trim();
        button.className = (baseClass ? baseClass + " " : "button ") + "sh-modern-emoji-button";
        if (button.tagName === "INPUT") button.value = "Emoji";
        else button.textContent = "Emoji";

        button.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            if (state.popup && state.activeButton === button) {
                closePopup();
            } else {
                openPopup(button, form);
            }
        });

        attachment.parentNode.insertBefore(document.createTextNode(" "), attachment.nextSibling);
        attachment.parentNode.insertBefore(button, attachment.nextSibling.nextSibling);
    }

    function initialize() {
        if (!isDesktop()) return;
        injectStyles();
        document.querySelectorAll(FORM_SELECTOR).forEach(addButton);
    }

    function scheduleInitialize() {
        if (state.rafPending) return;
        state.rafPending = true;
        var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
        raf(function () {
            state.rafPending = false;
            initialize();
        });
    }

    document.addEventListener("click", function (event) {
        if (
            state.popup &&
            !state.popup.contains(event.target) &&
            (!state.activeButton || !state.activeButton.contains(event.target))
        ) {
            closePopup();
        }
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") closePopup();
    });
function syncPopupPosition() {
        if (state.popup && state.activeButton) {
            positionPopup(state.popup, state.activeButton);
        }
    }
    window.addEventListener("resize", syncPopupPosition);
    window.addEventListener("scroll", syncPopupPosition, { passive: true });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }

    var observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
            if (mutations[i].addedNodes && mutations[i].addedNodes.length) {
                scheduleInitialize();
                return;
            }
        }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    window.SienaHoopModernEmojiPicker = {
        version: VERSION,
        initialize: initialize,
        adminMode: ADMIN_MODE,
        close: closePopup
    };
})();
