// Run with:  node create-admin.js
// Saves an admin name and password in the "admins" table.
// The password is scrambled (hashed) before it is saved.
// Run it again with the same admin name to set a new password.

const readline = require("readline");
const bcrypt = require("bcryptjs");
const db = require("./db");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

// While "muted" is true, typed characters show as * so the password is hidden
rl.stdoutMuted = false;
rl._writeToOutput = function (text) {
  if (rl.stdoutMuted) {
    rl.output.write("*");
  } else {
    rl.output.write(text);
  }
};

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.stdoutMuted = false;
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    rl.stdoutMuted = hidden; // set after the question text has been printed
  });
}

async function main() {
  try {
    const username = (await ask("Admin name: ")).trim();
    const password = await ask(
      "Password or PIN (at least 8 characters): ",
      true,
    );
    const again = await ask("Type the password again: ", true);

    if (username.length < 3 || username.length > 50) {
      console.log("The admin name must be between 3 and 50 characters.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      console.log("The password must be between 8 and 72 characters.");
      return;
    }
    if (password !== again) {
      console.log("The two passwords are not the same. Nothing was saved.");
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [rows] = await db.query("SELECT id FROM admins WHERE username = ?", [
      username,
    ]);

    if (rows.length > 0) {
      await db.query("UPDATE admins SET password_hash = ? WHERE id = ?", [
        passwordHash,
        rows[0].id,
      ]);
      console.log(`Password updated for admin "${username}".`);
    } else {
      await db.query(
        "INSERT INTO admins (username, password_hash) VALUES (?, ?)",
        [username, passwordHash],
      );
      console.log(
        `Admin "${username}" created. You can now log in on admin.html.`,
      );
    }
  } catch (error) {
    console.error("Could not save the admin:", error.message);
  } finally {
    rl.close();
    await db.end();
  }
}

main();
