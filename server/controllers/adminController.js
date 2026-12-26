const { ObjectId } = require("mongodb");
const { getDb, hashPassword } = require("../db/mongo");
const { fetchApiMatches, setSportsApiConfig } = require("../services/sportsdb");
const { getLivePresence, recordNotification } = require("../services/presenceService");
const { sendSubscriptionEmail, sendContactReplyEmail } = require("../utils/sendSubscriptionEmail");
const { normalizeOriginList, setDynamicOrigins } = require("../utils/origins");
const cache = require("../utils/cache");
const {
  MAX_UPLOAD_BYTES,
  uploadBufferToCdn,
  mirrorImageUrlToCdn,
  deleteImageFromCdn,
  isCdnUrl,
} = require("../utils/cdn");

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidHttpUrl(str) {
  try {
    const u = new URL(String(str || "").trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeSources(sources, embedUrl) {
  if (Array.isArray(sources)) {
    return sources
      .filter((s) => s && typeof s.url === "string" && isValidHttpUrl(s.url))
      .map((s, idx) => ({
        label: String(s.label || `Server ${idx + 1}`).trim(),
        url: s.url.trim(),
      }));
  }
  if (embedUrl && typeof embedUrl === "string" && isValidHttpUrl(embedUrl)) {
    return [{ label: "Server 1", url: embedUrl.trim() }];
  }
  return [];
}

function toObjectId(id) {
  if (!ObjectId.isValid(id)) return null;
  return new ObjectId(id);
}

// Categories / Sports CRUD
async function listSportsForAdmin(_req, res) {
  const sports = await getDb()
    .collection("sports")
    .find({})
    .sort({ order: 1, name: 1 })
    .toArray();
  return res.json({ sports });
}

async function createSport(req, res) {
  const { name, slug, dbSport, icon, imageUrl, bannerUrl, primary, isHidden, order } =
    req.body || {};
  if (!name) return res.status(400).json({ error: "Category name is required" });

  const cleanImage = imageUrl ? String(imageUrl).trim() : "";
  if (cleanImage && !isValidHttpUrl(cleanImage)) {
    return res.status(400).json({ error: "Category image URL must be a valid http(s) URL" });
  }
  const cleanBanner = bannerUrl ? String(bannerUrl).trim() : "";
  if (cleanBanner && !isValidHttpUrl(cleanBanner)) {
    return res.status(400).json({ error: "Category banner URL must be a valid http(s) URL" });
  }

  const finalSlug = slug ? slugify(slug) : slugify(name);
  const col = getDb().collection("sports");
  const exists = await col.findOne({ slug: finalSlug });
  if (exists) return res.status(409).json({ error: "Category slug already exists" });

  const doc = {
    name: name.trim(),
    slug: finalSlug,
    dbSport: (dbSport || name).trim(),
    icon: icon || "🏆",
    imageUrl: cleanImage,
    bannerUrl: cleanBanner,
    primary: primary !== undefined ? Boolean(primary) : true,
    isHidden: Boolean(isHidden),
    order: Number(order) || 99,
    createdAt: new Date(),
  };

  const result = await col.insertOne(doc);
  cache.invalidatePrefix("sports:");
  return res.status(201).json({ sport: { ...doc, _id: result.insertedId } });
}

async function updateSport(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid category ID" });

  const { name, slug, dbSport, icon, imageUrl, bannerUrl, primary, isHidden, order } =
    req.body || {};
  const updates = {};
  if (name !== undefined) updates.name = name.trim();
  if (slug !== undefined) updates.slug = slugify(slug);
  if (dbSport !== undefined) updates.dbSport = dbSport.trim();
  if (icon !== undefined) updates.icon = icon;
  if (imageUrl !== undefined) {
    const cleanImage = String(imageUrl || "").trim();
    if (cleanImage && !isValidHttpUrl(cleanImage)) {
      return res.status(400).json({ error: "Category image URL must be a valid http(s) URL" });
    }
    updates.imageUrl = cleanImage;
  }
  if (bannerUrl !== undefined) {
    const cleanBanner = String(bannerUrl || "").trim();
    if (cleanBanner && !isValidHttpUrl(cleanBanner)) {
      return res.status(400).json({ error: "Category banner URL must be a valid http(s) URL" });
    }
    updates.bannerUrl = cleanBanner;
  }
  if (primary !== undefined) updates.primary = Boolean(primary);
  if (isHidden !== undefined) updates.isHidden = Boolean(isHidden);
  if (order !== undefined) updates.order = Number(order);

  const col = getDb().collection("sports");
  if (updates.slug) {
    const dup = await col.findOne({ slug: updates.slug, _id: { $ne: objId } });
    if (dup) return res.status(409).json({ error: "Category slug already exists" });
  }

  const result = await col.findOneAndUpdate(
    { _id: objId },
    { $set: updates },
    { returnDocument: "after" }
  );
  if (!result) return res.status(404).json({ error: "Category not found" });
  cache.invalidatePrefix("sports:");
  return res.json({ sport: result });
}

async function deleteSport(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid category ID" });

  const result = await getDb().collection("sports").deleteOne({ _id: objId });
  if (result.deletedCount === 0) return res.status(404).json({ error: "Category not found" });
  cache.invalidatePrefix("sports:");
  return res.json({ ok: true });
}

// Leagues CRUD
async function listLeaguesForAdmin(req, res) {
  const sport = req.query.sport ? String(req.query.sport).trim() : "";
  const query = sport && sport !== "all" ? { sport } : {};
  const leagues = await getDb()
    .collection("leagues")
    .find(query)
    .sort({ topRank: 1, name: 1 })
    .toArray();
  return res.json({ leagues });
}

async function createLeague(req, res) {
  const { id, name, slug, sport, country, topRank, badge, isHidden } = req.body || {};
  if (!name || !sport) {
    return res.status(400).json({ error: "League name and sport are required" });
  }

  const cleanBadge = badge ? String(badge).trim() : "";
  if (cleanBadge && !isValidHttpUrl(cleanBadge)) {
    return res.status(400).json({ error: "Badge URL must be a valid http(s) URL" });
  }

  const doc = {
    id: String(id || Date.now()),
    slug: slug ? slugify(slug) : slugify(name),
    sport: String(sport).trim(),
    name: name.trim(),
    country: (country || "International").trim(),
    ...(topRank ? { topRank: Number(topRank) } : {}),
    badge: cleanBadge,
    isHidden: Boolean(isHidden),
    createdAt: new Date(),
  };

  const result = await getDb().collection("leagues").insertOne(doc);
  cache.invalidatePrefix("leagues:");
  cache.invalidatePrefix("search:");
  return res.status(201).json({ league: { ...doc, _id: result.insertedId } });
}

async function updateLeague(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid league ID" });

  const { name, slug, sport, country, topRank, badge, isHidden } = req.body || {};
  const updates = { updatedAt: new Date() };
  const unset = {};

  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (!cleanName) return res.status(400).json({ error: "League name cannot be empty" });
    updates.name = cleanName;
  }
  if (slug !== undefined) updates.slug = slugify(slug);
  if (sport !== undefined) updates.sport = String(sport).trim();
  if (country !== undefined) updates.country = String(country || "International").trim();
  if (badge !== undefined) {
    const cleanBadge = String(badge || "").trim();
    if (cleanBadge && !isValidHttpUrl(cleanBadge)) {
      return res.status(400).json({ error: "Badge URL must be a valid http(s) URL" });
    }
    updates.badge = cleanBadge;
  }
  if (isHidden !== undefined) updates.isHidden = Boolean(isHidden);
  if (topRank !== undefined) {
    if (topRank === "" || topRank === null) {
      unset.topRank = "";
    } else {
      const rankNum = Number(topRank);
      if (Number.isFinite(rankNum) && rankNum > 0) {
        updates.topRank = rankNum;
      } else {
        unset.topRank = "";
      }
    }
  }

  const updateOp = { $set: updates };
  if (Object.keys(unset).length > 0) updateOp.$unset = unset;

  const result = await getDb()
    .collection("leagues")
    .findOneAndUpdate({ _id: objId }, updateOp, { returnDocument: "after" });
  if (!result) return res.status(404).json({ error: "League not found" });

  cache.invalidatePrefix("leagues:");
  cache.invalidatePrefix("search:");
  return res.json({ league: result });
}

async function deleteLeague(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid league ID" });

  const result = await getDb().collection("leagues").deleteOne({ _id: objId });
  if (result.deletedCount === 0) return res.status(404).json({ error: "League not found" });
  cache.invalidatePrefix("leagues:");
  cache.invalidatePrefix("search:");
  return res.json({ ok: true });
}

// Curated Matches: Fetch from TheSportsDB, Import, Custom Create & CRUD
async function fetchApiMatchesForAdmin(req, res) {
  const sport = String(req.query.sport || "all");
  const isAllSports = sport === "all";
  const leagueId = req.query.leagueId ? String(req.query.leagueId) : null;
  const date = req.query.date ? String(req.query.date) : null;
  const forceRefresh = req.query.refresh === "1";

  const db = getDb();
  const [sportsList, leaguesList] = await Promise.all([
    db.collection("sports").find({}).toArray(),
    db.collection("leagues").find(isAllSports ? {} : { sport }).toArray(),
  ]);

  const { source, events } = await fetchApiMatches({
    sport,
    leagueId,
    date,
    forceRefresh,
    sportsList,
    leaguesList,
  });

  const existingMatches = await db
    .collection("matches")
    .find(isAllSports ? {} : { sport }, {
      projection: { _id: 1, slug: 1, idEvent: 1, isPublished: 1, sources: 1 },
    })
    .toArray();

  const bySlug = new Map(existingMatches.map((m) => [m.slug, m]));
  const byEventId = new Map(existingMatches.map((m) => [String(m.idEvent), m]));

  const annotated = events.map((ev) => {
    const existing = bySlug.get(ev.slug) || byEventId.get(String(ev.idEvent));
    return {
      ...ev,
      inDb: Boolean(existing),
      dbId: existing ? String(existing._id) : null,
      isPublished: existing ? Boolean(existing.isPublished) : false,
      sourcesCount: Array.isArray(existing?.sources) ? existing.sources.length : 0,
    };
  });

  return res.json({
    sport,
    source,
    count: annotated.length,
    events: annotated,
  });
}

async function listDbMatches(req, res) {
  const sport = req.query.sport ? String(req.query.sport) : "all";
  const status = req.query.status ? String(req.query.status) : "all";
  const q = req.query.q ? String(req.query.q).trim() : null;

  const query = {};
  if (sport && sport !== "all") query.sport = sport;
  if (status === "published") query.isPublished = true;
  else if (status === "hidden") query.isPublished = false;

  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    query.$or = [
      { strEvent: regex },
      { strHomeTeam: regex },
      { strAwayTeam: regex },
      { strLeague: regex },
      { slug: regex },
    ];
  }

  const matches = await getDb()
    .collection("matches")
    .find(query)
    .sort({ createdAt: -1, _id: -1, strTimestamp: -1 })
    .toArray();

  return res.json({ count: matches.length, matches });
}

async function importMatches(req, res) {
  const incoming = req.body?.matches;
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({ error: "Provide a non-empty matches array to import" });
  }

  const db = getDb();
  const matchesCol = db.collection("matches");
  const now = new Date();
  let importedCount = 0;
  let mirroredLogosCount = 0;

  for (const item of incoming) {
    if (!item || (!item.slug && !item.strEvent && !item.strHomeTeam)) continue;

    const home = String(item.strHomeTeam || item.strEvent?.split(" vs ")[0] || "Home").trim();
    const away = String(item.strAwayTeam || item.strEvent?.split(" vs ")[1] || "").trim();
    const title = String(item.strEvent || (away ? `${home} vs ${away}` : home)).trim();
    const idEvent = String(item.idEvent || `imp_${Date.now()}_${importedCount}`);
    const baseSlug = slugify(title) || `match-${idEvent}`;
    const existingMatch = await matchesCol.findOne(
      { $or: [{ idEvent }, { slug: baseSlug }] },
      { projection: { _id: 1, idEvent: 1, slug: 1 } }
    );
    const slug =
      existingMatch && String(existingMatch.idEvent) === idEvent
        ? existingMatch.slug
        : !existingMatch
        ? baseSlug
        : `${baseSlug}-${idEvent}`;
    const dateEvent = String(item.dateEvent || now.toISOString().slice(0, 10)).trim();
    const rawTime = String(item.strTime || "20:00:00").trim();
    const strTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
    const strTimestamp = item.strTimestamp || `${dateEvent}T${strTime}Z`;

    const [leagueLogoRes, homeLogoRes, awayLogoRes, bgRes] = await Promise.all([
      mirrorImageUrlToCdn(item.strLeagueBadge, db),
      mirrorImageUrlToCdn(item.strHomeTeamBadge, db),
      mirrorImageUrlToCdn(item.strAwayTeamBadge, db),
      mirrorImageUrlToCdn(item.backgroundUrl, db),
    ]);

    if (leagueLogoRes.mirrored) mirroredLogosCount += 1;
    if (homeLogoRes.mirrored) mirroredLogosCount += 1;
    if (awayLogoRes.mirrored) mirroredLogosCount += 1;
    if (bgRes.mirrored) mirroredLogosCount += 1;

    const setFields = {
      idEvent,
      slug,
      sport: String(item.sport || "soccer").trim(),
      strSport: String(item.strSport || "Soccer").trim(),
      idLeague: String(item.idLeague || "").trim(),
      leagueSlug: String(item.leagueSlug || slugify(item.strLeague || "")).trim(),
      strLeague: String(item.strLeague || "League").trim(),
      strLeagueBadge: leagueLogoRes.url,
      strEvent: title,
      strHomeTeam: home,
      strAwayTeam: away,
      strHomeTeamBadge: homeLogoRes.url,
      strAwayTeamBadge: awayLogoRes.url,
      dateEvent,
      strTime,
      strTimestamp,
      strVenue: String(item.strVenue || "").trim(),
      strStatus: String(item.strStatus || "Not Started").trim(),
      isPublished: true,
      updatedAt: now,
    };
    if (bgRes.url) {
      setFields.backgroundUrl = bgRes.url;
    }

    await matchesCol.updateOne(
      { slug },
      {
        $set: setFields,
        $setOnInsert: {
          ...(bgRes.url ? {} : { backgroundUrl: "" }),
          sources: [],
          embedUrl: "",
          createdAt: now,
        },
      },
      { upsert: true }
    );
    importedCount += 1;
  }

  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");

  return res.status(201).json({ ok: true, importedCount, mirroredLogosCount });
}

