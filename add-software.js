// Run with:  node add-software.js
// Adds every software written in software-list.json to the database.
// The icon and installer files must already be inside your project:
//   icons      -> public/assets/images
//   installers -> public/downloads
//
// In software-list.json you can write a file name in three ways:
//   "vlc-3.0.24-win64.exe"  the full name with its extension
//   "vlc-3.0.24-win64"      the name without the extension
//   "vlc-*"                 the start of the name, ending with *
//
// Safe to run again: software that is already fine is skipped, and software
// whose files are missing on disk gets its file paths repaired.

const fs = require("fs");
const path = require("path");
const db = require("./db");

const listFile = path.join(__dirname, "software-list.json");
const publicDir = path.join(__dirname, "public");
const imagesDir = path.join(publicDir, "assets", "images");
const downloadsDir = path.join(publicDir, "downloads");

// Finds the real file in a folder for the name written in the list
function findFile(dir, wanted) {
  const clean = path.basename(String(wanted || "")).trim();
  if (!clean || !fs.existsSync(dir)) return { error: "missing", matches: [] };

  const files = fs.readdirSync(dir);
  const lower = clean.toLowerCase();

  // 1. the exact file name, extension included
  const exact = files.find((file) => file.toLowerCase() === lower);
  if (exact) return { file: exact };

  let matches;
  if (lower.endsWith("*")) {
    // 2. "name-start*": every file whose name begins with that text
    const start = lower.slice(0, -1);
    matches = files.filter((file) => file.toLowerCase().startsWith(start));
  } else {
    // 3. the name without its extension
    matches = files.filter((file) => path.parse(file).name.toLowerCase() === lower);
  }

  if (matches.length === 1) return { file: matches[0] };
  return { error: matches.length === 0 ? "missing" : "several", matches };
}

function filesAreFine(row) {
  return (
    fs.existsSync(path.join(publicDir, row.icon_path)) &&
    fs.existsSync(path.join(publicDir, row.download_path))
  );
}

async function main() {
  try {
    // ----- 1. Read the list -----
    if (!fs.existsSync(listFile)) {
      console.log("Cannot find software-list.json next to this script.");
      return;
    }

    let list;
    try {
      list = JSON.parse(fs.readFileSync(listFile, "utf8"));
    } catch (error) {
      console.log("software-list.json has a typing mistake: " + error.message);
      return;
    }
    if (!Array.isArray(list)) {
      console.log("software-list.json must be a list that looks like [ {...}, {...} ]");
      return;
    }

    // ----- 2. Ask the database what already exists -----
    const [categories] = await db.query("SELECT id, slug FROM categories");
    const categoryIds = {};
    categories.forEach((category) => {
      categoryIds[category.slug] = category.id;
    });
    const validSlugs = categories.map((category) => category.slug).join(", ");

    const [existing] = await db.query(
      "SELECT id, name, icon_path, download_path FROM software"
    );
    const knownRows = new Map(existing.map((row) => [row.name.toLowerCase(), row]));

    // ----- 3. Go through the list one software at a time -----
    let added = 0;
    let fixed = 0;
    let skipped = 0;
    let problems = 0;

    for (const item of list) {
      const name = String(item.name || "").trim();
      const label = name || "(no name)";
      const description = String(item.description || "").trim();

      if (!name) {
        console.log("PROBLEM  an entry has no name");
        problems++;
        continue;
      }

      // Already in the database with working files: nothing to do
      const row = knownRows.get(name.toLowerCase());
      if (row && filesAreFine(row)) {
        console.log(`SKIPPED  ${label}: already in the database`);
        skipped++;
        continue;
      }

      const categoryId = categoryIds[item.category];
      if (!categoryId) {
        console.log(
          `PROBLEM  ${label}: category "${item.category}" does not exist. Use one of: ${validSlugs}`
        );
        problems++;
        continue;
      }

      const icon = findFile(imagesDir, item.icon);
      const installer = findFile(downloadsDir, item.installer);

      if (icon.error || installer.error) {
        [
          [icon, item.icon, "icon", "public/assets/images"],
          [installer, item.installer, "installer", "public/downloads"],
        ].forEach(([result, wanted, kind, folder]) => {
          if (result.error === "missing") {
            console.log(`PROBLEM  ${label}: ${kind} not found in ${folder}: ${wanted}`);
          } else if (result.error === "several") {
            console.log(
              `PROBLEM  ${label}: several ${kind} files match "${wanted}": ${result.matches.join(", ")}`
            );
          }
        });
        problems++;
        continue;
      }

      const iconPath = "assets/images/" + icon.file;
      const downloadPath = "downloads/" + installer.file;

      if (row) {
        // The software exists but its files were missing: repair the paths
        await db.query(
          "UPDATE software SET category_id = ?, icon_path = ?, download_path = ? WHERE id = ?",
          [categoryId, iconPath, downloadPath, row.id]
        );
        console.log(`FIXED    ${label}: now uses ${installer.file}`);
        fixed++;
      } else {
        await db.query(
          "INSERT INTO software (name, category_id, description, icon_path, download_path) VALUES (?, ?, ?, ?, ?)",
          [name, categoryId, description, iconPath, downloadPath]
        );
        knownRows.set(name.toLowerCase(), { name, icon_path: iconPath, download_path: downloadPath });
        console.log(`ADDED    ${label}  <-  ${installer.file}`);
        added++;
      }
    }

    console.log(
      `\nDone: ${added} added, ${fixed} fixed, ${skipped} skipped, ${problems} with problems.`
    );

    // ----- 4. Health check of everything in the database -----
    const [all] = await db.query(
      "SELECT name, icon_path, download_path FROM software ORDER BY name"
    );

    const broken = [];
    all.forEach((row) => {
      if (!fs.existsSync(path.join(publicDir, row.icon_path))) {
        broken.push(`${row.name}: missing icon  (${row.icon_path})`);
      }
      if (!fs.existsSync(path.join(publicDir, row.download_path))) {
        broken.push(`${row.name}: missing installer  (${row.download_path})`);
      }
    });

    if (broken.length > 0) {
      console.log("\nThese software are in the database but their files are missing:");
      broken.forEach((line) => console.log("  - " + line));
    }

    // Files sitting in the downloads folder that no software uses yet
    if (fs.existsSync(downloadsDir)) {
      const used = new Set(all.map((row) => path.basename(row.download_path)));
      const unused = fs.readdirSync(downloadsDir).filter((file) => !used.has(file));

      if (unused.length > 0) {
        console.log("\nFiles in public/downloads that are not linked to any software:");
        unused.forEach((file) => console.log("  - " + file));
      }
    }
  } catch (error) {
    console.error("Something went wrong:", error.message);
  } finally {
    await db.end();
  }
}

main();