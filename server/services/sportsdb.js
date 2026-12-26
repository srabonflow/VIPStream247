const {
  SPORTS,
  SOCCER_LEAGUES,
  OTHER_LEAGUES,
} = require("../data/seed");

const DEFAULT_SPORTS_BASE_URL = "https://www.thesportsdb.com/api/v1/json";
const DEFAULT_API_KEY = String(process.env.THESPORTSDB_KEY || "123").trim() || "123";
const CACHE_TTL_MS = 10 * 60 * 1000;
const TEAM_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const cache = new Map();

let runtimeSportsApiConfig = {
  tier: DEFAULT_API_KEY === "123" ? "free" : "paid",
  apiKey: DEFAULT_API_KEY,
  baseUrl: DEFAULT_SPORTS_BASE_URL,
};

function setSportsApiConfig(cfg = {}) {
  const tier = String(cfg.tier || "").trim().toLowerCase() === "paid" ? "paid" : "free";
  const rawKey = String(cfg.apiKey || "").trim();
  const apiKey = tier === "free" ? "123" : rawKey || DEFAULT_API_KEY;
  const baseUrl =
    String(cfg.baseUrl || DEFAULT_SPORTS_BASE_URL)
      .trim()
      .replace(/\/+$/, "") || DEFAULT_SPORTS_BASE_URL;
  runtimeSportsApiConfig = { tier, apiKey, baseUrl };
  cache.clear();
}

function getSportsApiConfig() {
  return { ...runtimeSportsApiConfig };
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = CACHE_TTL_MS) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function fetchJson(endpoint, timeoutMs = 3500) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const { tier, apiKey, baseUrl } = runtimeSportsApiConfig;
  const effectiveKey = tier === "free" ? "123" : apiKey || "123";
  const url = `${baseUrl}/${encodeURIComponent(effectiveKey)}/${endpoint}`;
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`TheSportsDB HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function getLeaguesForSport(sportSlug) {
  if (sportSlug === "all") {
    return [...SOCCER_LEAGUES, ...Object.values(OTHER_LEAGUES).flat()];
  }
  if (sportSlug === "soccer") {
    return SOCCER_LEAGUES;
  }
  return OTHER_LEAGUES[sportSlug] || [];
}

function resolveSportSlug(rawSport, availableSports) {
  const value = String(rawSport || "").trim().toLowerCase();
  if (!value) return "soccer";
  const matched = availableSports.find(
    (s) =>
      String(s.dbSport || "").toLowerCase() === value ||
      String(s.name || "").toLowerCase() === value ||
      String(s.slug || "").toLowerCase() === value
  );
  return matched?.slug || slugify(value) || "soccer";
}

function pickBalancedLeagues(leagues, maxPerSport = 2, maxTotal = 12) {
  const bySport = new Map();
  for (const l of leagues) {
    if (!l?.id) continue;
    const key = l.sport || "other";
    if (!bySport.has(key)) bySport.set(key, []);
    bySport.get(key).push(l);
  }

  for (const list of bySport.values()) {
    list.sort((a, b) => (a.topRank || 999) - (b.topRank || 999));
  }

  const picked = [];
  for (let round = 0; round < maxPerSport && picked.length < maxTotal; round++) {
    for (const list of bySport.values()) {
      if (picked.length >= maxTotal) break;
      if (list[round]) picked.push(list[round]);
    }
  }
  return picked;
}

async function getTeamBadgesForLeague(idLeague) {
  if (!idLeague) return new Map();
  const cacheKey = `teams:${idLeague}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const badgeMap = new Map();
  try {
    const data = await fetchJson(`lookup_all_teams.php?id=${encodeURIComponent(idLeague)}`);
    if (Array.isArray(data?.teams)) {
      for (const t of data.teams) {
        if (t?.strTeam && t?.strBadge) {
          badgeMap.set(t.strTeam.toLowerCase(), t.strBadge);
        }
      }
    }
  } catch {
    // ignore network errors
  }
  return setCached(cacheKey, badgeMap, TEAM_CACHE_TTL_MS);
}

const FINISHED_STATUS_RE =
  /^(match finished|ft|aet|pen|final|finished|postponed|cancelled|canceled|abandoned|awarded|after overtime|aot)$/i;

