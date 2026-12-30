const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema({
  action: { type: String, enum: ["created", "updated", "deleted"], required: true },
  issueId: { type: mongoose.Schema.Types.ObjectId, default: null },
  issueTitle: { type: String, required: true, trim: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

activitySchema.index({ createdAt: -1 });
module.exports = mongoose.model("Activity", activitySchema);
