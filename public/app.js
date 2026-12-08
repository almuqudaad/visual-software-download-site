const search = document.querySelector(".search");
const softwareGrid = document.querySelector(".quick-ctn");
const button = document.querySelector(".search-icon");
const resultCount = document.querySelector(".resultCount");

// Filled with data from MySQL when the page loads
let categoryList = [];
let softwareList = [];

// Get the categories and the software from the server
async function loadData() {
  showLoading();

  try {
    // Ask for both lists at the same time
    const [categoryResponse, softwareResponse] = await Promise.all([
      fetch("/api/categories"),
      fetch("/api/software"),
    ]);
    if (!categoryResponse.ok || !softwareResponse.ok) {
      throw new Error("Server error");
    }

    categoryList = await categoryResponse.json();
    softwareList = await softwareResponse.json();

    displayCategories();
  } catch (error) {
    console.error(error);
    softwareGrid.innerHTML =
      "<p>Could not load the store. Please try again later.</p>";
  }
}

// Positions of the file previews inside a folder: [left in px, tilt in degrees]
const FILE_SLOTS = {
  1: [[44, 0]],
  2: [[26, -6], [62, 6]],
  3: [[14, -8], [44, 0], [74, 8]],
};

// Builds one folder. The software icons show as "files" sticking out of it.
// An empty category has no files, so it shows an empty folder.
function folderHTML(category) {
  const files = softwareList
    .filter((item) => item.category === category.name)
    .slice(0, 3);
  const slots = FILE_SLOTS[files.length] || [];

  const filesHTML = files
    .map(
      (item, i) => `
        <span class="folder-file" style="--x:${slots[i][0]}px; --r:${slots[i][1]}deg">
          <img src="${escapeHTML(item.icon_path)}" alt="">
        </span>`,
    )
    .join("");

  const count = Number(category.software_count);

  return `
    <a class="folder-card ${files.length === 0 ? "is-empty" : ""}"
       href="category.html?c=${encodeURIComponent(category.slug)}"
       title="${escapeHTML(category.description)}">
      <div class="folder" aria-hidden="true">
        <span class="folder-back"></span>
        <span class="folder-files">${filesHTML}</span>
        <span class="folder-front"></span>
      </div>
      <h3>${escapeHTML(category.name)}</h3>
      <p class="card-count">${count} software</p>
    </a>
  `;
}

// Default view: one folder per category. Clicking a folder opens its page.
function displayCategories() {
  resultCount.textContent = "";

  if (categoryList.length === 0) {
    softwareGrid.innerHTML = "<p>No categories yet.</p>";
    return;
  }

  softwareGrid.innerHTML = categoryList.map(folderHTML).join("");
}

// Search view: show the software that matches what the user typed
function displaySoftware(software) {
  if (software.length === 0) {
    softwareGrid.innerHTML = "<p>No software found. Try another name.</p>";
  } else {
    softwareGrid.innerHTML = software.map(softwareCardHTML).join("");
  }

  resultCount.textContent = `Items found: ${software.length} applications`;
}

// Holds the waiting timer, so we can cancel it if the user keeps typing
let searchTimer;

// Replaces the cards with a spinning loader
function showLoading() {
  softwareGrid.innerHTML = `<div class="loader"></div>`;
  resultCount.textContent = "";
}

function filterSoftware() {
  clearTimeout(searchTimer);

  const searchValue = search.value.toLowerCase().trim();

  // Empty search box: go back to the category cards
  if (searchValue === "") {
    displayCategories();
    return;
  }

  showLoading();

  // Wait 2 seconds, then show the results
  searchTimer = setTimeout(() => {
    const filteredSoftware = softwareList.filter((item) => {
      return (
        item.name.toLowerCase().includes(searchValue) ||
        item.category.toLowerCase().includes(searchValue)
      );
    });

    displaySoftware(filteredSoftware);
  }, 2000);
}

search.addEventListener("input", filterSoftware);
button.addEventListener("click", filterSoftware);

loadData();