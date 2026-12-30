# TeamFlow source bundle

Project-owned backend and frontend files, bundled for code assistants. Paths below are relative to the repository root. Local `.env` files are intentionally excluded because they can contain secrets. Installed dependencies, generated `frontend/dist`, and package lockfiles are excluded. Dependencies and scripts are listed in each `package.json`.

## `backend/.env.example`

````dotenv
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/teamflow
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_URL=http://localhost:5173

# Used by `npm run seed:admin` to create or promote the first admin account.
ADMIN_NAME=Workspace Admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-password-of-at-least-8-characters

````

## `backend/.gitignore`

````gitignore
node_modules/
.env
.env.*
!.env.example

````

## `backend/config/db.js`

````javascript

const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    console.log("MongoDB connected successfully");
  } catch (error) {
    console.error("MongoDB connection error:", error.message);
    process.exit(1);
  }
};

module.exports = connectDB;

````

## `backend/controllers/authController.js`

````javascript

const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const createToken = (userId) => {
  return jwt.sign(
    { id: userId },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
};

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 24 * 60 * 60 * 1000,
  path: "/",
});

// REGISTER
const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "All fields are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters",
      });
    }

    const existingUser = await User.findOne({
      email: email.toLowerCase().trim(),
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name,
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: "member",
    });

    const token = createToken(user._id);

    res.cookie("token", token, cookieOptions());

    return res.status(201).json({
      message: "Registration successful",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    return res.status(500).json({
      message: "Registration failed",
    });
  }
};

// LOGIN
const login = async (req, res, requiredRole = null) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase().trim(),
    }).select("+password");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    if (requiredRole && user.role !== requiredRole) {
      return res.status(403).json({
        message: "This sign-in is only available to admin accounts",
      });
    }

    const token = createToken(user._id);

    res.cookie("token", token, cookieOptions());

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    return res.status(500).json({
      message: "Login failed",
    });
  }
};

// LOGOUT
const logout = (req, res) => {
  res.clearCookie("token", cookieOptions());

  return res.status(200).json({
    message: "Logged out successfully",
  });
};

// GET CURRENT USER
const getMe = async (req, res) => {
  return res.status(200).json({
    user: req.user,
  });
};

module.exports = {
  register,
  login,
  logout,
  getMe,
};

````

## `backend/middleware/authMiddleware.js`

````javascript

const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
  try {
    const token = req.cookies.token;

    if (!token) {
      return res.status(401).json({
        message: "Not authenticated",
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        message: "User no longer exists",
      });
    }

    req.user = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();

  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
};

module.exports = { protect };

````

## `backend/models/Activity.js`

````javascript
const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema({
  action: { type: String, enum: ["created", "updated", "deleted"], required: true },
  issueId: { type: mongoose.Schema.Types.ObjectId, default: null },
  issueTitle: { type: String, required: true, trim: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

activitySchema.index({ createdAt: -1 });
module.exports = mongoose.model("Activity", activitySchema);

````

## `backend/models/Issue.js`

````javascript
const mongoose = require("mongoose");

const issueSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, default: "", maxlength: 5000 },
    status: { type: String, enum: ["open", "in_progress", "resolved", "closed"], default: "open" },
    priority: { type: String, enum: ["lowest", "low", "medium", "high", "highest"], default: "medium" },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    dueDate: { type: Date, default: null },
  },
  { timestamps: true, versionKey: "__v" }
);

module.exports = mongoose.model("Issue", issueSchema);

````

## `backend/models/User.js`

````javascript

const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false,
    },

    role: {
      type: String,
      enum: ["admin", "member"],
      default: "member",
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model("User", userSchema);

module.exports = User;

````

## `backend/package.json`

````json
{
  "name": "teamflow-backend",
  "version": "1.0.0",
  "description": "TeamFlow - Team Issue Tracking Application",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js",
    "seed:admin": "node scripts/seedAdmin.js"
  },
  "dependencies": {
    "bcryptjs": "^3.0.3",
    "cookie-parser": "^1.4.7",
    "cors": "^2.8.6",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "jsonwebtoken": "^9.0.3",
    "mongoose": "^9.14.1",
    "socket.io": "^4.8.4"
  },
  "devDependencies": {
    "nodemon": "^3.1.15"
  }
}

````

## `backend/routes/activityRoutes.js`

````javascript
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

````

## `backend/routes/authRoutes.js`

````javascript

const express = require("express");

const {
  register,
  login,
  logout,
  getMe,
} = require("../controllers/authController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/register", register);

router.post("/login", login);
router.post("/admin-login", (req, res) => login(req, res, "admin"));

router.post("/logout", logout);

router.get("/me", protect, getMe);

module.exports = router;

````

## `backend/routes/issueRoutes.js`

````javascript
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

````

## `backend/routes/userRoutes.js`

````javascript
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

````

## `backend/scripts/seedAdmin.js`

````javascript
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

async function seedAdmin() {
  const { MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = "Workspace Admin" } = process.env;
  if (!MONGODB_URI || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error("Set MONGODB_URI, ADMIN_EMAIL, and ADMIN_PASSWORD in backend/.env first");
  }
  if (ADMIN_PASSWORD.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters");
  await mongoose.connect(MONGODB_URI);
  const email = ADMIN_EMAIL.toLowerCase().trim();
  const password = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { email, name: ADMIN_NAME, password, role: "admin" } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  console.log(`Admin account ready: ${user.email}`);
  await mongoose.disconnect();
}

seedAdmin().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});

````

## `backend/server.js`

````javascript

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

````

## `frontend/.env.example`

````dotenv
# Optional: defaults to http://localhost:5000/api
VITE_API_URL=http://localhost:5000/api
# Optional: defaults to the API host above
VITE_SOCKET_URL=http://localhost:5000

````

## `frontend/.gitignore`

````gitignore
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local
.env
.env.*
!.env.example

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?

````

## `frontend/eslint.config.js`

````javascript
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
])

````

## `frontend/index.html`

````html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#f8f9fc" />
    <meta name="description" content="TeamFlow — a calm workspace for tracking team issues and projects." />
    <title>TeamFlow — Project workspace</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>

````

## `frontend/package.json`

````json
{
  "name": "vite-project",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "lint": "eslint .",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "socket.io-client": "^4.8.4"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.3.0",
    "@vitejs/devtools": "^0.9.2",
    "@vitejs/devtools-rolldown": "^0.9.2",
    "@vitejs/devtools-vite": "^0.9.2",
    "@vitejs/plugin-react": "^6.3.1",
    "eslint": "^10.17.0",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.8",
    "globals": "^17.15.0",
    "vite": "^8.4.5"
  }
}

````

## `frontend/public/favicon.svg`

