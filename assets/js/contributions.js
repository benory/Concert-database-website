(function () {
  "use strict";
  const opener = document.querySelector("[data-open-contribution]");
  const dialog = document.getElementById("contribution-dialog");
  if (!opener || !dialog) return;
  const form = dialog.querySelector("form");
  const close = dialog.querySelector("[data-contribution-close]");
  const submit = form.querySelector("[type=submit]");
  const status = dialog.querySelector(".contribution-status");
  const challenge = dialog.querySelector("[data-contribution-turnstile]");
  const limit = 15 * 1024 * 1024;
  let widget;
  let token = "";
  let pending = false;
  let opening = 0;
  let submissionId;
  let scriptPromise;

  function message(text = "", error = false) {
    status.textContent = text;
    status.classList.toggle("is-error", error);
  }
  function updateToken(value = "") {
    token = value;
    submit.disabled = pending || !token;
  }
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      function failed() { script.remove(); scriptPromise = undefined; reject(new Error("Verification unavailable")); }
      script.onload = () => window.turnstile ? resolve(window.turnstile) : failed();
      script.onerror = failed;
      document.head.append(script);
    });
    return scriptPromise;
  }
  opener.addEventListener("click", async () => {
    const version = ++opening;
    if (dialog.open) return;
    form.reset();
    form.hidden = false;
    submissionId = window.crypto.randomUUID();
    updateToken();
    dialog.showModal();
    document.documentElement.classList.add("contribution-dialog-open");
    document.getElementById("person-preview")?.setAttribute("hidden", "");
    if (!dialog.dataset.workerUrl) {
      message("Online submissions are not available yet. Please email concertsdatabase@gmail.com.", true);
      return;
    }
    message("Loading verification…");
    try {
      const turnstile = await loadTurnstile();
      if (!dialog.open || version !== opening) return;
      message();
      widget = turnstile.render(challenge, {
        sitekey: dialog.dataset.sitekey,
        action: "concert-contribution",
        "response-field": false,
        size: challenge.clientWidth < 300 ? "compact" : "normal",
        callback: value => { updateToken(value); message(); },
        "expired-callback": () => updateToken(),
        "error-callback": () => { updateToken(); if (!pending) message("Verification could not load. Close and reopen the form to try again.", true); },
      });
    } catch { if (dialog.open && version === opening) message("Verification could not load. Close and reopen the form to try again.", true); }
  });
  function closeDialog() { if (!pending) dialog.close(); }
  close.addEventListener("click", closeDialog);
  dialog.addEventListener("cancel", event => { if (pending) event.preventDefault(); });
  dialog.addEventListener("click", event => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) closeDialog();
  });
  dialog.addEventListener("close", () => {
    opening++;
    if (widget !== undefined) window.turnstile.remove(widget);
    widget = undefined;
    updateToken();
    document.documentElement.classList.remove("contribution-dialog-open");
    const focusTarget = opener.getClientRects().length ? opener : document.querySelector(".nav-toggle");
    focusTarget?.focus({ preventScroll: true });
  });
  form.addEventListener("input", () => { if (!pending) submissionId = window.crypto.randomUUID(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (pending || !token || !form.reportValidity()) return;
    const files = [...form.elements.files.files];
    if (!files.length || files.length > 5 || files.some(file => !file.size) || files.reduce((total, file) => total + file.size, 0) > limit) {
      message("Choose 1–5 nonempty files, no more than 15 MB in total.", true);
      form.elements.files.focus();
      return;
    }
    if (files.some(file => !/\.(jpe?g|png|webp|pdf)$/i.test(file.name))) {
      message("Please use JPG, PNG, WebP, or PDF files.", true);
      return;
    }
    const data = new FormData(form);
    for (const name of ["program_name", "program_date", "archival_source", "name", "email"]) {
      if (!String(data.get(name) || "").trim()) { message("Please complete all required fields.", true); form.elements[name].focus(); return; }
    }
    data.set("submission_id", submissionId);
    data.set("cf-turnstile-response", token);
    pending = true;
    close.disabled = true;
    updateToken(token);
    message("Uploading and sending your program…");
    try {
      const response = await fetch(dialog.dataset.workerUrl, { method: "POST", body: data, signal: AbortSignal.timeout(90000) });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error(result.error || "Your program could not be sent. Please try again.");
      form.reset();
      form.hidden = true;
      message("Thank you. Your program has been sent to the project for review.");
    } catch (error) {
      message(error.name === "TimeoutError" ? "Sending took too long. Please try again with the same files." : (error.message || "Your program could not be sent. Please try again."), true);
    } finally {
      pending = false;
      close.disabled = false;
      updateToken();
      if (widget !== undefined && !form.hidden) window.turnstile.reset(widget);
      if (form.hidden) close.focus();
    }
  });
}());
