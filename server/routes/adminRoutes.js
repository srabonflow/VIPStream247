const express = require("express");
const adminController = require("../controllers/adminController");
const { requireAuth, requireAdmin } = require("../middleware/authMiddleware");
const { setPrivateNoStore } = require("../utils/cache");

const router = express.Router();

router.use((_req, res, next) => {
  setPrivateNoStore(res);
  next();
});
router.use(requireAuth, requireAdmin);

router.get("/sports", adminController.listSportsForAdmin);
router.post("/sports", adminController.createSport);
router.put("/sports/:id", adminController.updateSport);
router.delete("/sports/:id", adminController.deleteSport);

router.get("/leagues", adminController.listLeaguesForAdmin);
router.post("/leagues", adminController.createLeague);
router.put("/leagues/:id", adminController.updateLeague);
router.patch("/leagues/:id", adminController.updateLeague);
router.delete("/leagues/:id", adminController.deleteLeague);

// Specific match routes MUST come before /matches/:id
router.get("/matches/fetch", adminController.fetchApiMatchesForAdmin);
router.post("/matches/import", adminController.importMatches);
router.post("/matches/custom", adminController.createCustomMatch);
router.get("/matches", adminController.listDbMatches);
router.patch("/matches/:id", adminController.updateMatch);
router.delete("/matches/:id", adminController.deleteMatch);

router.get("/streams", adminController.listStreams);
router.put("/streams", adminController.upsertStream);
router.delete("/streams/:id", adminController.deleteStream);

router.get("/channels", adminController.listChannels);
router.post("/channels", adminController.createChannel);
router.patch("/channels/:id", adminController.updateChannel);
router.delete("/channels/:id", adminController.deleteChannel);

router.get("/users", adminController.listUsers);
router.post("/users", adminController.createUserByAdmin);
router.patch("/users/:id", adminController.updateUserAccess);
router.delete("/users/:id", adminController.deleteUser);
router.post("/users/grant-subscription", adminController.grantSubscriptionByEmail);

router.get("/site-settings", adminController.getAdminSiteSettings);
router.put("/site-settings", adminController.updateSiteSettings);
router.post("/test-smtp", adminController.testSmtpSettings);
router.post("/upload-image", adminController.uploadImageToCdn);

router.get("/live-overview", adminController.getLiveOverview);
router.get("/notifications", adminController.listNotifications);
router.patch("/notifications/read-all", adminController.markAllNotificationsRead);
router.delete("/notifications", adminController.clearNotifications);

router.get("/contacts", adminController.listContacts);
router.post("/contacts/:id/reply", adminController.replyToContact);
router.patch("/contacts/:id", adminController.updateContactStatus);
router.delete("/contacts/:id", adminController.deleteContact);

module.exports = router;
