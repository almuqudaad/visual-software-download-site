const express = require("express");
const db = require("./db"); // MySQL connection details live in db.js
const multer = require("multer");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const path = require("path");
const fs = require("fs");

const app = express();

// ---------- Setting you must change ----------
const SESSION_SECRET = "@fukyouman4-@fukyouman4"; // signs the login cookie
// ---------------------------------------------

const publicDir = path.join(__dirname, "public");
const imagesDir = path.join(publicDir, "assets", "images");
const downloadsDir = path.join(publicDir, "downloads");

// Make sure the folders for uploaded files exist
fs.mkdirSync(imagesDir, { recursive: true });
fs.mkdirSync(downloadsDir, { recursive: true });

// Lets the server read JSON sent by the sign-in forms
app.use(express.json());

// Remembers who is signed in (using a cookie)
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true, // JavaScript in the page cannot read the cookie
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  }),
);

// Block direct links to the downloads folder.
// Files can only be downloaded through /api/download/:id, which checks sign-in.
app.use("/downloads", (req, res) => {
  res.status(403).send("Please sign in on the home page to download.");
});

// Share the website files with visitors
app.use(express.static(publicDir));

// ---------- File uploads (multer) ----------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, file.fieldname === "icon" ? imagesDir : downloadsDir);
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, Date.now() + "-" + safeName);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.fieldname === "icon" && !file.mimetype.startsWith("image/")) {
      return cb(new Error("The icon must be an image file"));
    }
    cb(null, true);
  },
});

// ---------- Checks that run before a route ----------

// Admin must be logged in (see /api/admin/login below)
function requireAdmin(req, res, next) {
  if (!req.session.isAdmin) {
    return res.status(401).json({ message: "Please log in as admin first" });
  }
  next();
}

// Normal user must be signed in
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Please sign in first" });
  }
  next();
}

// ---------- Accounts ----------
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Starts a fresh session for a user (a new session id each time is safer)
function signInUser(req, res, id, name) {
  const wasAdmin = req.session.isAdmin; // keep the admin login if there is one
  req.session.regenerate((err) => {
    if (err) {
      return res.status(500).json({ message: "Could not start your session" });
    }
    req.session.userId = id;
    req.session.name = name;
    req.session.isAdmin = wasAdmin;
    res.json({ name });
  });
}

// Create a new account
app.post("/api/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !emailPattern.test(email)) {
      return res
        .status(400)
        .json({ message: "Please enter your name and a valid email" });
    }
    if (password.length < 8 || password.length > 72) {
      return res
        .status(400)
        .json({ message: "Password must be between 8 and 72 characters" });
    }

    // Store a scrambled version of the password, never the password itself
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      "INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)",
      [name, email, passwordHash],
    );

    signInUser(req, res, result.insertId, name);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res
        .status(409)
        .json({ message: "That email is already registered. Please sign in." });
    }
    console.error(error);
    res.status(500).json({ message: "Could not create the account" });
  }
});

// Sign in
app.post("/api/login", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    const [rows] = await db.query(
      "SELECT id, full_name, password_hash FROM users WHERE email = ?",
      [email],
    );
    const user = rows[0];

    // Compare the typed password with the stored scrambled version
    const passwordOk =
      user && (await bcrypt.compare(password, user.password_hash));

    // Same message for "no such email" and "wrong password", so nobody can
    // use this form to find out which emails are registered
    if (!passwordOk) {
      return res.status(401).json({ message: "Wrong email or password" });
    }

    signInUser(req, res, user.id, user.full_name);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not sign in" });
  }
});

// Sign out
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ message: "Signed out" });
  });
});

// Is someone signed in? (the page asks this when it loads)
app.get("/api/me", (req, res) => {
  res.json({ signedIn: Boolean(req.session.userId), name: req.session.name });
});

// ---------- Admin login ----------

// Remembers wrong attempts, so nobody can keep guessing the password
const failedLogins = {}; // ip address -> { count, lockedUntil }
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

// Used when the admin name does not exist, so the answer takes the same time
// as for a real admin (this stops people discovering which names exist)
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

