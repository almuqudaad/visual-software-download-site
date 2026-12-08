// The address looks like category.html?c=developers, so "developers" is the slug
const slug = new URLSearchParams(window.location.search).get("c");

const softwareGrid = document.querySelector(".quick-ctn");
const categoryTitle = document.getElementById("categoryTitle");
const categoryDescription = document.getElementById("categoryDescription");
const categoryCount = document.getElementById("categoryCount");

// The Sort and View bar (see explorer.js)
let currentSoftware = null;
const explorer = createExplorerBar({
  mount: document.getElementById("explorerBar"),
  container: softwareGrid,
  storageKey: "softhub.view.category",
  sortOptions: [SORT_BY.name, SORT_BY.date],
  onChange: showSoftware,
});

function showSoftware() {
  if (!currentSoftware) return;
  softwareGrid.innerHTML =
    currentSoftware.length === 0
      ? "<p>No software in this category yet.</p>"
      : explorer.sort(currentSoftware).map(softwareCardHTML).join("");
}

function showNotFound() {
  document.title = "Category not found | Soft-Hub";
  categoryTitle.textContent = "Category not found";
  categoryDescription.textContent = "";
  categoryCount.textContent = "";
  softwareGrid.innerHTML = `<p><a href="index.html">Go back to the home page</a></p>`;
}

async function loadCategoryPage() {
  if (!slug) {
    showNotFound();
    return;
  }

  softwareGrid.innerHTML = `<div class="loader"></div>`;

  try {
    // Ask for the category details and its software at the same time
    const [categoryResponse, softwareResponse] = await Promise.all([
      fetch("/api/categories"),
      fetch("/api/software?category=" + encodeURIComponent(slug)),
    ]);
    if (!categoryResponse.ok || !softwareResponse.ok) {
      throw new Error("Server error");
    }

    const categories = await categoryResponse.json();
    const software = await softwareResponse.json();

    const category = categories.find((item) => item.slug === slug);
    if (!category) {
      showNotFound();
      return;
    }

    document.title = category.name + " | Soft-Hub";
    categoryTitle.textContent = category.name;
    categoryDescription.textContent = category.description || "";
    categoryCount.textContent =
      software.length +
      (software.length === 1 ? " application" : " applications");

    currentSoftware = software;
    showSoftware();
  } catch (error) {
    console.error(error);
    softwareGrid.innerHTML =
      "<p>Could not load the software. Please try again later.</p>";
  }
}

loadCategoryPage();