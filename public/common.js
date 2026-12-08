// Stops text from the database being treated as HTML code
function escapeHTML(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Builds the HTML for one software card.
// Used by the home page (search results) and by the category page.
function softwareCardHTML(item) {
  return `
    <div class="software-card">
      <div class="actions">
        <img src="${escapeHTML(item.icon_path)}" alt="${escapeHTML(item.name)}">
        <h3>${escapeHTML(item.name)}</h3>
        <p>${escapeHTML(item.description)}</p>
        <a class="download-btn" href="/api/download/${encodeURIComponent(item.id)}" download>Download</a>
      </div>
    </div>
  `;
}
