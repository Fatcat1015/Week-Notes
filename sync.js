// The browser owns the last accepted task versions. The service owns Notion access.
// Neither the service address nor the phone key is included in a note export.
function phoneSync({key, storage, clear, read, persist}) {
  const sessionKey = key + ":session";
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const fields = ["title","date","state","priority","why","hours"];
  const equal = (a,b) => a === b || (!!a && !!b && fields.every(k => a[k] === b[k]));
  let session, pending;
  try { session = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {}
  notionFields.parent.placeholder = "https://week-note-sync.…workers.dev";
  notionFields.parent.autocapitalize = "none";
  notionFields.token.autocomplete = "off";

  function status(message) {
    storage.firstChild.textContent = session ? message : "On this device only";
    return {connected:!!session, message, parent:session?.url};
  }
  async function request(auth, body) {
    const response = await fetch(auth.url+"/sync", {
      method:"POST", redirect:"error", credentials:"omit", cache:"no-store",
      headers:{Authorization:"Bearer "+auth.secret,"Content-Type":"application/json"},
      body:JSON.stringify(body), signal:AbortSignal.timeout(30000)
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Service unavailable.");
    return result;
  }
  function localTasks(data) {
    const tasks = new Map();
    function add(group,date) {
      for (const task of group || []) {
        if (!uuid.test(task.id) || tasks.has(task.id)) throw Error("Invalid or duplicate phone task ID.");
        const title = textOf(task.html.replace(/<br\s*\/?>|<\/(div|p)>/gi,"\n")).trim();
        const {state, priority, why, hours} = task;
        tasks.set(task.id,{title,date,state,priority,why,hours});
      }
    }
    add(data.deadlines,null);
    for (const week of Object.values(data.weeks || {})) {
      for (const [date,day] of Object.entries(week.days)) add(day.tasks,date);
    }
    return tasks;
  }
  function apply(data, changes) {
    const previous = localTasks(data);
    const noteData = loadStore(data);
    function update(tasks,date) {
      return tasks.flatMap(task => {
        if (!changes.has(task.id)) return [task];
        const incoming = changes.get(task.id);
        if (!incoming || incoming.date !== date) return [];
        changes.delete(task.id);
        return [item(task.id,incoming,task)];
      });
    }
    function item(id, incoming, old) {
      const {title, state, priority, why, hours} = incoming;
      const html = old && title === previous.get(id)?.title ? old.html :
        title.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\n","<br>");
      return {id, html, state, priority, why, hours};
    }
    noteData.deadlines = update(noteData.deadlines,null);
    for (const week of Object.values(noteData.weeks)) {
      for (const [date,day] of Object.entries(week.days)) day.tasks = update(day.tasks,date);
    }
    for (const [id,incoming] of changes) {
      if (!incoming) continue;
      let group = noteData.deadlines;
      if (incoming.date) {
        const monday = weekId(startOfWeek(new Date(incoming.date+"T12:00:00")));
        const week = noteData.weeks[monday] ??= {days:{}};
        group = (week.days[incoming.date] ??= {tasks:[]}).tasks;
      }
      group.push(item(id,incoming));
    }
    return prune(noteData);
  }
  function review(id, local, remote) {
    const entry = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = "Review · "+(local || remote.task).title.slice(0,70);
    entry.append(title);
    const actions = document.createElement("div");
    actions.className = "settings-actions";
    for (const [side,task] of [["Phone",local],["Notion",remote.task]]) {
      const line = document.createElement("p");
      line.textContent = side+" · "+conflictSummary(task);
      entry.append(line);
      const button = document.createElement("button");
      button.textContent = "Keep "+side;
      button.onclick = () => runNotionSync({id,side,local,remote});
      actions.append(button);
    }
    entry.append(actions);
    notionFields.conflicts.append(entry);
  }
  async function plan(auth, snapshot, resolution) {
    const {source,rows} = await request(auth,{op:"list"});
    const state = structuredClone(snapshot.state || {source,records:{}});
    if (!uuid.test(source) || source !== state.source || !Array.isArray(rows))
      throw Error("Wrong database. Reconnect to the original Week Note service.");
    const local = localTasks(snapshot.data);
    const remote = new Map();
    for (const row of rows) {
      if (!uuid.test(row.id) || !uuid.test(row.page) || !row.task || remote.has(row.id))
        throw Error("Invalid or duplicate Notion task.");
      if (!row.task.title && !row.task.why.trim() && row.task.state === "open") {
        if (state.records[row.id] || local.has(row.id)) throw Error("An existing Notion task is empty. Give it a title or trash it.");
        continue;
      }
      remote.set(row.id,row);
    }
    const pushes = [], pulls = new Map(), conflicts = [];
    const ids = new Set([...local.keys(), ...remote.keys(), ...Object.keys(state.records)]);
    if (state.sending) ids.add(state.sending.id);
    for (const id of ids) {
      let base = state.records[id];
      const here = local.get(id) || null;
      let there = remote.get(id);
      if (!there && base) there = await request(auth,{op:"missing",source,id,page:base.page});
      if (base && base.page !== there?.page) throw Error("Notion task ID moved to another page. Check the database.");
      if (state.sending?.id === id) {
        // A response may have been lost after the write reached Notion.
        if (!there) {
          const warning = "A previous upload was interrupted. Check Notion for this task before retrying.\n"+
            state.sending.task.title+"\nWeek Note ID: "+id+"\nOnly retry if it is missing. Retry?";
          if (settingsEl.hidden || !confirm(warning)) throw Error("Unconfirmed upload. Check Notion, then retry from Settings.");
        } else if (equal(there.task,state.sending.task)) base = there;
        delete state.sending;
      }
      const other = there?.task || null;
      let action;
      if (equal(here,other)) action = "same";
      else if (equal(here,base?.task ?? null)) action = "pull";
      else if (equal(other,base?.task ?? null)) action = "push";
      else if (resolution?.id === id && equal(resolution.local,here) &&
               resolution.remote.page === there.page && resolution.remote.version === there.version &&
               equal(resolution.remote.task,other)) action = resolution.side === "Phone" ? "push" : "pull";
      else { conflicts.push([id,here,there]); continue; }
      if (action === "push") {
        if (there && !other) throw Error("Restore the task in Notion before keeping the phone edit.");
        pushes.push({op:there ? "update" : "create",source,id,page:there?.page,version:there?.version,before:other,task:here});
      } else {
        if (action === "pull") pulls.set(id,other);
        if (other) state.records[id] = there;
        else delete state.records[id];
      }
    }
    return {state,pushes,pulls,conflicts};
  }
  function message(error) {
    return error instanceof TypeError || error.name === "TimeoutError" ?
      "Sync unavailable. Phone edits are saved locally. Check your connection." : error.message;
  }
  async function connect(secret,address) {
    try {
      const url = new URL(address.trim());
      if (url.protocol !== "https:" || !url.hostname.endsWith(".workers.dev") ||
          url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash)
        throw Error("Enter your own HTTPS workers.dev address.");
      if (!/^[a-f0-9]{64}$/.test(secret.trim())) throw Error("Use the 64-character phone key, never a Notion token.");
      const auth = {url:url.origin,secret:secret.trim()};
      if (!(await saveNow())) throw Error("Save your notes before connecting.");
      const snapshot = read();
      const {state,pushes,pulls,conflicts} = await plan(auth,snapshot);
      if (snapshot.revision !== read().revision) throw Error("Notes changed. Reconnect to review.");
      if (!confirm("Enable two-way sync with "+url.host+"?\n"+pushes.length+" changes to Notion, "+
        pulls.size+" to this phone, "+conflicts.length+" conflicts to review.\nTasks and deadlines sync automatically during this session. Reminders and order stay local."))
        return status("Connection canceled.");
      auth.source = state.source;
      sessionStorage.setItem(sessionKey,JSON.stringify(auth));
      session = auth;
      return status("Connected");
    } catch (error) { return status(message(error)); }
  }
  function disconnect() {
    sessionStorage.removeItem(sessionKey);
    session = pending = null;
    notionFields.conflicts.replaceChildren();
    return status("Disconnected. Notes kept on this device.");
  }
  async function sync(resolution) {
    pending = null;
    clear.disabled = true;
    try {
      const auth = session;
      const snapshot = read();
      const {state,pushes,pulls,conflicts} = await plan(auth,snapshot,resolution);
      if (state.source !== auth.source) throw Error("The service changed databases. Disconnect first.");
      let revision = snapshot.revision;
      function check() {
        if (auth !== session || read().revision !== revision || saveTimer || composing || draggedTask || typingInNote)
          throw Error("Sync paused while editing.");
      }
      check();
      notionFields.conflicts.replaceChildren();
      conflicts.forEach(args => review(...args));
      const deletes = pushes.filter(item => !item.task);
      if (deletes.length && !confirm("Move "+deletes.length+" deleted task(s) to Notion trash?\n"+
          deletes.map(item=>item.before.title).join("\n").slice(0,300))) {
        disconnect();
        return status("Sync disconnected. Notion tasks kept.");
      }
      const nextNote = pulls.size ? apply(snapshot.data,new Map(pulls)) : snapshot.data;
      for (const change of pushes) {
        check();
        // Persist only outgoing acknowledgments until the editor accepts incoming changes.
        const journal = structuredClone(read().state || {source:state.source,records:{}});
        journal.sending = {id:change.id,task:change.task};
        persist(read().data,journal);
        revision = read().revision;
        const row = await request(auth,change);
        check();
        if (row.id !== change.id || !equal(row.task,change.task) || (change.page && change.page !== row.page))
          throw Error("Could not verify a Notion write. Retry sync.");
        delete journal.sending;
        for (const records of [journal.records,state.records]) {
          if (row.task) records[row.id] = row;
          else delete records[row.id];
        }
        persist(read().data,journal);
        revision = read().revision;
      }
      const result = status(conflicts.length ? "Review conflicts in Settings" : "Synced with Notion");
      if (!pulls.size) {
        persist(read().data,state);
        return result;
      }
      const ticket = newTaskId();
      pending = {ticket,revision,nextNote,state,result};
      return {...result,ticket};
    } catch (error) { return status(message(error)); }
    finally { clear.disabled = false; }
  }
  function accept(ticket) {
    const staged = pending;
    pending = null;
    if (!staged || ticket !== staged.ticket || read().revision !== staged.revision)
      return status("Notes changed. Retry sync.");
    persist(staged.nextNote,staged.state);
    return {...staged.result,note:staged.nextNote};
  }
  addEventListener("online",queueNotion);
  document.addEventListener("visibilitychange",() => { if (!document.hidden) queueNotion(); });
  return {
    notion_connect:connect, notion_disconnect:disconnect, notion_sync:sync, notion_accept:accept,
    notion_status:() => status(session ? "Checking Notion…" : "")
  };
}