async function createCustomMatch(req, res) {
  const {
    sport,
    leagueSlug,
    strLeague,
    strLeagueBadge,
    strHomeTeam,
    strAwayTeam,
    strHomeTeamBadge,
    strAwayTeamBadge,
    backgroundUrl,
    slug: customSlug,
    dateEvent,
    strTime,
    strVenue,
    durationHours,
    sources,
    isPublished,
  } = req.body || {};

  if (!sport || !strHomeTeam || !dateEvent) {
    return res.status(400).json({ error: "Sport, home team/title, and date are required" });
  }

  const db = getDb();
  const home = String(strHomeTeam).trim();
  const away = String(strAwayTeam || "").trim();
  const strEvent = away ? `${home} vs ${away}` : home;
  const nowTs = Date.now();
  const idEvent = `custom_${nowTs}`;
  const cleanCustomSlug = customSlug ? slugify(customSlug) : "";
  if (cleanCustomSlug) {
    const dupSlug = await db
      .collection("matches")
      .findOne({ slug: cleanCustomSlug }, { projection: { _id: 1 } });
    if (dupSlug) {
      return res.status(409).json({ error: "Another match already uses this slug" });
    }
  }
  const slug = cleanCustomSlug || `${slugify(strEvent)}-${String(nowTs).slice(-6)}`;
  const rawTime = String(strTime || "20:00:00").trim();
  const normalizedTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
  const strTimestamp = `${String(dateEvent).trim()}T${normalizedTime}Z`;
  const normalizedSources = normalizeSources(sources);
  const parsedDuration = Number(durationHours);
  const validDuration =
    durationHours !== undefined && durationHours !== "" && durationHours !== null && Number.isFinite(parsedDuration) && parsedDuration > 0
      ? Math.max(0.5, Math.min(24, parsedDuration))
      : null;
  const now = new Date();

  const [leagueLogoRes, homeLogoRes, awayLogoRes, bgRes] = await Promise.all([
    mirrorImageUrlToCdn(strLeagueBadge, db),
    mirrorImageUrlToCdn(strHomeTeamBadge, db),
    mirrorImageUrlToCdn(strAwayTeamBadge, db),
    mirrorImageUrlToCdn(backgroundUrl, db),
  ]);

  const doc = {
    idEvent,
    slug,
    sport: String(sport).trim(),
    strSport: String(sport).trim(),
    idLeague: "",
    leagueSlug: leagueSlug ? slugify(leagueSlug) : slugify(strLeague || "custom"),
    strLeague: String(strLeague || "Special Event").trim(),
    strLeagueBadge: leagueLogoRes.url,
    strEvent,
    strHomeTeam: home,
    strAwayTeam: away,
    strHomeTeamBadge: homeLogoRes.url,
    strAwayTeamBadge: awayLogoRes.url,
    backgroundUrl: bgRes.url,
    dateEvent: String(dateEvent).trim(),
    strTime: normalizedTime,
    strTimestamp,
    strVenue: String(strVenue || "").trim(),
    durationHours: validDuration,
    strStatus: "Not Started",
    sources: normalizedSources,
    embedUrl: normalizedSources[0]?.url || "",
    isPublished: isPublished !== undefined ? Boolean(isPublished) : true,
    createdAt: now,
    updatedAt: now,
  };

  const result = await db.collection("matches").insertOne(doc);

  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");

  return res.status(201).json({ match: { ...doc, _id: result.insertedId } });
}

