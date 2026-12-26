export const setupPageHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NTS Pokédex — First admin setup</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #101114; color: #e6e8ea; font-family: system-ui, sans-serif; }
  main { width: min(420px, 92vw); background: #1a1d20; border: 1px solid #2b3035; border-radius: 12px; padding: 24px; }
  h1 { font-size: 1.25rem; margin: 0 0 8px; }
  p { color: #9aa4ad; font-size: 0.9rem; line-height: 1.4; }
  label { display: grid; gap: 6px; margin-top: 14px; font-size: 0.9rem; }
  input { background: #101114; color: #e6e8ea; border: 1px solid #2b3035; border-radius: 8px; padding: 10px 12px; min-height: 40px; font: inherit; }
  button { margin-top: 20px; width: 100%; min-height: 44px; border: 0; border-radius: 8px; background: #3b82f6; color: white; font: inherit; font-weight: 600; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: default; }
  #status { margin-top: 14px; min-height: 1.2em; font-size: 0.9rem; }
  #status.error { color: #f87171; }
  #status.ok { color: #4ade80; }
</style>
</head>
<body>
<main>
  <h1>First admin setup</h1>
  <p>Enter the one-time code printed in the server logs, then choose the admin username and password.</p>
  <form id="setup-form">
    <label>Setup code<input name="code" autocomplete="one-time-code" required></label>
    <label>Username<input name="username" autocomplete="username" required minlength="3" maxlength="30"></label>
    <label>Email (optional)<input name="email" type="email" autocomplete="email"></label>
    <label>Password<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
    <button type="submit">Create admin account</button>
  </form>
  <p id="status" role="status"></p>
</main>
<script>
  const form = document.getElementById("setup-form");
  const status = document.getElementById("status");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.className = "";
    status.textContent = "Creating admin…";
    const data = new FormData(form);
    const body = {
      code: String(data.get("code") || ""),
      username: String(data.get("username") || ""),
      password: String(data.get("password") || ""),
    };
    const email = String(data.get("email") || "").trim();
    if (email) body.email = email;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const response = await fetch("/api/v1/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        status.className = "error";
        status.textContent = result.message || "Setup failed";
        return;
      }
      status.className = "ok";
      status.textContent = "Admin account created. You can sign in from the app or PWA.";
      form.reset();
    } catch (error) {
      status.className = "error";
      status.textContent = "Network error";
    } finally {
      button.disabled = false;
    }
  });
</script>
</body>
</html>
`;
