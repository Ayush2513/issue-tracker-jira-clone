
const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const http = require("http");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Issue = require("./models/Issue");

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const issueRoutes = require("./routes/issueRoutes");
const userRoutes = require("./routes/userRoutes");
const activityRoutes = require("./routes/activityRoutes");

dotenv.config();

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true },
});
app.set("io", io);

io.use(async (socket, next) => {
  try {
    const cookieHeader = socket.handshake.headers.cookie || "";
    const tokenPart = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("token="));
    if (!tokenPart) return next(new Error("Not authenticated"));
    const token = decodeURIComponent(tokenPart.slice("token=".length));
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("_id role");
    if (!user) return next(new Error("Not authenticated"));
    socket.userId = String(user._id);
    socket.userRole = user.role;
    next();
  } catch (error) {
    next(new Error("Not authenticated"));
  }
});

// Middleware
app.use(express.json());
app.use(cookieParser());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  })
);

// Test route
app.get("/", (req, res) => {
  res.send("TeamFlow API is running!");
});

app.use("/api/auth", authRoutes);
app.use("/api/issues", issueRoutes);
app.use("/api/users", userRoutes);
app.use("/api/activity", activityRoutes);

// Start server
const startServer = async () => {
  await connectDB();

  const statusMigration = { "To do": "open", Backlog: "open", "In progress": "in_progress", "In review": "resolved", Done: "closed" };
  const priorityMigration = { Lowest: "lowest", Low: "low", Medium: "medium", High: "high", Highest: "highest" };
  for (const [oldValue, newValue] of Object.entries(statusMigration)) {
    await Issue.updateMany({ status: oldValue }, { $set: { status: newValue } });
  }
  for (const [oldValue, newValue] of Object.entries(priorityMigration)) {
    await Issue.updateMany({ priority: oldValue }, { $set: { priority: newValue } });
  }

  const PORT = process.env.PORT || 5000;

  httpServer.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer();
