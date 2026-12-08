// ===== Hamburger menu =====
const menuButton = document.getElementById("menuButton");
const sideMenu = document.getElementById("sideMenu");
const menuOverlay = document.getElementById("menuOverlay");
const closeMenuButton = document.getElementById("closeMenu");

function openMenu() {
  sideMenu.classList.add("open");
  menuOverlay.classList.add("open");
  menuButton.setAttribute("aria-expanded", "true");
}

function closeMenu() {
  sideMenu.classList.remove("open");
  menuOverlay.classList.remove("open");
  menuButton.setAttribute("aria-expanded", "false");
}

menuButton.addEventListener("click", openMenu);
closeMenuButton.addEventListener("click", closeMenu);
menuOverlay.addEventListener("click", closeMenu);

// ===== Sign in window =====
const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authSubmit = document.getElementById("authSubmit");
const authMessage = document.getElementById("authMessage");
const nameField = document.getElementById("nameField");
const nameInput = document.getElementById("nameInput");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const switchText = document.getElementById("switchText");
const switchButton = document.getElementById("switchButton");

// The window has two modes: "signin" and "register"
let mode = "signin";

function setMode(newMode) {
  mode = newMode;
  const isRegister = mode === "register";

  authTitle.textContent = isRegister ? "Create account" : "Sign in";
  authSubmit.textContent = isRegister ? "Create account" : "Sign in";
  nameField.hidden = !isRegister;
  nameInput.required = isRegister;
  switchText.textContent = isRegister
    ? "Already have an account?"
    : "No account yet?";
  switchButton.textContent = isRegister ? "Sign in" : "Create one";
  passwordInput.autocomplete = isRegister ? "new-password" : "current-password";
  authMessage.textContent = "";
}

function openModal(newMode = "signin", note = "") {
  setMode(newMode);
  authMessage.textContent = note;
  authModal.classList.add("open");
}

function closeModal() {
  authModal.classList.remove("open");
  authForm.reset();
}

document.getElementById("closeModal").addEventListener("click", closeModal);
switchButton.addEventListener("click", () =>
  setMode(mode === "signin" ? "register" : "signin"),
);

// Clicking the dark area outside the white box closes the window
authModal.addEventListener("click", (event) => {
  if (event.target === authModal) closeModal();
});

// Escape closes whatever is open
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeMenu();
  }
});

// ===== Who is signed in? =====
const signInButton = document.getElementById("signInButton");
const userArea = document.getElementById("userArea");
const welcomeText = document.getElementById("welcomeText");
const signOutButton = document.getElementById("signOutButton");

let currentUser = null; // null means nobody is signed in

function updateNav() {
  signInButton.hidden = currentUser !== null;
  userArea.hidden = currentUser === null;
  welcomeText.textContent = currentUser ? "Hi, " + currentUser : "";
}

// Ask the server if a session already exists (for example after a page refresh)
async function checkSignIn() {
  try {
    const response = await fetch("/api/me");
    const data = await response.json();
    currentUser = data.signedIn ? data.name : null;
  } catch (error) {
    currentUser = null;
  }
  updateNav();
}

signInButton.addEventListener("click", () => openModal("signin"));

signOutButton.addEventListener("click", async () => {
  try {
    await fetch("/api/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }
  currentUser = null;
  updateNav();
});

// ===== Send the form to the server =====
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  authMessage.textContent = "Please wait...";

  const body = { email: emailInput.value, password: passwordInput.value };
  if (mode === "register") body.name = nameInput.value;

  try {
    const response = await fetch(
      mode === "register" ? "/api/register" : "/api/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const data = await response.json();

    if (!response.ok) {
      authMessage.textContent = data.message;
      return;
    }

    currentUser = data.name;
    updateNav();
    closeModal();
  } catch (error) {
    authMessage.textContent = "Something went wrong. Is the server running?";
  }
});

// ===== Extra service: downloads need a sign-in =====
// The cards are created by app.js, so we listen on their container
const cardsArea = document.querySelector(".quick-ctn");

cardsArea.addEventListener("click", (event) => {
  const downloadLink = event.target.closest(".download-btn");

  if (downloadLink && currentUser === null) {
    // Stop the download and ask the user to sign in first
    event.preventDefault();
    openModal("signin", "Please sign in to download software.");
  }
});

checkSignIn();
