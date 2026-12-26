const { ObjectId } = require("mongodb");
const { getDb } = require("../db/mongo");
const cache = require("../utils/cache");
const { pingPresence } = require("../services/presenceService");

const SITE_SETTINGS_TTL_MS = 5 * 60 * 1000;
const DEFAULT_PRICING_HIGHLIGHTS = [
  "Monthly Premium Pass: 24/7 Free Customer Support",
  "Instant Account Activation",
  "Access to Over 50+ Sports Channels in One Place",
  "Pay-Per-View (PPV) Events",
  "No Geo-restriction",
  "Easy Access",
];

async function presencePing(req, res) {
  cache.setPrivateNoStore(res);
  const { visitorId, path, matchSlug, matchTitle, isWatching } = req.body || {};
  await pingPresence(getDb(), {
    visitorId,
    user: req.user || null,
    path,
    matchSlug,
    matchTitle,
    isWatching,
  });
  return res.json({ ok: true });
}

async function health(_req, res) {
  cache.setPrivateNoStore(res);
  try {
    await getDb().command({ ping: 1 });
    return res.json({ ok: true, service: "centgo-iptv-server", db: "mongodb" });
  } catch (err) {
    console.error("Healthcheck DB error:", err.message);
    return res.status(500).json({ ok: false, error: "Database unavailable" });
  }
}

async function siteSettings(_req, res) {
  const cacheKey = "site_settings";
  const cached = cache.get(cacheKey);
  if (cached !== undefined) {
    cache.setPublicCacheHeaders(res, true);
    return res.json(cached);
  }

  const db = getDb();
  const [settings, pricingDocs] = await Promise.all([
    db.collection("site_settings").findOne({ _id: "default" }),
    db.collection("pricingplans").find({}).sort({ order: 1, _id: 1 }).toArray(),
  ]);
  const rawPricingPlans =
    pricingDocs.length > 0 ? pricingDocs : settings?.pricingPlans || [];
  const pricingPlans = rawPricingPlans.map(
    ({ monthlyNote, badgeColor, ...rest }) => rest
  );
  const payload = {
    brand: settings?.brand || "ViaPlayCast",
    tagline: settings?.tagline || "ViaPlayCast Live Sports",
    logoUrl: settings?.logoUrl || "",
    lightLogoUrl: settings?.lightLogoUrl || "",
    faviconUrl: settings?.faviconUrl || "",
    homeIcon: settings?.homeIcon || "🏠",
    homeImageUrl: settings?.homeImageUrl || "",
    homeBannerUrl: settings?.homeBannerUrl || "",
    showBrandText: Boolean(settings?.showBrandText),
    defaultTheme: settings?.defaultTheme || "dark",
    pricingPlans,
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
    affiliateConfig: {
      provider: ["o18a", "affshub", "custom"].includes(settings?.affiliateConfig?.provider)
        ? settings.affiliateConfig.provider
        : "o18a",
      affiliateBase: settings?.affiliateConfig?.affiliateBase || "",
      affiliateM: settings?.affiliateConfig?.affiliateM || "",
      defaultAffiliateA: settings?.affiliateConfig?.defaultAffiliateA || "",
      defaultOfferId:
        settings?.affiliateConfig?.defaultOfferId !== undefined
          ? String(settings.affiliateConfig.defaultOfferId)
          : "21965449",
      affshubBase: settings?.affiliateConfig?.affshubBase || "https://go.affshub.com/go.php",
      affshubOid:
        settings?.affiliateConfig?.affshubOid !== undefined
          ? String(settings.affiliateConfig.affshubOid)
          : "200",
      defaultPid: settings?.affiliateConfig?.defaultPid || "",
      defaultSub1: settings?.affiliateConfig?.defaultSub1 || "",
      defaultSub2: settings?.affiliateConfig?.defaultSub2 || "",
      defaultSub3: settings?.affiliateConfig?.defaultSub3 || "",
      customTemplate: settings?.affiliateConfig?.customTemplate || "",
    },
    trialConfig: {
      enabled: settings?.trialConfig?.enabled !== undefined ? Boolean(settings.trialConfig.enabled) : true,
      durationSeconds: Number(settings?.trialConfig?.durationSeconds) || 60,
    },
    themeColors: {
      accentColor: settings?.themeColors?.accentColor || "#16c75a",
      accentHoverColor: settings?.themeColors?.accentHoverColor || "#19d863",
      darkBgPrimary: settings?.themeColors?.darkBgPrimary || "#0b0f17",
      darkBgSurface: settings?.themeColors?.darkBgSurface || "#11151e",
      lightBgPrimary: settings?.themeColors?.lightBgPrimary || "#f8fafc",
      lightBgSurface: settings?.themeColors?.lightBgSurface || "#ffffff",
    },
    matchDurationHours: Number(settings?.matchDurationHours) || 3,
  };

  cache.set(cacheKey, payload, SITE_SETTINGS_TTL_MS);
  cache.setPublicCacheHeaders(res, false);
  return res.json(payload);
}

