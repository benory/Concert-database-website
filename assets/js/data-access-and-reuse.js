(function () {
  "use strict";
  const contents = document.querySelector(".reuse-contents");
  if (!contents) return;
  const toggle = contents.querySelector(".reuse-toc-toggle");
  const links = Array.from(contents.querySelectorAll('a[href^="#"]'));
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  const mobile = matchMedia("(max-width: 768px)");
  let frame;
  function setOpen(open) {
    contents.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector("span").textContent = open ? "−" : "+";
  }
  function updateCurrent() {
    frame = null;
    let current = 0;
    sections.forEach((section, index) => {
      if (section && section.getBoundingClientRect().top <= 36) current = index;
    });
    links.forEach((link, index) => {
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(updateCurrent);
  }
  contents.classList.add("is-ready");
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  contents.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    if (mobile.matches) setOpen(false);
    document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
  });
  sections.forEach(section => { if (section) section.tabIndex = -1; });
  mobile.addEventListener("change", () => { setOpen(false); schedule(); });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", schedule);
  document.fonts.ready.then(schedule);
  updateCurrent();
}());
