const express = require("express");
const siteController = require("../controllers/siteController");
const { optionalAuth } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();

const publicLimiter = createRateLimiter({
  name: "public_site",
  windowMs: 60 * 1000,
  max: 120,
});

const presenceLimiter = createRateLimiter({
  name: "presence",
  windowMs: 60 * 1000,
  max: 60,
});

const contactLimiter = createRateLimiter({
  name: "contact_form",
  windowMs: 15 * 60 * 1000,
  max: 10,
});

router.get("/health", publicLimiter, siteController.health);
router.get("/site-settings", publicLimiter, siteController.siteSettings);
router.get("/channels", publicLimiter, siteController.listPublicChannels);
router.get("/channels/:id", publicLimiter, optionalAuth, siteController.getPublicChannelDetail);
router.post("/presence/ping", presenceLimiter, optionalAuth, siteController.presencePing);
router.post("/contact", contactLimiter, siteController.submitContact);

module.exports = router;