````xml
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="46" fill="none" viewBox="0 0 48 46"><path fill="#863bff" d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z" style="fill:#863bff;fill:color(display-p3 .5252 .23 1);fill-opacity:1"/><mask id="a" width="48" height="46" x="0" y="0" maskUnits="userSpaceOnUse" style="mask-type:alpha"><path fill="#000" d="M25.842 44.938c-.664.844-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.183c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.498 0-3.579-1.842-3.579H1.133c-.92 0-1.456-1.04-.92-1.787L9.91.473c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.578 1.842 3.578h11.377c.943 0 1.473 1.088.89 1.832L25.843 44.94z" style="fill:#000;fill-opacity:1"/></mask><g mask="url(#a)"><g filter="url(#b)"><ellipse cx="5.508" cy="14.704" fill="#ede6ff" rx="5.508" ry="14.704" style="fill:#ede6ff;fill:color(display-p3 .9275 .9033 1);fill-opacity:1" transform="matrix(.00324 1 1 -.00324 -4.47 31.516)"/></g><g filter="url(#c)"><ellipse cx="10.399" cy="29.851" fill="#ede6ff" rx="10.399" ry="29.851" style="fill:#ede6ff;fill:color(display-p3 .9275 .9033 1);fill-opacity:1" transform="matrix(.00324 1 1 -.00324 -39.328 7.883)"/></g><g filter="url(#d)"><ellipse cx="5.508" cy="30.487" fill="#7e14ff" rx="5.508" ry="30.487" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(89.814 -25.913 -14.639)scale(1 -1)"/></g><g filter="url(#e)"><ellipse cx="5.508" cy="30.599" fill="#7e14ff" rx="5.508" ry="30.599" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(89.814 -32.644 -3.334)scale(1 -1)"/></g><g filter="url(#f)"><ellipse cx="5.508" cy="30.599" fill="#7e14ff" rx="5.508" ry="30.599" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="matrix(.00324 1 1 -.00324 -34.34 30.47)"/></g><g filter="url(#g)"><ellipse cx="14.072" cy="22.078" fill="#ede6ff" rx="14.072" ry="22.078" style="fill:#ede6ff;fill:color(display-p3 .9275 .9033 1);fill-opacity:1" transform="rotate(93.35 24.506 48.493)scale(-1 1)"/></g><g filter="url(#h)"><ellipse cx="3.47" cy="21.501" fill="#7e14ff" rx="3.47" ry="21.501" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(89.009 28.708 47.59)scale(-1 1)"/></g><g filter="url(#i)"><ellipse cx="3.47" cy="21.501" fill="#7e14ff" rx="3.47" ry="21.501" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(89.009 28.708 47.59)scale(-1 1)"/></g><g filter="url(#j)"><ellipse cx=".387" cy="8.972" fill="#7e14ff" rx="4.407" ry="29.108" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(39.51 .387 8.972)"/></g><g filter="url(#k)"><ellipse cx="47.523" cy="-6.092" fill="#7e14ff" rx="4.407" ry="29.108" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(37.892 47.523 -6.092)"/></g><g filter="url(#l)"><ellipse cx="41.412" cy="6.333" fill="#47bfff" rx="5.971" ry="9.665" style="fill:#47bfff;fill:color(display-p3 .2799 .748 1);fill-opacity:1" transform="rotate(37.892 41.412 6.333)"/></g><g filter="url(#m)"><ellipse cx="-1.879" cy="38.332" fill="#7e14ff" rx="4.407" ry="29.108" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(37.892 -1.88 38.332)"/></g><g filter="url(#n)"><ellipse cx="-1.879" cy="38.332" fill="#7e14ff" rx="4.407" ry="29.108" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(37.892 -1.88 38.332)"/></g><g filter="url(#o)"><ellipse cx="35.651" cy="29.907" fill="#7e14ff" rx="4.407" ry="29.108" style="fill:#7e14ff;fill:color(display-p3 .4922 .0767 1);fill-opacity:1" transform="rotate(37.892 35.651 29.907)"/></g><g filter="url(#p)"><ellipse cx="38.418" cy="32.4" fill="#47bfff" rx="5.971" ry="15.297" style="fill:#47bfff;fill:color(display-p3 .2799 .748 1);fill-opacity:1" transform="rotate(37.892 38.418 32.4)"/></g></g><defs><filter id="b" width="60.045" height="41.654" x="-19.77" y="16.149" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="7.659"/></filter><filter id="c" width="90.34" height="51.437" x="-54.613" y="-7.533" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="7.659"/></filter><filter id="d" width="79.355" height="29.4" x="-49.64" y="2.03" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="e" width="79.579" height="29.4" x="-45.045" y="20.029" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="f" width="79.579" height="29.4" x="-43.513" y="21.178" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="g" width="74.749" height="58.852" x="15.756" y="-17.901" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="7.659"/></filter><filter id="h" width="61.377" height="25.362" x="23.548" y="2.284" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="i" width="61.377" height="25.362" x="23.548" y="2.284" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="j" width="56.045" height="63.649" x="-27.636" y="-22.853" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="k" width="54.814" height="64.646" x="20.116" y="-38.415" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="l" width="33.541" height="35.313" x="24.641" y="-11.323" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="m" width="54.814" height="64.646" x="-29.286" y="6.009" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="n" width="54.814" height="64.646" x="-29.286" y="6.009" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="o" width="54.814" height="64.646" x="8.244" y="-2.416" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter><filter id="p" width="39.409" height="43.623" x="18.713" y="10.588" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17158" stdDeviation="4.596"/></filter></defs></svg>
````

## `frontend/README.md`

````markdown
# TeamFlow issue tracker

TeamFlow is a MERN issue tracker with member and admin accounts, issue permissions, workflow statuses, filtering, pagination, activity history, and live updates.

## Requirements

- Node.js and npm
- A MongoDB database, either local MongoDB or MongoDB Atlas

## Configure the backend

Open a PowerShell terminal from the project root and run:

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env` and set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, and the admin account values. Use your Atlas connection string for `MONGODB_URI` if MongoDB is not running locally. Set a unique password of at least eight characters for `ADMIN_PASSWORD`.

Install the backend packages and create the admin account:

```powershell
npm.cmd install
npm.cmd run seed:admin
```

Start the API and Socket.IO server:

```powershell
npm.cmd run dev
```

Keep this terminal open. The backend runs at `http://localhost:5000`.

## Start the frontend

Open a second PowerShell terminal from the project root:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

## Sign in

