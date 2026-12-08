// Soft-Hub Admin page: login, add category, add software, delete software

const loginCard = document.getElementById("loginCard");
const loginMessage = document.getElementById("loginMessage");
const adminNameInput = document.getElementById("adminName");
const adminPasswordInput = document.getElementById("adminPassword");
const adminPanel = document.getElementById("adminPanel");
const logoutButton = document.getElementById("logoutButton");

const categoryForm = document.getElementById("categoryForm");
const categoryMessage = document.getElementById("categoryMessage");
const form = document.getElementById("uploadForm");
const message = document.getElementById("message");
const categorySelect = document.getElementById("categorySelect");
const itemsDiv = document.getElementById("softwareItems");

// The Sort and View bar (see explorer.js). "List" is the original look.
let adminItems = [];
const explorer = createExplorerBar({
  mount: document.getElementById("adminExplorerBar"),
  container: itemsDiv,
  storageKey: "softhub.view.admin",
  sortOptions: [SORT_BY.name, SORT_BY.category, SORT_BY.date],
  defaultView: "list",
  onChange: renderItems,
});

// ===== Show the login card or the admin panel =====
function showLogin(note = "") {
  adminPanel.hidden = true;
  loginCard.hidden = false;
  loginMessage.textContent = note;
}

function showPanel() {
  loginCard.hidden = true;
  adminPanel.hidden = false;
  loadCategories();
  loadItems();
}

// If the server says 401 (not logged in), go back to the login card.
// This also happens after you restart the server, because logins are
// kept in the server's memory.
function sessionExpired(response) {
  if (response.status === 401) {
    showLogin("Your session ended. Please log in again.");
    return true;
  }
  return false;
}

// When the page opens, ask the server if the admin is already logged in
async function checkAdmin() {
  try {
    const response = await fetch("/api/admin/me");
    const data = await response.json();
    if (data.isAdmin) {
      showPanel();
    } else {
      showLogin();
    }
  } catch (error) {
    showLogin("Could not reach the server. Is it running?");
  }
}

loginCard.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginMessage.textContent = "Please wait...";

  try {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: adminNameInput.value,
        password: adminPasswordInput.value,
      }),
    });
    const result = await response.json();

    if (!response.ok) {
      loginMessage.textContent = result.message;
      return;
    }

    loginCard.reset();
    showPanel();
  } catch (error) {
    loginMessage.textContent = "Something went wrong. Is the server running?";
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await fetch("/api/admin/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }
  showLogin("You have been logged out.");
});

// ===== Admin panel =====

// Fills the category drop-down from the database
async function loadCategories() {
  try {
    const response = await fetch("/api/categories");
    const categories = await response.json();

    categorySelect.innerHTML = "";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a category";
    categorySelect.appendChild(placeholder);

    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      categorySelect.appendChild(option);
    });
  } catch (error) {
    categorySelect.innerHTML = "<option value=''>Could not load</option>";
  }
}

// Gets the list from the server, then draws it
async function loadItems() {
  try {
    const response = await fetch("/api/software");
    adminItems = await response.json();
    renderItems();
  } catch (error) {
    itemsDiv.textContent = "Could not load the list.";
  }
}

// Draws the list in the chosen sort order, with a Delete button each
function renderItems() {
  itemsDiv.innerHTML = "";

  if (adminItems.length === 0) {
    itemsDiv.textContent = "No software yet.";
    return;
  }

  explorer.sort(adminItems).forEach((item) => {
    const row = document.createElement("div");
    row.className = "item";

    const icon = document.createElement("img");
    icon.src = item.icon_path;
    icon.alt = item.name;

    // textContent is safe: it never treats text as HTML
    const info = document.createElement("div");
    info.className = "info";
    info.textContent = item.name;

    const categoryLabel = document.createElement("small");
    categoryLabel.textContent = item.category;
    info.appendChild(categoryLabel);

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "Delete";
    deleteButton.className = "btn delete-btn";
    deleteButton.addEventListener("click", () => deleteItem(item));

    row.append(icon, info, deleteButton);
    itemsDiv.appendChild(row);
  });
}

async function deleteItem(item) {
  const sure = confirm(
    `Delete "${item.name}"? Its icon and download file will be removed permanently.`,
  );
  if (!sure) return;

  try {
    const response = await fetch(`/api/software/${item.id}`, {
      method: "DELETE",
    });
    if (sessionExpired(response)) return;

    const result = await response.json();
    alert(result.message);
    if (response.ok) loadItems();
  } catch (error) {
    alert("Something went wrong. Is the server running?");
  }
}

// Add a category
categoryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  categoryMessage.textContent = "Uploading... please wait";

  try {
    const response = await fetch("/api/categories", {
      method: "POST",
      body: new FormData(categoryForm),
    });
    if (sessionExpired(response)) return;

    const result = await response.json();
    categoryMessage.textContent = result.message;
    if (response.ok) {
      categoryForm.reset();
      loadCategories();
    }
  } catch (error) {
    categoryMessage.textContent =
      "Something went wrong. Is the server running?";
  }
});

// Add a software
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Uploading... please wait";

  try {
    const response = await fetch("/api/software", {
      method: "POST",
      body: new FormData(form),
    });
    if (sessionExpired(response)) return;

    const result = await response.json();
    message.textContent = result.message;
    if (response.ok) {
      form.reset();
      loadItems();
    }
  } catch (error) {
    message.textContent = "Something went wrong. Is the server running?";
  }
});

checkAdmin();