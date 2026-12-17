(() => {
  const key = "week-note:" + new URL("./", location.href).pathname;
  const storage = document.createElement("footer");
  storage.id = "storage";
  storage.innerHTML = '<span>On this device only</span> <button>Export backup</button>';
  note.after(storage);
  let previous;
  let clearing = false;
  const clear = document.createElement("button");
  clear.id = "clear-data";
  settingsExport.after(clear);
  const dialog = document.createElement("dialog");
  dialog.id = "clear-dialog";
  dialog.setAttribute("aria-labelledby","clear-question");
  dialog.innerHTML = '<form method="dialog"><strong id="clear-question"></strong><p></p><div class="confirm-actions"><button value="cancel" autofocus></button><button value="clear"></button></div></form>';
  document.body.append(dialog);
  function labels() {
    const zh = lang === "zh";
    clear.textContent = zh ? "清除数据" : "Clear data";
    dialog.querySelector("strong").textContent = zh ? "清除本机记录？" : "Clear notes on this device?";
    dialog.querySelector("p").textContent = zh
      ? "所有周的任务、截止日期和提醒将永久删除。此操作无法撤销。"
      : "This permanently deletes all weeks of tasks, deadlines and reminders here. You can’t undo this.";
    dialog.querySelector("[value=cancel]").textContent = zh ? "取消" : "Cancel";
    dialog.querySelector("[value=clear]").textContent = zh ? "确认清除" : "Delete all notes";
  }
  clear.onclick = () => {
    dialog.returnValue = "";
    dialog.showModal();
  };
  dialog.onclose = () => {
    if (dialog.returnValue !== "clear") return;
    try {
      if (localStorage.getItem(key) !== previous) throw Error();
      clearing = true;
      localStorage.removeItem(key);
      location.reload();
    } catch {
      clearing = false;
      alert("Could not clear notes. Reload and try again.");
    }
  };
  window.pywebview = { api: {
    get_settings() {
      const language = localStorage.getItem(key+":language") || "en";
      return { language, fontSize:Number(localStorage.getItem(key+":size")) || 16,
        savePath:language === "zh" ? "仅限本机" : "On this device only" };
    },
    set_language(value) { localStorage.setItem(key+":language",value); labels(); },
    set_font_size(value) { localStorage.setItem(key+":size",value); },
    load_note() {
      try {
        previous = localStorage.getItem(key);
        const data = JSON.parse(previous ?? "{}");
        if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
        return data;
      } catch {
        return { unreadable: true };
      }
    },
    save_note(data) {
      if (clearing) return {ok:true};
      if (localStorage.getItem(key) !== previous) {
        storage.firstChild.textContent = "Changed in another tab. Export before reloading.";
        return {ok:false};
      }
      const json = JSON.stringify(data);
      localStorage.setItem(key, json);
      previous = json;
      return {ok:true};
    }
  }};
  storage.querySelector("button").onclick = () => {
    capture();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(prune(store))], {type:"application/json"}));
    link.download = "week-note.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
  settingsSize.min = "16";
  settingsExport.onclick = () => storage.querySelector("button").click();
  const days = document.createElement("nav");
  days.id = "days";
  days.setAttribute("aria-label","Day of week");
  note.before(days);
  let selected = (new Date().getDay()+6)%7;
  function display() {
    days.replaceChildren();
    const sections = [...note.querySelectorAll(".day")];
    [...sections, null].forEach((section,i) => {
      const button = document.createElement("button");
      if (section) {
        section.hidden = selected !== 7 && selected !== i;
        button.innerHTML = "<small>" + weekdayName(i).slice(0,3) + "</small>" + addDays(viewMonday,i).getDate();
      } else button.textContent = lang === "zh" ? "全部" : "All";
      button.setAttribute("aria-pressed", String(selected === i));
      button.onclick = () => { selected = i; display(); note.scrollTop = 0; };
      days.append(button);
    });
  }
  new MutationObserver(display).observe(note,{childList:true});
  // Own handle events before the desktop editor's immediate drag handler.
  note.addEventListener("contextmenu", e => {
    if (e.isTrusted && e.target.closest(".task-grip")) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  note.addEventListener("pointerdown", e => {
    const grip = e.target.closest(".task-grip");
    if (!grip || !e.isPrimary || e.button !== 0) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const row = grip.closest(".task");
    let active = false, moved = false, frame;
    let y = e.clientY;
    function track() {
      scrollNote(y);
      markDrop(dropTargetAt(innerWidth/2, y));
      frame = requestAnimationFrame(track);
    }
    const timer = setTimeout(() => {
      active = true;
      row.classList.add("is-dragging");
      document.body.classList.add("is-task-drag");
      track();
    }, 380);
    function move(ev) {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      if (Math.hypot(ev.clientX-e.clientX, y-e.clientY) > 8) {
        moved = true;
        if (!active) clearTimeout(timer);
      }
    }
    function end(ev) {
      if (ev.pointerId !== e.pointerId) return;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = null;
      clearDragMarks();
      document.body.classList.remove("is-task-drag");
      if (ev.type !== "pointerup") return;
      if (active && moved) moveDraggedTask(row, dropTargetAt(innerWidth/2,ev.clientY));
      if (!active && !moved && row.closest(".day")) {
        grip.dispatchEvent(new MouseEvent("contextmenu", {bubbles:true,clientX:e.clientX,clientY:y}));
      }
    }
    grip.onpointermove = move;
    grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = end;
  }, true);
  function flush() { if (mounted && saveTimer) saveNow(); }
  window.addEventListener("pagehide",flush);
  document.addEventListener("visibilitychange",() => { if (document.hidden) flush(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {
    storage.firstChild.textContent = "Device only. Offline launch unavailable.";
  });
  init().then(labels);
})();
