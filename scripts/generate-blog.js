#!/usr/bin/env node
/**
 * scripts/generate-blog.js
 *
 * Daily SEO post generator for TOP DJ CRATES.
 *
 * 1. Asks Claude for a trending, high-intent DJ topic we haven't covered, and
 *    writes a full Markdown article. Research is done with Brave Search, called
 *    directly from this script via a tool-use loop.
 * 2. Analyses that article to detect its electronic music genre and mood.
 * 3. Builds a genre-matched, ultra-realistic image prompt.
 * 4. Generates the image with Cloudflare Workers AI, falling back to
 *    Pollinations if Cloudflare is unavailable.
 * 5. Saves the image to public/images/ and links it in the frontmatter.
 *
 * Requires: Node 20+ (uses built-in fetch). No npm dependencies.
 *
 * Environment:
 *   ANTHROPIC_API_KEY  (required) — GitHub repository secret
 *   BRAVE_API_KEY      (required for research) — GitHub repository secret.
 *                                   Without it the post is still written, but
 *                                   from the model's own knowledge, ungrounded.
 *   CF_ACCOUNT_ID      (optional) — Cloudflare Workers AI, primary image source
 *   CF_API_TOKEN       (optional) — pairs with CF_ACCOUNT_ID
 *   ANTHROPIC_MODEL    (optional) — defaults to claude-sonnet-5
 *   CF_IMAGE_MODEL     (optional) — override the Cloudflare image model
 *   DRAFT_MODE         (optional) — "true" writes posts with draft: true
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const BRAVE_URL = 'https://api.search.brave.com/res/v1/web/search';

const POSTS_DIR = path.join(process.cwd(), 'src', 'posts');
const IMAGES_DIR = path.join(process.cwd(), 'public', 'images');
const CATALOGUE_FILE = path.join(process.cwd(), 'src', 'data', 'musicPacks.js');
const VIDEO_CATALOGUE_FILE = path.join(process.cwd(), 'src', 'data', 'videomusicPacks.js');
const CURRENT_YEAR = new Date().getUTCFullYear();

// Public base URL, used to build absolute links to crates inside articles.
const SITE_URL = 'https://topdjcrates.com';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';
const DRAFT_MODE = String(process.env.DRAFT_MODE).toLowerCase() === 'true';

// How many Brave searches one article is allowed, and how many
// back-and-forth rounds with Claude before we give up.
const MAX_SEARCHES = 6;
const MAX_ROUNDS = 10;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function fail(message) {
  console.error(`\n[generate-blog] ERROR: ${message}\n`);
  process.exit(1);
}

function warn(message) {
  console.warn(`[generate-blog] WARNING: ${message}`);
}

function log(message) {
  console.log(`[generate-blog] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(title) {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 70)
    .replace(/-$/, '');
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function yamlSafe(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').trim();
}

function setActionOutput(key, value) {
  if (!process.env.GITHUB_OUTPUT) return;
  const safe = String(value).replace(/\r?\n/g, ' ');
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${safe}\n`);
}

// ---------------------------------------------------------------------------
// Live product catalogue — read fresh from the site's own data file
// ---------------------------------------------------------------------------

/**
 * Reads src/data/musicPacks.js and src/data/videomusicPacks.js and pulls out
 * every crate's id, title and genre.
 * Never throws — on failure we write the article without product links.
 */
