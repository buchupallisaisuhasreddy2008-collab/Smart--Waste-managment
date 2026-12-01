const form = document.getElementById("loginForm");
const nameField = document.getElementById("nameField");
const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const message = document.getElementById("message");
const submitButton = document.getElementById("submitButton");
const switchModeButton = document.getElementById("switchMode");
let isRegisterMode = false;

function setMode(register) {
  isRegisterMode = register;
  nameField.hidden = !register;
  nameInput.required = register;
  passwordInput.autocomplete = register ? "new-password" : "current-password";
  document.getElementById("formEyebrow").textContent = register ? "JOIN THE COMMUNITY" : "WELCOME BACK";
  document.getElementById("formTitle").textContent = register ? "Create your account" : "Sign in to your account";
  document.getElementById("formSubtitle").textContent = register ? "Create a resident account to get started." : "Continue to your Smart Waste dashboard.";
  submitButton.innerHTML = register ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  document.getElementById("switchText").textContent = register ? "Already have an account?" : "New to Smart Waste?";
  switchModeButton.textContent = register ? "Sign in" : "Create an account";
  message.textContent = "";
  message.className = "message";
}

switchModeButton.addEventListener("click", () => setMode(!isRegisterMode));

form.addEventListener("submit", async event => {
  event.preventDefault();
  message.textContent = "";
  message.className = "message";
  const payload = { email: emailInput.value.trim(), password: passwordInput.value };
  if (isRegisterMode) payload.name = nameInput.value.trim();

  submitButton.disabled = true;
  submitButton.textContent = isRegisterMode ? "Creating account..." : "Signing in...";

  try {
    const response = await fetch(isRegisterMode ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Something went wrong.");
    message.textContent = "Success. Opening your dashboard...";
    message.classList.add("success");
    window.location.href = "/";
  } catch (error) {
    message.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = isRegisterMode ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  }
});
