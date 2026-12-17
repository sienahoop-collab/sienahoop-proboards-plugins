/**
 * Siena Hoops News Feed Collector
 * Zero-dependency Node 20+ script run via GitHub Actions every 30 minutes.
 * Writes command-center/news-feed.json when feed items change.
 */
import fs from "node:fs";
import path from "node:path";

const OUTPUT_PATH = path.resolve("command-center/news-feed.json");
const MAX_ITEMS = 30;
const MAX_AGE_DAYS = 60;
const MIN_ITEMS_KEEP = 8;

const BASE_FEEDS = [
  {
    id: "sienasaints",
    source: "SienaSaints.com",
    url: "https://sienasaints.com/rss.aspx?path=mbball",
    official: true
  },
  {
    id: "troyrecord_direct",
    source: "Troy Record",
    url: "https://www.troyrecord.com/sports/feed/",
    directRss: true
  },
  {
    id: "news10_direct",
    source: "WTEN / NEWS10 (WNYA/WXXA)",
    url: "https://www.news10.com/sports/feed/",
    directRss: true
  },
  {
    id: "wnyt_direct",
    source: "WNYT NewsChannel 13",
    url: "https://wnyt.com/feed/",
    directRss: true
  },
  {
    id: "troyrecord",
    source: "Troy Record",
    url: "https://news.google.com/rss/search?q=site:troyrecord.com+%22Siena%22+(basketball+OR+hoops+OR+Saints+OR+survives+OR+edges+OR+beats+OR+tops+OR+Metro)+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "timesunion",
    source: "Times Union",
    url: "https://news.google.com/rss/search?q=site:timesunion.com+%22Siena%22+(basketball+OR+hoops+OR+Saints+OR+survives+OR+edges+OR+beats+OR+tops+OR+Metro)+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "dailygazette",
    source: "Daily Gazette",
    url: "https://news.google.com/rss/search?q=site:dailygazette.com+%22Siena%22+(basketball+OR+hoops+OR+Saints+OR+survives+OR+edges+OR+beats+OR+tops+OR+Metro)+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "capitaltv",
    source: "Capital Region TV",
    url: "https://news.google.com/rss/search?q=(site:cbs6albany.com+OR+site:spectrumlocalnews.com+OR+site:wnyt.com+OR+site:news10.com)+%22Siena%22+(basketball+OR+hoops+OR+Saints+OR+Mid-Major+OR+Metro+OR+Albany+Cup)+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "sienambb",
    source: "Beat & National",
    url: "https://news.google.com/rss/search?q=(%22Siena+Saints%22+OR+%22Siena+basketball%22+OR+%22Siena+men%27s+basketball%22+OR+%22Siena+hoops%22)+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "metro_national",
    source: "Metro & National",
    url: "https://news.google.com/rss/search?q=%22Siena%22+(%22Metro+Conference%22+OR+%22MetroHoops%22+OR+%22MAAC%22+OR+%22Mid-Major+Top+25%22+OR+%22Nevada+Smith%22+OR+%22Albany+Cup%22+OR+%22Franciscan+Cup%22)+when:30d&hl=en-US&gl=US&ceid=US:en"
  }
];