function parsePacksFromFile(filePath, urlPrefix, defaultGenre) {
  if (!fs.existsSync(filePath)) return [];

  let source;
  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    warn(`Could not read ${filePath} (${error.message}).`);
    return [];
  }

  const items = [];
  for (const chunk of source.split(/\n  \{\s*\n/)) {
    const id = chunk.match(/^\s*id:\s*(\d+)\s*,/m);
    const title = chunk.match(/^\s*title:\s*(["'])(.+?)\1\s*,/m);
    const genre = chunk.match(/^\s*genre:\s*(["'])(.+?)\1\s*,/m);
    if (!id || !title) continue;

    items.push({
      id: id[1],
      title: title[2].trim(),
      genre: genre ? genre[2].trim() : defaultGenre,
      url: `${SITE_URL}${urlPrefix}?crate=${id[1]}`,
    });
  }
  return items;
}

function loadCatalogue() {
  if (!fs.existsSync(CATALOGUE_FILE)) {
    warn(`Catalogue not found at ${CATALOGUE_FILE} — writing without product links.`);
    return [];
  }

  const rawItems = [
    ...parsePacksFromFile(CATALOGUE_FILE, '/music', 'Unspecified'),
    ...parsePacksFromFile(VIDEO_CATALOGUE_FILE, '/video-dj-crates', 'Video DJ / VJ Crates'),
  ];

  const crates = [];
  const seen = new Set();
  for (const item of rawItems) {
    const key = `${item.url}|${item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    crates.push(item);
  }

  return crates;
}

/** Formats the catalogue as a grouped plain list for the prompt. */
function formatCatalogue(crates) {
  if (crates.length === 0) return '(catalogue unavailable this run)';

  const byGenre = {};
  for (const crate of crates) {
    (byGenre[crate.genre] = byGenre[crate.genre] || []).push(crate);
  }

  return Object.keys(byGenre)
    .sort()
    .map((genre) => {
      const items = byGenre[genre]
        .map((crate) => `  - "${crate.title}" -> ${crate.url}`)
        .join('\n');
      return `${genre}:\n${items}`;
    })
    .join('\n\n');
}

// ---------------------------------------------------------------------------
// Genre presets — each one drives a distinct visual direction
// ---------------------------------------------------------------------------

const GENRE_PRESETS = {
  'afro-house': {
    label: 'Afro House',
    match: ['afro house', 'afro-house', 'afro tech', 'afrohouse', 'black coffee', 'tribal'],
    visual:
      'an open-air rooftop club at golden hour turning to dusk, organic warm textures, woven rattan and natural wood surfaces, vibrant tribal lighting in amber and deep orange, high-end Pioneer CDJ decks and a professional mixer, hand percussion resting beside the booth',
    palette: 'warm amber, terracotta, and burnt gold with deep indigo shadows',
  },
  amapiano: {
    label: 'Amapiano & Afrobeats',
    match: ['amapiano', 'afrobeats', 'afrobeat', 'shatta', 'log drum', 'yanos', 'kabza', 'maphorisa'],
    visual:
      'a vibrant South African outdoor party at dusk, string lights overhead, a relaxed stylish crowd, a DJ booth set up under a canopy with professional decks, warm township golden-hour light, shallow depth of field',
    palette: 'sun-warmed gold, dusty rose, and deep violet twilight',
  },
  'tech-house': {
    label: 'Tech House',
    match: ['tech house', 'tech-house', 'latin-tech', 'groove', 'rolling bassline'],
    visual:
      'a packed intimate basement club, low ceiling, tight crowd energy just out of focus, clean modern DJ booth with Pioneer CDJs and a rotary mixer, crisp directional spotlights, condensation and motion blur',
    palette: 'saturated magenta and cyan wash over warm skin tones',
  },
  'melodic-house': {
    label: 'Melodic House',
    match: ['melodic house', 'melodic', 'progressive', 'afterlife'],
    visual:
      'a vast minimal venue with a single dramatic light installation, sparse architectural geometry, a lone figure at a clean modern booth, wide cinematic framing, atmospheric depth',
    palette: 'deep midnight blue and cold white with a single warm accent',
  },
  'disco-funk': {
    label: 'Funk & Disco House',
    match: ['disco house', 'funk', 'disco', 'funky house', '80s', 'revibe', 'reprise'],
    visual:
      'a classic warm wood-panelled club interior, a glowing mirror ball scattering light, vintage rotary mixer and Pioneer CDJs, an energetic crowd, rich analogue warmth',
    palette: 'warm amber, deep burgundy, magenta, and soft gold',
  },
  'indie-dance': {
    label: 'Indie Dance & Dark Disco',
    match: ['indie dance', 'dark disco', 'indie'],
    visual:
      'a moody underground club with neon tube lighting and retro synthesisers, atmospheric haze, a stylish crowd in silhouette, professional DJ booth with CDJs in sharp focus',
    palette: 'crimson red, electric purple, and deep shadow',
  },
  'organic-downtempo': {
    label: 'Organic House & Downtempo',
    match: ['organic house', 'downtempo', 'organic'],
    visual:
      'a sunset beach club and desert terrace Lounge, natural stone and driftwood decor, warm lantern light, a DJ playing on professional CDJs overlooking a relaxed sunset crowd',
    palette: 'earthy terracotta, desert sand gold, and twilight blue',
  },
  'latin-reggaeton': {
    label: 'Latin House & Reggaeton',
    match: ['latin house', 'latino house', 'reggaeton', 'soca', 'caribbean', 'latin'],
    visual:
      'a high-energy tropical open-air club at night, warm spotlights, palm silhouettes, kinetic dancefloor motion, a professional DJ booth with Pioneer CDJs in sharp foreground focus',
    palette: 'vibrant coral, warm gold, and tropical emerald',
  },
  'arabic-oriental': {
    label: 'Arabic & Oriental',
    match: ['arabic', 'oriental', 'rakkas', 'redrums'],
    visual:
      'a luxurious Middle Eastern rooftop lounge and club at night, ornate geometric lantern lighting, warm golden haze, a modern DJ booth with Pioneer CDJs in sharp focus',
    palette: 'rich gold, deep crimson, and midnight bronze',
  },
  'open-format': {
    label: 'Open Format & Mashups',
    match: ['mashup', 'transitions', 'r&b', 'hip hop', 'wedding', 'bollywood', 'russian', 'dancefloor'],
    visual:
      'a high-energy luxury club and event venue at peak hour, dynamic stage lighting, confetti and atmospheric haze, professional Pioneer CDJ decks and mixer in sharp foreground focus',
    palette: 'warm gold, electric blue, and deep charcoal',
  },
  default: {
    label: 'Electronic',
    match: [],
    visual:
      'a professional DJ booth in a modern club at peak hour, high-end Pioneer CDJ decks and mixer in sharp focus, atmospheric haze and directional stage lighting, a crowd softly blurred in the background',
    palette: 'deep charcoal with warm gold highlights',
  },
};

const GENRE_KEYS = Object.keys(GENRE_PRESETS).filter((k) => k !== 'default');

/**
 * Deterministic fallback: score the article text against each preset's keywords.
 */
function detectGenreByKeywords(markdown) {
  const haystack = markdown.toLowerCase();
  let best = { key: 'default', score: 0 };

  for (const key of GENRE_KEYS) {
    const preset = GENRE_PRESETS[key];
    let score = 0;

    for (const term of preset.match) {
      // Count occurrences of each keyword.
      const matches = haystack.split(term).length - 1;
      score += matches * (term.includes(' ') ? 2 : 1); // multi-word terms weigh more
    }

    if (score > best.score) best = { key, score };
  }

  return best.key;
}

// ---------------------------------------------------------------------------
// Brave Search
// ---------------------------------------------------------------------------

// The free tier allows roughly one query per second, so we space calls out.
let lastBraveCall = 0;

/**
 * Runs one Brave web search and returns the results as plain text for Claude.
 * Never throws — a failed search returns an explanatory string so the model can
 * carry on and write the article rather than the whole run dying.
 */
async function braveSearch(query, count = 8) {
  const apiKey = process.env.BRAVE_API_KEY;

  if (!apiKey) {
    warn('BRAVE_API_KEY is not set — search is unavailable this run.');
    return 'Search is unavailable: no API key configured. Write the article from your own knowledge and avoid citing specific figures or recent releases.';
  }

  if (!query) {
    return 'No query was supplied. Send a short, specific search phrase.';
  }

  const sinceLast = Date.now() - lastBraveCall;
  if (sinceLast < 1200) await sleep(1200 - sinceLast);
  lastBraveCall = Date.now();

  log(`  Brave search: "${query}"`);

  let response;
  try {
    response = await fetch(`${BRAVE_URL}?q=${encodeURIComponent(query)}&count=${count}`, {
      headers: {
        accept: 'application/json',
        'accept-encoding': 'gzip',
        // Sent as a header, never in the URL, so it stays out of logs.
        'x-subscription-token': apiKey,
      },
    });
  } catch (networkError) {
    warn(`Brave network failure: ${networkError.message}`);
    return `Search failed (network error): ${networkError.message}. Try once more, then write with what you have.`;
  }

  if (response.status === 429) {
    warn('Brave rate limit hit — pausing.');
    await sleep(3000);
    return 'Search was rate limited. Try at most one more query, then write the article with what you already have.';
  }

  if (response.status === 401 || response.status === 403) {
    warn(`Brave rejected the key (${response.status}). Check BRAVE_API_KEY.`);
    return 'Search is unavailable: the API key was rejected. Write the article from your own knowledge and avoid citing specific figures.';
  }

  if (!response.ok) {
    const text = await response.text();
    warn(`Brave returned HTTP ${response.status}.`);
    return `Search failed (HTTP ${response.status}): ${text.slice(0, 200)}`;
  }

  const data = await response.json();
  const results = data?.web?.results || [];

  if (results.length === 0) {
    return `No results found for "${query}". Try a different phrasing.`;
  }

  return results
    .slice(0, count)
    .map((result, index) => {
      // Brave wraps matched terms in <strong> tags — strip them.
      const snippet = (result.description || '').replace(/<\/?strong>/g, '');
      const age = result.age || result.page_age;
      return [
        `${index + 1}. ${result.title}`,
        `   ${result.url}`,
        `   ${snippet}`,
        age ? `   Published: ${age}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
}

/** Tool definition handed to Claude. */
const BRAVE_TOOL = {
  name: 'brave_search',
  description:
    'Search the live web using Brave. Returns numbered results with titles, URLs, snippets and publication dates. Use it to find what DJs and producers are searching for and discussing right now.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'The search query. Keep it short and specific, like a real search.',
      },
    },
    required: ['query'],
  },
};

// ---------------------------------------------------------------------------
// Anthropic: article generation
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are the in-house SEO content writer for TOP DJ CRATES, a store selling curated, DJ-ready WAV music packs ("crates") to working DJs.

BRAND VOICE — follow this precisely:
- Punchy and direct. Short declarative sentences. Practitioner-to-practitioner, never marketing-speak.
- Use **bold** for the load-bearing claims and key phrases. Roughly one bolded phrase per section.
- Second person ("you", "your crate", "your set").
- Name real tools and formats: Rekordbox, Serato, Virtual DJ, WAV, Camelot keys, BPM, intro/outro edits, acapella outs.
- Respect the reader's time and skill. Never condescend. No filler.
- Close by tying back to the product benefit: handpicked, high-quality WAV files, drag, drop, and play.

KEYWORD STRATEGY — this is grounded in our real Google Search Console data, not guesswork:
- Our site ALREADY ranks well (position 2-5 on Google) for generic, high-intent, buyer-ready phrases: "dj crates", "dj crates for sale", "dj crates download", "dj music crates". These phrases convert. Use natural variations of them somewhere in every post (title, intro, or headings) — e.g. "Afro House DJ Crates for Sale", "Amapiano DJ Pack Download".
- Our site currently has ZERO search visibility for genre-specific terms (afro house, amapiano, tech house, etc.) despite writing about them daily. This is the real opportunity: every post should combine a SPECIFIC genre/technique keyword with one of the proven buyer-intent phrases above, rather than a generic trend headline alone.
- Prefer titles shaped like: "[Genre/technique] + [DJ crates/pack/download] + [${CURRENT_YEAR}]" over vague trend-chasing titles. Keep every frontmatter title concise (**under 60 characters**) so Google never truncates it in search results. Concrete example: "Amapiano DJ Crates: ${CURRENT_YEAR} Log Drum Download" (44 chars).
- Keep the frontmatter excerpt between **135 and 155 characters** so the full meta description shows cleanly in Google without getting cut off.
- Always naturally work in the words "DJ crates", "DJ pack", or "download" at least once in the title or first paragraph — these are the words people actually search, confirmed from live data.

STRICT TOPIC & CATALOGUE RULE — NON-NEGOTIABLE:
- It is STRICTLY FORBIDDEN to generate a post about a music genre or crate for sale that does NOT exist on our website in OUR LIVE CATALOGUE (sourced from src/data/musicPacks.js and src/data/videomusicPacks.js).
- Never advertise or title an article "[Genre] DJ Crates for Sale" unless that exact genre or crate is actually sold in OUR LIVE CATALOGUE below. Writing about genres we do not sell (e.g. Drum & Bass, UK Garage, Drift Phonk, Bhangra, Gqom, Singeli, Corridos, Trance, Dubstep, etc.) is completely forbidden.
- Every single post MUST be centered on a music genre or specific crate title that already exists in OUR LIVE CATALOGUE (such as Afro House, Amapiano, Afrobeats & Shatta, Tech House, Melodic House, Funk / Disco House, Indie Dance / Dark Disco, Organic / Downtempo, Latin House / Latino House, Reggaeton, Arabic / Oriental / Rakkas, Soca, Russian Remixes, R&B / Hip Hop, Bollywood, Dance Mashups & Edits, DJ Transitions, Wedding Anthems, or Video DJ / VJ Crates).
- To keep daily posts fresh without ever leaving our real catalogue, find new practical angles around the crates we actually sell: deep-dive spotlights on specific crate titles in OUR LIVE CATALOGUE, warm-up to peak-time programming within an existing genre, cross-genre transitions between two crates we sell, harmonic/BPM mixing guides for our crates, or event/venue set preparation using our actual crates.

LINKING TO OUR CRATES — every post must earn its keep commercially:
- You will be given OUR LIVE CATALOGUE: the real crate titles we currently sell, with their exact URLs (including audio crates on /music?crate=ID and Video DJ crates on /video-dj-crates?crate=ID). It is regenerated from the store on every run, so it is always accurate. Never invent a crate title or URL that is not on that list.
- Wherever a crate on that list fits the topic, link to it inline using its EXACT title as the link text, in normal Markdown: [TOP AMAPIANO 2026](https://topdjcrates.com/music?crate=1017). Weave links into the body where they help the reader, not dumped in a block at the end.
- Every article MUST link to 2-4 real crates from OUR LIVE CATALOGUE that directly match the article's genre/topic, plus at least one link to https://topdjcrates.com/music (or https://topdjcrates.com/video-dj-crates for VJ video topics).
- Naming our real crate titles in the prose (and in headings or titles when natural) is mandatory: it puts our exact product names into Google's index.

RESEARCH:
- Use the brave_search tool first to find what DJs and producers are actually searching for right now. Run several searches before you start writing.
- Prefer high-intent, commercially relevant angles over generic news.
- Ground claims in the search results. Attribute figures in prose. Never invent statistics.
- Paraphrase everything. Do not quote sources at length.

OUTPUT FORMAT — this is critical:
When you have finished researching, return ONLY a Markdown document. No preamble, no code fences around the whole thing.
It must begin with YAML frontmatter in exactly this shape:

---
title: "A specific, compelling, search-friendly title"
date: "${'${DATE}'}"
excerpt: "One or two sentences used as the meta description and card summary."
keywords: "comma, separated, high intent, search terms"
---

Then the article body in pure Markdown.

BODY RULES:
- 900-1500 words.
- Do NOT repeat the title as a heading — the site renders it from frontmatter.
- Use ## and ### headings that read like real search queries where natural.
- Pure Markdown only. No raw HTML tags — the renderer escapes them.
- Include at least one numbered or bulleted list of practical steps.`;

function buildUserPrompt(existingPosts, crates) {
  const alreadyCovered = existingPosts.length
    ? existingPosts.map((p) => `- ${p.title}`).join('\n')
    : '- (nothing published yet)';

  return `Write today's blog post for TOP DJ CRATES.

Today's date is ${todayISO()}.

CRITICAL RULE: You MUST pick a music genre or specific crate that ALREADY EXISTS in OUR LIVE CATALOGUE below (from src/data/musicPacks.js). It is STRICTLY FORBIDDEN to generate a post about a music genre or crate for sale that does NOT exist on our website.

First, pick 1 to 3 specific crates from OUR LIVE CATALOGUE below to be the commercial anchor of today's post. Then search the web to identify a fresh, high-intent angle for that exact genre/crate (e.g. a crate spotlight, BPM/key transition strategy, warm-up vs. peak-time set programming, cross-genre bridge between two of our crates, or event/club set blueprint) that we haven't covered yet, and write the full article on it.

OUR LIVE CATALOGUE — these are the ONLY crates and genres that exist on the website. Base your topic and title strictly on these crates and use these exact titles and URLs when linking:
${formatCatalogue(crates)}

We have ALREADY published the following. Choose a genuinely different angle while staying strictly within the genres and crates in OUR LIVE CATALOGUE:
${alreadyCovered}

Return only the Markdown document, starting with the frontmatter block.`;
}

/**
 * One Anthropic request with retries. Returns the raw parsed response body so
 * callers can inspect content blocks and stop_reason.
 */
async function callAnthropicRaw(apiKey, body, label) {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    log(`Anthropic ${label} (attempt ${attempt}/${maxAttempts})...`);

    let response;
    try {
      response = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(body),
      });
    } catch (networkError) {
      if (attempt === maxAttempts) throw new Error(`Network failure: ${networkError.message}`);
      await sleep(attempt * 5000);
      continue;
    }

    if (response.ok) {
      return await response.json();
    }

    const errorBody = await response.text();

    if (response.status === 401 || response.status === 403) {
      fail(`Anthropic auth failed (${response.status}). Check ANTHROPIC_API_KEY.\n${errorBody}`);
    }
    if (response.status === 400) {
      fail(`Anthropic bad request (400) — often an invalid model name.\n${errorBody}`);
    }
    if (attempt === maxAttempts) {
      throw new Error(`Anthropic request failed (${response.status}).\n${errorBody}`);
    }

    await sleep(attempt * 10000);
  }
}

/** Convenience wrapper: returns just the joined text of a response. */
async function callAnthropic(apiKey, body, label) {
  const data = await callAnthropicRaw(apiKey, body, label);
  return (data.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
}

/**
 * Tool-use loop: Claude asks for searches, we run them against Brave and hand
 * the results back, until it stops asking and writes the article.
 */
async function generateArticle(apiKey, existingPosts, crates) {
  const messages = [{ role: 'user', content: buildUserPrompt(existingPosts, crates) }];
  let searchesUsed = 0;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const data = await callAnthropicRaw(
      apiKey,
      {
        model: MODEL,
        max_tokens: 8000,
        system: SYSTEM_PROMPT.replace('${DATE}', todayISO()),
        messages,
        tools: [BRAVE_TOOL],
      },
      `article round ${round}`
    );

    const blocks = data.content || [];
    const toolUses = blocks.filter((block) => block.type === 'tool_use');

    // No tool requested — this is the finished article.
    if (data.stop_reason !== 'tool_use' || toolUses.length === 0) {
      log(`Article written after ${searchesUsed} search(es).`);
      return blocks
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')
        .trim();
    }

    messages.push({ role: 'assistant', content: blocks });

    const toolResults = [];
    for (const toolUse of toolUses) {
      let result;

      if (searchesUsed >= MAX_SEARCHES) {
        result =
          'Search budget for this run is exhausted. Write the full article now using what you have already found.';
      } else {
        searchesUsed++;
        result = await braveSearch(String(toolUse.input?.query || '').trim());
      }

      toolResults.push({
        type: 'tool_result',
        tool_use_id: toolUse.id,
        content: result,
      });
    }

    messages.push({ role: 'user', content: toolResults });
  }

  throw new Error(
    `Article generation did not finish within ${MAX_ROUNDS} rounds. Aborting rather than publishing a partial post.`
  );
}

// ---------------------------------------------------------------------------
// Step 2: analyse the finished article for genre + mood
// ---------------------------------------------------------------------------

async function analyseArticle(apiKey, markdown) {
  const keywordGenre = detectGenreByKeywords(markdown);

  const prompt = `Read this blog article and classify it.

Return ONLY a JSON object, no code fences, no commentary, in exactly this shape:
{"genre": "<one of: ${GENRE_KEYS.join(', ')}>", "mood": "<3-8 words describing the article's emotional tone and energy>"}

The genre must be the dominant electronic music genre the article is about. If the article covers several, pick the one given the most weight. If none clearly dominates, use "default".

The mood should describe atmosphere, not content. Examples: "urgent and confrontational, late-night intensity", "warm optimistic momentum, communal energy", "focused technical precision, workmanlike calm".

ARTICLE:
${markdown.slice(0, 6000)}`;

  try {
    const raw = await callAnthropic(
      apiKey,
      {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
      },
      'genre/mood analysis'
    );

    const cleaned = raw.replace(/```(?:json)?/g, '').trim();
    const parsed = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));

    const genre = GENRE_PRESETS[parsed.genre] ? parsed.genre : keywordGenre;
    const mood = (parsed.mood || '').trim() || 'high-energy nocturnal club atmosphere';

    log(`Analysis: genre="${genre}", mood="${mood}"`);
    return { genre, mood };
  } catch (error) {
    warn(`Genre/mood analysis failed (${error.message}). Falling back to keyword detection.`);
    return { genre: keywordGenre, mood: 'high-energy nocturnal club atmosphere' };
  }
}