app.post("/api/admin/login", async (req, res) => {
  try {
    const ip = req.ip;
    const record = failedLogins[ip] || { count: 0, lockedUntil: 0 };

    if (Date.now() < record.lockedUntil) {
      return res.status(429).json({
        message: "Too many wrong attempts. Please try again in a few minutes.",
      });
    }

    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    // Look the admin up in the database
    const [rows] = await db.query(
      "SELECT id, password_hash FROM admins WHERE username = ?",
      [username],
    );
    const admin = rows[0];

    // Compare the typed password with the scrambled one saved in the database
    const passwordOk = await bcrypt.compare(
      password,
      admin ? admin.password_hash : DUMMY_HASH,
    );

    if (!admin || !passwordOk) {
      record.count += 1;
      if (record.count >= MAX_ATTEMPTS) {
        record.lockedUntil = Date.now() + LOCK_MINUTES * 60 * 1000;
        record.count = 0;
      }
      failedLogins[ip] = record;
      return res.status(401).json({ message: "Wrong admin name or password" });
    }

    delete failedLogins[ip];

    // New session id for the admin login, keeping any normal user sign-in
    const { userId, name } = req.session;
    req.session.regenerate((err) => {
      if (err) {
        return res
          .status(500)
          .json({ message: "Could not start your session" });
      }
      req.session.userId = userId;
      req.session.name = name;
      req.session.isAdmin = true;
      res.json({ message: "Welcome, admin" });
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not check the login" });
  }
});

app.post("/api/admin/logout", (req, res) => {
  delete req.session.isAdmin;
  res.json({ message: "Logged out" });
});

// Is the admin logged in? (the admin page asks this when it opens)
app.get("/api/admin/me", (req, res) => {
  res.json({ isAdmin: Boolean(req.session.isAdmin) });
});

// ---------- Software ----------

// GET: send the software list (add ?category=developers to get one category only)
app.get("/api/software", async (req, res) => {
  try {
    let sql = `SELECT s.id, s.name, s.description, s.icon_path,
                      c.id AS category_id, c.name AS category, c.slug AS category_slug
               FROM software s
               JOIN categories c ON c.id = s.category_id`;
    const params = [];

    if (req.query.category) {
      sql += " WHERE c.slug = ?";
      params.push(req.query.category);
    }

    sql += " ORDER BY s.name";

    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not read from the database" });
  }
});

// GET: send all categories, with how many software each one has
app.get("/api/categories", async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT c.id, c.name, c.slug, c.description, c.icon_path,
              COUNT(s.id) AS software_count
       FROM categories c
       LEFT JOIN software s ON s.category_id = c.id
       GROUP BY c.id
       ORDER BY c.id`,
    );
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not read the categories" });
  }
});

// POST: add a new category (name + description + icon)
app.post(
  "/api/categories",
  requireAdmin,
  upload.single("icon"),
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      const description = String(req.body.description || "").trim();

      if (!name || !req.file) {
        return res
          .status(400)
          .json({ message: "Please enter a name and choose an icon" });
      }

      // "Graphics Designing" becomes "graphics-designing" (used in the page address)
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      if (!slug) {
        return res
          .status(400)
          .json({ message: "The name must contain letters or numbers" });
      }

      await db.query(
        "INSERT INTO categories (name, slug, description, icon_path) VALUES (?, ?, ?, ?)",
        [name, slug, description, "assets/images/" + req.file.filename],
      );

      res.json({ message: "Category added successfully!" });
    } catch (error) {
      // Remove the icon that was just uploaded, because nothing was saved
      if (req.file) fs.unlink(req.file.path, () => {});

      if (error.code === "ER_DUP_ENTRY") {
        return res
          .status(409)
          .json({ message: "A category with that name already exists" });
      }
      console.error(error);
      res.status(500).json({ message: "Could not save the category" });
    }
  },
);

// GET: download a file (only for signed-in users)
app.get("/api/download/:id", requireLogin, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT download_path FROM software WHERE id = ?",
      [req.params.id],
    );

    if (rows.length === 0) {
      return res.status(404).send("Software not found");
    }

    const fullPath = path.join(publicDir, rows[0].download_path);

    // Safety check: only send files that are inside the public folder
    if (!fullPath.startsWith(publicDir + path.sep)) {
      return res.status(400).send("Invalid file path");
    }

    res.download(fullPath, (err) => {
      if (err && !res.headersSent) {
        res.status(404).send("The file could not be found on the server");
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Could not start the download");
  }
});

// POST: add a new software (text + icon file + download file)
app.post(
  "/api/software",
  requireAdmin,
  upload.fields([
    { name: "icon", maxCount: 1 },
    { name: "download", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { name, description } = req.body;
      const categoryId = Number(req.body.category_id);
      const icon = req.files.icon?.[0];
      const file = req.files.download?.[0];

      if (!name || !categoryId || !icon || !file) {
        return res
          .status(400)
          .json({ message: "Please fill in all fields and choose both files" });
      }

      const iconPath = "assets/images/" + icon.filename;
      const downloadPath = "downloads/" + file.filename;

      await db.query(
        "INSERT INTO software (name, category_id, description, icon_path, download_path) VALUES (?, ?, ?, ?, ?)",
        [name, categoryId, description, iconPath, downloadPath],
      );

      res.json({ message: "Software added successfully!" });
    } catch (error) {
      if (error.code === "ER_NO_REFERENCED_ROW_2") {
        return res
          .status(400)
          .json({ message: "That category does not exist" });
      }
      console.error(error);
      res.status(500).json({ message: "Could not save to the database" });
    }
  },
);

// DELETE: remove a software from the database and its files from the disk
app.delete("/api/software/:id", requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT icon_path, download_path FROM software WHERE id = ?",
      [req.params.id],
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Software not found" });
    }

    await db.query("DELETE FROM software WHERE id = ?", [req.params.id]);

    for (const relativePath of [rows[0].icon_path, rows[0].download_path]) {
      // Keep the file if another software or a category still uses it
      const [stillUsed] = await db.query(
        `SELECT
           (SELECT COUNT(*) FROM software WHERE icon_path = ? OR download_path = ?) +
           (SELECT COUNT(*) FROM categories WHERE icon_path = ?) AS total`,
        [relativePath, relativePath, relativePath],
      );
      if (Number(stillUsed[0].total) > 0) continue;

      const fullPath = path.join(publicDir, relativePath);

      if (fullPath.startsWith(publicDir + path.sep)) {
        fs.unlink(fullPath, () => {});
      }
    }

    res.json({ message: "Software deleted" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not delete the software" });
  }
});

// Catches upload errors (like a wrong file type)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ message: err.message });
});

// Turns a database error into a message that says what to do
function describeDbError(error) {
  // Some errors (like "MySQL is not running") have an empty message,
  // and keep the real reason inside error.errors
  const code =
    error.code || (error.errors && error.errors[0] && error.errors[0].code);

  if (code === "ECONNREFUSED") {
    return "MySQL is not running. Start the MySQL service, then restart this server.";
  }
  if (code === "ER_ACCESS_DENIED_ERROR") {
    return "Wrong MySQL user or password in db.js.";
  }
  if (code === "ER_BAD_DB_ERROR") {
    return "The database named in db.js does not exist.";
  }
  return error.message || code || "unknown error";
}

// Test the MySQL connection as soon as the server starts
db.getConnection()
  .then((connection) => {
    console.log(
      "Connected to MySQL database: " +
        db.pool.config.connectionConfig.database,
    );
    connection.release();

    // Tell the developer if no admin exists yet (only checked when connected)
    return db
      .query("SELECT COUNT(*) AS total FROM admins")
      .then(([rows]) => {
        if (Number(rows[0].total) === 0) {
          console.log("No admin account yet. Run:  node create-admin.js");
        }
      })
      .catch((error) => {
        if (error.code === "ER_NO_SUCH_TABLE") {
          console.log(
            "The admins table is missing. Create it in Workbench first.",
          );
        } else {
          console.log(
            "Could not check the admins table:",
            describeDbError(error),
          );
        }
      });
  })
  .catch((error) => {
    console.error("MySQL connection FAILED:", describeDbError(error));
  });

app.listen(3000, () => {
  console.log("Server running at http://localhost:3000");
});
