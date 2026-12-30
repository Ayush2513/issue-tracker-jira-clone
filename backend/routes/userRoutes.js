const express = require("express");
const User = require("../models/User");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(protect);
router.get("/", async (req, res) => {
  try {
    const users = await User.find({}, "name email role").sort({ name: 1 }).lean();
    res.json({ users });
  } catch (error) {
    res.status(500).json({ message: "Could not load team members" });
  }
});

module.exports = router;