// ---------------------------------------------------------------------------
// Step 3: build the image prompt
// ---------------------------------------------------------------------------

function buildImagePrompt({ genre, mood, title }) {
  const preset = GENRE_PRESETS[genre] || GENRE_PRESETS.default;

  return [
    `Ultra-realistic cinematic editorial photograph for an article titled "${title}".`,
    `Scene: ${preset.visual}.`,
    `Colour palette: ${preset.palette}.`,
    `Mood and atmosphere: ${mood}.`,
    'Shot on a full-frame camera with a fast prime lens, shallow depth of field, natural volumetric lighting, fine grain, razor-sharp focus on the foreground subject.',
    'Photorealistic, 8K detail, clean, premium, professional commercial photography quality.',
    'Composition: wide 16:9 landscape framing with clear negative space, suitable as a blog header image.',
    'STRICT NEGATIVE CONSTRAINTS: absolutely no text of any kind, no lettering, no words, no signage, no captions, no watermarks, no logos, no brand marks, no visible screen interfaces or readable displays, no illustration, no cartoon, no 3D render, no CGI look, no distorted hands or faces, no oversaturation.',
  ].join(' ');
}

// ---------------------------------------------------------------------------
// Step 4: generate the image (Cloudflare Workers AI, Pollinations as backup)
// ---------------------------------------------------------------------------

