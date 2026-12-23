"use strict";

(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const cards = [...document.querySelectorAll(".stat")];
  let opened = null;

  function showInfo(card, show) {
    card.querySelector(".stat-info").hidden = !show;
    card.querySelector(".stat-touch").setAttribute("aria-expanded", String(show));
    card.classList.toggle("is-open", show);
    opened = show ? card : null;
  }

  for (const card of cards) {
    const hit = card.querySelector(".stat-touch");
    const flow = card.querySelector(".glass-flow");
    let spring = null;
    let reflection = null;
    let dx = 0;
    let dy = 0;
    let pressed = false;
    let pointer = null;

    function press(event) {
      if (pressed || reduced.matches) return;
      pressed = true;
      if (event.type === "pointerdown") {
        const rect = card.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        dx = (x - .5) * 10;
        dy = (y - .5) * 14;
        card.style.setProperty("--glint-x", 100 * x + "%");
        card.style.setProperty("--glint-y", 100 * y + "%");
        card.style.setProperty("--surface-x", 100 * (.1875 + x * .625) + "%");
        card.style.setProperty("--surface-y", 100 * (.1875 + y * .625) + "%");
        pointer = event.pointerId;
        hit.setPointerCapture(pointer);
      } else {
        dx = dy = 0;
        card.style.setProperty("--glint-x", "50%");
        card.style.setProperty("--glint-y", "50%");
      }
      const from = getComputedStyle(card).transform;
      spring?.cancel();
      card.setAttribute("data-touching", "");
      reflection?.cancel();
      spring = card.animate([
        {transform: from},
        {transform: `translate(${dx * .45}px,${dy * .33 + 1}px) scale(.971,.943)`}
      ], {duration: 100, easing: "cubic-bezier(.15,.86,.28,1)", fill: "forwards"});
      reflection = flow.animate([
        {opacity: .15, transform: "scale(1.09,.91)"},
        {opacity: .9, transform: "scale(1,.99)"}
      ], {duration: 130, easing: "ease-out", fill: "forwards"});
    }

    function release(event) {
      if (!pressed || (event.pointerId != null && pointer !== event.pointerId)) return;
      pressed = false;
      pointer = null;
      const from = getComputedStyle(card).transform;
      spring?.cancel();
      const glow = getComputedStyle(flow).opacity;
      reflection?.cancel();
      card.removeAttribute("data-touching");
      if (!reduced.matches) {
        const rest = getComputedStyle(card).transform;
        spring = card.animate([
          {transform: from},
          {transform: `translate(${-dx * .26}px,${-dy * .2}px) scale(1.016,1.035)`, offset: .44},
          {transform: "translateY(1px) scale(.997,.988)", offset: .71},
          {transform: "scale(1.002,1.005)", offset: .86},
          {transform: rest}
        ], {duration: 390, easing: "cubic-bezier(.19,.64,.36,1)"});
        reflection = flow.animate([
          {opacity: glow, transform: "scale(1,.99)"},
          {opacity: .7, transform: `translate(${-dx * .5}px,${-dy * .5}px) scale(1.13,1.04)`, offset: .39},
          {opacity: 0, transform: "scale(1.22,1.09)"}
        ], {duration: 420, easing: "ease-out"});
      }
    }

    hit.addEventListener("pointerdown", event => {
      if (event.isPrimary && event.button === 0) press(event);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
      hit.addEventListener(type, release);
    }
    hit.addEventListener("keydown", event => {
      if (!event.repeat && (event.key === " " || event.key === "Enter")) press(event);
    });
    hit.addEventListener("keyup", event => {
      if (event.key === " " || event.key === "Enter") release(event);
    });
    hit.addEventListener("click", () => {
      const show = opened !== card;
      if (opened) showInfo(opened, false);
      if (show) showInfo(card, true);
    });
    hit.addEventListener("blur", () => {
      if (opened === card) showInfo(card, false);
    });
  }

  document.addEventListener("pointerdown", event => {
    if (opened && !opened.contains(event.target)) showInfo(opened, false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && opened) showInfo(opened, false);
  });
})();

if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
  for (const panel of document.querySelectorAll(".panel")) {
    panel.addEventListener("pointerdown", event => {
      const rect = panel.getBoundingClientRect();
      panel.style.setProperty("--panel-x", (100 * (event.clientX - rect.left) / rect.width) + "%");
    }, {passive: true});
  }
}