async function updateMatch(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid match ID" });

  const body = req.body || {};
  const allowedStrings = [
    "sport",
    "strVenue",
    "dateEvent",
    "strTime",
    "strTimestamp",
    "strHomeTeam",
    "strAwayTeam",
    "strEvent",
    "strLeague",
    "strLeagueBadge",
    "strHomeTeamBadge",
    "strAwayTeamBadge",
    "backgroundUrl",
  ];

  const updates = { updatedAt: new Date() };
  for (const field of allowedStrings) {
    if (body[field] !== undefined) {
      updates[field] = String(body[field]).trim();
    }
  }
  if (body.isPublished !== undefined) {
    updates.isPublished = Boolean(body.isPublished);
  }
  if (body.slug !== undefined) {
    const cleanSlug = slugify(body.slug);
    if (!cleanSlug) {
      return res.status(400).json({ error: "Slug cannot be empty" });
    }
    const dupSlug = await getDb()
      .collection("matches")
      .findOne({ slug: cleanSlug, _id: { $ne: objId } }, { projection: { _id: 1 } });
    if (dupSlug) {
      return res.status(409).json({ error: "Another match already uses this slug" });
    }
    updates.slug = cleanSlug;
  }
  if (body.durationHours !== undefined) {
    if (body.durationHours === null || body.durationHours === "") {
      updates.durationHours = null;
    } else {
      const parsed = Number(body.durationHours);
      if (Number.isFinite(parsed) && parsed > 0) {
        updates.durationHours = Math.max(0.5, Math.min(24, parsed));
      }
    }
  }
  if (Array.isArray(body.sources)) {
    const normalizedSources = normalizeSources(body.sources);
    updates.sources = normalizedSources;
    updates.embedUrl = normalizedSources[0]?.url || "";
  }

  const db = getDb();
  const result = await db
    .collection("matches")
    .findOneAndUpdate({ _id: objId }, { $set: updates }, { returnDocument: "after" });

  if (!result) return res.status(404).json({ error: "Match not found" });

  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");

  return res.json({ match: result });
}

async function cleanupUnusedMatchCdnImages(deletedMatch, db) {
  const candidates = Array.from(
    new Set(
      [
        deletedMatch?.strLeagueBadge,
        deletedMatch?.strHomeTeamBadge,
        deletedMatch?.strAwayTeamBadge,
        deletedMatch?.backgroundUrl,
      ].filter((u) => isCdnUrl(u))
    )
  );
  if (candidates.length === 0) return 0;

  let removedCount = 0;
  for (const url of candidates) {
    const [inOtherMatch, inLeague, inSettings] = await Promise.all([
      db.collection("matches").findOne(
        {
          $or: [
            { strLeagueBadge: url },
            { strHomeTeamBadge: url },
            { strAwayTeamBadge: url },
            { backgroundUrl: url },
          ],
        },
        { projection: { _id: 1 } }
      ),
      db.collection("leagues").findOne({ badge: url }, { projection: { _id: 1 } }),
      db.collection("site_settings").findOne(
        { _id: "default", $or: [{ logoUrl: url }, { lightLogoUrl: url }, { faviconUrl: url }] },
        { projection: { _id: 1 } }
      ),
    ]);

    if (inOtherMatch || inLeague || inSettings) continue;

    await db.collection("cdn_assets").deleteMany({ cdnUrl: url });
    await deleteImageFromCdn(url);
    removedCount += 1;
  }
  return removedCount;
}

async function deleteMatch(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid match ID" });

  const db = getDb();
  const deleted = await db.collection("matches").findOneAndDelete({ _id: objId });
  if (!deleted) return res.status(404).json({ error: "Match not found" });

  const deletedImagesCount = await cleanupUnusedMatchCdnImages(deleted, db);

  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");
  return res.json({ ok: true, deletedImagesCount });
}

// Match Streams CRUD (stored directly on matches)
async function listStreams(_req, res) {
  const matches = await getDb()
    .collection("matches")
    .find({ "sources.0": { $exists: true } })
    .sort({ updatedAt: -1 })
    .toArray();
  const streams = matches.map((m) => ({
    _id: m._id,
    matchId: m._id,
    matchSlug: m.slug,
    strEvent: m.strEvent,
    sources: m.sources || [],
    embedUrl: m.embedUrl || m.sources?.[0]?.url || "",
    durationHours: m.durationHours ?? null,
    updatedAt: m.updatedAt || m.createdAt,
  }));
  return res.json({ streams });
}

async function upsertStream(req, res) {
  const { matchSlug, matchId, embedUrl, sources, durationHours } = req.body || {};
  const slug = slugify(matchSlug);
  if (!slug) {
    return res.status(400).json({ error: "A valid matchSlug is required" });
  }

  const normalizedSources = normalizeSources(sources, embedUrl);
  if (normalizedSources.length === 0) {
    return res.status(400).json({ error: "At least one stream source URL is required" });
  }

  const db = getDb();
  const matchesCol = db.collection("matches");
  const now = new Date();
  const objId = matchId ? toObjectId(matchId) : null;

  if (objId) {
    const conflict = await matchesCol.findOne(
      { slug, _id: { $ne: objId } },
      { projection: { _id: 1 } }
    );
    if (conflict) {
      return res.status(409).json({ error: `Slug "${slug}" is already used by another match` });
    }
  }

  const matchSet = {
    slug,
    sources: normalizedSources,
    embedUrl: normalizedSources[0].url,
    updatedAt: now,
  };
  if (durationHours !== undefined) {
    if (durationHours === null || String(durationHours).trim() === "") {
      matchSet.durationHours = null;
    } else {
      const parsedDur = Number(durationHours);
      if (Number.isFinite(parsedDur) && parsedDur > 0) {
        matchSet.durationHours = Math.max(0.5, Math.min(24, parsedDur));
      }
    }
  }

  const updateRes = await matchesCol.updateOne(
    objId ? { _id: objId } : { slug },
    { $set: matchSet }
  );
  if (updateRes.matchedCount === 0) {
    return res.status(404).json({
      error: "Match not found. Please pick an existing match from the dropdown.",
    });
  }

  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");

  return res.json({ ok: true, matchSlug: slug, sources: normalizedSources });
}

async function deleteStream(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid stream ID" });

  await getDb()
    .collection("matches")
    .updateOne(
      { _id: objId },
      { $set: { sources: [], embedUrl: "", updatedAt: new Date() } }
    );
  cache.invalidatePrefix("events:");
  cache.invalidatePrefix("search:");
  return res.json({ ok: true });
}