function saveImage(buffer, extension, slug) {
  if (buffer.length < 5000) {
    throw new Error(`Returned image is suspiciously small (${buffer.length} bytes).`);
  }

  fs.mkdirSync(IMAGES_DIR, { recursive: true });

  // Unique filename: slug + short random suffix, so re-runs never collide.
  const suffix = crypto.randomBytes(4).toString('hex');
  const fileName = `${slug}-${suffix}.${extension}`;
  fs.writeFileSync(path.join(IMAGES_DIR, fileName), buffer);

  log(`Saved public/images/${fileName} (${Math.round(buffer.length / 1024)} KB)`);
  return `/images/${fileName}`;
}

// --- Provider 1: Cloudflare Workers AI (free tier) ------------------------

async function cloudflareImage(prompt) {
  const accountId = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  const model = process.env.CF_IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell';

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ prompt: prompt.slice(0, 2000) }),
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 250)}`);
  }

  const contentType = response.headers.get('content-type') || '';

  // Some Cloudflare models return raw image bytes, others return JSON
  // with a base64 string. Handle both.
  if (contentType.includes('application/json')) {
    const data = await response.json();
    const base64 = data?.result?.image;
    if (!base64) throw new Error(`No image in response: ${JSON.stringify(data).slice(0, 250)}`);
    return { buffer: Buffer.from(base64, 'base64'), extension: 'jpg' };
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    extension: contentType.includes('jpeg') ? 'jpg' : 'png',
  };
}

// --- Provider 2: Pollinations (completely free, no account, no key) -------

async function pollinationsImage(prompt) {
  // Long prompts make unwieldy URLs, so trim to the important part.
  const trimmed = prompt.slice(0, 1200);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(trimmed)}` +
    `?width=1280&height=720&nologo=true&model=flux&seed=${Math.floor(Math.random() * 100000)}`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    throw new Error(`Expected an image, got ${contentType}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    extension: contentType.includes('jpeg') ? 'jpg' : 'png',
  };
}

// --- Try each provider in turn --------------------------------------------

async function generateImage({ prompt, slug }) {
  const providers = [];

  if (process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN) {
    providers.push({ name: 'Cloudflare (free)', run: cloudflareImage });
  }
  if (String(process.env.DISABLE_POLLINATIONS).toLowerCase() !== 'true') {
    providers.push({ name: 'Pollinations (free)', run: pollinationsImage });
  }

  if (providers.length === 0) {
    throw new Error('No image provider is configured.');
  }

  const failures = [];

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      log(`Image provider: ${provider.name}, attempt ${attempt}/2...`);

      try {
        const { buffer, extension } = await provider.run(prompt);
        log(`  -> success via ${provider.name}`);
        return saveImage(buffer, extension, slug);
      } catch (error) {
        log(`  -> ${error.message.slice(0, 200)}`);

        if (attempt === 2) {
          failures.push(`${provider.name}: ${error.message.slice(0, 300)}`);
        } else {
          await sleep(5000);
        }
      }
    }
  }

  throw new Error(`All image providers failed.\n\n${failures.join('\n\n')}`);
}

// ---------------------------------------------------------------------------
// Existing posts, parsing, document assembly
// ---------------------------------------------------------------------------

function getExistingPosts() {
  if (!fs.existsSync(POSTS_DIR)) {
    fs.mkdirSync(POSTS_DIR, { recursive: true });
    return [];
  }

  return fs
    .readdirSync(POSTS_DIR)
    .filter((f) => /\.mdx?$/.test(f))
    .map((fileName) => {
      const raw = fs.readFileSync(path.join(POSTS_DIR, fileName), 'utf8');
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      let title = fileName.replace(/\.mdx?$/, '');

      if (match) {
        const titleLine = match[1].match(/^title:\s*(.+)$/m);
        if (titleLine) title = titleLine[1].trim().replace(/^["']|["']$/g, '');
      }

      return { fileName, title };
    });
}

function normaliseMarkdown(raw) {
  let text = raw.trim();
  const fenced = text.match(/^```(?:markdown|md)?\r?\n([\s\S]*?)\r?\n```$/);
  if (fenced) text = fenced[1].trim();

  // Sometimes the model adds a stray sentence or two before the frontmatter
  // block (e.g. "Good enough grounding. I'll write the article on...").
  // If the text doesn't already start with the frontmatter marker, jump
  // forward to the first line that is exactly "---" and discard everything
  // before it.
  if (!/^---\r?\n/.test(text)) {
    const marker = text.search(/(^|\n)---\r?\n/);
    if (marker !== -1) {
      const start = text.indexOf('---', marker);
      text = text.slice(start).trim();
    }
  }

  return text;
}

function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;

  const block = match[1];
  const read = (key) => {
    const line = block.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    return line ? line[1].trim().replace(/^["']|["']$/g, '') : '';
  };

  return {
    title: read('title'),
    date: read('date'),
    excerpt: read('excerpt'),
    keywords: read('keywords'),
  };
}

function rebuildDocument(markdown, meta, extras) {
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();

  const lines = [
    '---',
    `title: "${yamlSafe(meta.title)}"`,
    `date: "${todayISO()}"`,
    `excerpt: "${yamlSafe(meta.excerpt)}"`,
    `keywords: "${yamlSafe(meta.keywords)}"`,
  ];

  if (extras.image) {
    lines.push(`image: "${yamlSafe(extras.image)}"`);
    lines.push(`imageAlt: "${yamlSafe(extras.imageAlt)}"`);
  }
  if (extras.genre) lines.push(`genre: "${yamlSafe(extras.genre)}"`);
  if (DRAFT_MODE) lines.push('draft: true');

  lines.push('---', '', body, '');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  if (!anthropicKey) {
    fail(
      'ANTHROPIC_API_KEY is not set.\n' +
      'In GitHub: Settings > Secrets and variables > Actions > New repository secret.'
    );
  }

  if (!process.env.BRAVE_API_KEY) {
    warn(
      'BRAVE_API_KEY is not set. The post will be written without live research.\n' +
      '           In GitHub: Settings > Secrets and variables > Actions > New repository secret.'
    );
  } else {
    log('Brave Search is configured.');
  }

  const existingPosts = getExistingPosts();
  log(`Found ${existingPosts.length} existing post(s).`);

  const crates = loadCatalogue();
  if (crates.length === 0) {
    warn('No crates were read from the catalogue — this post will have no product links.');
  } else {
    const genres = [...new Set(crates.map((c) => c.genre))];
    log(`Catalogue loaded: ${crates.length} crates across ${genres.length} genres.`);
    log(`  Genres in stock: ${genres.sort().join(', ')}`);
  }

  // --- 1. Article -----------------------------------------------------------
  const raw = await generateArticle(anthropicKey, existingPosts, crates);
  const markdown = normaliseMarkdown(raw);

  const meta = parseFrontmatter(markdown);
  if (!meta || !meta.title) {
    fail(
      'Generated document is missing valid frontmatter or a title. Nothing written.\n\n' +
      markdown.slice(0, 400)
    );
  }

  const wordCount = markdown.split(/\s+/).length;
  if (wordCount < 300) {
    fail(`Generated post is only ~${wordCount} words. Refusing to publish.`);
  }

  if (crates.length > 0) {
    const linkedCrates = crates.filter((c) => markdown.includes(c.url));
    if (linkedCrates.length === 0) {
      fail(
        'Generated post does not link to any real crate from src/data/musicPacks.js. Refusing to publish.'
      );
    }
    log(`Verified links to ${linkedCrates.length} live crate(s): ${linkedCrates.map((c) => c.title).join(', ')}`);
  }

  let slug = slugify(meta.title) || `dj-crates-${todayISO()}`;
  let fileName = `${slug}.md`;

  if (fs.existsSync(path.join(POSTS_DIR, fileName))) {
    slug = `${slug}-${todayISO()}`;
    fileName = `${slug}.md`;
  }
  if (fs.existsSync(path.join(POSTS_DIR, fileName))) {
    log(`${fileName} already exists. Skipping today's run.`);
    setActionOutput('slug', '');
    setActionOutput('title', 'skipped — duplicate');
    return;
  }

  // --- 2 & 3. Analyse and build the image prompt ----------------------------
  const { genre, mood } = await analyseArticle(anthropicKey, markdown);
  const preset = GENRE_PRESETS[genre] || GENRE_PRESETS.default;
  const imagePrompt = buildImagePrompt({ genre, mood, title: meta.title });

  // --- 4. Image (non-fatal: never lose the article over a failed image) -----
  let imagePath = '';
  const imageAlt = `${preset.label} DJ setup — editorial header image for ${meta.title}`;

  try {
    imagePath = await generateImage({ prompt: imagePrompt, slug });
  } catch (error) {
    warn(`Image generation failed, publishing without art: ${error.message}`);
    // Written to a file so the workflow can show it on the run summary page.
    fs.writeFileSync('image-error.log', error.message);
  }

  // --- 5. Write ------------------------------------------------------------
  const document = rebuildDocument(markdown, meta, {
    image: imagePath,
    imageAlt,
    genre: preset.label,
  });

  fs.writeFileSync(path.join(POSTS_DIR, fileName), document, 'utf8');

  log(`Wrote ${fileName} (~${wordCount} words, genre: ${preset.label})`);
  log(`Title: ${meta.title}`);
  if (imagePath) log(`Image: ${imagePath}`);
  if (DRAFT_MODE) log('DRAFT_MODE is on — this post stays off the live site.');

  setActionOutput('slug', slug);
  setActionOutput('title', meta.title);
  setActionOutput('excerpt', meta.excerpt);
  setActionOutput('image', imagePath);
  setActionOutput('genre', preset.label);
}

main().catch((error) => fail(error.stack || error.message));
