(() => {
  "use strict";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const allowMotion = () => {
    const setting = document.documentElement.dataset.motion;
    return setting ? setting === "on" : !reduced.matches;
  };
  const neutral = { x: 0, y: 0, turn: 0, scale: 1 };
  const transform = p => `translate3d(${p.x}px,${p.y}px,0) rotate(${p.turn}deg) scale(${p.scale})`;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const hitLink = target => target.closest("a[href],button,input,select,textarea,summary,[contenteditable=true]");
  const focus = node => node.focus({ preventScroll: true });

  function install(root) {
    const unit = root.querySelector(".dispatch-unit");
    const pages = root.querySelector(".dispatch-pages");
    const notes = [...root.querySelectorAll(".dispatch-pages > .dispatch-note")];
    const announcement = root.querySelector("[data-announcement]");
    if (!unit || !pages || !notes.length) return;

    const board = root.querySelector(".dispatch-board");
    const slots = Array.from({ length: 4 }, () => board.appendChild(document.createElement("li")));
    const storageKey = "dongli.activity.board.v1";
    const byId = new Map(notes.map(note => [note.dataset.activityId, note]));
    let nextSlot = 0;
    const last = notes.length - 1;
    let current = 0, gesture = null, turn = null, recoil = null, lastDrag = null;
    const animate = () => allowMotion() && !document.hidden && typeof notes[0].animate === "function";

    function announceCurrent() {
      if (announcement) {
        const note = notes[current];
        const date = note.querySelector("time")?.textContent.trim();
        const title = note.querySelector("h3")?.textContent.trim();
        announcement.textContent = [date, title, `Activity ${current+1} of ${notes.length}`].filter(Boolean).join(". ");
      }
    }

    function setAvailable(note, available) {
      note.tabIndex = available ? 0 : -1;
      note.inert = !available;
      if (available) note.removeAttribute("aria-hidden");
      else note.setAttribute("aria-hidden", "true");
    }

    function endRecoil() {
      if (!recoil) return;
      const { note, animation } = recoil;
      recoil = null;
      animation.cancel();
      note.style.removeProperty("transform");
    }

    function finishTurn() {
      if (!turn) return;
      const { from, to, animations } = turn;
      turn = null;
      from.hidden = true;
      from.classList.remove("is-moving");
      from.style.removeProperty("transform");
      animations.forEach(animation => animation.cancel());
      to.style.removeProperty("transform");
      root.classList.remove("is-turning");
    }

    function releasePointer() {
      if (!gesture) return null;
      const g = gesture;
      gesture = null;
      root.classList.remove("is-pulling");
      if (g.note.hasPointerCapture?.(g.id)) g.note.releasePointerCapture(g.id);
      return g;
    }

    function rest(note, pose) {
      endRecoil();
      note.style.removeProperty("transform");
      if (!animate() || Math.abs(pose.y) + Math.abs(pose.x) < 1) return;
      const rebound = { x: -pose.x*.035, y: clamp(-pose.y*.06,-3,4), turn: -pose.turn*.06, scale: 1 };
      const animation = note.animate([
        { transform: transform(pose), easing: "cubic-bezier(.24,.76,.29,1)" },
        { transform: transform(rebound), offset: .72, easing: "ease-out" }, { transform: "none" }
      ], { duration: 285 });
      const record = recoil = { note, animation };
      animation.finished.then(() => { if (recoil === record) endRecoil(); }, () => {});
    }

    function readPose(note) {
      const value = getComputedStyle(note).transform;
      if (!value || value === "none" || !window.DOMMatrixReadOnly) return neutral;
      const m = new DOMMatrixReadOnly(value);
      return { x: m.m41, y: m.m42, turn: Math.atan2(m.b,m.a)*180/Math.PI, scale: Math.hypot(m.a,m.b) };
    }

    function postSheet(note, slot) {
      const previous = slot.lastElementChild;
      const sheet = document.createElement("div");
      sheet.className = "pinned-sheet";
      sheet.dataset.activityId = note.dataset.activityId;
      const stock = note.querySelector(".dispatch-stock").cloneNode(true);
      stock.querySelector(".sheet-cue")?.remove();
      sheet.append(stock);
      if (previous) {
        previous.setAttribute("aria-hidden", "true");
        previous.inert = true;
        slot.replaceChildren(previous);
      }
      slot.append(sheet);
      board.classList.add("has-sheets");
      return sheet;
    }

    function saveBoard() {
      const state = {
        current: notes[current].dataset.activityId,
        nextSlot,
        slots: slots.map(slot => Array.from(slot.children, sheet => sheet.dataset.activityId))
      };
      try { localStorage.setItem(storageKey, JSON.stringify(state)); }
      catch { /* The board still works in memory when storage is unavailable. */ }
    }

    function restoreBoard() {
      let state;
      try { state = JSON.parse(localStorage.getItem(storageKey)); }
      catch { return; }
      if (!Array.isArray(state?.slots) || !Number.isInteger(state.nextSlot) ||
          state.nextSlot < 0 || state.nextSlot >= slots.length) return;
      slots.forEach((slot, index) => {
        const ids = state.slots[index];
        if (!Array.isArray(ids)) return;
        for (const id of ids.slice(-2)) {
          const note = byId.get(id);
          if (note) postSheet(note, slot);
        }
      });
      current = Math.max(0, notes.indexOf(byId.get(state.current)));
      nextSlot = state.nextSlot;
    }

    function go(index, { pose = null } = {}) {
      if (index < 0 || index > last || index === current || turn) return;
      const from = notes[current], to = notes[index];
      const start = pose || gesture?.pose || (recoil ? readPose(from) : neutral);
      const origin = from.getBoundingClientRect();
      const movingFocus = from.contains(document.activeElement);
      releasePointer();
      endRecoil();
      current = index;
      const record = turn = { from, to, animations: [] };

      to.hidden = false;
      setAvailable(to, true);
      to.classList.add("is-current");
      from.classList.remove("is-current");
      from.classList.add("is-moving");
      if (movingFocus) focus(to);
      setAvailable(from, false);
      announceCurrent();
      root.classList.add("is-turning");
      const pinned = postSheet(from, slots[nextSlot]);
      nextSlot = (nextSlot + 1) % slots.length;
      saveBoard();
      if (!animate()) { finishTurn(); return; }

      const target = pinned.parentElement.getBoundingClientRect();
      const dx = origin.left + origin.width / 2 - target.left - target.width / 2;
      const dy = origin.top + origin.height / 2 - target.top - pinned.offsetHeight / 2;
      const scale = origin.width / pinned.offsetWidth;
      const side = dx > 0 ? -1 : 1;
      try {
        record.animations.push(pinned.animate([
          { transform: transform({ x: dx, y: dy, scale, turn: start.turn }), easing: "ease-out" },
          { transform: transform({ x: dx * .78, y: dy - 30, scale: scale * .94, turn: side * 5 }), offset: .24,
            easing: "cubic-bezier(.3,.05,.22,1)" },
          { transform: getComputedStyle(pinned).transform }
        ], { duration: 620 }));
        // The bottom of the new sheet stays inside the slot until its top
        // emerges. A small overshoot lets it settle without a hard stop.
        record.animations.push(to.animate([
          { transform: transform({x: -side*2, y: to.offsetHeight*.88, turn: -side*1.8, scale: .985}), opacity: .35, easing: "cubic-bezier(.16,.78,.22,1)" },
          { transform: transform({x: 0, y: -3, turn: side*.28, scale: 1}), opacity: 1, offset: .81, easing: "ease-out" },
          { transform: "none", opacity: 1 }
        ], { duration: 430, delay: 85, fill: "both" }));
        from.style.removeProperty("transform");
        Promise.all(record.animations.map(a => a.finished)).then(() => {
          if (turn === record) finishTurn();
        }, () => {});
      } catch { finishTurn(); }
    }

    function pullPaper(pose = null) {
      if (last) go(current === last ? 0 : current + 1, { pose });
    }

    function pointerDown(event, note) {
      if (gesture || turn || !last || !event.isPrimary || event.button !== 0 ||
          note !== notes[current] || hitLink(event.target) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      lastDrag = null;
      const initial = recoil ? readPose(note) : neutral;
      endRecoil();
      const box = unit.getBoundingClientRect();
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(),
        width: Math.max(160,box.width), height: Math.max(160,box.height), note, moved: false, initial, pose: initial };
      if (initial !== neutral) note.style.transform = transform(initial);
      note.setPointerCapture?.(event.pointerId);
    }

    function pointerMove(event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      const g = gesture, dx = event.clientX - g.x, dy = event.clientY - g.y;
      if (!g.moved && Math.hypot(dx,dy) < 6) return;
      g.moved = true;
      root.classList.add("is-pulling");
      if (!allowMotion()) return;
      const threshold = clamp(g.height*.15,38,74);
      const slack = Math.max(45,g.height*.54 - threshold);
      const up = Math.max(0,-dy);
      const lift = up < threshold ? up : threshold + slack*(1-Math.exp(-(up-threshold)/slack));
      g.pose = { x: g.initial.x + clamp(dx*.22,-32,32), y: g.initial.y - lift + Math.min(12,Math.max(0,dy)*.16),
        turn: g.initial.turn + clamp(dx/g.width*28-lift/g.height*2.1,-10,10), scale: 1+Math.min(.013,lift*.00007) };
      g.note.style.transform = transform(g.pose);
    }

    function pointerEnd(event, canceled) {
      if (!gesture || gesture.id !== event.pointerId) return;
      const g = releasePointer();
      const dx = event.clientX-g.x, upward = g.y-event.clientY;
      if (g.moved || canceled || performance.now()-g.at > 650) {
        lastDrag = { note: g.note, x: event.clientX, y: event.clientY, at: performance.now() };
      }
      if (!g.moved && !canceled) { rest(g.note,g.pose); return; }
      if (!canceled && upward >= clamp(g.height*.15,38,74) && upward > Math.abs(dx)*.65) {
        pullPaper(g.pose);
      } else rest(g.note,g.pose);
    }

    restoreBoard();
    notes.forEach((note,index) => {
      if (last > 0) {
        const cue = document.createElement("span");
        cue.className = "sheet-cue";
        cue.textContent = index === last ? "Tap to pin & restart" : "Tap to pin & draw";
        const arrow = document.createElement("b");
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "↗";
        cue.append(arrow);
        note.querySelector(".dispatch-stock").append(cue);
      }
      note.hidden = index !== current;
      setAvailable(note,index === current);
      note.classList.toggle("is-current",index === current);
      note.addEventListener("pointerdown",event => pointerDown(event,note));
      note.addEventListener("pointermove",pointerMove);
      note.addEventListener("pointerup",event => pointerEnd(event,false));
      note.addEventListener("pointercancel",event => pointerEnd(event,true));
      note.addEventListener("lostpointercapture",event => pointerEnd(event,true));
      note.addEventListener("dragstart",event => { if (!hitLink(event.target)) event.preventDefault(); });
    });

    pages.addEventListener("click",event => {
      const note = event.target.closest(".dispatch-note");
      if (!note || hitLink(event.target)) return;
      if (event.detail && lastDrag && performance.now()-lastDrag.at < 320 &&
          (lastDrag.note === note || Math.hypot(event.clientX-lastDrag.x,event.clientY-lastDrag.y) < 8)) {
        event.preventDefault();
        return;
      }
      if (note === notes[current] && !turn) pullPaper();
    });

    root.addEventListener("keydown",event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        if (!event.repeat) go(current + (event.key === "ArrowRight" ? 1 : -1));
      } else if ((event.key === "Enter" || event.key === " ") && event.target === notes[current]) {
        event.preventDefault();
        if (!event.repeat) pullPaper();
      }
    });

    function stopMotion() {
      if (!document.hidden && allowMotion()) return;
      const g = releasePointer();
      if (g) {
        lastDrag = { note: g.note, x: g.x, y: g.y, at: performance.now() };
        g.note.style.removeProperty("transform");
      }
      endRecoil();
      finishTurn();
    }
    document.addEventListener("visibilitychange",stopMotion);
    reduced.addEventListener("change",stopMotion);
    if ("MutationObserver" in window) {
      new MutationObserver(stopMotion).observe(document.documentElement,{ attributes: true, attributeFilter: ["data-motion"] });
    }
    if (announcement) {
      announcement.setAttribute("aria-live","polite");
      announcement.setAttribute("aria-atomic","true");
    }
    root.dataset.ready = "";
  }

  document.querySelectorAll("[data-dispenser]").forEach(install);
})();