- Member accounts can be created at `http://localhost:5173/register`.
- The seeded administrator signs in at `http://localhost:5173/admin/login` with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`.
- Members can edit issues they created or are assigned to. Admins can edit any issue, and only admins can delete issues.

If a port is already in use, that server may already be running. Stop the existing process before starting another copy.

````

## `frontend/src/App.jsx`

````jsx
import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'

function Shell() {
  const { user, loading } = useAuth()
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const navigate = (to) => { window.history.pushState({}, '', to); setPath(to) }
  if (loading) return <div className="loading-screen"><span className="brand-mark">T</span><span>Loading your workspace…</span></div>
  if (!user) return path === '/register' ? <Register navigate={navigate} /> : <Login navigate={navigate} adminOnly={path === '/admin/login'} />
  return <Dashboard user={user} navigate={navigate} />
}

export default function App() {
  return <AuthProvider><Shell /></AuthProvider>
}

````

## `frontend/src/context/AuthContext.jsx`

````jsx
import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../services/api'

const AuthContext = createContext(null)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => { api('/auth/me').then(data => setUser(data.user)).catch(() => setUser(null)).finally(() => setLoading(false)) }, [])
  const login = async (values, adminOnly = false) => { const data = await api(adminOnly ? '/auth/admin-login' : '/auth/login', { method: 'POST', body: values }); setUser(data.user); return data }
  const register = async (values) => { const data = await api('/auth/register', { method: 'POST', body: values }); setUser(data.user); return data }
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setUser(null) }
  return <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>
}
export const useAuth = () => useContext(AuthContext)

````

## `frontend/src/index.css`

````css
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap');

:root{font-family:'DM Sans',sans-serif;color:#25253a;background:#f8f9fc;font-synthesis:none;text-rendering:optimizeLegibility;font-weight:400;font-size:14px;font-feature-settings:'ss01' on}*{box-sizing:border-box}body{margin:0;min-width:320px;min-height:100vh}button,input,textarea,select{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid #c7c1ff;outline-offset:2px}a{color:inherit}.loading-screen{min-height:100vh;display:flex;gap:12px;align-items:center;justify-content:center;color:#74758a}.brand-mark{width:31px;height:31px;display:inline-grid;place-items:center;color:#fff;font:800 16px Manrope,sans-serif;border-radius:10px;background:linear-gradient(145deg,#8b7cf6,#6252d9);box-shadow:0 4px 10px #7663dc35}.primary-button{border:0;border-radius:9px;background:#6957dc;color:white;padding:11px 16px;font-weight:600;box-shadow:0 3px 8px #6b5cdb25;transition:.18s}.primary-button:hover{background:#5848c8;transform:translateY(-1px)}.primary-button:disabled{opacity:.65;cursor:wait;transform:none}

/* Account screens */
.auth-page{display:grid;grid-template-columns:minmax(390px,47%) 1fr;min-height:100vh;background:#fff}.auth-art{position:relative;overflow:hidden;display:flex;align-items:center;padding:60px clamp(40px,7vw,110px);color:#fff;background:radial-gradient(ellipse at 14% 85%,#7763dd 0,transparent 42%),radial-gradient(ellipse at 80% 5%,#49419c 0,transparent 52%),#312d6b}.auth-art:after{content:'';position:absolute;inset:0;pointer-events:none;opacity:.12;background-image:radial-gradient(#fff 0.7px,transparent .7px);background-size:16px 16px;mask-image:linear-gradient(130deg,#000,transparent 75%)}.auth-art-content{position:relative;z-index:1;width:min(420px,100%)}.auth-art-content>.brand-mark{width:42px;height:42px;border-radius:13px;background:#ffffff20;border:1px solid #ffffff35;margin-bottom:57px;box-shadow:none;font-size:21px}.eyebrow{font-size:10px;letter-spacing:1.4px;font-weight:700;color:#8275dd}.auth-art .eyebrow{color:#bcb4ff}.auth-art h1{font:700 clamp(38px,4.2vw,56px)/1.13 Manrope,sans-serif;letter-spacing:-2.1px;margin:15px 0}.auth-art-content>p{font-size:15px;line-height:1.7;color:#d0cfea;max-width:360px;margin:0}.art-board{margin-top:48px;padding:13px 15px 6px;border-radius:13px;background:#fff;box-shadow:0 15px 45px #1d194c55;transform:rotate(-2deg);color:#39384a}.art-board-top{display:flex;align-items:center;gap:5px;height:24px;border-bottom:1px solid #f0eff6;margin-bottom:5px}.art-board-top i{width:5px;height:5px;border-radius:50%;background:#d7d4e8}.art-board-top span{font-size:8px;letter-spacing:1px;color:#a5a3b5;margin-left:8px;font-weight:700}.art-task{height:43px;display:flex;align-items:center;gap:9px;border-bottom:1px solid #f2f1f6;font-size:10px;font-weight:600}.art-task small{margin-left:auto;color:#a4a2b2;font-size:7px;letter-spacing:.5px}.task-icon{width:19px;height:19px;border-radius:5px;display:grid;place-items:center;font-size:10px}.purple{color:#7764de;background:#eeeaff}.orange{color:#ed9d3c;background:#fff2de}.green{color:#40aa86;background:#e4f7ef}.auth-form-wrap{display:grid;place-items:center;padding:55px 30px}.auth-form{width:min(370px,100%)}.mobile-brand{display:none}.auth-form h2{font:700 28px Manrope,sans-serif;letter-spacing:-.8px;margin:11px 0 5px}.form-subtitle{color:#85869a;margin:0 0 32px;font-size:13px}.auth-form label,.issue-modal label{display:flex;flex-direction:column;gap:8px;margin:0 0 18px;color:#49495e;font-size:12px;font-weight:600}.auth-form input,.issue-modal input,.issue-modal textarea,.issue-modal select{width:100%;border:1px solid #e4e5ed;border-radius:8px;background:#fff;color:#29293c;padding:12px 13px;outline:none;transition:.15s}.auth-form input::placeholder,.issue-modal input::placeholder,.issue-modal textarea::placeholder{color:#b3b4c2}.auth-form input:focus,.issue-modal input:focus,.issue-modal textarea:focus,.issue-modal select:focus{border-color:#8676e6;box-shadow:0 0 0 3px #8777e61a}.auth-submit{width:100%;display:flex;justify-content:space-between;align-items:center;padding:13px 15px;margin-top:5px}.auth-switch{text-align:center;color:#838397;font-size:12px;margin-top:24px}.text-button{border:0;background:none;color:#6758d7;padding:0 0 0 3px;font-size:12px;font-weight:700}.auth-foot{border-top:1px solid #efeff3;margin-top:45px;padding-top:17px;text-align:center;font-size:10px;color:#a0a0ae}.auth-foot a{color:#75758a;text-decoration:none}.form-error{border:1px solid #f3d0d1;color:#b34148;background:#fff6f6;padding:10px 12px;border-radius:7px;font-size:12px;margin:0 0 15px}.art-quote{margin-top:45px;border-top:1px solid #ffffff2a;padding-top:22px}.quote-stars{color:#f6c875;letter-spacing:3px;font-size:13px}.art-quote>p{color:#eeedfa;font-size:14px;line-height:1.6}.quote-person{display:flex;align-items:center;gap:10px;margin-top:20px}.quote-person>span:last-child{display:flex;flex-direction:column;gap:3px;font-size:11px}.quote-person small{color:#c1bcde;font-size:10px}.small-avatar{width:28px!important;height:28px!important}

/* Workspace */
.app-shell{min-height:100vh}.sidebar{width:238px;position:fixed;inset:0 auto 0 0;background:#fff;border-right:1px solid #eeeef3;padding:20px 13px 13px;display:flex;flex-direction:column;z-index:2}.sidebar-brand{height:38px;display:flex;align-items:center;gap:9px;padding:0 8px;font:800 16px Manrope,sans-serif;color:#29283a}.sidebar-brand .brand-mark{width:29px;height:29px;border-radius:9px;font-size:14px}.workspace-switch{margin-left:auto;border:0;background:none;color:#9494a5}.workspace-label{padding:25px 11px 9px;color:#a3a3b2;font-size:9px;font-weight:700;letter-spacing:1px}.nav-item{height:37px;display:flex;align-items:center;gap:11px;border:0;border-radius:7px;background:none;color:#77788a;text-align:left;padding:0 11px;font-size:12px;margin:1px 0}.nav-item>span:first-child{font-size:15px;width:15px;color:#9695a9}.nav-item:hover{background:#f8f7fc;color:#413a80}.nav-item.selected{background:#f1efff;color:#5e4fc9;font-weight:600}.nav-item.selected>span:first-child{color:#6d5bdd}.nav-count{margin-left:auto;font-size:10px;color:#9999aa}.sidebar-divider{border-top:1px solid #f0f0f4;margin:16px 5px 0}.sidebar-bottom{margin-top:auto}.help-card{margin:0 3px 15px;padding:14px 12px;background:#f8f7ff;border:1px solid #efedff;border-radius:9px;display:flex;flex-direction:column;align-items:flex-start}.help-icon{color:#7867df;font-size:16px;margin-bottom:8px}.help-card b{font-size:11px}.help-card small{font-size:9px;color:#9291a4;margin-top:5px}.help-card button{border:0;background:none;color:#6958d5;font-size:10px;font-weight:700;padding:10px 0 0}.help-card button span{padding-left:4px}.profile-row{width:100%;border:0;border-top:1px solid #eeeef3;background:#fff;display:flex;align-items:center;text-align:left;gap:9px;padding:13px 4px 0}.avatar{width:28px;height:28px;flex:none;border-radius:50%;display:grid;place-items:center;background:#f1dcd5;color:#83584e;font-size:9px;font-weight:700}.profile-name{min-width:0;display:flex;flex-direction:column;gap:3px}.profile-name b{font-size:10px;color:#444458}.profile-name small{max-width:145px;overflow:hidden;text-overflow:ellipsis;color:#a0a0ae;font-size:9px}.profile-menu{margin-left:auto;color:#9999aa;font-size:18px}.main-content{margin-left:238px;min-height:100vh}.topbar{height:61px;background:#fff;border-bottom:1px solid #eeeef3;display:flex;align-items:center;justify-content:space-between;padding:0 35px}.breadcrumbs{display:flex;align-items:center;gap:10px;color:#9a9aaa;font-size:11px}.breadcrumbs i{font-style:normal;color:#d1d1da}.breadcrumbs b{font-weight:600;color:#5a5a6f}.top-actions{display:flex;align-items:center;gap:18px}.search-box{width:218px;height:31px;border:1px solid #ececf2;border-radius:7px;display:flex;align-items:center;gap:8px;padding:0 8px;color:#9a9aaa}.search-box>span{font-size:18px}.search-box input{min-width:0;flex:1;border:0;outline:0;font-size:10px;color:#44445b}.search-box input::placeholder{color:#a5a5b4}.search-box kbd{font:9px 'DM Sans';white-space:nowrap;border:1px solid #e9e9ef;padding:2px 4px;border-radius:4px;color:#9b9bab}.icon-button{position:relative;border:0;background:none;color:#85869a;font-size:17px}.notification-dot{position:absolute;right:1px;top:1px;width:5px;height:5px;background:#f09977;border:1px solid white;border-radius:50%}.top-avatar{width:26px;height:26px;background:#dfe5fb;color:#5b63a6}.page-content{max-width:1390px;margin:auto;padding:39px 38px 22px}.page-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:25px}.page-heading .eyebrow{font-size:9px}.heading-dot{color:#c3bfdd;padding:0 5px}.page-heading h1{font:700 26px Manrope,sans-serif;letter-spacing:-.8px;margin:9px 0 4px;color:#28283b}.page-heading h1 em{font-style:normal;color:#6b5bd3}.page-heading p,.board-heading p{color:#9999a9;font-size:11px;margin:0}.create-button{font-size:11px;padding:10px 14px}.create-button>span{font-size:16px;margin-right:4px}.summary-row{display:grid;grid-template-columns:1fr 1fr 1.08fr;gap:14px}.summary-card{min-height:105px;padding:14px 16px;background:#fff;border:1px solid #ededf2;border-radius:9px;box-shadow:0 2px 6px #30305006}.summary-label{display:flex;align-items:center;justify-content:space-between;color:#89899b;font-size:9px;font-weight:700;letter-spacing:.6px}.summary-icon{width:22px;height:22px;display:grid;place-items:center;border-radius:7px;font-size:11px}.summary-icon.violet{background:#f0edff;color:#7c68df}.summary-icon.mint{background:#e7f8f1;color:#55b292}.summary-icon.amber{background:#fff4df;color:#e6a648}.summary-value{font:700 23px Manrope,sans-serif;margin-top:7px;color:#313147}.summary-change{font:400 9px 'DM Sans';color:#a0a0ae;margin-left:8px}.summary-track{height:3px;background:#f1effa;border-radius:3px;margin-top:9px}.summary-track i{display:block;height:100%;background:#8875e4;border-radius:3px}.mint-track{background:#eaf6f1}.mint-track i{background:#64c3a0}.focus-copy{display:flex;align-items:center;gap:10px;margin-top:10px}.avatar-stack{display:flex;padding-left:2px}.avatar-stack .avatar{width:25px;height:25px;border:2px solid #fff;margin-left:-3px;font-size:7px}.stack-one{background:#e6d9ee;color:#825d91}.stack-two{background:#dbe6fa;color:#516997}.stack-three{background:#f4dacc;color:#9c664c}.focus-copy>span:last-child{display:flex;flex-direction:column;gap:4px}.focus-copy b{font-size:10px;color:#45455a}.focus-copy small{font-size:9px;color:#9c9cab}.board-heading{display:flex;align-items:center;justify-content:space-between;margin:32px 0 13px}.board-heading h2{font:700 15px Manrope,sans-serif;color:#35354a;margin:0 0 4px}.board-tools{display:flex;gap:7px}.filter-button,.view-toggle{height:29px;border:1px solid #e9e9ef;border-radius:6px;background:#fff;color:#77778b;padding:0 9px;font-size:10px}.filter-button span{font-size:13px;margin-right:5px}.view-toggle{width:30px;padding:0;font-size:13px;color:#7565d5}.view-toggle.muted{color:#aaaab8}.kanban-board{display:grid;grid-template-columns:repeat(4,minmax(180px,1fr));gap:12px;align-items:start}.board-column{min-width:0}.column-title{height:32px;display:flex;align-items:center;gap:8px;padding:0 2px}.column-indicator{width:7px;height:7px;border-radius:50%;background:#a6a1d4}.indicator-1{background:#8b78e5}.indicator-2{background:#eca958}.indicator-3{background:#62bf9f}.column-title h3{font-size:10px;font-weight:700;color:#5e5e73;margin:0}.column-count{font-size:9px;color:#9c9cad;background:#f0f0f5;border-radius:10px;padding:2px 6px}.column-more{margin-left:auto;border:0;background:none;color:#a7a7b5;letter-spacing:2px}.issue-list{min-height:170px}.issue-card{background:#fff;border:1px solid #ededf2;border-radius:8px;margin:0 0 9px;padding:11px 11px 9px;box-shadow:0 2px 5px #29294805;transition:transform .15s,box-shadow .15s}.issue-card:hover{transform:translateY(-2px);box-shadow:0 6px 16px #29294810}.issue-card-top{display:flex;align-items:center;gap:6px}.issue-type{width:16px;height:16px;display:grid;place-items:center;border-radius:4px;background:#edebff;color:#7564db;font-size:10px}.type-bug{background:#fff0ec;color:#e16c58}.type-story{background:#e9f8ee;color:#48a978}.type-epic{background:#f3eafb;color:#a05ec8}.issue-key{font-size:8px;color:#a3a3b2;letter-spacing:.3px}.issue-menu{margin-left:auto;border:0;background:none;color:#aaaab8;letter-spacing:2px;padding:0 1px}.issue-card h4{font-size:11px;line-height:1.45;font-weight:600;color:#45455a;margin:9px 0 7px}.issue-description{font-size:9px;line-height:1.5;color:#9898a7;margin:0 0 8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.issue-tags{display:flex;gap:5px;min-height:18px}.priority-tag,.issue-category{height:17px;display:inline-flex;align-items:center;border-radius:4px;padding:0 5px;font-size:8px;color:#737386;background:#f5f5f8}.priority-tag i{font-style:normal;font-weight:700;margin-right:4px}.priority-highest,.priority-high{color:#d5685f;background:#fff0ed}.priority-medium{color:#bf8c39;background:#fff7e9}.priority-low,.priority-lowest{color:#608dbe;background:#eef5fc}.issue-footer{border-top:1px solid #f2f2f5;margin-top:9px;padding-top:8px;display:flex;align-items:center;justify-content:space-between}.issue-assignee{display:flex;align-items:center;gap:5px;color:#858596;font-size:8px}.issue-avatar{width:18px;height:18px;font-size:6px;background:#e5e4fa;color:#6559a6}.issue-footer select{max-width:85px;border:0;background:transparent;color:#a0a0ae;font-size:8px;outline:0}.empty-column{height:90px;border:1px dashed #e6e6ed;border-radius:8px;display:grid;place-items:center;text-align:center;padding:12px;color:#aaaab7;font-size:9px}.quick-add{border:0;background:none;color:#9999aa;font-size:9px;padding:7px 3px}.quick-add:hover{color:#6758d5}.page-footer{border-top:1px solid #eeeef3;margin-top:20px;padding-top:12px;display:flex;justify-content:space-between;color:#a1a1af;font-size:9px}.page-footer b{color:#66667a;font-weight:600}.footer-heart{color:#e9868d}.inline-error{display:flex;justify-content:space-between;align-items:center;background:#fff4f3;color:#b45a54;border:1px solid #f3d7d4;border-radius:6px;padding:8px 11px;margin:8px 0;font-size:10px}.inline-error button{border:0;background:none;color:inherit;font-size:17px}.board-loading{height:190px;display:grid;place-items:center;color:#9999aa;font-size:12px}

/* Issue dialog */
.modal-backdrop{position:fixed;z-index:5;inset:0;background:#17172b70;display:grid;place-items:center;padding:20px}.issue-modal{width:min(480px,100%);background:#fff;border-radius:12px;padding:22px;box-shadow:0 20px 70px #12122b45;max-height:90vh;overflow:auto}.modal-head{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:19px}.modal-head h2{font:700 20px Manrope,sans-serif;margin:7px 0 0;color:#303044}.modal-close{border:0;background:#f5f5f8;border-radius:6px;width:27px;height:27px;color:#858597;font-size:18px}.issue-modal label{margin-bottom:14px}.issue-modal label input,.issue-modal label textarea,.issue-modal label select{font-size:11px;font-weight:400}.issue-modal textarea{resize:vertical;min-height:72px}.optional{font-weight:400;color:#a3a3b0}.modal-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}.modal-actions{border-top:1px solid #eeeef3;margin-top:20px;padding-top:15px;display:flex;justify-content:flex-end;gap:8px}.cancel-button{border:1px solid #e5e5ed;border-radius:8px;background:#fff;color:#6e6e80;padding:10px 14px;font-size:11px}

/* Readability pass: make the board fill the workspace and give text room to breathe. */
.sidebar{width:252px;padding:22px 15px 15px}.main-content{margin-left:252px}.topbar{height:68px;padding:0 42px}.page-content{max-width:none;padding:42px 46px 28px}.page-heading{margin-bottom:30px}.page-heading .eyebrow{font-size:11px}.page-heading h1{font-size:32px;margin:11px 0 7px}.page-heading p,.board-heading p{font-size:14px}.create-button{font-size:14px;padding:13px 18px}.summary-row{gap:18px}.summary-card{min-height:132px;padding:18px 20px}.summary-label{font-size:11px}.summary-icon{width:27px;height:27px;font-size:13px}.summary-value{font-size:30px;margin-top:11px}.summary-change{font-size:12px}.summary-track{height:4px;margin-top:12px}.focus-copy{gap:14px;margin-top:14px}.avatar-stack .avatar{width:31px;height:31px;font-size:9px}.focus-copy b{font-size:13px}.focus-copy small{font-size:11px}.board-heading{margin:39px 0 17px}.board-heading h2{font-size:19px}.board-tools{gap:9px}.filter-button,.view-toggle{height:36px;font-size:12px;padding:0 12px}.view-toggle{width:36px;padding:0}.kanban-board{gap:18px}.column-title{height:39px;gap:9px}.column-indicator{width:9px;height:9px}.column-title h3{font-size:13px}.column-count{font-size:11px;padding:3px 7px}.issue-list{min-height:210px}.issue-card{border-radius:10px;margin-bottom:12px;padding:15px 14px 12px}.issue-card-top{gap:8px}.issue-type{width:20px;height:20px;font-size:12px}.issue-key{font-size:10px}.issue-menu{font-size:20px}.issue-card h4{font-size:14px;line-height:1.5;margin:12px 0 9px}.issue-description{font-size:12px;line-height:1.55;margin-bottom:10px}.issue-tags{gap:7px;min-height:22px}.priority-tag,.issue-category{height:21px;padding:0 7px;font-size:10px}.issue-footer{margin-top:12px;padding-top:10px}.issue-assignee{gap:7px;font-size:10px}.issue-avatar{width:23px;height:23px;font-size:8px}.issue-footer select{font-size:10px;max-width:100px}.empty-column{height:116px;font-size:12px;padding:18px}.quick-add{font-size:12px;padding:10px 4px}.page-footer{margin-top:25px;padding-top:15px;font-size:11px}.search-box{width:260px;height:36px;padding:0 10px}.search-box input{font-size:12px}.search-box kbd{font-size:10px}.breadcrumbs{font-size:13px}.nav-item{height:42px;font-size:14px;gap:12px}.nav-item>span:first-child{font-size:17px}.workspace-label{font-size:10px}.sidebar-brand{font-size:18px}.help-card{padding:16px 14px}.help-card b{font-size:13px}.help-card small{font-size:11px}.help-card button{font-size:12px}.profile-name b{font-size:12px}.profile-name small{font-size:10px}.avatar{width:32px;height:32px;font-size:10px}
.page-heading p,.board-heading p{color:#77788b}.summary-label,.breadcrumbs,.issue-key,.issue-assignee,.page-footer,.search-box input::placeholder{color:#77788b}.column-title h3{color:#4c4d62}.issue-card h4{color:#38394e}.issue-description{color:#717286}.issue-footer select{color:#68697d}.empty-column{color:#77788b}.profile-name small,.help-card small{color:#74758a}

@media(max-width:1250px){.page-content{padding-left:30px;padding-right:30px}.kanban-board{gap:12px}.issue-card{padding:12px}.summary-row{gap:12px}}
@media(max-width:1050px){.sidebar{width:215px}.main-content{margin-left:215px}.page-content{padding-left:24px;padding-right:24px}.kanban-board{grid-template-columns:repeat(2,minmax(200px,1fr));row-gap:20px}.summary-row{gap:9px}.summary-card{padding:14px}.auth-page{grid-template-columns:42% 1fr}.auth-art{padding:45px 35px}.art-board{margin-top:34px}}
@media(max-width:700px){.auth-page{grid-template-columns:1fr}.auth-art{display:none}.auth-form-wrap{padding:30px 23px;min-height:100vh}.auth-form{max-width:390px}.mobile-brand{display:flex;align-items:center;gap:9px;margin-bottom:55px;color:#2b2b3e;font:800 15px Manrope}.mobile-brand .brand-mark{width:30px;height:30px}.auth-form h2{font-size:25px}.auth-foot{margin-top:36px}.sidebar{width:58px;padding:16px 7px}.sidebar-brand{padding:0;justify-content:center}.sidebar-brand>span:nth-child(2),.workspace-switch,.workspace-label,.nav-item:not(.selected),.nav-item.selected{font-size:0;justify-content:center;padding:0}.nav-item{width:42px;height:40px;margin:3px auto}.nav-item>span:first-child{font-size:16px;width:auto}.nav-count,.sidebar-divider,.sidebar-bottom .help-card,.profile-name,.profile-menu{display:none}.sidebar-bottom{margin-bottom:0}.profile-row{justify-content:center;padding:12px 0 0}.main-content{margin-left:58px}.topbar{height:54px;padding:0 13px}.breadcrumbs{font-size:10px}.search-box{width:34px;padding:0 7px;border-color:transparent}.search-box>span{flex:none;font-size:20px}.search-box input,.search-box kbd{display:none}.top-actions{gap:8px}.page-content{padding:25px 13px}.page-heading{align-items:flex-start;gap:8px}.page-heading h1{font-size:20px}.page-heading p{max-width:225px;line-height:1.5}.create-button{font-size:0;padding:8px 10px;white-space:nowrap}.create-button span{font-size:17px;margin:0}.summary-row{grid-template-columns:1fr 1fr}.summary-card{min-height:102px;padding:12px}.summary-label{font-size:9px}.summary-value{font-size:23px}.summary-change{font-size:9px}.focus-card{grid-column:1/-1;min-height:83px}.focus-copy b{font-size:11px}.focus-copy small{font-size:9px}.board-heading{margin-top:24px}.kanban-board{grid-template-columns:1fr;gap:13px}.board-column{min-width:0}.issue-list{min-height:0}.empty-column{height:58px}.page-footer span:last-child{display:none}}

/* Task-focused tracker controls */
.workspace-switch{margin-left:auto;color:#85869a;font-size:16px}.team-members{display:flex;flex-direction:column;gap:4px;padding:3px 7px}.team-member{display:flex;align-items:center;gap:9px;min-height:34px;color:#5e5f73;font-size:12px}.team-member .avatar{width:25px;height:25px;font-size:8px}.role-mini{margin-left:auto;border-radius:5px;background:#f0edff;color:#6858ce;padding:3px 5px;font-size:8px;font-weight:700}.role-pill{font-style:normal;text-transform:uppercase;margin-left:5px;padding:2px 5px;border-radius:4px;background:#f0edff;color:#6858ce;font-size:8px;vertical-align:middle}.role-pill.member{background:#edf5fc;color:#4a7da7}.sidebar-bottom .profile-row{cursor:pointer}.sidebar-bottom .profile-row:hover{background:#fafaff}.live-status{display:flex;align-items:center;gap:7px;color:#85869a;font-size:11px}.live-status i{width:7px;height:7px;border-radius:50%;background:#c3c4ce}.live-status.connected i{background:#46b38c;box-shadow:0 0 0 3px #46b38c20}.page-heading{align-items:center}.page-heading h1{font-size:34px}.summary-note{margin-top:10px;color:#74758a;font-size:11px}.board-heading{align-items:flex-end;gap:18px}.board-heading>div:first-child{min-width:210px}.board-tools{align-items:flex-end;flex-wrap:wrap}.filter-select{display:flex;flex-direction:column;gap:5px;color:#717286;font-size:10px;font-weight:600}.filter-select select,.issue-search{height:36px;border:1px solid #e5e6ed;background:#fff;border-radius:7px;color:#56576c;padding:0 10px;font-size:11px}.filter-select select{min-width:132px}.issue-search{display:flex;align-items:center;gap:7px;width:200px}.issue-search>span{font-size:17px;color:#85869a}.issue-search input{width:100%;border:0;outline:0;background:transparent;color:#393a4d;font-size:11px}.issue-search input::placeholder{color:#9697a6}.task-board{grid-template-columns:repeat(4,minmax(210px,1fr));gap:15px}.task-board .board-column{min-width:0}.status-dot-open{background:#8e82d9}.status-dot-in_progress{background:#5c91da}.status-dot-resolved{background:#dca653}.status-dot-closed{background:#55af8c}.task-card{position:relative;padding:15px 15px 12px;min-height:160px}.task-card .issue-type{background:#f1efff;color:#6655ce}.task-card h4{font-size:14px;color:#323348;margin-top:12px}.task-card .issue-key{font-size:10px;letter-spacing:.45px}.task-card .issue-menu{font-size:10px;letter-spacing:0;color:#6655ce;padding:3px 6px;border-radius:5px}.task-card .issue-menu:hover{background:#f2f0ff}.task-card .issue-description{font-size:12px;color:#696a7e}.task-card .priority-tag{font-size:10px;text-transform:capitalize}.priority-tag i{font-size:8px}.priority-highest{background:#fff0ed;color:#bb453e}.priority-high{background:#fff4ed;color:#c2653b}.priority-medium{background:#fff8e9;color:#977024}.priority-low,.priority-lowest{background:#edf5fc;color:#4d739b}.due-tag{display:inline-flex;align-items:center;padding:3px 7px;background:#f3f4f7;border-radius:5px;color:#68697b;font-size:10px}.due-tag.overdue{background:#fff0ed;color:#b6463e;font-weight:700}.task-card .issue-footer select{border:1px solid #e7e7ef;border-radius:5px;background:#fff;padding:5px 7px;max-width:115px;color:#55566b;font-weight:600}.admin-delete{display:block;margin:9px 0 0 auto;border:0;background:none;color:#a44d4d;font-size:10px;padding:3px}.admin-delete:hover{text-decoration:underline}.task-board .empty-column{height:92px;background:#fbfbfd;border-color:#e5e6ee}.pagination{display:flex;align-items:center;justify-content:space-between;border-top:1px solid #ececf2;margin-top:19px;padding-top:13px;color:#6f7084;font-size:11px}.pagination>div{display:flex;align-items:center;gap:11px}.pagination button{border:1px solid #e3e4eb;border-radius:6px;background:#fff;color:#56576b;padding:7px 10px;font-size:10px}.pagination button:disabled{opacity:.45;cursor:not-allowed}.empty-state{min-height:350px;background:#fff;border:1px solid #ededf2;border-radius:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30px}.empty-state-icon{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:#f1efff;color:#6b5bd3;font-size:23px}.empty-state h3{font:700 18px Manrope,sans-serif;color:#35364b;margin:17px 0 7px}.empty-state p{max-width:360px;color:#77788c;font-size:12px;line-height:1.6;margin:0 0 18px}.empty-state .primary-button{font-size:11px}.spinner{width:18px;height:18px;border:2px solid #e3e0f4;border-top-color:#6b5bd3;border-radius:50%;animation:spin .8s linear infinite}.board-loading{display:flex;align-items:center;justify-content:center;gap:10px;min-height:250px}@keyframes spin{to{transform:rotate(360deg)}}.task-modal{width:min(560px,100%);padding:25px}.task-modal .modal-head{margin-bottom:22px}.task-modal .modal-head h2{font-size:22px}.task-modal label{font-size:12px}.task-modal input,.task-modal textarea,.task-modal select{font-size:12px}.task-modal .modal-actions .primary-button{font-size:11px}.inline-error button{border:1px solid #e9c5c2;border-radius:5px;background:#fff;color:#a74740;padding:5px 9px;font-size:10px}.issue-list{display:flex;flex-direction:column;gap:10px}.column-title{margin-bottom:5px}
@media(max-width:1150px){.task-board{grid-template-columns:repeat(2,minmax(230px,1fr))}.board-heading{align-items:flex-start;flex-direction:column}.board-tools{width:100%}.filter-select select{min-width:120px}}
@media(max-width:700px){.sidebar{width:58px}.main-content{margin-left:58px}.sidebar-brand{justify-content:center}.sidebar-brand>span:nth-child(2),.sidebar-brand .workspace-switch,.workspace-label,.team-members,.sidebar-divider,.help-card,.profile-name,.profile-menu{display:none}.sidebar .nav-item{font-size:0;width:42px;justify-content:center;padding:0}.sidebar .nav-item span:first-child{font-size:17px}.page-content{padding:22px 14px}.page-heading{align-items:flex-start}.page-heading h1{font-size:25px}.page-heading .eyebrow{font-size:9px}.page-heading p{font-size:12px}.create-button{font-size:11px;padding:9px 11px}.summary-row{grid-template-columns:1fr 1fr;gap:9px}.summary-card{min-height:107px;padding:12px}.summary-label{font-size:9px}.summary-value{font-size:23px}.summary-change{display:block;margin:3px 0 0;font-size:9px}.summary-note{font-size:9px}.board-heading{margin:25px 0 12px}.board-tools{display:grid;grid-template-columns:1fr 1fr;gap:8px}.filter-select select,.issue-search{width:100%;min-width:0}.issue-search{grid-column:1/-1}.task-board{grid-template-columns:1fr;gap:14px}.task-board .board-column{min-width:0}.task-board .issue-list{min-height:0}.column-title{height:36px}.task-card{min-height:140px}.pagination{gap:8px;align-items:flex-start;flex-direction:column}.pagination>div{width:100%;justify-content:space-between}.empty-state{min-height:280px;padding:20px}.task-modal{padding:19px}.modal-fields{grid-template-columns:1fr}.live-status{font-size:0}.live-status i{width:8px;height:8px}}
.activity-backdrop{position:fixed;z-index:6;inset:0;background:#17172b55;display:flex;justify-content:flex-end}.activity-panel{height:100%;width:min(440px,100%);background:#fff;box-shadow:-15px 0 50px #17172b20;padding:27px 25px;overflow:auto}.activity-panel-head{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:1px solid #eeeef3;padding-bottom:18px}.activity-panel-head h2{font:700 21px Manrope,sans-serif;margin:7px 0 5px;color:#303044}.activity-panel-head p{font-size:11px;color:#77788b;margin:0}.activity-list{padding-top:8px}.activity-item{position:relative;display:flex;gap:11px;padding:13px 0;border-bottom:1px solid #f0f0f4}.activity-mark{flex:none;width:26px;height:26px;display:grid;place-items:center;border-radius:8px;font-weight:700;font-size:14px}.activity-mark.created{background:#e8f7ef;color:#398967}.activity-mark.updated{background:#edf2fd;color:#5279c4}.activity-mark.deleted{background:#fff0ed;color:#bb554d}.activity-copy p{font-size:12px;line-height:1.55;color:#65667a;margin:0}.activity-copy b,.activity-copy strong{color:#393a50}.activity-copy time{display:block;font-size:10px;color:#9394a4;margin-top:4px}.activity-state{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;color:#77788b;font-size:12px}.activity-state h3{font:700 15px Manrope,sans-serif;color:#424357;margin:6px 0 0}.activity-state p{font-size:11px;margin:0;text-align:center}
.admin-login-link{margin-top:9px}
.profile-menu-wrap{position:relative;flex:none}.profile-menu-wrap>summary{cursor:pointer;list-style:none}.profile-menu-wrap>summary::-webkit-details-marker{display:none}.profile-menu-wrap>summary:hover{box-shadow:0 0 0 3px #e7e4fb}.profile-popover{position:absolute;right:0;top:calc(100% + 12px);z-index:10;width:270px;padding:14px;background:#fff;border:1px solid #e7e7ef;border-radius:11px;box-shadow:0 14px 38px #25253a20}.profile-popover-head{display:flex;align-items:flex-start;gap:11px;padding:2px 1px 13px}.profile-popover-avatar{width:38px;height:38px;font-size:12px}.profile-popover-identity{min-width:0;display:flex;flex-direction:column;gap:4px}.profile-popover-identity strong{font-size:13px;color:#303145}.profile-popover-identity>span{font-size:11px;color:#67687c;overflow-wrap:anywhere}.profile-popover-identity small{font-size:10px;color:#77788b;text-transform:capitalize}.profile-signout{width:100%;border:0;border-top:1px solid #eeeef3;background:none;text-align:left;padding:11px 1px 1px;color:#a34c4c;font-size:11px;font-weight:600}.profile-signout:hover{color:#803737}

````

## `frontend/src/main.jsx`

````jsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

````

## `frontend/src/pages/Dashboard.jsx`

````jsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../services/api'
import { socket } from '../services/socket'
import { useAuth } from '../context/AuthContext'

const STATUSES = ['open', 'in_progress', 'resolved', 'closed']
const PRIORITIES = ['lowest', 'low', 'medium', 'high', 'highest']
const LABELS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' }
const initials = (name = '') => name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || 'TF'
const dateValue = (date) => date ? new Date(date).toISOString().slice(0, 10) : ''
const isOverdue = (date, status) => date && status !== 'closed' && new Date(date) < new Date(new Date().toDateString())
const canReachStatus = (current, target) => target === current || (target === 'open' && ['resolved', 'closed'].includes(current)) || STATUSES.indexOf(target) > STATUSES.indexOf(current)
const nextStatuses = () => STATUSES
const transitionPath = (current, target) => {
  if (current === target) return [target]
  if (target === 'open' && ['resolved', 'closed'].includes(current)) return ['open']
  const from = STATUSES.indexOf(current)
  const to = STATUSES.indexOf(target)
  if (from < 0 || to <= from) throw new Error('Issues move forward through the workflow. Resolved and closed issues can be reopened.')
  return STATUSES.slice(from + 1, to + 1)
}
const freshForm = () => ({ title: '', description: '', priority: 'medium', status: 'open', assignee: '', dueDate: '' })

function ProfileMenu({ user, onLogout }) {
  return <details className="profile-menu-wrap">
    <summary className="avatar top-avatar" aria-label="Open profile menu" title="Your profile">{initials(user.name)}</summary>
    <div className="profile-popover">
      <div className="profile-popover-head"><span className="avatar profile-popover-avatar">{initials(user.name)}</span><span className="profile-popover-identity"><strong>{user.name}</strong><span>{user.email}</span><small>{user.role === 'admin' ? 'Administrator' : 'Member'}</small></span></div>
      <button type="button" className="profile-signout" onClick={onLogout}>Sign out</button>
    </div>
  </details>
}

function IssueModal({ issue, users, onClose, onSave }) {
  const [form, setForm] = useState(issue ? { title: issue.title, description: issue.description || '', priority: issue.priority, status: issue.status, assignee: issue.assignee?._id || '', dueDate: dateValue(issue.dueDate) } : freshForm())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function set(field, value) { setForm((current) => ({ ...current, [field]: value })) }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { await onSave(form, issue?.version); onClose() }
    catch (err) { setError(err.message); if (err.status === 409) setError('Someone saved a newer version. Close this dialog, refresh the list, then reopen the issue.') }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><form className="issue-modal task-modal" role="dialog" aria-modal="true" aria-labelledby="issue-modal-title" onSubmit={submit}>
    <div className="modal-head"><div><div className="eyebrow">{issue ? 'ISSUE DETAILS' : 'NEW WORK ITEM'}</div><h2 id="issue-modal-title">{issue ? 'Edit issue' : 'Create an issue'}</h2></div><button type="button" className="modal-close" aria-label="Close dialog" onClick={onClose}>×</button></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Title<input autoFocus maxLength="160" placeholder="What needs to get done?" value={form.title} onChange={(event) => set('title', event.target.value)} required/></label>
    <label>Description<textarea rows="4" maxLength="5000" placeholder="Add context and acceptance criteria…" value={form.description} onChange={(event) => set('description', event.target.value)}/></label>
    <div className="modal-fields"><label>Priority<select value={form.priority} onChange={(event) => set('priority', event.target.value)}>{PRIORITIES.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
    {issue && <label>Status<select value={form.status} onChange={(event) => set('status', event.target.value)}>{STATUSES.map((value) => <option key={value} value={value} disabled={!canReachStatus(issue.status, value)}>{LABELS[value]}</option>)}</select></label>}</div>
    <div className="modal-fields"><label>Assignee<select value={form.assignee} onChange={(event) => set('assignee', event.target.value)}><option value="">Unassigned</option>{users.map((member) => <option key={member._id} value={member._id}>{member.name}{member.role === 'admin' ? ' · Admin' : ''}</option>)}</select></label><label>Due date<input type="date" value={form.dueDate} onChange={(event) => set('dueDate', event.target.value)}/></label></div>
    <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : issue ? 'Save changes' : 'Create issue'}</button></div>
  </form></div>
}

function ActivityPanel({ onClose }) {
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { const data = await api('/activity?limit=30'); setActivities(data.activities) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { load(); socket.on('issue:changed', load); return () => socket.off('issue:changed', load) }, [load])
  const ago = (date) => {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000))
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes} min ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`
    return new Date(date).toLocaleDateString()
  }
  return <div className="activity-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><aside className="activity-panel" role="dialog" aria-modal="true" aria-labelledby="activity-title"><div className="activity-panel-head"><div><div className="eyebrow">TEAM HISTORY</div><h2 id="activity-title">Recent activity</h2><p>See what changed across your issue board.</p></div><button className="modal-close" aria-label="Close activity" onClick={onClose}>×</button></div>{error && <div className="inline-error" role="alert"><span>{error}</span><button onClick={load}>Retry</button></div>}{loading ? <div className="activity-state"><span className="spinner"/>Loading activity…</div> : activities.length === 0 ? <div className="activity-state"><span className="empty-state-icon">◷</span><h3>No activity yet</h3><p>Create or update an issue to start the team history.</p></div> : <div className="activity-list">{activities.map((item) => <article className="activity-item" key={item._id}><span className={`activity-mark ${item.action}`}>{item.action === 'created' ? '+' : item.action === 'deleted' ? '−' : '↻'}</span><div className="activity-copy"><p><b>{item.actor?.name || 'A teammate'}</b> {item.action} <strong>{item.issueTitle}</strong></p><time dateTime={item.createdAt}>{ago(item.createdAt)}</time></div></article>)}</div>}</aside></div>
}

