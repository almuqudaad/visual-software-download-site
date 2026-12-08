const mysql = require("mysql2/promise");

// Connection to your MySQL database (the one made in Workbench).
// Both server.js and create-admin.js use this file.
module.exports = mysql.createPool({
  host: "localhost",
  user: "root",
  password: "XXXX", // <-- put your real MySQL password here
  database: "soft_hub",
});
