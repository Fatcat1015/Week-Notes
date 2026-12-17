(() => {
  const key = "week-note:" + new URL("./", location.href).pathname;
  const storage = document.createElement("footer");
  storage.id = "storage";
  storage.innerHTML = '<span>On this device only</span> <button>Export backup</button>';
  note.after(storage);
  let previous;
  window.pywebview = { api: {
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
      } else button.textContent = "All";
      button.setAttribute("aria-pressed", String(selected === i));
      button.onclick = () => { selected = i; display(); note.scrollTop = 0; };
      days.append(button);
    });
  }
  new MutationObserver(display).observe(note,{childList:true});
  note.addEventListener("click", e => {
    const grip = e.target.closest(".day .task-grip");
    if (grip) grip.dispatchEvent(new MouseEvent("contextmenu", {bubbles:true,clientX:e.clientX,clientY:e.clientY}));
  });
  function flush() { if (mounted && saveTimer) saveNow(); }
  window.addEventListener("pagehide",flush);
  document.addEventListener("visibilitychange",() => { if (document.hidden) flush(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {
    storage.firstChild.textContent = "Device only. Offline launch unavailable.";
  });
  init();
})();
