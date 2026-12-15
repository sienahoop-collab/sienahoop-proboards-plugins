/**
 * Siena Hoops News Feed Collector
 * Zero-dependency Node 20+ script run via GitHub Actions every 30 minutes.
 * Writes command-center/news-feed.json when feed items change.
 */
import fs from "node:fs";
import path from "node:path";

const OUTPUT_PATH = path.resolve("command-center/news-feed.json");
const MAX_ITEMS = 20;
const MAX_AGE_DAYS = 60;
const MIN_ITEMS_KEEP = 8;

const FEEDS = [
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
    url: "https://news.google.com/rss/search?q=site:troyrecord.com+%22Siena%22+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "timesunion",
    source: "Times Union",
    url: "https://news.google.com/rss/search?q=site:timesunion.com+%22Siena%22+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "dailygazette",
    source: "Daily Gazette",
    url: "https://news.google.com/rss/search?q=site:dailygazette.com+%22Siena%22+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
{
    id: "capitaltv",
    source: "Capital Region TV",
    url: "https://news.google.com/rss/search?q=(site:cbs6albany.com+OR+site:spectrumlocalnews.com+OR+site:wnyt.com+OR+site:news10.com)+%22Siena%22+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "sienambb",
    source: "Beat & National",
    url: "https://news.google.com/rss/search?q=%22Siena+Saints%22+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  },
  {
    id: "metro_national",
    source: "Metro & National",
    url: "https://news.google.com/rss/search?q=%22Siena%22+(%22Metro+Conference%22+OR+%22men%27s+basketball%22+OR+%22Nevada+Smith%22)+basketball+when:30d&hl=en-US&gl=US&ceid=US:en"
  }
];

const BLOCKED_SOURCE_RE = /(peradaban|demokratis|pickdawgz|doc'?s\s*sports|docsports|covers\.com|dimers|sportsgambler|sportytrader|predictem|ats\.io|bangthebook|bang\s*the\s*book|knup|robinhood|nfhs\s*network|maxpreps|\.(id|xyz|top|tk|ml|cf)\b)/i;
const EXCLUDE_TOPIC_RE =
  /\b(justin-siena|women|women's|wbb|lady\s+saints|softball|baseball|lacrosse|volleyball|soccer|hockey|swimming|water\s*polo|track\s*&?\s*field|cross\s*country|golf|tennis|field\s*hockey|rugby|high\s+school|boys\s+basketball|girls\s+basketball|section\s+(ii|2))\b/i;
const REQUIRE_MBB_RE =
  /(\bsiena\b.*\b(basketball|saints|metro\s*conference|maac|mvp\s*arena|ualbany|albany|canisius|niagara|marist|iona|manhattan|rider|fairfield|quinnipiac|merrimack|sacred\s*heart|mount\s*st\.?\s*mary|saint\s*peter|hoops|tourney|ncaa|nit|cbi|win|wins|loss|defeat|beats|falls|preview|recap|halftime|overtime|buzzer|cup|watchlist|all-america)\b|\b(siena\s*saints|siena\s*men|siena\s*hoops)\b)/i;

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

async function fetchRosterSignals() {
  try {
    const [wbbRes, mbbRes] = await Promise.all([
      fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/teams/2561/roster"),
      fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/2561/roster")
    ]);
    const wbb = wbbRes.ok ? await wbbRes.json() : {};
    const mbb = mbbRes.ok ? await mbbRes.json() : {};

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

    return {
      wbbExcludeRe: wbbExclude.length ? new RegExp("\\b(" + wbbExclude.join("|") + ")\\b", "i") : null,
      mbbRosterRe: mbbBoost.length
        ? new RegExp("\\bsiena\\b.*\\b(" + mbbBoost.map((s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&")).join("|") + ")\\b", "i")
        : null
    };
  } catch (_) {
    return { wbbExcludeRe: null, mbbRosterRe: null };
  }
}

function parseRssItems(xml, feed, signals) {
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const rawItem of itemMatches) {
    let title = stripTags(extractTag(rawItem, "title"));
    const link = extractLink(rawItem);
    const pubRaw = stripTags(extractTag(rawItem, "pubDate"));
    const sourceTag = stripTags(extractTag(rawItem, "source"));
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

    if (BLOCKED_SOURCE_RE.test(sourceName) || BLOCKED_SOURCE_RE.test(link)) continue;
if (!feed.official && /siena\s+university\s+athletics|sienasaints\.com/i.test(sourceName)) continue;
    const snippet = cleanSnippet(descRaw, title);
    const combined = `${title} ${snippet}`;

    if (EXCLUDE_TOPIC_RE.test(combined)) continue;
    if (!feed.official && signals.wbbExcludeRe && signals.wbbExcludeRe.test(combined)) continue;
    if (
      !feed.official &&
      !REQUIRE_MBB_RE.test(combined) &&
      !(signals.mbbRosterRe && signals.mbbRosterRe.test(combined))
    ) {
      continue;
    }

    const ts = Date.parse(pubRaw);
    const publishedAt = Number.isFinite(ts) ? new Date(ts).toISOString() : null;

    items.push({
      title,
      url: link,
      source: sourceName,
      publishedAt,
      snippet,
      official: Boolean(feed.official),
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
  const signals = await fetchRosterSignals();
  const results = await Promise.allSettled(FEEDS.map((feed) => fetchFeed(feed, signals)));
  const collected = [];
  const activeSources = [];

  results.forEach((r, idx) => {
    const feed = FEEDS[idx];
    if (r.status === "fulfilled") {
      collected.push(...r.value);
      if (r.value.length > 0) activeSources.push(feed.source);
      console.log(`[OK] ${feed.source}: ${r.value.length} items`);
    } else {
      console.warn(`[WARN] ${feed.source}: ${r.reason?.message || r.reason}`);
    }
  });

  if (collected.length === 0) {
    console.warn("No feed items fetched; leaving existing news-feed.json untouched.");
    return;
  }

  collected.sort((a, b) => b._ts - a._ts);

  const now = Date.now();
  const cutoff = now - MAX_AGE_DAYS * 86400000;
  const fresh = collected.filter((item) => !item._ts || item._ts >= cutoff);
  const pool = fresh.length >= MIN_ITEMS_KEEP ? fresh : collected;

  const seenUrls = new Set();
  const seenTitles = new Set();
  const deduped = [];

  for (const item of pool) {
    const urlKey = item.url.split("#")[0].toLowerCase();
    const titleKey = normalizeTitleKey(item.title);
    if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
    seenUrls.add(urlKey);
    seenTitles.add(titleKey);
    deduped.push({
      title: item.title,
      url: item.url,
      source: item.source,
      publishedAt: item.publishedAt,
      snippet: item.snippet,
      official: item.official
    });
    if (deduped.length >= MAX_ITEMS) break;
  }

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