function isEventEnded(ev, nowMs = Date.now(), maxAgeHours = 4) {
  const status = String(ev?.strStatus || "").trim();
  if (status && FINISHED_STATUS_RE.test(status)) {
    return true;
  }
  const rawTs = ev?.strTimestamp;
  if (rawTs) {
    const normalized = String(rawTs).trim().replace(" ", "T");
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
    const startMs = new Date(hasTz ? normalized : `${normalized}Z`).getTime();
    if (Number.isFinite(startMs) && nowMs > startMs + maxAgeHours * 60 * 60 * 1000) {
      return true;
    }
  }
  return false;
}

function normalizeEvent(raw, sportSlug, leagueMeta) {
  const home = raw.strHomeTeam || raw.strEvent?.split(" vs ")[0] || "Home";
  const away = raw.strAwayTeam || raw.strEvent?.split(" vs ")[1] || "Away";
  const id = String(raw.idEvent);
  const title = raw.strEvent || `${home} vs ${away}`;
  const slug = `${slugify(title)}-${id}`;
  const dateEvent = raw.dateEvent || new Date().toISOString().slice(0, 10);
  const strTime = raw.strTime || "20:00:00";
  const strTimestamp =
    raw.strTimestamp ||
    `${dateEvent}T${strTime.length === 5 ? `${strTime}:00` : strTime}Z`;

  return {
    idEvent: id,
    slug,
    sport: sportSlug,
    strSport: raw.strSport || leagueMeta?.strSport || "Soccer",
    idLeague: String(raw.idLeague || leagueMeta?.id || ""),
    leagueSlug: leagueMeta?.slug || slugify(raw.strLeague || ""),
    strLeague: raw.strLeague || leagueMeta?.name || "League",
    strLeagueBadge: raw.strLeagueBadge || leagueMeta?.badge || "",
    strEvent: title,
    strHomeTeam: home,
    strAwayTeam: away,
    strHomeTeamBadge: raw.strHomeTeamBadge || "",
    strAwayTeamBadge: raw.strAwayTeamBadge || "",
    backgroundUrl:
      raw.strBanner || raw.strFanart || raw.strThumb || raw.strPoster || "",
    dateEvent,
    strTime,
    strTimestamp,
    strVenue: raw.strVenue || "",
    strStatus: raw.strStatus || "Not Started",
    embedUrl: "",
  };
}

