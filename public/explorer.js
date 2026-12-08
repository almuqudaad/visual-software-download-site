// =====================================================
// Soft-Hub: Windows 11 style "Sort" and "View" bar
// Used by the home page, the category page and the admin page.
// =====================================================

const EXPLORER_VIEWS = [
  { id: "xl", label: "Extra large icons" },
  { id: "large", label: "Large icons" },
  { id: "medium", label: "Medium icons" },
  { id: "small", label: "Small icons" },
  { id: "list", label: "List" },
  { id: "details", label: "Details" },
];

function nameCompare(a, b) {
  return String(a.name).localeCompare(String(b.name), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

// Ways to sort. Each one compares two items in ascending order.
// "Date added" uses the id: a bigger id means it was added later.
const SORT_BY = {
  name: { id: "name", label: "Name", compare: nameCompare },
  date: {
    id: "date",
    label: "Date added",
    compare: (a, b) => Number(a.id) - Number(b.id),
  },
  category: {
    id: "category",
    label: "Category",
    compare: (a, b) =>
      String(a.category).localeCompare(String(b.category), undefined, {
        sensitivity: "base",
      }),
  },
  count: {
    id: "count",
    label: "Number of software",
    compare: (a, b) => Number(a.software_count) - Number(b.software_count),
  },
};

// mount     : the empty <div> where the bar is drawn
// container : the element that holds the cards or rows (gets class view-xxx)
// storageKey: where the choice is remembered in this browser
function createExplorerBar({
  mount,
  container,
  storageKey,
  sortOptions,
  defaultView = "large",
  onChange,
}) {
  let options = sortOptions;

  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch (error) {
    saved = {};
  }

  const state = {
    sort: options.some((o) => o.id === saved.sort) ? saved.sort : options[0].id,
    dir: saved.dir === "desc" ? "desc" : "asc",
    view: EXPLORER_VIEWS.some((v) => v.id === saved.view)
      ? saved.view
      : defaultView,
  };

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
      /* private mode: the choice just isn't remembered */
    }
  }

  function applyView() {
    EXPLORER_VIEWS.forEach((v) => container.classList.remove("view-" + v.id));
    container.classList.add("view-" + state.view);
  }

  function itemHTML(kind, value, label, checked) {
    return `<button type="button" class="explorer-item" role="menuitemradio"
              aria-checked="${checked}" data-kind="${kind}" data-value="${value}">
              <span class="dot"></span>${label}</button>`;
  }

  function render() {
    const sortItems =
      options.map((o) => itemHTML("sort", o.id, o.label, state.sort === o.id)).join("") +
      `<div class="explorer-sep"></div>` +
      itemHTML("dir", "asc", "Ascending", state.dir === "asc") +
      itemHTML("dir", "desc", "Descending", state.dir === "desc");

    const viewItems = EXPLORER_VIEWS.map((v) =>
      itemHTML("view", v.id, v.label, state.view === v.id),
    ).join("");

    mount.innerHTML = `
      <div class="explorer-bar">
        <div class="explorer-menu">
          <button type="button" class="explorer-btn" data-menu="sort"
                  aria-haspopup="menu" aria-expanded="false">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                 stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5"/></svg>
            Sort <span aria-hidden="true">&#9662;</span>
          </button>
          <div class="explorer-pop" role="menu" hidden>${sortItems}</div>
        </div>
        <div class="explorer-menu">
          <button type="button" class="explorer-btn" data-menu="view"
                  aria-haspopup="menu" aria-expanded="false">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                 stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">
              <rect x="2.5" y="3" width="11" height="10" rx="1.5"/></svg>
            View <span aria-hidden="true">&#9662;</span>
          </button>
          <div class="explorer-pop" role="menu" hidden>${viewItems}</div>
        </div>
      </div>`;
  }

  function closeAll() {
    mount.querySelectorAll(".explorer-pop").forEach((p) => (p.hidden = true));
    mount
      .querySelectorAll(".explorer-btn")
      .forEach((b) => b.setAttribute("aria-expanded", "false"));
  }

  mount.addEventListener("click", (event) => {
    const menuButton = event.target.closest(".explorer-btn");
    if (menuButton) {
      const pop = menuButton.nextElementSibling;
      const willOpen = pop.hidden;
      closeAll();
      if (willOpen) {
        pop.hidden = false;
        menuButton.setAttribute("aria-expanded", "true");
      }
      return;
    }

    const item = event.target.closest(".explorer-item");
    if (!item) return;

    const { kind, value } = item.dataset;
    if (kind === "sort") state.sort = value;
    if (kind === "dir") state.dir = value;
    if (kind === "view") state.view = value;

    save();
    render(); // draws the menus closed, with the new dots
    applyView();
    if (onChange) onChange(state);
  });

  // Click outside or press Escape: close the open menu
  document.addEventListener("click", (event) => {
    if (!mount.contains(event.target)) closeAll();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
  });

  render();
  applyView();

  return {
    state,

    // Returns a sorted copy of the list, using the chosen sort and direction
    sort(list) {
      const option = options.find((o) => o.id === state.sort) || options[0];
      const sign = state.dir === "desc" ? -1 : 1;
      return [...list].sort(
        (a, b) => sign * option.compare(a, b) || nameCompare(a, b),
      );
    },

    // Different things can be sorted in different ways (folders or software)
    setSortOptions(newOptions) {
      if (newOptions === options) return;
      options = newOptions;
      if (!options.some((o) => o.id === state.sort)) state.sort = options[0].id;
      render();
    },
  };
}