const BLOCKED_SOURCE_RE =
  /(peradaban|demokratis|pickdawgz|doc'?s\s*sports|docsports|covers\.com|dimers|sportsgambler|sportytrader|predictem|ats\.io|bangthebook|bang\s*the\s*book|knup|robinhood|action\s*network|sports\s*betting\s*dime|winners\s*and\s*whiners|wagertalk|oddsshark|betmgm|draftkings|fanduel|caesars|sofascore|ssbcrack|newsbreak|bleacher\s*nation|realgm|oskaloosa\s*herald|black\s*hills\s*pioneer|bluefield\s*daily\s*telegraph|espn\s*deportes|espn\.(co\.uk|ph|in|com\.au|nl)|espndeportes\.com|nfhs\s*network|maxpreps|\.(id|xyz|top|tk|ml|cf)\b)/i;

const EXCLUDE_TOPIC_RE =
  /\b(justin-siena|women|women's|wbb|lady\s+saints|softball|baseball|lacrosse|volleyball|soccer|hockey|swimming|water\s*polo|track\s*&?\s*field|cross\s*country|golf|tennis|field\s*hockey|rugby|high\s+school|boys\s+basketball|girls\s+basketball|section\s+(ii|2)|foreverfranzy|prediction\s+market|live\s+stream\s+or\s+on\s+tv|where\s+to\s+watch|how\s+to\s+watch\b.*\blive\s+stream|expert\s+college\s+basketball\s+picks|college\s+basketball\s+odds|picks\s*&\s*betting\s*splits|betting\s+odds|time,\s*tv\s*&\s*stream|play-by-play|live\s+game\s+updates|live\s+score|game\s+highlights|full\s+highlights|h2h\s+and\s+lineups|mira\s+juego\s+en\s+vivo|nails\s+the\s+(3|three|jumper|shot|bucket)|hits\s+the\s+(3|three|bucket|shot|jumper|layup|free\s+throw)|throws\s+down|lays\s+it\s+in|biography|college\s+basketball\s+stats|espn\s+(philippines|india|uk|australia))\b/i;

const REQUIRE_MBB_RE =
  /(\bsiena\b.*\b(basketball|saints|metro\s*conference|metrohoops|metro\s+honors|maac|mid-major|mvp\s*arena|ualbany|albany|canisius|niagara|marist|iona|manhattan|rider|fairfield|quinnipiac|merrimack|sacred\s*heart|mount\s*st\.?\s*mary|saint\s*peter|monmouth|st\.?\s*bonaventure|hoops|tourney|ncaa|nit|cbi|win|wins|loss|defeat|beats|falls|edges|survives|tops|downs|routs|rallies|upsets|escapes|outlasts|knocks\s+off|holds\s+off|falls\s+short|pulls\s+away|stuns|sweeps|preview|recap|final\s*score|box\s*score|halftime|overtime|buzzer|cup|watchlist|all-america|\d{2,3}\s*[-–]\s*\d{2,3})\b|\b(siena\s*saints|siena\s*men|siena\s*hoops|siena\s*basketball)\b|\b(ualbany|albany\s*cup|franciscan\s*cup|mid-major\s*top\s*25|metrohoops)\b.*\bsiena\b)/i;

const LOCAL_OR_PRIMARY_RE =
  /^(SienaSaints\.com|Times Union|The Daily Gazette|Daily Gazette|Troy Record|WRGB|CBS6|WNYT|NEWS10|WTEN|Spectrum|CBS Sports|Metro Atlantic Athletic Conference)/i;

function decodeEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#8217;/g, "’")
    .replace(/&nbsp;/g, " ");
}

function stripTags(str) {
  return decodeEntities(str)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const m = xml.match(re);
  return m ? m[1] : "";
}

function extractLink(itemXml) {
  const linkTag = extractTag(itemXml, "link");
  const clean = decodeEntities(linkTag).trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  const guidTag = decodeEntities(extractTag(itemXml, "guid")).trim();
  if (/^https?:\/\//i.test(guidTag)) return guidTag;
  return "";
}

function normalizeTitleKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[\u2019']s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

function cleanSnippet(rawDesc, title) {
  let text = stripTags(rawDesc);
  if (!text) return "";
  if (title && text.toLowerCase().startsWith(title.toLowerCase())) {
    text = text.slice(title.length).replace(/^[\s\-–—:|]+/, "").trim();
  }
  text = text.replace(/\s{2,}/g, " ").trim();
  if (text.length > 180) {
    text = text.slice(0, 177).replace(/\s+\S*$/, "") + "...";
  }
  return text;
}

function isStaleTitleDate(title, pubTs) {
  const m = String(title || "").match(/\(([A-Za-z]{3,9}\s+\d{1,2},\s*\d{4}|\d{1,2}\s+[A-Za-z]{3,9},?\s*\d{4})\)/);
  if (!m || !pubTs) return false;
  const titleTs = Date.parse(m[1]);
  if (!Number.isFinite(titleTs)) return false;
  return pubTs - titleTs > 4 * 86400000;
}

async function fetchSignals() {
  try {
    const [wbbRes, mbbRes, schedRes] = await Promise.all([
      fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/teams/2561/roster"),
      fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/2561/roster"),
      fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/2561/schedule")
    ]);
    const wbb = wbbRes.ok ? await wbbRes.json() : {};
    const mbb = mbbRes.ok ? await mbbRes.json() : {};
    const sched = schedRes.ok ? await schedRes.json() : {};

    const mLastNames = (mbb.athletes || []).map((a) => String(a.lastName || "").toLowerCase());
    const mNamesSet = new Set(mLastNames);
    const wLastNames = new Set((wbb.athletes || []).map((a) => String(a.lastName || "").toLowerCase()));

    const wbbExclude = []
      .concat(Array.from(wLastNames))
      .concat((wbb.coach || []).map((c) => String(c.lastName || "").toLowerCase()))
      .filter((n) => n.length >= 5 && !mNamesSet.has(n) && /^[a-z]+$/.test(n));

    const mbbBoost = []
      .concat(mLastNames.filter((n) => n.length >= 5 && !wLastNames.has(n) && /^[a-z]+$/.test(n)))
      .concat(
        (mbb.coach || [])
          .map((c) => (String(c.firstName || "") + " " + String(c.lastName || "")).trim().toLowerCase())
          .filter(Boolean)
      );

    const playersEsc = mbbBoost.map((s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&")).join("|");

    const now = Date.now();
    const oppNames = [];
    for (const ev of Array.isArray(sched.events) ? sched.events : []) {
      const t = Date.parse(ev.date || "");
      if (!Number.isFinite(t) || Math.abs(now - t) > 14 * 86400000) continue;
      const comp = ev.competitions && ev.competitions[0];
      const opp = ((comp && comp.competitors) || []).find((c) => String(c.id) !== "2561");
      const shortName = opp && opp.team && (opp.team.shortDisplayName || opp.team.location || opp.team.displayName);
      if (shortName && !oppNames.includes(shortName)) oppNames.push(shortName);
    }
    const oppEsc = oppNames.map((s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&")).join("|");

    return {
      wbbExcludeRe: wbbExclude.length ? new RegExp("\\b(" + wbbExclude.join("|") + ")\\b", "i") : null,
      mbbRosterRe: mbbBoost.length
        ? new RegExp("(?:\\bsiena\\b.*\\b(" + playersEsc + ")\\b|\\b(" + playersEsc + ")\\b.*\\bsiena\\b)", "i")
        : null,
      oppNames,
      oppRe: oppNames.length
        ? new RegExp("(?:\\bsiena\\b.*\\b(" + oppEsc + ")\\b|\\b(" + oppEsc + ")\\b.*\\bsiena\\b)", "i")
        : null
    };
  } catch (_) {
    return { wbbExcludeRe: null, mbbRosterRe: null, oppNames: [], oppRe: null };
  }
}

function parseRssItems(xml, feed, signals) {
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const now = Date.now();
  for (const rawItem of itemMatches) {
    let title = stripTags(extractTag(rawItem, "title"));
    const link = extractLink(rawItem);
    const pubRaw = stripTags(extractTag(rawItem, "pubDate"));
    const sourceTag = stripTags(extractTag(rawItem, "source"));
    const sourceUrl = decodeEntities((rawItem.match(/<source\b[^>]*\burl=["']([^"']+)["']/i) || [])[1] || "");
    const descRaw = extractTag(rawItem, "description");
    if (!title || !link) continue;

    let sourceName = sourceTag || feed.source;
    if (sourceTag) {
      const suffix = " - " + sourceTag;
      if (title.endsWith(suffix)) {
        title = title.slice(0, -suffix.length).trim();
      }
    } else if (!feed.official && !feed.directRss) {
      const dashIdx = title.lastIndexOf(" - ");
      if (dashIdx > 25 && title.length - dashIdx < 40) {
        sourceName = title.slice(dashIdx + 3).trim();
        title = title.slice(0, dashIdx).trim();
      }
    }

    if (BLOCKED_SOURCE_RE.test(sourceName) || BLOCKED_SOURCE_RE.test(sourceUrl) || BLOCKED_SOURCE_RE.test(link)) continue;
    if (!feed.official && /siena\s+university\s+athletics|sienasaints\.com/i.test(sourceName)) continue;

    const snippet = cleanSnippet(descRaw, title);
    const combined = `${title} ${snippet}`;
    if (EXCLUDE_TOPIC_RE.test(combined)) continue;
    if (!feed.official && signals.wbbExcludeRe && signals.wbbExcludeRe.test(combined)) continue;

    const ts = Date.parse(pubRaw);
    if (!feed.official && isStaleTitleDate(title, Number.isFinite(ts) ? ts : now)) continue;

    if (
      !feed.official &&
      !REQUIRE_MBB_RE.test(title) &&
      !(signals.mbbRosterRe && signals.mbbRosterRe.test(title)) &&
      !(signals.oppRe && signals.oppRe.test(title))
    ) {
      continue;
    }

    const publishedAt = Number.isFinite(ts) ? new Date(ts).toISOString() : null;
    items.push({
      title,
      url: link,
      source: sourceName,
      publishedAt,
      snippet,
      official: Boolean(feed.official),
      _priority: feed.official ? 2 : LOCAL_OR_PRIMARY_RE.test(sourceName) ? 1 : 0,
      _ts: Number.isFinite(ts) ? ts : 0
    });
  }
  return items;
}

async function fetchFeed(feed, signals) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(feed.url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": feed.directRss
          ? "Mozilla/5.0 (compatible; SienaHoopNewsBot/1.0)"
          : "SienaHoopNewsBot/1.0 (+https://github.com/sienahoop-collab/sienahoop-proboards-plugins)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    return parseRssItems(xml, feed, signals);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const signals = await fetchSignals();
  const feeds = BASE_FEEDS.slice();
  if (signals.oppNames.length) {
    const oppQuery = signals.oppNames
      .slice(0, 6)
      .map((o) => "%22" + encodeURIComponent(o) + "%22")
      .join("+OR+");
    feeds.push({
      id: "matchups",
      source: "Game Coverage",
      url: `https://news.google.com/rss/search?q=%22Siena%22+(${oppQuery})+when:14d&hl=en-US&gl=US&ceid=US:en`
    });
  }

  const collected = [];
  const activeSources = [];
  for (const feed of feeds) {
    try {
      const items = await fetchFeed(feed, signals);
      collected.push(...items);
      if (items.length > 0 && !activeSources.includes(feed.source)) {
        activeSources.push(feed.source);
      }
      console.log(`[OK] ${feed.source}: ${items.length} items`);
    } catch (err) {
      console.warn(`[WARN] ${feed.source}: ${err?.message || err}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  if (collected.length === 0) {
    console.warn("No feed items fetched; leaving existing news-feed.json untouched.");
    return;
  }

  const now = Date.now();
  const cutoff = now - MAX_AGE_DAYS * 86400000;
  const fresh = collected.filter((item) => !item._ts || item._ts >= cutoff);
  const pool = fresh.length >= MIN_ITEMS_KEEP ? fresh : collected;

  const byUrl = new Map();
  for (const item of pool) {
    const urlKey = item.url.split("#")[0].toLowerCase();
    const prev = byUrl.get(urlKey);
    if (!prev || item._priority > prev._priority || (item._priority === prev._priority && item._ts > prev._ts)) {
      byUrl.set(urlKey, item);
    }
  }

  const byTitle = new Map();
  for (const item of byUrl.values()) {
    const titleKey = normalizeTitleKey(item.title);
    const prev = byTitle.get(titleKey);
    if (!prev || item._priority > prev._priority || (item._priority === prev._priority && item._ts > prev._ts)) {
      byTitle.set(titleKey, item);
    }
  }

  const deduped = Array.from(byTitle.values())
    .sort((a, b) => b._ts - a._ts)
    .slice(0, MAX_ITEMS)
    .map((item) => ({
      title: item.title,
      url: item.url,
      source: item.source,
      publishedAt: item.publishedAt,
      snippet: item.snippet,
      official: item.official
    }));

  let existingItemsJson = "";
  try {
    if (fs.existsSync(OUTPUT_PATH)) {
      const prev = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
      existingItemsJson = JSON.stringify(prev.items || []);
    }
  } catch (_) {}

  const nextItemsJson = JSON.stringify(deduped);
  if (existingItemsJson && existingItemsJson === nextItemsJson) {
    console.log(`No headline changes (${deduped.length} items); skipping write.`);
    return;
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    count: deduped.length,
    sources: activeSources,
    items: deduped
  };
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Wrote ${deduped.length} items to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
