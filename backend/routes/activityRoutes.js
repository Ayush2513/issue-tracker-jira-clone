const express = require("express");
const Activity = require("../models/Activity");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(protect);
router.get("/", async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const activities = await Activity.find().populate("actor", "name email role").sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ activities });
  } catch (error) {
    res.status(500).json({ message: "Could not load activity" });
  }
});

module.exports = router;
