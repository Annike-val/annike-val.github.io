(() => {
  "use strict";

  const rack = document.querySelector("#papers.paper-rack");
  if (!rack) return;
  const stage = rack.querySelector(".rack-stage");
  const hardware = rack.querySelector(".rack-hardware");
  const controls = rack.querySelector(".rack-controls");
  const status = rack.querySelector("[data-paper-status]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const cards = Array.from(stage.querySelectorAll(".rack-hanger"), element => {
    const link = element.querySelector(".rack-sheet");
    const name = element.querySelector("h3").textContent;
    const select = document.createElement("button");
    select.type = "button";
    select.className = "rack-select";
    select.setAttribute("aria-label", "Select " + name);
    element.append(select);
    if (link.hasAttribute("href")) {
      link.setAttribute("aria-label", "Read " + name + ": " + link.querySelector(".rack-full-title").textContent + " on arXiv (opens in new tab)");
    }
    return { element, link, name, select };
  });
  if (cards.length < 2) return;

  let position = 0;
  let destination = 0;
  let active = 0;
  let railWidth = 0;
  let railHeight = 0;
  let animation = 0;
  let idleFrame = 0;
  let idleTime = 0;
  let lastTick = 0;
  let inView = false;
  let hoverSpeed = 1;
  let orbitSpeed = 1;
  let drag = null;
  let suppressClickUntil = 0;
  const count = cards.length;
  const wrap = index => (index % count + count) % count;
  const canAnimate = () => {
    const setting = document.documentElement.dataset.motion;
    return setting ? setting === "on" : !reducedMotion.matches;
  };

  function layout() {
    cards.forEach(({ element }, index) => {
      const angle = (index - position) * 2 * Math.PI / count;
      const side = Math.sin(angle);
      const depth = Math.cos(angle);
      // Keep the foremost card in focus throughout its readable part of the orbit.
      const distance = Math.max(0, (.78 - depth) / 1.78);
      element.style.setProperty("--rack-distance", distance.toFixed(2));
      const x = railWidth * .375 * side;
      const y = railHeight * (78 + 37 * depth) / 150;
      const scale = .83 + .17 * depth;
      const yaw = side * -30;
      const sway = canAnimate() ? 1.05 * Math.sin(idleTime / 1550 + index * 1.37) : 0;
      const tilt = side * 3.4 + sway;
      element.style.transform = 'translate(calc(-50% + ' + x + 'px),' + y + 'px) perspective(800px) rotateY(' + yaw + 'deg) rotateZ(' + tilt + 'deg) scale(' + scale + ')';
      element.style.zIndex = String(10 + Math.round((depth + 1) * 100));
    });
  }

  function measure() {
    railWidth = stage.clientWidth;
    railHeight = hardware.getBoundingClientRect().height;
    const cardHeight = Math.max(...cards.map(card => card.element.offsetHeight));
    stage.style.height = Math.ceil((railHeight * 115 / 150 + cardHeight) + 36) + "px";
    layout();
  }

  function describe(index, announce = true) {
    active = wrap(index);
    const selected = cards[active];
    cards.forEach(({ element, link, select }, i) => {
      const current = i === active;
      element.toggleAttribute("data-current", current);
      link.tabIndex = current ? 0 : -1;
      if (current) link.removeAttribute("aria-hidden");
      else link.setAttribute("aria-hidden", "true");
      select.hidden = current;
    });
    if (announce) status.textContent = selected.name + ", paper " + (active + 1) + " of " + count;
  }

  function stopIdle() {
    cancelAnimationFrame(idleFrame);
    idleFrame = 0;
    lastTick = 0;
  }

  function syncIdle() {
    stopIdle();
    if (!inView || document.hidden || !canAnimate() || drag || animation || rack.querySelector(":focus-visible")) return;
    idleFrame = requestAnimationFrame(orbit);
  }

  function orbit(now) {
    const elapsed = lastTick ? Math.min(64, now - lastTick) : 0;
    lastTick = now;
    idleTime += elapsed;
    orbitSpeed += (hoverSpeed - orbitSpeed) * (1 - Math.exp(-elapsed / 240));
    position += elapsed * orbitSpeed / 18400;
    destination = Math.round(position);
    if (wrap(destination) !== active) describe(destination, false);
    layout();
    idleFrame = requestAnimationFrame(orbit);
  }

  function go(index) {
    stopIdle();
    cancelAnimationFrame(animation);
    animation = 0;
    destination = index;
    describe(index);
    const start = position;
    const distance = destination - start;
    if (!canAnimate() || Math.abs(distance) < .001) {
      position = destination;
      layout();
      syncIdle();
      return;
    }
    const duration = Math.min(950, 490 + Math.abs(distance) * 155);
    const began = performance.now();
    function advance(now) {
      const t = Math.min(1, (now - began) / duration);
      // Sine easing keeps the hanging clips on the ellipse throughout the turn.
      position = start + distance * (.5 - .5 * Math.cos(Math.PI * t));
      if (!canAnimate()) position = destination;
      layout();
      if (t < 1 && position !== destination) animation = requestAnimationFrame(advance);
      else {
        animation = 0;
        syncIdle();
      }
    }
    animation = requestAnimationFrame(advance);
  }

  function choose(index) {
    let delta = wrap(index - wrap(destination));
    if (delta > count / 2) delta -= count;
    go(destination + delta);
  }

  cards.forEach(({ select }, index) => {
    select.addEventListener("click", () => {
      const keyboard = document.activeElement === select && select.matches(":focus-visible");
      choose(index);
      if (keyboard) cards[index].link.focus({ preventScroll: true });
    });
  });

  controls.addEventListener("click", event => {
    const button = event.target.closest("button[data-direction]");
    if (button) go(destination + Number(button.dataset.direction));
  });
  rack.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") choose(0);
    else if (event.key === "End") choose(count - 1);
    else go(destination + (event.key === "ArrowRight" ? 1 : -1));
    if (stage.contains(document.activeElement)) cards[active].link.focus({ preventScroll: true });
  });

  stage.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    stopIdle();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: position, moved: false };
  });
  stage.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx)) { drag = null; syncIdle(); return; }
      drag.moved = true;
      cancelAnimationFrame(animation);
      animation = 0;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add("is-dragging");
    }
    if (canAnimate()) {
      position = drag.start - dx / Math.max(115, railWidth * .44);
      layout();
    }
  });

  function finishDrag(event, canceled) {
    if (!drag || drag.id !== event.pointerId) return;
    const { x, start, moved } = drag;
    drag = null;
    if (!moved) { syncIdle(); return; }
    stage.classList.remove("is-dragging");
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    suppressClickUntil = performance.now() + 220;
    if (canceled) { go(destination); return; }
    const dx = event.clientX - x;
    const step = -dx / Math.max(115, railWidth * .44);
    const projected = start + step;
    let target = Math.round(projected);
    if (Math.abs(dx) >= 35 && Math.round(start) === target) target += Math.sign(step);
    go(target);
  }
  stage.addEventListener("pointerup", event => finishDrag(event, false));
  stage.addEventListener("pointercancel", event => finishDrag(event, true));
  stage.addEventListener("lostpointercapture", event => finishDrag(event, true));
  stage.addEventListener("click", event => {
    if (performance.now() >= suppressClickUntil) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  stage.addEventListener("dragstart", event => event.preventDefault());

  rack.dataset.enhanced = "";
  rack.setAttribute("aria-roledescription", "carousel");
  controls.hidden = false;
  rack.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") hoverSpeed = .48;
  });
  rack.addEventListener("pointerleave", () => { hoverSpeed = 1; });
  rack.addEventListener("focusin", syncIdle);
  rack.addEventListener("focusout", () => queueMicrotask(syncIdle));
  document.addEventListener("visibilitychange", syncIdle);
  function updateMotion() {
    if (!canAnimate()) go(destination);
    syncIdle();
  }
  reducedMotion.addEventListener("change", updateMotion);
  new MutationObserver(updateMotion).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; syncIdle(); }).observe(stage);
  } else {
    inView = true;
    syncIdle();
  }
  describe(0, false);
  measure();
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(measure);
    observer.observe(hardware);
    cards.forEach(({ element }) => observer.observe(element));
  } else {
    window.addEventListener("resize", measure);
  }
  document.fonts?.ready.then(measure);
})();