function resolvePlanExpiry({ hasPass, durationDays, planExpiresAt, existing }) {
  if (!hasPass) return null;
  if (planExpiresAt !== undefined && planExpiresAt !== null && String(planExpiresAt).trim() !== "") {
    const parsed = new Date(planExpiresAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  const days = Number(durationDays) > 0 ? Number(durationDays) : 30;
  const baseMs =
    existing?.hasPass && existing?.planExpiresAt && new Date(existing.planExpiresAt) > new Date()
      ? new Date(existing.planExpiresAt).getTime()
      : Date.now();
  return new Date(baseMs + days * 24 * 60 * 60 * 1000);
}

// Users & Passes management
async function listUsers(req, res) {
  const usersCol = getDb().collection("users");
  const now = new Date();

  const q = String(req.query.q || "").trim();
  const status = String(req.query.status || "all").trim().toLowerCase();
  const role = String(req.query.role || "all").trim().toLowerCase();
  const parsedPage = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

  const andConditions = [];

  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    andConditions.push({
      $or: [{ name: regex }, { email: regex }, { plan: regex }, { role: regex }],
    });
  }

  if (role === "admin" || role === "user") {
    andConditions.push({ role });
  }

  if (status === "active") {
    andConditions.push({
      isSuspended: { $ne: true },
      hasPass: true,
      $or: [{ planExpiresAt: null }, { planExpiresAt: { $gt: now } }],
    });
  } else if (status === "expired") {
    andConditions.push({
      isSuspended: { $ne: true },
      planExpiresAt: { $lte: now },
    });
  } else if (status === "free") {
    andConditions.push({
      isSuspended: { $ne: true },
      hasPass: { $ne: true },
      $or: [{ planExpiresAt: null }, { planExpiresAt: { $exists: false } }],
    });
  } else if (status === "suspended") {
    andConditions.push({ isSuspended: true });
  } else if (status === "admins") {
    andConditions.push({ role: "admin" });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};

  const [
    total,
    users,
    allTotal,
    activeCount,
    expiredCount,
    suspendedCount,
    adminsCount,
  ] = await Promise.all([
    usersCol.countDocuments(filter),
    usersCol
      .find(filter, { projection: { passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .skip((parsedPage - 1) * parsedLimit)
      .limit(parsedLimit)
      .toArray(),
    usersCol.countDocuments({}),
    usersCol.countDocuments({
      isSuspended: { $ne: true },
      hasPass: true,
      $or: [{ planExpiresAt: null }, { planExpiresAt: { $gt: now } }],
    }),
    usersCol.countDocuments({
      isSuspended: { $ne: true },
      planExpiresAt: { $lte: now },
    }),
    usersCol.countDocuments({ isSuspended: true }),
    usersCol.countDocuments({ role: "admin" }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / parsedLimit));

  return res.json({
    users,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages,
    stats: {
      total: allTotal,
      active: activeCount,
      expired: expiredCount,
      suspended: suspendedCount,
      admins: adminsCount,
    },
  });
}

async function cleanupSharedConnections(db, userDoc) {
  if (!userDoc || !Array.isArray(userDoc.deviceConnection) || userDoc.deviceConnection.length === 0) {
    return;
  }
  const usersCol = db.collection("users");
  const ownerEmail = String(userDoc.email || "").trim().toLowerCase();
  if (!ownerEmail) return;

  const sharedEmails = userDoc.deviceConnection
    .map((d) => d?.sharedEmail)
    .filter(Boolean)
    .map((e) => String(e).trim().toLowerCase());
  if (sharedEmails.length > 0) {
    await usersCol.updateMany(
      { email: { $in: sharedEmails } },
      { $pull: { deviceConnection: { mainEmail: ownerEmail } } }
    );
  }

  const mainEmails = userDoc.deviceConnection
    .map((d) => d?.mainEmail)
    .filter(Boolean)
    .map((e) => String(e).trim().toLowerCase());
  if (mainEmails.length > 0) {
    await usersCol.updateMany(
      { email: { $in: mainEmails } },
      { $pull: { deviceConnection: { sharedEmail: ownerEmail } } }
    );
  }
}

async function findPricingPlanByName(db, planName) {
  const clean = String(planName || "").trim();
  if (!clean) return null;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const fromCol = await db.collection("pricingplans").findOne({
    $or: [
      { name: { $regex: new RegExp(`^${escaped}$`, "i") } },
      { id: { $regex: new RegExp(`^${escaped}$`, "i") } },
    ],
  });
  if (fromCol) return fromCol;

  const settings = await db
    .collection("site_settings")
    .findOne({ _id: "default" }, { projection: { pricingPlans: 1 } });
  const list = Array.isArray(settings?.pricingPlans) ? settings.pricingPlans : [];
  return (
    list.find(
      (p) =>
        String(p?.name || "").trim().toLowerCase() === clean.toLowerCase() ||
        String(p?.id || "").trim().toLowerCase() === clean.toLowerCase()
    ) || null
  );
}

async function sendSubscriptionEmailSafe(user, planObj, expiresAt) {
  try {
    const res = await sendSubscriptionEmail(user, planObj, expiresAt);
    if (!res) {
      return {
        emailSent: false,
        emailError: "Brevo API key is not configured in Settings or server/.env",
      };
    }
    return { emailSent: true, emailError: null };
  } catch (err) {
    const msg = err?.response?.body?.message || err?.message || "Failed to send email";
    console.error("Brevo subscription email error:", msg);
    return { emailSent: false, emailError: msg };
  }
}

async function createUserByAdmin(req, res) {
  const {
    name,
    email,
    password,
    role,
    hasPass,
    plan,
    deviceLimit,
    durationDays,
    planExpiresAt,
    isSuspended,
    notes,
    amount,
  } = req.body || {};

  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 160) {
    return res.status(400).json({ error: "A valid user email is required" });
  }
  if (!password || String(password).length < 6 || String(password).length > 128) {
    return res.status(400).json({ error: "Password must be 6–128 characters" });
  }

  const db = getDb();
  const usersCol = db.collection("users");
  const exists = await usersCol.findOne({ email: normalizedEmail });
  if (exists) {
    return res.status(409).json({ error: "An account with this email already exists" });
  }

  const activePass = Boolean(hasPass);
  const finalPlanName = activePass ? String(plan || "1 Month Pass").trim() : "Free";
  const expiry = resolvePlanExpiry({
    hasPass: activePass,
    durationDays,
    planExpiresAt,
    existing: null,
  });

  let resolvedDeviceLimit = 0;
  if (activePass) {
    const parsedLimit = Number(deviceLimit);
    if (Number.isFinite(parsedLimit) && parsedLimit >= 1) {
      resolvedDeviceLimit = Math.round(parsedLimit);
    } else {
      const matchedPlan = await db
        .collection("pricingplans")
        .findOne({ name: finalPlanName });
      resolvedDeviceLimit = Math.max(1, Number(matchedPlan?.deviceLimit) || 1);
    }
  }

  const matchedCreatePlan = activePass
    ? await findPricingPlanByName(db, finalPlanName)
    : null;
  const parsedCreateAmount = Number(amount);
  const resolvedCreateAmount =
    amount !== undefined && amount !== "" && Number.isFinite(parsedCreateAmount)
      ? Math.max(0, parsedCreateAmount)
      : Number(matchedCreatePlan?.price ?? matchedCreatePlan?.offerPrice ?? 0) || 0;
  const nowCreate = new Date();
  const initialRevenues =
    activePass && resolvedCreateAmount > 0
      ? [
          {
            amount: resolvedCreateAmount,
            currency: "USD",
            date: nowCreate,
            plan: finalPlanName,
            planId: matchedCreatePlan?.id || "",
            transactionId: `ADMIN-${nowCreate.getTime()}`,
            grantedBy: "admin",
          },
        ]
      : [];

  const doc = {
    email: normalizedEmail,
    name: String(name || "").trim() || normalizedEmail.split("@")[0],
    passwordHash: hashPassword(String(password)),
    role: role === "admin" ? "admin" : "user",
    hasPass: activePass,
    plan: finalPlanName,
    planExpiresAt: expiry,
    deviceLimit: resolvedDeviceLimit,
    deviceConnection: [],
    revenues: initialRevenues,
    isSuspended: Boolean(isSuspended),
    notes: String(notes || "").trim(),
    createdAt: nowCreate,
    updatedAt: nowCreate,
  };

  const result = await usersCol.insertOne(doc);
  let emailStatus = { emailSent: false, emailError: null };
  if (activePass) {
    await recordNotification(getDb(), {
      type: "subscribed",
      title: "Subscription Activated",
      message: `${doc.name} (${doc.email}) is now subscribed to ${doc.plan}.`,
      meta: { email: doc.email, plan: doc.plan },
    });
    const effectiveDuration =
      Number(durationDays) ||
      Number(matchedCreatePlan?.durationDays) ||
      (expiry
        ? Math.max(1, Math.round((new Date(expiry).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
        : 30);
    emailStatus = await sendSubscriptionEmailSafe(
      doc,
      {
        name: doc.plan,
        duration: effectiveDuration,
        offerPrice: resolvedCreateAmount,
        regularPrice: matchedCreatePlan?.originalPrice ?? matchedCreatePlan?.regularPrice ?? null,
        deviceLimit: resolvedDeviceLimit,
      },
      expiry
    );
  }
  const { passwordHash: _pw, ...safeUser } = doc;
  return res.status(201).json({
    user: { ...safeUser, _id: result.insertedId },
    ...(activePass ? emailStatus : {}),
  });
}

async function updateUserAccess(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid user ID" });

  const db = getDb();
  const usersCol = db.collection("users");
  const existing = await usersCol.findOne({ _id: objId });
  if (!existing) return res.status(404).json({ error: "User not found" });

  const {
    name,
    email,
    password,
    hasPass,
    plan,
    deviceLimit,
    role,
    durationDays,
    planExpiresAt,
    isSuspended,
    notes,
    amount,
  } = req.body || {};

  const isSelf = String(objId) === String(req.user?.id || "");
  if (isSelf && (isSuspended === true || role === "user")) {
    return res
      .status(400)
      .json({ error: "You cannot suspend or demote your own admin account" });
  }

  const updates = { updatedAt: new Date() };
  if (name !== undefined) updates.name = String(name).trim() || existing.name;
  if (email !== undefined) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 160) {
      return res.status(400).json({ error: "A valid email address is required" });
    }
    if (normalizedEmail !== existing.email) {
      const dup = await usersCol.findOne({ email: normalizedEmail, _id: { $ne: objId } });
      if (dup) {
        return res.status(409).json({ error: "Another user already uses this email" });
      }
      updates.email = normalizedEmail;
    }
  }
  if (password !== undefined && String(password) !== "") {
    if (String(password).length < 6 || String(password).length > 128) {
      return res.status(400).json({ error: "Password must be 6–128 characters" });
    }
    updates.passwordHash = hashPassword(String(password));
  }
  if (role !== undefined) updates.role = role === "admin" ? "admin" : "user";
  if (isSuspended !== undefined) updates.isSuspended = Boolean(isSuspended);
  if (notes !== undefined) updates.notes = String(notes).trim();
  if (hasPass !== undefined) updates.hasPass = Boolean(hasPass);
  if (plan !== undefined) updates.plan = String(plan).trim() || "Free";

  if (hasPass === true || (hasPass === undefined && (durationDays !== undefined || planExpiresAt !== undefined))) {
    const targetHasPass = hasPass !== undefined ? Boolean(hasPass) : Boolean(existing.hasPass);
    if (targetHasPass) {
      updates.planExpiresAt = resolvePlanExpiry({
        hasPass: true,
        durationDays,
        planExpiresAt,
        existing,
      });
      updates.notifiedDaysLeft = [];
      if (deviceLimit !== undefined && deviceLimit !== "") {
        const parsedLimit = Number(deviceLimit);
        if (Number.isFinite(parsedLimit) && parsedLimit >= 1) {
          updates.deviceLimit = Math.round(parsedLimit);
        }
      } else if (!existing.deviceLimit) {
        const targetPlanName = updates.plan || existing.plan;
        const matchedPlan = await db
          .collection("pricingplans")
          .findOne({ name: targetPlanName });
        updates.deviceLimit = Math.max(1, Number(matchedPlan?.deviceLimit) || 1);
      }
    }
  } else if (hasPass === false) {
    updates.planExpiresAt = null;
    updates.deviceLimit = 0;
    updates.deviceConnection = [];
    if (plan === undefined) updates.plan = "Free";
  } else if (deviceLimit !== undefined && deviceLimit !== "") {
    const parsedLimit = Number(deviceLimit);
    if (Number.isFinite(parsedLimit) && parsedLimit >= 1) {
      updates.deviceLimit = Math.round(parsedLimit);
    }
  }

  const isNewOrPlanChange =
    hasPass === true &&
    (!existing.hasPass || (updates.plan && updates.plan !== existing.plan));
  const targetPlanForRev = updates.plan || existing.plan || "Custom Pass";
  const matchedUpdatePlan = isNewOrPlanChange
    ? await findPricingPlanByName(db, targetPlanForRev)
    : null;
  const hasExplicitAmount =
    amount !== undefined && amount !== "" && Number.isFinite(Number(amount));
  const parsedUpdateAmount = hasExplicitAmount ? Math.max(0, Number(amount)) : 0;
  const resolvedUpdateAmount = hasExplicitAmount
    ? parsedUpdateAmount
    : Number(matchedUpdatePlan?.price ?? matchedUpdatePlan?.offerPrice ?? 0) || 0;

  const existingRevs = Array.isArray(existing.revenues) ? [...existing.revenues] : [];
  if (isNewOrPlanChange && resolvedUpdateAmount > 0) {
    const nowRev = new Date();
    existingRevs.push({
      amount: resolvedUpdateAmount,
      currency: "USD",
      date: nowRev,
      plan: targetPlanForRev,
      planId: matchedUpdatePlan?.id || "",
      transactionId: `ADMIN-${nowRev.getTime()}`,
      grantedBy: "admin",
    });
    updates.revenues = existingRevs;
  } else if (
    hasExplicitAmount &&
    hasPass !== false &&
    existingRevs.length > 0
  ) {
    const lastIdx = existingRevs.length - 1;
    existingRevs[lastIdx] = {
      ...existingRevs[lastIdx],
      amount: parsedUpdateAmount,
      ...(updates.plan ? { plan: updates.plan } : {}),
    };
    updates.revenues = existingRevs;
  } else if (
    hasExplicitAmount &&
    parsedUpdateAmount > 0 &&
    existingRevs.length === 0 &&
    (hasPass === true || (hasPass === undefined && existing.hasPass))
  ) {
    const nowRev = new Date();
    updates.revenues = [
      {
        amount: parsedUpdateAmount,
        currency: "USD",
        date: nowRev,
        plan: targetPlanForRev,
        planId: "",
        transactionId: `ADMIN-${nowRev.getTime()}`,
        grantedBy: "admin",
      },
    ];
  }

  const result = await usersCol.findOneAndUpdate(
    { _id: objId },
    { $set: updates },
    { returnDocument: "after", projection: { passwordHash: 0 } }
  );

  if (hasPass === false || isSuspended === true) {
    await cleanupSharedConnections(db, existing);
  }

  if (isSuspended === true || updates.passwordHash || updates.email) {
    await db.collection("sessions").deleteMany({
      email: { $in: [existing.email, updates.email || existing.email] },
    });
  }
  let emailStatus = {};
  if (isNewOrPlanChange) {
    await recordNotification(db, {
      type: "subscribed",
      title: "Subscription Activated",
      message: `${result.name || result.email} (${result.email}) subscribed to ${result.plan}.`,
      meta: { email: result.email, plan: result.plan },
    });
    const effectiveDuration =
      Number(durationDays) ||
      Number(matchedUpdatePlan?.durationDays) ||
      (result.planExpiresAt
        ? Math.max(1, Math.round((new Date(result.planExpiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
        : 30);
    emailStatus = await sendSubscriptionEmailSafe(
      result,
      {
        name: result.plan,
        duration: effectiveDuration,
        offerPrice: resolvedUpdateAmount,
        regularPrice: matchedUpdatePlan?.originalPrice ?? matchedUpdatePlan?.regularPrice ?? null,
        deviceLimit: result.deviceLimit || 1,
      },
      result.planExpiresAt
    );
  }

  return res.json({ user: result, ...emailStatus });
}

async function deleteUser(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid user ID" });

  if (String(objId) === String(req.user?.id || "")) {
    return res.status(400).json({ error: "You cannot delete your own admin account" });
  }

  const db = getDb();
  const deleted = await db.collection("users").findOneAndDelete({ _id: objId });
  if (!deleted) return res.status(404).json({ error: "User not found" });

  await Promise.all([
    db.collection("sessions").deleteMany({ email: deleted.email }),
    cleanupSharedConnections(db, deleted),
  ]);
  return res.json({ ok: true });
}

async function grantSubscriptionByEmail(req, res) {
  const { email, plan, deviceLimit, durationDays, planExpiresAt, amount } = req.body || {};
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail) {
    return res.status(400).json({ error: "User email is required" });
  }

  const db = getDb();
  const usersCol = db.collection("users");
  const existing = await usersCol.findOne(
    { email: normalizedEmail },
    { projection: { hasPass: 1, planExpiresAt: 1, deviceLimit: 1 } }
  );
  if (!existing) {
    return res.status(404).json({ error: `No user found with email ${normalizedEmail}` });
  }

  const targetPlanName = String(plan || "1 Month Pass").trim();
  const matchedPlan = await findPricingPlanByName(db, targetPlanName);

  const parsedLimit = Number(deviceLimit);
  const resolvedDeviceLimit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.round(parsedLimit)
      : Math.max(1, Number(matchedPlan?.deviceLimit) || 1);

  const finalExpiry = resolvePlanExpiry({
    hasPass: true,
    durationDays,
    planExpiresAt,
    existing,
  });

  const parsedAmount = Number(amount);
  const resolvedAmount =
    amount !== undefined && amount !== "" && Number.isFinite(parsedAmount)
      ? Math.max(0, parsedAmount)
      : Number(matchedPlan?.price ?? matchedPlan?.offerPrice ?? 0) || 0;

  const now = new Date();
  const newRevenue = {
    amount: resolvedAmount,
    currency: "USD",
    date: now,
    plan: targetPlanName,
    planId: matchedPlan?.id || "",
    transactionId: `ADMIN-${now.getTime()}`,
    grantedBy: "admin",
  };

  const result = await usersCol.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        hasPass: true,
        plan: targetPlanName,
        planExpiresAt: finalExpiry,
        deviceLimit: resolvedDeviceLimit,
        notifiedDaysLeft: [],
        updatedAt: now,
      },
      $push: { revenues: newRevenue },
    },
    { returnDocument: "after", projection: { passwordHash: 0 } }
  );

  await recordNotification(db, {
    type: "subscribed",
    title: "Subscription Activated",
    message: `${result.name || normalizedEmail} (${normalizedEmail}) subscribed to ${result.plan}.`,
    meta: { email: normalizedEmail, plan: result.plan },
  });

  const effectiveDuration =
    Number(durationDays) ||
    Number(matchedPlan?.durationDays) ||
    (finalExpiry
      ? Math.max(1, Math.round((new Date(finalExpiry).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
      : 30);

  const emailStatus = await sendSubscriptionEmailSafe(
    result,
    {
      name: result.plan,
      duration: effectiveDuration,
      offerPrice: resolvedAmount,
      regularPrice: matchedPlan?.originalPrice ?? matchedPlan?.regularPrice ?? null,
      deviceLimit: resolvedDeviceLimit,
    },
    finalExpiry
  );

  return res.json({ user: result, ...emailStatus });
}

// Site Settings & Pricing
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
function cleanHex(val, fallback) {
  const s = String(val || "").trim();
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

const DEFAULT_PRICING_HIGHLIGHTS = [
  "Monthly Premium Pass: 24/7 Free Customer Support",
  "Instant Account Activation",
  "Access to Over 50+ Sports Channels in One Place",
  "Pay-Per-View (PPV) Events",
  "No Geo-restriction",
  "Easy Access",
];

async function getAdminSiteSettings(_req, res) {
  const settings = await getDb().collection("site_settings").findOne({ _id: "default" });
  return res.json({
    settings: {
      ...(settings || {}),
      pricingPlans: Array.isArray(settings?.pricingPlans)
        ? settings.pricingPlans.map(({ monthlyNote, badgeColor, ...rest }) => rest)
        : [],
      allowedOrigins: Array.isArray(settings?.allowedOrigins) ? settings.allowedOrigins : [],
      pricingContent: {
        heading: settings?.pricingContent?.heading || "Select plan",
        description:
          settings?.pricingContent?.description ||
          "Watch RODEO, NFL, NCA, MLB, NHL, NBA, SOCCER, FIGHT, RUGBY, RACING, AWARD, COMIC & More!",
        highlights:
          Array.isArray(settings?.pricingContent?.highlights) &&
          settings.pricingContent.highlights.length > 0
            ? settings.pricingContent.highlights
            : DEFAULT_PRICING_HIGHLIGHTS,
        trustLine1:
          settings?.pricingContent?.trustLine1 ||
          "Complete this purchase through our partner service - KLIKOMICS",
        trustLine2:
          settings?.pricingContent?.trustLine2 ||
          "No Rebill: One-time payment, no auto-renewal.",
        trustLine3:
          settings?.pricingContent?.trustLine3 ||
          "Instant Activation! Check Your Email Inbox For Stream Access Details.",
      },
      themeColors: {
        accentColor: settings?.themeColors?.accentColor || "#16c75a",
        accentHoverColor: settings?.themeColors?.accentHoverColor || "#19d863",
        darkBgPrimary: settings?.themeColors?.darkBgPrimary || "#0b0f17",
        darkBgSurface: settings?.themeColors?.darkBgSurface || "#11151e",
        lightBgPrimary: settings?.themeColors?.lightBgPrimary || "#f8fafc",
        lightBgSurface: settings?.themeColors?.lightBgSurface || "#ffffff",
      },
      smtpConfig: {
        brevoApiKey:
          settings?.smtpConfig?.brevoApiKey ?? String(process.env.BREVO_API_KEY || ""),
        siteUrl:
          settings?.smtpConfig?.siteUrl ??
          String(process.env.SITE_URL || "https://viaplaycast.com"),
        logoUrl: settings?.smtpConfig?.logoUrl ?? String(process.env.LOGO_URL || ""),
        senderName:
          settings?.smtpConfig?.senderName ??
          String(process.env.SMTP_SENDER_NAME || settings?.brand || "ViaPlayCast"),
        senderEmail:
          settings?.smtpConfig?.senderEmail ??
          String(process.env.SMTP_SENDER_EMAIL || "support@streamhubmedia.com"),
        expiryReminderDays:
          settings?.smtpConfig?.expiryReminderDays ??
          String(process.env.SUB_EXPIRY_REMINDER_DAYS || "5,2,1"),
      },
      sportsApiConfig: {
        tier:
          settings?.sportsApiConfig?.tier === "paid"
            ? "paid"
            : String(process.env.THESPORTSDB_KEY || "123").trim() !== "123" &&
                !settings?.sportsApiConfig
              ? "paid"
              : "free",
        apiKey:
          settings?.sportsApiConfig?.apiKey ??
          String(process.env.THESPORTSDB_KEY || "123"),
        baseUrl:
          settings?.sportsApiConfig?.baseUrl ||
          "https://www.thesportsdb.com/api/v1/json",
      },
    },
  });
}

async function testSmtpSettings(req, res) {
  const targetEmail = String(req.body?.email || req.user?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(targetEmail)) {
    return res.status(400).json({ error: "A valid recipient email is required" });
  }
  try {
    await sendSubscriptionEmail(
      { email: targetEmail, name: req.user?.name || "Admin Test" },
      { name: "SMTP Test Plan", duration: 30, offerPrice: 0 },
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    );
    return res.json({ ok: true, message: `Test email sent to ${targetEmail}` });
  } catch (err) {
    return res.status(500).json({
      error: err?.response?.body?.message || err?.message || "Failed to send test email",
    });
  }
}

async function updateSiteSettings(req, res) {
  const {
    brand,
    tagline,
    logoUrl,
    lightLogoUrl,
    faviconUrl,
    homeIcon,
    homeImageUrl,
    homeBannerUrl,
    showBrandText,
    pricingPlans,
    pricingContent,
    affiliateConfig,
    trialConfig,
    themeColors,
    allowedOrigins,
    smtpConfig,
    sportsApiConfig,
    matchDurationHours,
  } = req.body || {};
  const updates = { updatedAt: new Date() };
  if (brand !== undefined) updates.brand = String(brand);
  if (tagline !== undefined) updates.tagline = String(tagline);
  if (logoUrl !== undefined) {
    const cleanLogo = String(logoUrl).trim();
    if (cleanLogo && !isValidHttpUrl(cleanLogo)) {
      return res.status(400).json({ error: "Dark mode logo URL must be a valid http(s) URL" });
    }
    updates.logoUrl = cleanLogo;
  }
  if (lightLogoUrl !== undefined) {
    const cleanLightLogo = String(lightLogoUrl).trim();
    if (cleanLightLogo && !isValidHttpUrl(cleanLightLogo)) {
      return res.status(400).json({ error: "Light mode logo URL must be a valid http(s) URL" });
    }
    updates.lightLogoUrl = cleanLightLogo;
  }
  if (faviconUrl !== undefined) {
    const cleanFavicon = String(faviconUrl).trim();
    if (cleanFavicon && !isValidHttpUrl(cleanFavicon)) {
      return res.status(400).json({ error: "Favicon URL must be a valid http(s) URL" });
    }
    updates.faviconUrl = cleanFavicon;
  }
  if (homeIcon !== undefined) {
    updates.homeIcon = String(homeIcon).trim() || "🏠";
  }
  if (homeImageUrl !== undefined) {
    const cleanHomeImg = String(homeImageUrl).trim();
    if (cleanHomeImg && !isValidHttpUrl(cleanHomeImg)) {
      return res.status(400).json({ error: "Home icon image URL must be a valid http(s) URL" });
    }
    updates.homeImageUrl = cleanHomeImg;
  }
  if (homeBannerUrl !== undefined) {
    const cleanHomeBanner = String(homeBannerUrl).trim();
    if (cleanHomeBanner && !isValidHttpUrl(cleanHomeBanner)) {
      return res.status(400).json({ error: "Home banner URL must be a valid http(s) URL" });
    }
    updates.homeBannerUrl = cleanHomeBanner;
  }
  if (showBrandText !== undefined) updates.showBrandText = Boolean(showBrandText);
  if (Array.isArray(pricingPlans)) {
    updates.pricingPlans = pricingPlans.map((p) => {
      const { _id, monthlyNote, badgeColor, ...rest } = p || {};
      return {
        ...rest,
        deviceLimit: Math.max(1, Number(rest.deviceLimit) || 1),
        features: Array.isArray(rest.features)
          ? rest.features.map((f) => String(f || "").trim()).filter(Boolean)
          : [],
      };
    });
  }
  if (pricingContent && typeof pricingContent === "object") {
    updates.pricingContent = {
      heading: String(pricingContent.heading || "").trim(),
      description: String(pricingContent.description || "").trim(),
      highlights: Array.isArray(pricingContent.highlights)
        ? pricingContent.highlights.map((h) => String(h || "").trim()).filter(Boolean)
        : DEFAULT_PRICING_HIGHLIGHTS,
      trustLine1: String(pricingContent.trustLine1 || "").trim(),
      trustLine2: String(pricingContent.trustLine2 || "").trim(),
      trustLine3: String(pricingContent.trustLine3 || "").trim(),
    };
  }
  if (affiliateConfig && typeof affiliateConfig === "object") {
    const rawProvider = String(affiliateConfig.provider || "o18a").trim().toLowerCase();
    const provider = ["o18a", "affshub", "custom"].includes(rawProvider) ? rawProvider : "o18a";
    const cleanAffiliateBase = String(affiliateConfig.affiliateBase || "").trim();
    const cleanAffshubBase = String(affiliateConfig.affshubBase || "").trim();
    const cleanCustomTemplate = String(affiliateConfig.customTemplate || "").trim();
    if (cleanAffiliateBase && !isValidHttpUrl(cleanAffiliateBase)) {
      return res
        .status(400)
        .json({ error: "Offer18 Affiliate Base URL must be a valid http(s) URL" });
    }
    if (cleanAffshubBase && !isValidHttpUrl(cleanAffshubBase)) {
      return res
        .status(400)
        .json({ error: "Affshub Base URL must be a valid http(s) URL" });
    }
    if (cleanCustomTemplate && !/^https?:\/\//i.test(cleanCustomTemplate)) {
      return res
        .status(400)
        .json({ error: "Custom URL template must start with http:// or https://" });
    }
    updates.affiliateConfig = {
      provider,
      affiliateBase: cleanAffiliateBase,
      affiliateM: String(affiliateConfig.affiliateM || "").trim(),
      defaultAffiliateA: String(affiliateConfig.defaultAffiliateA || "").trim(),
      defaultOfferId: String(affiliateConfig.defaultOfferId ?? "21965449").trim(),
      affshubBase: cleanAffshubBase || "https://go.affshub.com/go.php",
      affshubOid: String(affiliateConfig.affshubOid ?? "200").trim(),
      defaultPid: String(affiliateConfig.defaultPid || "").trim(),
      defaultSub1: String(affiliateConfig.defaultSub1 || "").trim(),
      defaultSub2: String(affiliateConfig.defaultSub2 || "").trim(),
      defaultSub3: String(affiliateConfig.defaultSub3 || "").trim(),
      customTemplate: cleanCustomTemplate,
    };
  }
  if (trialConfig && typeof trialConfig === "object") {
    const sec = Number(trialConfig.durationSeconds);
    updates.trialConfig = {
      enabled: Boolean(trialConfig.enabled),
      durationSeconds: Number.isFinite(sec) ? Math.max(5, Math.min(600, Math.round(sec))) : 60,
    };
  }
  if (themeColors && typeof themeColors === "object") {
    updates.themeColors = {
      accentColor: cleanHex(themeColors.accentColor, "#16c75a"),
      accentHoverColor: cleanHex(themeColors.accentHoverColor, "#19d863"),
      darkBgPrimary: cleanHex(themeColors.darkBgPrimary, "#0b0f17"),
      darkBgSurface: cleanHex(themeColors.darkBgSurface, "#11151e"),
      lightBgPrimary: cleanHex(themeColors.lightBgPrimary, "#f8fafc"),
      lightBgSurface: cleanHex(themeColors.lightBgSurface, "#ffffff"),
    };
  }
  if (allowedOrigins !== undefined) {
    const cleanOrigins = normalizeOriginList(allowedOrigins);
    updates.allowedOrigins = cleanOrigins;
    setDynamicOrigins(cleanOrigins);
  }
  if (smtpConfig && typeof smtpConfig === "object") {
    updates.smtpConfig = {
      brevoApiKey: String(smtpConfig.brevoApiKey || "").trim(),
      siteUrl: String(smtpConfig.siteUrl || "").trim(),
      logoUrl: String(smtpConfig.logoUrl || "").trim(),
      senderName: String(smtpConfig.senderName || "").trim(),
      senderEmail: String(smtpConfig.senderEmail || "").trim(),
      expiryReminderDays: String(smtpConfig.expiryReminderDays || "5,2,1").trim(),
    };
  }
  if (sportsApiConfig && typeof sportsApiConfig === "object") {
    const tier = String(sportsApiConfig.tier || "").trim().toLowerCase() === "paid" ? "paid" : "free";
    const cleanBase = String(
      sportsApiConfig.baseUrl || "https://www.thesportsdb.com/api/v1/json"
    )
      .trim()
      .replace(/\/+$/, "");
    if (!isValidHttpUrl(cleanBase)) {
      return res
        .status(400)
        .json({ error: "Match API Base URL must be a valid http(s) URL" });
    }
    const rawKey = String(sportsApiConfig.apiKey || "").trim();
    if (tier === "paid" && !rawKey) {
      return res
        .status(400)
        .json({ error: "A Paid API Key is required when Paid mode is selected" });
    }
    updates.sportsApiConfig = {
      tier,
      apiKey: tier === "free" ? "123" : rawKey,
      baseUrl: cleanBase,
    };
    setSportsApiConfig(updates.sportsApiConfig);
  }
  if (matchDurationHours !== undefined) {
    const hrs = Number(matchDurationHours);
    updates.matchDurationHours = Number.isFinite(hrs)
      ? Math.max(0.5, Math.min(24, hrs))
      : 3;
  }

  const db = getDb();
  if (Array.isArray(updates.pricingPlans)) {
    const pricingCol = db.collection("pricingplans");
    await pricingCol.deleteMany({});
    if (updates.pricingPlans.length > 0) {
      const now = new Date();
      await pricingCol.insertMany(
        updates.pricingPlans.map((p, idx) => {
          const { _id, ...rest } = p || {};
          return {
            ...rest,
            order: idx,
            updatedAt: now,
          };
        })
      );
    }
  }

  const result = await db
    .collection("site_settings")
    .findOneAndUpdate(
      { _id: "default" },
      { $set: updates },
      { returnDocument: "after" }
    );
  cache.invalidatePrefix("site_settings");
  return res.json({ settings: result });
}

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i;

async function uploadImageToCdn(req, res) {
  const { dataUrl, fileName } = req.body || {};
  if (typeof dataUrl !== "string") {
    return res.status(400).json({ error: "Image dataUrl is required" });
  }

  const match = dataUrl.match(DATA_URL_RE);
  if (!match) {
    return res
      .status(400)
      .json({ error: "Invalid image format. Allowed: PNG, JPEG, WEBP, GIF" });
  }

  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return res.status(400).json({ error: "Image must be 5 MB or smaller" });
  }

  try {
    const { url } = await uploadBufferToCdn(buffer, mimeType, fileName);
    return res.json({ ok: true, url });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
}

// Live Presence, Overview Analytics & Notifications
async function getLiveOverview(_req, res) {
  const db = getDb();
  const [users, matches, settings] = await Promise.all([
    db
      .collection("users")
      .find(
        {},
        { projection: { hasPass: 1, planExpiresAt: 1, isSuspended: 1, createdAt: 1, revenues: 1 } }
      )
      .toArray(),
    db
      .collection("matches")
      .find(
        {},
        {
          projection: {
            slug: 1,
            strEvent: 1,
            strLeague: 1,
            sport: 1,
            isPublished: 1,
            sources: 1,
            strTimestamp: 1,
            dateEvent: 1,
            strTime: 1,
            durationHours: 1,
          },
        }
      )
      .toArray(),
    db.collection("site_settings").findOne({ _id: "default" }),
  ]);

  const defaultDurationHours = Number(settings?.matchDurationHours) || 3;
  const now = new Date();
  const nowMs = now.getTime();
  let active = 0;
  let expired = 0;
  let free = 0;
  let suspended = 0;
  let totalRevenue = 0;
  let totalSubscriptions = 0;

  for (const u of users) {
    if (u.isSuspended) {
      suspended += 1;
    } else if (u.hasPass && (!u.planExpiresAt || new Date(u.planExpiresAt) > now)) {
      active += 1;
    } else if (u.planExpiresAt && new Date(u.planExpiresAt) <= now) {
      expired += 1;
    } else {
      free += 1;
    }

    const revs = Array.isArray(u.revenues) ? u.revenues : [];
    for (const r of revs) {
      const amt = Number(r?.amount);
      if (Number.isFinite(amt)) totalRevenue += amt;
    }
    totalSubscriptions += revs.length > 0 ? revs.length : u.hasPass || u.planExpiresAt ? 1 : 0;
  }

  // Last 7 days signup & subscribed counts (UTC-aligned)
  const dayBuckets = [];
  const bucketMap = new Map();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    const entry = { date: key, label, signups: 0, subscribed: 0 };
    dayBuckets.push(entry);
    bucketMap.set(key, entry);
  }

  for (const u of users) {
    if (!u.createdAt) continue;
    const key = new Date(u.createdAt).toISOString().slice(0, 10);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.signups += 1;
      if (u.hasPass) bucket.subscribed += 1;
    }
  }

  const sportMap = new Map();
  let publishedMatches = 0;
  let withServers = 0;
  const liveMissingServers = [];

  const parseMatchStartMs = (ev) => {
    if (ev?.strTimestamp) {
      const raw = String(ev.strTimestamp).trim().replace(" ", "T");
      const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
      const ms = new Date(hasTz ? raw : `${raw}Z`).getTime();
      if (Number.isFinite(ms)) return ms;
    }
    if (ev?.dateEvent) {
      const t = String(ev.strTime || "20:00:00").trim();
      const normT = t.length === 5 ? `${t}:00` : t;
      const ms = new Date(`${String(ev.dateEvent).trim()}T${normT}Z`).getTime();
      if (Number.isFinite(ms)) return ms;
    }
    return NaN;
  };

  for (const m of matches) {
    const hasServer = Array.isArray(m.sources) && m.sources.some((s) => s?.url);
    if (hasServer) {
      withServers += 1;
    }
    if (m.isPublished) {
      publishedMatches += 1;
      const key = m.sport || "other";
      sportMap.set(key, (sportMap.get(key) || 0) + 1);

      if (!hasServer) {
        const startMs = parseMatchStartMs(m);
        const durHours = Number(m.durationHours) || defaultDurationHours;
        if (Number.isFinite(startMs) && nowMs >= startMs && nowMs <= startMs + durHours * 3600000) {
          liveMissingServers.push({
            _id: String(m._id),
            slug: m.slug,
            strEvent: m.strEvent,
            strLeague: m.strLeague,
            sport: m.sport,
          });
        }
      }
    }
  }

  const matchesBySport = Array.from(sportMap.entries())
    .map(([sport, count]) => ({ sport, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return res.json({
    presence: getLivePresence(),
    analytics: {
      dailySignups: dayBuckets,
      revenueTotal: Number(totalRevenue.toFixed(2)),
      totalSubscriptions,
      userBreakdown: { active, expired, free, suspended, total: users.length },
      matchesSummary: { total: matches.length, published: publishedMatches, withServers },
      matchesBySport,
      liveMissingServers,
      liveMissingServersCount: liveMissingServers.length,
    },
  });
}

const ALLOWED_NOTIFICATION_TYPES = ["register", "subscribed"];

async function listNotifications(_req, res) {
  const col = getDb().collection("notifications");
  const filter = { type: { $in: ALLOWED_NOTIFICATION_TYPES } };
  const [notifications, unreadCount] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).limit(50).toArray(),
    col.countDocuments({ ...filter, read: false }),
  ]);
  return res.json({ unreadCount, notifications });
}

async function markAllNotificationsRead(_req, res) {
  await getDb()
    .collection("notifications")
    .updateMany(
      { type: { $in: ALLOWED_NOTIFICATION_TYPES }, read: false },
      { $set: { read: true } }
    );
  return res.json({ ok: true });
}

async function clearNotifications(_req, res) {
  await getDb().collection("notifications").deleteMany({});
  return res.json({ ok: true });
}

// Reusable Channels Library CRUD
async function listChannels(_req, res) {
  const channels = await getDb()
    .collection("channels")
    .find({})
    .sort({ name: 1 })
    .toArray();
  return res.json({ channels });
}

function toChannelSlug(name) {
  return (
    String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "channel"
  );
}

async function ensureUniqueChannelSlug(db, baseSlug, excludeId = null) {
  let candidate = baseSlug;
  let counter = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const query = excludeId
      ? { slug: candidate, _id: { $ne: excludeId } }
      : { slug: candidate };
    const existing = await db
      .collection("channels")
      .findOne(query, { projection: { _id: 1 } });
    if (!existing) return candidate;
    candidate = `${baseSlug}-${counter++}`;
  }
}

async function createChannel(req, res) {
  const { name, category, url, sources, logoUrl, isHidden } = req.body || {};
  const cleanName = String(name || "").trim();
  const cleanLogoUrl = String(logoUrl || "").trim();
  if (cleanLogoUrl && !isValidHttpUrl(cleanLogoUrl)) {
    return res.status(400).json({ error: "Channel logo URL must be a valid http(s) URL" });
  }
  const normalizedSources = normalizeSources(sources, url);
  if (!cleanName || normalizedSources.length === 0) {
    return res
      .status(400)
      .json({ error: "Channel name and at least one embed URL are required" });
  }

  const db = getDb();
  const slug = await ensureUniqueChannelSlug(db, toChannelSlug(cleanName));
  const now = new Date();
  const doc = {
    name: cleanName,
    slug,
    category: String(category || "all").trim() || "all",
    logoUrl: cleanLogoUrl,
    isHidden: Boolean(isHidden),
    sources: normalizedSources,
    url: normalizedSources[0].url,
    createdAt: now,
    updatedAt: now,
  };

  const result = await db.collection("channels").insertOne(doc);
  return res.status(201).json({ channel: { ...doc, _id: result.insertedId } });
}

async function updateChannel(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid channel ID" });

  const db = getDb();
  const existing = await db.collection("channels").findOne({ _id: objId });
  if (!existing) return res.status(404).json({ error: "Channel not found" });

  const { name, category, url, sources, logoUrl, isHidden } = req.body || {};
  const updates = { updatedAt: new Date() };
  if (name !== undefined) {
    updates.name = String(name).trim();
    if (updates.name && (updates.name !== existing.name || !existing.slug)) {
      updates.slug = await ensureUniqueChannelSlug(
        db,
        toChannelSlug(updates.name),
        objId
      );
    }
  } else if (!existing.slug && existing.name) {
    updates.slug = await ensureUniqueChannelSlug(
      db,
      toChannelSlug(existing.name),
      objId
    );
  }
  if (category !== undefined) updates.category = String(category).trim() || "all";
  if (logoUrl !== undefined) {
    const cleanLogoUrl = String(logoUrl || "").trim();
    if (cleanLogoUrl && !isValidHttpUrl(cleanLogoUrl)) {
      return res.status(400).json({ error: "Channel logo URL must be a valid http(s) URL" });
    }
    updates.logoUrl = cleanLogoUrl;
  }
  if (isHidden !== undefined) updates.isHidden = Boolean(isHidden);

  if (sources !== undefined || url !== undefined) {
    const normalizedSources = normalizeSources(sources, url);
    if (normalizedSources.length === 0) {
      return res.status(400).json({ error: "At least one valid embed URL is required" });
    }
    updates.sources = normalizedSources;
    updates.url = normalizedSources[0].url;
  }

  if (updates.name === "") {
    return res.status(400).json({ error: "Channel name cannot be empty" });
  }

  const result = await getDb()
    .collection("channels")
    .findOneAndUpdate({ _id: objId }, { $set: updates }, { returnDocument: "after" });
  if (!result) return res.status(404).json({ error: "Channel not found" });
  return res.json({ channel: result });
}

async function deleteChannel(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid channel ID" });

  const result = await getDb().collection("channels").deleteOne({ _id: objId });
  if (result.deletedCount === 0) return res.status(404).json({ error: "Channel not found" });
  return res.json({ ok: true });
}

async function listContacts(req, res) {
  const status = String(req.query.status || "all").trim().toLowerCase();
  const q = String(req.query.q || "").trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (["new", "replied", "archived"].includes(status)) {
    filter.status = status;
  }
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { email: rx }, { subject: rx }, { message: rx }];
  }

  const col = getDb().collection("contacts");
  const [contacts, total, newCount, repliedCount, archivedCount] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    col.countDocuments(filter),
    col.countDocuments({ status: "new" }),
    col.countDocuments({ status: "replied" }),
    col.countDocuments({ status: "archived" }),
  ]);

  return res.json({
    contacts,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    counts: {
      all: newCount + repliedCount + archivedCount,
      new: newCount,
      replied: repliedCount,
      archived: archivedCount,
    },
  });
}

async function replyToContact(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid contact ID" });

  const { subject, message } = req.body || {};
  const cleanMessage = String(message || "").trim();
  if (!cleanMessage || cleanMessage.length > 5000) {
    return res.status(400).json({ error: "Reply message is required (max 5000 characters)." });
  }

  const col = getDb().collection("contacts");
  const contact = await col.findOne({ _id: objId });
  if (!contact) return res.status(404).json({ error: "Contact message not found." });

  const cleanSubject =
    String(subject || "").trim() || `Re: ${contact.subject || "Your message"}`;

  try {
    await sendContactReplyEmail({
      toEmail: contact.email,
      toName: contact.name,
      subject: cleanSubject,
      replyMessage: cleanMessage,
      originalSubject: contact.subject,
      originalMessage: contact.message,
    });
  } catch (err) {
    const errMsg =
      err?.response?.body?.message ||
      err?.response?.text ||
      err?.message ||
      "Failed to send email via SMTP/Brevo.";
    return res.status(502).json({ error: errMsg });
  }

  const now = new Date();
  const replyEntry = {
    id: new ObjectId().toString(),
    subject: cleanSubject,
    message: cleanMessage,
    sentBy: req.user?.email || "Admin",
    sentAt: now,
  };

  const updated = await col.findOneAndUpdate(
    { _id: objId },
    {
      $push: { replies: replyEntry },
      $set: { status: "replied", updatedAt: now },
    },
    { returnDocument: "after" }
  );

  return res.json({ success: true, contact: updated });
}

async function updateContactStatus(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid contact ID" });

  const status = String(req.body?.status || "").trim().toLowerCase();
  if (!["new", "replied", "archived"].includes(status)) {
    return res.status(400).json({ error: "Status must be 'new', 'replied', or 'archived'." });
  }

  const updated = await getDb()
    .collection("contacts")
    .findOneAndUpdate(
      { _id: objId },
      { $set: { status, updatedAt: new Date() } },
      { returnDocument: "after" }
    );
  if (!updated) return res.status(404).json({ error: "Contact message not found." });
  return res.json({ contact: updated });
}

async function deleteContact(req, res) {
  const objId = toObjectId(req.params.id);
  if (!objId) return res.status(400).json({ error: "Invalid contact ID" });

  const result = await getDb().collection("contacts").deleteOne({ _id: objId });
  if (result.deletedCount === 0) return res.status(404).json({ error: "Contact message not found." });
  return res.json({ ok: true });
}

module.exports = {
  listSportsForAdmin,
  createSport,
  updateSport,
  deleteSport,
  listLeaguesForAdmin,
  createLeague,
  updateLeague,
  deleteLeague,
  fetchApiMatchesForAdmin,
  listDbMatches,
  importMatches,
  createCustomMatch,
  updateMatch,
  deleteMatch,
  listStreams,
  upsertStream,
  deleteStream,
  listUsers,
  createUserByAdmin,
  updateUserAccess,
  deleteUser,
  grantSubscriptionByEmail,
  getAdminSiteSettings,
  testSmtpSettings,
  updateSiteSettings,
  uploadImageToCdn,
  getLiveOverview,
  listNotifications,
  markAllNotificationsRead,
  clearNotifications,
  listChannels,
  createChannel,
  updateChannel,
  deleteChannel,
  listContacts,
  replyToContact,
  updateContactStatus,
  deleteContact,
};