async function fetchApiMatches({
  sport = "all",
  leagueId = null,
  date = null,
  forceRefresh = false,
  sportsList = null,
  leaguesList = null,
} = {}) {
  const isAllSports = !sport || sport === "all";
  const targetSport = isAllSports ? "all" : String(sport).trim();
  const cleanLeagueId = leagueId ? String(leagueId).trim() : null;
  const cleanDate = date ? String(date).trim() : null;
  const cacheKey = `api_fetch:${targetSport}:${cleanLeagueId || "all"}:${cleanDate || "upcoming"}`;

  if (!forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  const availableSports = Array.isArray(sportsList) && sportsList.length > 0 ? sportsList : SPORTS;
  const sportMeta = isAllSports ? null : availableSports.find((s) => s.slug === targetSport);
  const dbSportName = sportMeta?.dbSport || targetSport;

  const availableLeagues =
    Array.isArray(leaguesList) && leaguesList.length > 0
      ? leaguesList
      : getLeaguesForSport(targetSport);
  const leagueById = new Map(availableLeagues.map((l) => [String(l.id), l]));

  const collected = [];
  const seenIds = new Set();

  const pushEvents = (eventsArr, fallbackLeagueMeta = null) => {
    if (!Array.isArray(eventsArr)) return;
    for (const ev of eventsArr) {
      if (!ev?.idEvent) continue;
      const evId = String(ev.idEvent);
      if (seenIds.has(evId)) continue;
      seenIds.add(evId);
      const lm = leagueById.get(String(ev.idLeague)) || fallbackLeagueMeta;
      const resolvedSport = isAllSports
        ? lm?.sport || resolveSportSlug(ev.strSport, availableSports)
        : targetSport;
      collected.push(normalizeEvent(ev, resolvedSport, lm));
    }
  };

  try {
    if (cleanLeagueId) {
      const targetLeagueMeta = leagueById.get(cleanLeagueId) || null;
      const requests = [fetchJson(`eventsnextleague.php?id=${encodeURIComponent(cleanLeagueId)}`)];
      if (cleanDate) {
        requests.push(
          fetchJson(
            `eventsday.php?d=${encodeURIComponent(cleanDate)}&l=${encodeURIComponent(cleanLeagueId)}`
          )
        );
      }
      const results = await Promise.allSettled(requests);
      for (const res of results) {
        if (res.status === "fulfilled") {
          pushEvents(res.value?.events, targetLeagueMeta);
        }
      }
    } else if (isAllSports) {
      const topLeagues = pickBalancedLeagues(availableLeagues, 1, 8);
      const leagueRequests = topLeagues.map((l) =>
        fetchJson(`eventsnextleague.php?id=${encodeURIComponent(l.id)}`)
      );

      let dates;
      if (cleanDate) {
        dates = [cleanDate];
      } else {
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        dates = [today.toISOString().slice(0, 10), tomorrow.toISOString().slice(0, 10)];
      }

      const dayRequests = dates.map((d) =>
        fetchJson(`eventsday.php?d=${encodeURIComponent(d)}`)
      );

      const [leagueResults, dayResults] = await Promise.all([
        Promise.allSettled(leagueRequests),
        Promise.allSettled(dayRequests),
      ]);

      for (let i = 0; i < leagueResults.length; i++) {
        const res = leagueResults[i];
        if (res.status === "fulfilled") {
          pushEvents(res.value?.events, topLeagues[i]);
        }
      }
      for (const res of dayResults) {
        if (res.status === "fulfilled") {
          pushEvents(res.value?.events);
        }
      }
    } else if (cleanDate) {
      const data = await fetchJson(
        `eventsday.php?d=${encodeURIComponent(cleanDate)}&s=${encodeURIComponent(dbSportName)}`
      );
      pushEvents(data?.events);
    } else {
      const topLeagues = availableLeagues.slice(0, 6);
      const leagueResults = await Promise.allSettled(
        topLeagues.map((l) => fetchJson(`eventsnextleague.php?id=${encodeURIComponent(l.id)}`))
      );
      for (let i = 0; i < leagueResults.length; i++) {
        const res = leagueResults[i];
        if (res.status === "fulfilled") {
          pushEvents(res.value?.events, topLeagues[i]);
        }
      }

      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const dates = [today.toISOString().slice(0, 10), tomorrow.toISOString().slice(0, 10)];

      const dayResults = await Promise.allSettled(
        dates.map((d) =>
          fetchJson(`eventsday.php?d=${encodeURIComponent(d)}&s=${encodeURIComponent(dbSportName)}`)
        )
      );
      for (const res of dayResults) {
        if (res.status === "fulfilled") {
          pushEvents(res.value?.events);
        }
      }
    }
  } catch {
    // Network / API error handled below via fallback
  }

  let filtered = cleanDate
    ? collected.filter((e) => e.dateEvent === cleanDate)
    : collected.filter((e) => !isEventEnded(e));

  if (filtered.length === 0) {
    return { source: "api", events: [] };
  }

  // Enrich any events missing home/away team badges using cached league team lists
  const leaguesNeedingBadges = Array.from(
    new Set(
      filtered
        .filter((e) => (!e.strHomeTeamBadge || !e.strAwayTeamBadge) && e.idLeague)
        .map((e) => e.idLeague)
    )
  ).slice(0, 4);

  if (leaguesNeedingBadges.length > 0) {
    const badgeMaps = await Promise.all(
      leaguesNeedingBadges.map((id) => getTeamBadgesForLeague(id))
    );
    const byLeague = new Map(
      leaguesNeedingBadges.map((id, idx) => [id, badgeMaps[idx]])
    );
    for (const ev of filtered) {
      const map = byLeague.get(ev.idLeague);
      if (!map) continue;
      if (!ev.strHomeTeamBadge && ev.strHomeTeam) {
        ev.strHomeTeamBadge = map.get(ev.strHomeTeam.toLowerCase()) || "";
      }
      if (!ev.strAwayTeamBadge && ev.strAwayTeam) {
        ev.strAwayTeamBadge = map.get(ev.strAwayTeam.toLowerCase()) || "";
      }
    }
  }

  filtered.sort((a, b) => a.strTimestamp.localeCompare(b.strTimestamp));
  return setCached(cacheKey, { source: "api", events: filtered }, 5 * 60 * 1000);
}

async function getEventsForSport(sportSlug = "soccer") {
  const cacheKey = `events:${sportSlug}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const sportMeta = SPORTS.find((s) => s.slug === sportSlug);
  const leagues = getLeaguesForSport(sportSlug);
  const leagueById = new Map(leagues.map((l) => [l.id, l]));
  const collected = [];
  const seenIds = new Set();

  try {
    // 1. Fetch next upcoming events for top leagues in this sport
    const topLeagues = leagues.slice(0, 6);
    const leagueResults = await Promise.allSettled(
      topLeagues.map((l) => fetchJson(`eventsnextleague.php?id=${l.id}`))
    );

    for (let i = 0; i < leagueResults.length; i++) {
      const res = leagueResults[i];
      const leagueMeta = topLeagues[i];
      if (res.status === "fulfilled" && Array.isArray(res.value?.events)) {
        for (const ev of res.value.events) {
          if (!ev?.idEvent || seenIds.has(String(ev.idEvent))) continue;
          seenIds.add(String(ev.idEvent));
          collected.push(normalizeEvent(ev, sportSlug, leagueMeta));
        }
      }
    }

    // 2. Also fetch today's & tomorrow's events by sport from eventsday.php
    if (sportMeta) {
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const dates = [today.toISOString().slice(0, 10), tomorrow.toISOString().slice(0, 10)];

      const dayResults = await Promise.allSettled(
        dates.map((d) =>
          fetchJson(`eventsday.php?d=${d}&s=${encodeURIComponent(sportMeta.dbSport)}`)
        )
      );

      for (const res of dayResults) {
        if (res.status === "fulfilled" && Array.isArray(res.value?.events)) {
          for (const ev of res.value.events) {
            if (!ev?.idEvent || seenIds.has(String(ev.idEvent))) continue;
            seenIds.add(String(ev.idEvent));
            const lm = leagueById.get(String(ev.idLeague));
            collected.push(normalizeEvent(ev, sportSlug, lm));
          }
        }
      }
    }
  } catch {
    // Network / API error handled below via fallback seed data
  }

  if (collected.length === 0) {
    return setCached(cacheKey, [], 60 * 1000);
  }

  // Enrich any events missing home/away team badges using cached league team lists
  const leaguesNeedingBadges = Array.from(
    new Set(
      collected
        .filter((e) => (!e.strHomeTeamBadge || !e.strAwayTeamBadge) && e.idLeague)
        .map((e) => e.idLeague)
    )
  ).slice(0, 4);

  if (leaguesNeedingBadges.length > 0) {
    const badgeMaps = await Promise.all(
      leaguesNeedingBadges.map((id) => getTeamBadgesForLeague(id))
    );
    const byLeague = new Map(
      leaguesNeedingBadges.map((id, idx) => [id, badgeMaps[idx]])
    );
    for (const ev of collected) {
      const map = byLeague.get(ev.idLeague);
      if (!map) continue;
      if (!ev.strHomeTeamBadge && ev.strHomeTeam) {
        ev.strHomeTeamBadge = map.get(ev.strHomeTeam.toLowerCase()) || "";
      }
      if (!ev.strAwayTeamBadge && ev.strAwayTeam) {
        ev.strAwayTeamBadge = map.get(ev.strAwayTeam.toLowerCase()) || "";
      }
    }
  }

  collected.sort((a, b) => a.strTimestamp.localeCompare(b.strTimestamp));
  return setCached(cacheKey, collected);
}

async function getEventBySlug(slug) {
  const cacheKey = `event:${slug}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // Extract numeric ID from end of slug (e.g. frosinone-vs-lazio-2482295)
  const match = String(slug).match(/-(\d+)$/);
  const eventId = match ? match[1] : slug;

  // Check cached sport lists
  for (const sport of SPORTS) {
    const list = getCached(`events:${sport.slug}`);
    if (list) {
      const found = list.find((e) => e.slug === slug || e.idEvent === eventId);
      if (found) return found;
    }
  }

  try {
    const data = await fetchJson(`lookupevent.php?id=${encodeURIComponent(eventId)}`);
    if (Array.isArray(data?.events) && data.events[0]) {
      const raw = data.events[0];
      const sportMatch =
        SPORTS.find((s) => s.dbSport.toLowerCase() === (raw.strSport || "").toLowerCase())
          ?.slug || "soccer";
      const leagues = getLeaguesForSport(sportMatch);
      const lm = leagues.find((l) => l.id === String(raw.idLeague));
      const normalized = normalizeEvent(raw, sportMatch, lm);
      return setCached(cacheKey, normalized);
    }
  } catch {
    // ignore
  }

  return null;
}

module.exports = {
  SPORTS,
  slugify,
  getLeaguesForSport,
  getEventsForSport,
  getEventBySlug,
  fetchApiMatches,
  setSportsApiConfig,
  getSportsApiConfig,
};