function getNormalizedChannelSources(ch) {
  if (Array.isArray(ch?.sources) && ch.sources.length > 0) {
    return ch.sources
      .filter((s) => s && typeof s.url === "string" && s.url.trim())
      .map((s, idx) => ({
        label: String(s.label || `Server ${idx + 1}`).trim(),
        url: s.url.trim(),
      }));
  }
  if (ch?.url && typeof ch.url === "string" && ch.url.trim()) {
    return [{ label: "Server 1", url: ch.url.trim() }];
  }
  return [];
}

async function listPublicChannels(_req, res) {
  cache.setPublicCacheHeaders(res, false);
  const docs = await getDb()
    .collection("channels")
    .find({ isHidden: { $ne: true } })
    .sort({ name: 1 })
    .toArray();

  const channels = docs.map((ch) => {
    const sources = getNormalizedChannelSources(ch);
    return {
      _id: ch._id,
      slug: ch.slug || String(ch._id),
      name: ch.name,
      category: ch.category || "all",
      logoUrl: ch.logoUrl || "",
      serverCount: sources.length,
    };
  });

  return res.json({ channels });
}

async function getPublicChannelDetail(req, res) {
  cache.setPrivateNoStore(res);
  const rawId = String(req.params.id || "").trim();
  if (!rawId) {
    return res.status(400).json({ error: "Invalid channel identifier" });
  }

  const query = ObjectId.isValid(rawId)
    ? { $or: [{ _id: new ObjectId(rawId) }, { slug: rawId.toLowerCase() }] }
    : { slug: rawId.toLowerCase() };

  const ch = await getDb().collection("channels").findOne(query);

  const isAdmin = req.user?.role === "admin";
  if (!ch || (ch.isHidden && !isAdmin)) {
    return res.status(404).json({ error: "Channel not found" });
  }

  const sources = getNormalizedChannelSources(ch);
  const hasValidPass = Boolean(
    req.user?.hasPass &&
      (!req.user?.planExpiresAt || new Date(req.user.planExpiresAt) > new Date())
  );
  const canAccess = Boolean(isAdmin || hasValidPass);

  return res.json({
    channel: {
      _id: ch._id,
      slug: ch.slug || String(ch._id),
      name: ch.name,
      category: ch.category || "all",
      logoUrl: ch.logoUrl || "",
      serverCount: sources.length,
      locked: !canAccess,
      sources: canAccess ? sources : [],
    },
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function submitContact(req, res) {
  cache.setPrivateNoStore(res);
  const { name, email, subject, message } = req.body || {};

  const cleanName = String(name || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanSubject = String(subject || "").trim() || "General Inquiry";
  const cleanMessage = String(message || "").trim();

  if (cleanName.length < 2 || cleanName.length > 120) {
    return res.status(400).json({ error: "Please enter your name (2–120 characters)." });
  }
  if (!cleanEmail || !EMAIL_RE.test(cleanEmail) || cleanEmail.length > 160) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (cleanSubject.length > 200) {
    return res.status(400).json({ error: "Subject must be 200 characters or less." });
  }
  if (cleanMessage.length < 5 || cleanMessage.length > 5000) {
    return res.status(400).json({ error: "Message must be between 5 and 5000 characters." });
  }

  const now = new Date();
  const doc = {
    name: cleanName,
    email: cleanEmail,
    subject: cleanSubject,
    message: cleanMessage,
    status: "new",
    replies: [],
    createdAt: now,
    updatedAt: now,
  };

  const db = getDb();
  const result = await db.collection("contacts").insertOne(doc);

  // Best-effort admin notification
  try {
    await db.collection("notifications").insertOne({
      type: "contact",
      title: "New Contact Message",
      message: `${cleanName} (${cleanEmail}): ${cleanSubject}`,
      meta: { contactId: String(result.insertedId), email: cleanEmail },
      read: false,
      createdAt: now,
    });
  } catch {
    // Non-critical
  }

  return res.status(201).json({
    success: true,
    id: result.insertedId,
    message: "Your message has been sent. We will get back to you soon.",
  });
}

module.exports = {
  health,
  siteSettings,
  presencePing,
  listPublicChannels,
  getPublicChannelDetail,
  submitContact,
};