export default function Dashboard({ user }) {
  const { logout } = useAuth()
  const [issues, setIssues] = useState([])
  const [stats, setStats] = useState({ counts: { open: 0, in_progress: 0, resolved: 0, closed: 0 }, overdue: 0, total: 0 })
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [priority, setPriority] = useState('all')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalIssue, setModalIssue] = useState(undefined)
  const [live, setLive] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)

  useEffect(() => { const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 250); return () => window.clearTimeout(timer) }, [search])
  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '12', status, priority, search: query })
      const [list, summary, team] = await Promise.all([api(`/issues?${params}`), api('/issues/stats'), api('/users')])
      const safePages = Math.max(1, list.pages)
      if (page > safePages) { setPage(safePages); return }
      setIssues(list.issues); setPages(safePages); setTotal(list.total); setStats(summary); setUsers(team.users)
    } catch (err) { setError(err.message) }
    finally { if (showSpinner) setLoading(false) }
  }, [page, priority, query, status])
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load }, [load])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    socket.connect()
    const onChange = () => { loadRef.current(false) }
    const onConnect = () => setLive(true)
    const onDisconnect = () => setLive(false)
    socket.on('issue:changed', onChange); socket.on('connect', onConnect); socket.on('disconnect', onDisconnect)
    return () => { socket.off('issue:changed', onChange); socket.off('connect', onConnect); socket.off('disconnect', onDisconnect); socket.disconnect() }
  }, [])

  const saveIssue = async (form, version) => {
    if (version === undefined) {
      await api('/issues', { method: 'POST', body: { ...form, assignee: form.assignee || null, dueDate: form.dueDate || null } })
    } else {
      let currentIssue = modalIssue
      const path = transitionPath(currentIssue.status, form.status)
      for (const nextStatus of path) {
        const data = await api(`/issues/${currentIssue._id}`, { method: 'PATCH', body: { ...form, status: nextStatus, assignee: form.assignee || null, dueDate: form.dueDate || null, version: currentIssue.version ?? version } })
        currentIssue = data.issue
      }
    }
    await load(false)
  }
  async function changeStatus(issue, next) {
    try {
      let updatedIssue = issue
      for (const nextStatus of transitionPath(issue.status, next)) {
        const data = await api(`/issues/${issue._id}`, { method: 'PATCH', body: { status: nextStatus, version: updatedIssue.version } })
        updatedIssue = data.issue
      }
      setIssues((items) => items.map((item) => item._id === issue._id ? updatedIssue : item))
      load(false)
    } catch (err) { setError(err.status === 409 ? 'This issue changed in another session. The board has been refreshed.' : err.message); if (err.status === 409) load(false) }
  }
  async function deleteIssue(issue) {
    if (!window.confirm(`Delete “${issue.title}”? This cannot be undone.`)) return
    try { await api(`/issues/${issue._id}`, { method: 'DELETE' }); await load(false) }
    catch (err) { setError(err.message) }
  }
  const statusCards = useMemo(() => STATUSES.map((value) => ({ status: value, issues: issues.filter((issue) => issue.status === value) })), [issues])
  const openCount = stats.counts.open + stats.counts.in_progress

  return <div className="app-shell"><aside className="sidebar"><div className="sidebar-brand"><span className="brand-mark">T</span><span>teamflow</span><span className="workspace-switch">⌄</span></div><div className="workspace-label">WORKSPACE</div><div className="nav-item selected"><span>▦</span> Issue board</div><button className="nav-item activity-nav" onClick={() => setActivityOpen(true)}><span>◷</span> Activity <span className="nav-count">History</span></button><div className="sidebar-divider"/><div className="workspace-label">YOUR TEAM</div><div className="team-members">{users.slice(0, 5).map((member) => <div className="team-member" key={member._id}><span className="avatar">{initials(member.name)}</span><span>{member.name}</span>{member.role === 'admin' && <span className="role-mini">Admin</span>}</div>)}</div><div className="sidebar-bottom"><div className="help-card"><span className="help-icon">✦</span><b>Team tracker</b><small>Keep ownership and due dates clear.</small></div><button className="profile-row" onClick={logout}><span className="avatar">{initials(user.name)}</span><span className="profile-name"><b>{user.name} <i className={`role-pill ${user.role}`}>{user.role}</i></b><small>{user.email}</small></span><span className="profile-menu">⇥</span></button></div></aside>
    <main className="main-content"><header className="topbar"><div className="breadcrumbs"><span>Team workspace</span><i>/</i><b>Issues</b></div><div className="top-actions"><span className={`live-status ${live ? 'connected' : ''}`}><i/>{live ? 'Live updates on' : 'Connecting…'}</span><ProfileMenu user={user} onLogout={logout} /></div></header>
      <section className="page-content"><div className="page-heading"><div><div className="eyebrow">TEAM ISSUE TRACKER</div><h1>Project board</h1><p>See what needs attention and keep work moving.</p></div><button className="primary-button create-button" onClick={() => setModalIssue(null)}>＋ Create issue</button></div>
        <div className="summary-row"><div className="summary-card"><div className="summary-label">OPEN WORK <span className="summary-icon violet">◷</span></div><div className="summary-value">{openCount}<span className="summary-change">open or in progress</span></div><div className="summary-track"><i style={{ width: `${stats.total ? (openCount / stats.total) * 100 : 0}%` }}/></div></div><div className="summary-card"><div className="summary-label">CLOSED <span className="summary-icon mint">✓</span></div><div className="summary-value">{stats.counts.closed}<span className="summary-change">issues completed</span></div><div className="summary-track mint-track"><i style={{ width: `${stats.total ? (stats.counts.closed / stats.total) * 100 : 0}%` }}/></div></div><div className="summary-card"><div className="summary-label">OVERDUE <span className="summary-icon amber">!</span></div><div className="summary-value">{stats.overdue}<span className="summary-change">past due and not closed</span></div><div className="summary-note">{stats.overdue ? 'Review due dates with your team.' : 'You’re all caught up on due dates.'}</div></div></div>
        <div className="board-heading"><div><h2>Issues</h2><p>Move each issue through open, in progress, resolved, and closed.</p></div><div className="board-tools"><label className="filter-select">Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="all">All statuses</option>{STATUSES.map((value) => <option key={value} value={value}>{LABELS[value]}</option>)}</select></label><label className="filter-select">Priority<select value={priority} onChange={(event) => { setPriority(event.target.value); setPage(1) }}><option value="all">All priorities</option>{PRIORITIES.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label><label className="issue-search"><span>⌕</span><input placeholder="Search titles" value={search} onChange={(event) => setSearch(event.target.value)}/></label></div></div>
        {error && <div className="inline-error" role="alert"><span>{error}</span><button onClick={() => load()} aria-label="Retry loading issues">Retry</button></div>}
        {loading ? <div className="board-loading"><span className="spinner"/>Loading issues…</div> : total === 0 ? <div className="empty-state"><span className="empty-state-icon">▤</span><h3>{query || status !== 'all' || priority !== 'all' ? 'No issues match these filters' : 'Your board is ready for its first issue'}</h3><p>{query || status !== 'all' || priority !== 'all' ? 'Try another search or clear a filter.' : 'Add a title, set an owner, and give the team a clear next step.'}</p>{query || status !== 'all' || priority !== 'all' ? <button className="cancel-button" onClick={() => { setSearch(''); setStatus('all'); setPriority('all') }}>Clear filters</button> : <button className="primary-button" onClick={() => setModalIssue(null)}>Create the first issue</button>}</div> : <><div className="kanban-board task-board">{statusCards.map(({ status: columnStatus, issues: columnIssues }) => <section className="board-column" key={columnStatus}><div className="column-title"><span className={`column-indicator status-dot-${columnStatus}`}/><h3>{LABELS[columnStatus]}</h3><span className="column-count">{stats.counts[columnStatus]}</span></div><div className="issue-list">{columnIssues.map((issue) => <article className="issue-card task-card" key={issue._id}><div className="issue-card-top"><span className="issue-type">{issue.priority === 'highest' ? '!' : '•'}</span><span className="issue-key">ISSUE-{issue._id.slice(-5).toUpperCase()}</span><button className="issue-menu" title="Edit issue" aria-label={`Edit ${issue.title}`} onClick={() => setModalIssue(issue)}>Edit</button></div><h4>{issue.title}</h4>{issue.description && <p className="issue-description">{issue.description}</p>}<div className="issue-tags"><span className={`priority-tag priority-${issue.priority}`}><i>●</i>{issue.priority}</span>{issue.dueDate && <span className={`due-tag ${isOverdue(issue.dueDate, issue.status) ? 'overdue' : ''}`}>Due {new Date(issue.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}</div><div className="issue-footer"><span className="issue-assignee"><span className="avatar issue-avatar">{initials(issue.assignee?.name || issue.reporter?.name)}</span><span>{issue.assignee?.name || 'Unassigned'}</span></span><select aria-label={`Move ${issue.title}`} value={issue.status} onChange={(event) => changeStatus(issue, event.target.value)}>{nextStatuses(issue.status).map((value) => <option key={value} value={value}>{LABELS[value]}</option>)}</select></div>{user.role === 'admin' && <button className="admin-delete" onClick={() => deleteIssue(issue)}>Delete issue</button>}</article>)}{columnIssues.length === 0 && <div className="empty-column">No issues in {LABELS[columnStatus].toLowerCase()}.</div>}</div></section>)}</div><div className="pagination"><span>{total === 0 ? 'No issues' : `Showing ${(page - 1) * 12 + 1}–${Math.min(page * 12, total)} of ${total} issues`}</span><div><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>← Previous</button><span>Page {page} of {pages}</span><button disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next →</button></div></div></>}
      </section></main>{modalIssue !== undefined && <IssueModal issue={modalIssue} users={users} onClose={() => setModalIssue(undefined)} onSave={saveIssue} />}{activityOpen && <ActivityPanel onClose={() => setActivityOpen(false)} />}</div>
}

````

## `frontend/src/pages/Login.jsx`

````jsx
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function Login({ navigate, adminOnly = false }) {
  const { login } = useAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { await login(form, adminOnly) }
    catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  return <main className="auth-page">
    <section className="auth-art"><div className="auth-art-content"><span className="brand-mark">T</span><div className="eyebrow">A calmer way to ship</div><h1>Make great work<br/>happen together.</h1><p>Plan, track, and deliver your team's best work in one place.</p><div className="art-board"><div className="art-board-top"><i/><i/><i/><span>TEAM WORKSPACE</span></div><div className="art-task"><b className="task-icon purple">✓</b><span>Polish onboarding flow</span><small>IN PROGRESS</small></div><div className="art-task"><b className="task-icon orange">+</b><span>Launch new dashboard</span><small>TO DO</small></div><div className="art-task"><b className="task-icon green">→</b><span>Review customer feedback</span><small>DONE</small></div></div></div></section>
    <section className="auth-form-wrap"><form className="auth-form" onSubmit={submit}>
      <div className="mobile-brand"><span className="brand-mark">T</span><b>teamflow</b></div>
      <div className="eyebrow">{adminOnly ? 'ADMIN ACCESS' : 'WELCOME BACK'}</div>
      <h2>{adminOnly ? 'Admin sign in' : 'Sign in to TeamFlow'}</h2>
      <p className="form-subtitle">{adminOnly ? 'Use the seeded administrator account to manage every issue.' : 'Enter your details to access your workspace.'}</p>
      {error && <div className="form-error" role="alert">{error}</div>}
      <label>Email address<input type="email" autoComplete="username" placeholder="you@company.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required/></label>
      <label>Password<input type="password" autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required/></label>
      <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Signing in...' : adminOnly ? 'Sign in as admin' : 'Sign in'} <span>→</span></button>
      <div className="auth-switch">{adminOnly ? <>Not an admin? <button type="button" className="text-button" onClick={() => navigate('/login')}>Member sign in</button></> : <>New to TeamFlow? <button type="button" className="text-button" onClick={() => navigate('/register')}>Create an account</button></>}</div>
      {!adminOnly && <div className="auth-switch admin-login-link">Workspace admin? <button type="button" className="text-button" onClick={() => navigate('/admin/login')}>Admin sign in</button></div>}
      <div className="auth-foot">By continuing, you agree to our <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</div>
    </form></section>
  </main>
}

````

## `frontend/src/pages/Register.jsx`

````jsx
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function Register({ navigate }) {
  const { register } = useAuth()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) { event.preventDefault(); setBusy(true); setError(''); try { await register(form) } catch (err) { setError(err.message) } finally { setBusy(false) } }
  return <main className="auth-page"><section className="auth-art"><div className="auth-art-content"><span className="brand-mark">T</span><div className="eyebrow">A calmer way to ship</div><h1>Build momentum<br/>with your team.</h1><p>Bring every project, task, and teammate into focus.</p><div className="art-quote"><div className="quote-stars">✦ ✦ ✦ ✦ ✦</div><p>“Finally, a workspace that makes the work feel clear.”</p><div className="quote-person"><span className="avatar small-avatar">AM</span><span><b>Alex Morgan</b><small>Product designer</small></span></div></div></div></section><section className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><div className="mobile-brand"><span className="brand-mark">T</span><b>teamflow</b></div><div className="eyebrow">GET STARTED</div><h2>Create your account</h2><p className="form-subtitle">Your team’s next chapter starts here.</p>{error && <div className="form-error">{error}</div>}<label>Full name<input autoComplete="name" placeholder="Alex Morgan" value={form.name} onChange={e => setForm({...form,name:e.target.value})} required/></label><label>Work email<input type="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({...form,email:e.target.value})} required/></label><label>Password<input type="password" autoComplete="new-password" minLength="8" placeholder="At least 8 characters" value={form.password} onChange={e => setForm({...form,password:e.target.value})} required/></label><button className="primary-button auth-submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} <span>→</span></button><div className="auth-switch">Already have an account? <button type="button" className="text-button" onClick={() => navigate('/login')}>Sign in</button></div><div className="auth-foot">By continuing, you agree to our <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</div></form></section></main>
}

````

## `frontend/src/services/api.js`

````javascript
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
export async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.message || 'Something went wrong')
    error.status = response.status
    throw error
  }
  return data
}

````

## `frontend/src/services/socket.js`

````javascript
import { io } from 'socket.io-client'

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') || 'http://localhost:5000'
export const socket = io(SOCKET_URL, { autoConnect: false, withCredentials: true, transports: ['websocket', 'polling'] })

````

## `frontend/vite.config.js`

````javascript
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
})

````
