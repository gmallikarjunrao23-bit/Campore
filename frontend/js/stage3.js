const daysLeft = s => { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(s + "T00:00:00") - t) / 864e5); };
const dueLabel = n => n < 0 ? [`Overdue by ${-n} day${-n === 1 ? "" : "s"}`, "bad"] : n === 0 ? ["Due today", "warn"] : n === 1 ? ["Due tomorrow", "warn"] : [`Due in ${n} days`, "ok"];
const segment = (items, attr, sel) => `<div class="seg">${items.map(x => `<button class="chip${x.id == sel ? " on" : ""}" ${attr}="${x.id}">${esc(x.name)}</button>`).join("")}</div>`;

const plainTimetable = timetableTab;
timetableTab = async function (v) {
  if (user.role === "admin") return plainTimetable(v);
  const tt = await api("/timetable");
  let day = new Date().getDay() || 1;
  const draw = () => {
    const now = new Date().toTimeString().slice(0, 5), today = day === new Date().getDay();
    $("slots").innerHTML = tt.filter(t => t.weekday === day).map(t => `<div class="card slotcard${t.is_break ? " brk" : ""}">
      <div class="when"><b>${t.start}</b><small>${t.finish}</small></div>
      <div><b>${t.is_break ? "Break" : esc(t.subject)}</b>${t.is_break ? "" : `<small>${esc(t.lecturer || "")}${user.role === "lecturer" ? ", " + esc(t.class_name) : ""}</small>`}</div>
      ${today && now >= t.start && now < t.finish ? '<span class="pill live">Now</span>' : ""}</div>`).join("") || card("<small>No classes on this day</small>");
  };
  v.innerHTML = segment(DAYS.slice(1).map((d, i) => ({id: i + 1, name: d.slice(0, 3)})), "data-d", day) + '<div id="slots"></div>';
  pick(v, "data-d", d => { day = +d; draw(); });
  draw();
};

notesTab = async function (v) {
  const [notes, subs] = await Promise.all([api("/notes"), api("/my-subjects")]);
  let subject = "all";
  v.innerHTML = (user.role === "lecturer" ? card(`<h3>Upload note</h3><select id="ns">${options(subs)}</select>${field("nt", "Title")}<input id="nf" type="file"><button id="up">Upload</button>`) : "")
    + field("nq", "Search notes") + segment([{id: "all", name: "All"}, ...subs], "data-sub", "all") + '<div id="nl"></div>';
  const draw = () => {
    const q = val("nq").toLowerCase();
    const name = subject === "all" ? null : subs.find(s => s.id == subject).name;
    $("nl").innerHTML = notes.filter(n => (!name || n.subject === name) && n.title.toLowerCase().includes(q))
      .map(n => card(`<div class="rowline"><b>${esc(n.title)}</b><span class="pill">${esc(n.subject)}</span></div><small>Uploaded ${n.uploaded.slice(0, 10)}</small><button data-note="${n.id}">Download</button>`)).join("") || card("<small>No notes found</small>");
    $("nl").querySelectorAll("[data-note]").forEach(b => b.onclick = () => download(`/notes/${b.dataset.note}/file`));
  };
  $("nq").oninput = draw;
  pick(v, "data-sub", s => { subject = s; draw(); });
  if ($("up")) $("up").onclick = async () => {
    const d = new FormData();
    d.append("subject_id", val("ns")); d.append("title", val("nt"));
    if ($("nf").files[0]) d.append("file", $("nf").files[0]);
    await upload("/notes", d); say("Note uploaded"); show("Notes");
  };
  draw();
};

const plainTasks = tasksTab;
tasksTab = async function (v) {
  if (user.role !== "student") return plainTasks(v);
  const tasks = await api("/assignments");
  let f = "all";
  const pending = tasks.filter(a => !a.submitted).length;
  v.innerHTML = segment([{id: "all", name: "All"}, {id: "pending", name: `Pending (${pending})`}, {id: "done", name: "Submitted"}], "data-f", "all") + '<div id="tl"></div>';
  const draw = () => {
    $("tl").innerHTML = tasks.filter(a => f === "all" || (f === "pending" ? !a.submitted : !!a.submitted)).map(a => {
      const [txt, cls] = dueLabel(daysLeft(a.deadline));
      return card(`<div class="rowline"><b>${esc(a.title)}</b>${a.submitted ? '<span class="pill ok">Submitted</span>' : `<span class="pill ${cls}">${txt}</span>`}</div>
        <small>${esc(a.subject)}, ${a.deadline}</small>${a.details ? `<p>${esc(a.details)}</p>` : ""}
        <input type="file" id="f${a.id}"><button data-submit="${a.id}">${a.submitted ? "Resubmit" : "Submit"}</button>`);
    }).join("") || card("<small>Nothing here</small>");
    $("tl").querySelectorAll("[data-submit]").forEach(b => b.onclick = async () => {
      const id = b.dataset.submit, file = $("f" + id).files[0], d = new FormData();
      if (!file) return say("Choose a file first");
      d.append("file", file);
      await upload(`/assignments/${id}/submit`, d); say("Submitted"); show("Tasks");
    });
  };
  pick(v, "data-f", x => { f = x; draw(); });
  draw();
};

const aiChat = [];
aiTab = async function (v) {
  v.innerHTML = '<div class="chat" id="chat"></div><div class="card send"><input id="q" placeholder="Ask a study question" aria-label="Question"><button id="ask">Send</button></div>';
  const draw = () => {
    $("chat").innerHTML = aiChat.map(m => `<div class="bub ${m.who}">${m.typing ? '<span class="dots"><i></i><i></i><i></i></span>' : esc(m.text)}</div>`).join("")
      || card(`<b>Ask me anything academic</b><small>Try one of these</small>${["Explain Ohm's law simply", "What is a primary key in a database?", "Tips to study for exams"].map(q => `<button class="alt" data-q="${q}">${q}</button>`).join("")}`);
    $("chat").querySelectorAll("[data-q]").forEach(b => b.onclick = () => ask(b.dataset.q));
    scrollTo({top: document.body.scrollHeight, behavior: "smooth"});
  };
  const ask = async q => {
    q = q.trim();
    if (!q) return;
    $("q").value = "";
    const m = {who: "ai", text: "", typing: true};
    aiChat.push({who: "me", text: q}, m); draw();
    try { m.text = (await api("/ai", {question: q})).answer; }
    catch (e) { m.text = e.message === "network" ? "Cannot reach the server." : e.message || "Something went wrong."; }
    m.typing = false; draw();
  };
  $("ask").onclick = () => ask(val("q"));
  $("q").onkeydown = e => { if (e.key === "Enter") ask(val("q")); };
  draw();
};
