const express = require("express");
const mongoose = require("mongoose");
const Issue = require("../models/Issue");
const Activity = require("../models/Activity");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
const statusOrder = ["open", "in_progress", "resolved", "closed"];
const priorities = ["lowest", "low", "medium", "high", "highest"];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const expose = (issue) => {
  if (!issue) return issue;
  const value = issue.toObject ? issue.toObject() : issue;
  return { ...value, version: value.__v ?? 0 };
};
const emitIssue = (req, type, issue) => {
  req.app.get("io")?.emit("issue:changed", { type, issue: issue ? expose(issue) : null, issueId: issue?._id });
};
const canEdit = (issue, user) => user.role === "admin" || String(issue.reporter) === String(user.id) || String(issue.assignee) === String(user.id);

router.use(protect);

router.get("/stats", async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [result = { counts: [], overdue: 0, total: 0 }] = await Issue.aggregate([
      { $facet: {
        counts: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        overdue: [{ $match: { dueDate: { $lt: today, $ne: null }, status: { $ne: "closed" } } }, { $count: "count" }],
        total: [{ $count: "count" }],
      } },
      { $project: { counts: 1, overdue: { $ifNull: [{ $arrayElemAt: ["$overdue.count", 0] }, 0] }, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
    ]);
    const counts = Object.fromEntries(["open", "in_progress", "resolved", "closed"].map((status) => [status, 0]));
    for (const row of result.counts) counts[row._id] = row.count;
    res.json({ counts, overdue: result.overdue, total: result.total });
  } catch (error) {
    res.status(500).json({ message: "Could not load issue statistics" });
  }
});

router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 40));
    const filter = {};
    if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
    if (req.query.priority && req.query.priority !== "all") filter.priority = req.query.priority;
    if (req.query.search?.trim()) filter.title = { $regex: escapeRegex(req.query.search.trim()), $options: "i" };
    const [issues, total] = await Promise.all([
      Issue.find(filter).populate("assignee", "name email").populate("reporter", "name email")
        .sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      Issue.countDocuments(filter),
    ]);
    res.json({ issues: issues.map(expose), page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: "Could not load issues" });
  }
});

router.post("/", async (req, res) => {
  try {
    const { title, description = "", priority = "medium", assignee = null, dueDate = null } = req.body;
    if (!title?.trim()) return res.status(400).json({ message: "Issue title is required" });
    if (!priorities.includes(priority)) return res.status(400).json({ message: "Choose a valid priority" });
    if (assignee && !mongoose.isValidObjectId(assignee)) return res.status(400).json({ message: "Choose a valid assignee" });
    const issue = await Issue.create({ title, description, priority, assignee: assignee || null, dueDate: dueDate || null, reporter: req.user.id, status: "open" });
    const populated = await issue.populate(["assignee", "reporter"].map((path) => ({ path, select: "name email" })));
    await Activity.create({ action: "created", issueId: issue._id, issueTitle: issue.title, actor: req.user.id }).catch((error) => console.error("Activity write failed:", error.message));
    emitIssue(req, "created", populated);
    res.status(201).json({ issue: expose(populated) });
  } catch (error) {
    res.status(400).json({ message: error.name === "ValidationError" ? error.message : "Could not create issue" });
  }
});

router.patch("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Issue not found" });
    const current = await Issue.findById(req.params.id);
    if (!current) return res.status(404).json({ message: "Issue not found" });
    if (!canEdit(current, req.user)) return res.status(403).json({ message: "You can only edit issues you created or are assigned to" });
    const expectedVersion = Number(req.body.version);
    if (!Number.isInteger(expectedVersion)) return res.status(400).json({ message: "Issue version is required" });
    if (expectedVersion !== current.__v) return res.status(409).json({ message: "This issue changed since you opened it. Refresh and try again.", currentVersion: current.__v });

    const updates = {};
    for (const field of ["title", "description", "priority", "assignee", "dueDate"]) {
      if (Object.hasOwn(req.body, field)) updates[field] = req.body[field];
    }
    if (Object.hasOwn(req.body, "title") && !req.body.title?.trim()) return res.status(400).json({ message: "Issue title is required" });
    if (Object.hasOwn(req.body, "status")) {
      const nextStatus = req.body.status;
      const currentIndex = statusOrder.indexOf(current.status);
      const nextIndex = statusOrder.indexOf(nextStatus);
      const isForward = nextIndex === currentIndex + 1;
      const isReopen = nextStatus === "open" && ["resolved", "closed"].includes(current.status);
      if (!isForward && !isReopen && nextStatus !== current.status) {
        return res.status(400).json({ message: "Move issues one step forward, or reopen a resolved or closed issue" });
      }
      updates.status = nextStatus;
    }
    if (Object.hasOwn(updates, "priority") && !priorities.includes(updates.priority)) return res.status(400).json({ message: "Choose a valid priority" });
    if (updates.assignee && !mongoose.isValidObjectId(updates.assignee)) return res.status(400).json({ message: "Choose a valid assignee" });

    const issue = await Issue.findOneAndUpdate(
      { _id: current._id, __v: expectedVersion },
      { $set: updates, $inc: { __v: 1 } },
      { returnDocument: "after", runValidators: true }
    ).populate(["assignee", "reporter"].map((path) => ({ path, select: "name email" })));
    if (!issue) return res.status(409).json({ message: "This issue changed since you opened it. Refresh and try again." });
    await Activity.create({ action: "updated", issueId: issue._id, issueTitle: issue.title, actor: req.user.id }).catch((error) => console.error("Activity write failed:", error.message));
    emitIssue(req, "updated", issue);
    res.json({ issue: expose(issue) });
  } catch (error) {
    res.status(400).json({ message: error.name === "ValidationError" ? error.message : "Could not update issue" });
  }
});

router.delete("/:id", async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ message: "Only admins can delete issues" });
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Issue not found" });
    const issue = await Issue.findByIdAndDelete(req.params.id);
    if (!issue) return res.status(404).json({ message: "Issue not found" });
    await Activity.create({ action: "deleted", issueId: issue._id, issueTitle: issue.title, actor: req.user.id }).catch((error) => console.error("Activity write failed:", error.message));
    emitIssue(req, "deleted", issue);
    res.json({ message: "Issue deleted" });
  } catch (error) {
    res.status(500).json({ message: "Could not delete issue" });
  }
});

module.exports = router;
