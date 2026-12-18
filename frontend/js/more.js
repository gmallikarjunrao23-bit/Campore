const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const card = h => `<div class="card">${h}</div>`;
const roleHome = {student, lecturer, admin};

async function upload(path, data) {
  const r = await fetch(API_BASE + "/api" + path, {method: "POST", headers: {Authorization: "Bearer " + token}, body: data});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { say(j.error || "File too large or upload failed"); throw new Error(); }
}
async function download(path) {
  const r = await fetch(API_BASE + "/api" + path, {headers: {Authorization: "Bearer " + token}});
  if (!r.ok) return say("Download failed");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = (r.headers.get("Content-Disposition") || "").split("filename=")[1]?.replace(/"/g, "") || "file";
  a.click();
}
const periods = list => list.map(t => `<small>${t.start} to ${t.finish}: ${t.is_break ? "Break" : esc(t.subject) + ", " + esc(t.lecturer || "")} (${esc(t.class_name)})</small>`).join("") || "<small>No classes</small>";

async function home() {
  const tabs = user.role === "admin" ? ["Home", "Timetable", "News", "Profile"] : ["Home", "Timetable", "Notes", "Tasks", "News", "Profile"];
  app.innerHTML = `<h2>Welcome, ${esc(user.name)}</h2><div id="view"></div><nav>${tabs.map(t => `<button data-tab="${t}">${t}</button>`).join("")}</nav>`;
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { say(""); show(b.dataset.tab); });
  await show("Home");
}
async function show(tab) {
  const v = $("view");
  v.innerHTML = "Loading";
  await ({Home: dashboard, Timetable: timetableTab, Notes: notesTab, Tasks: tasksTab, News: newsTab, Profile: profileTab})[tab](v);
}
async function dashboard(v) {
  if (user.role !== "student") { v.innerHTML = ""; return roleHome[user.role](); }
  await student();
  const [tt, tasks, news] = await Promise.all([api("/timetable"), api("/assignments"), api("/announcements")]);
  const pending = tasks.filter(a => !a.submitted);
  const unread = news.filter(n => !n.seen).length;
  v.insertAdjacentHTML("afterbegin",
    card(`<b>Today</b>${periods(tt.filter(t => t.weekday === new Date().getDay()))}`) +
    card(`<b>Pending assignments: ${pending.length}</b>${pending.slice(0, 3).map(a => `<small>${esc(a.title)}, due ${a.deadline}</small>`).join("")}`) +
    card(`<b>Announcements (${unread} new)</b>${news.slice(0, 3).map(n => `<small>${esc(n.title)}</small>`).join("")}`));
}
async function timetableTab(v) {
  const tt = await api("/timetable");
  v.innerHTML = DAYS.slice(1).map((d, i) => card(`<b>${d}</b>${periods(tt.filter(t => t.weekday === i + 1))}`)).join("");
  if (user.role !== "admin") return;
  const [classes, subs] = await Promise.all([api("/classes"), api("/all-subjects")]);
  v.insertAdjacentHTML("afterbegin", card(`<b>Add period</b><select id="tc">${options(classes)}</select>
    <select id="td">${DAYS.slice(1).map((d, i) => `<option value="${i + 1}">${d}</option>`).join("")}</select>
    <select id="ts">${options(subs)}<option value="0">Break</option></select>${field("t1", "Start", "time")}${field("t2", "End", "time")}<button id="add">Add period</button>`));
  $("add").onclick = async () => {
    await api("/timetable", {class_id: +val("tc"), weekday: +val("td"), subject_id: +val("ts"), is_break: val("ts") === "0", start: val("t1"), finish: val("t2")});
    show("Timetable");
  };
}
async function notesTab(v) {
  const [notes, subs] = await Promise.all([api("/notes"), api("/my-subjects")]);
  v.innerHTML = (user.role === "lecturer" ? card(`<select id="ns">${options(subs)}</select>${field("nt", "Title")}<input id="nf" type="file"><button id="up">Upload note</button>`) : "")
    + (notes.map(n => card(`<b>${esc(n.title)}</b><small>${esc(n.subject)}, ${n.uploaded.slice(0, 10)}</small><button data-note="${n.id}">Download</button>`)).join("") || card("No notes yet"));
  v.querySelectorAll("[data-note]").forEach(b => b.onclick = () => download(`/notes/${b.dataset.note}/file`));
  if ($("up")) $("up").onclick = async () => {
    const d = new FormData();
    d.append("subject_id", val("ns")); d.append("title", val("nt"));
    if ($("nf").files[0]) d.append("file", $("nf").files[0]);
    await upload("/notes", d); say("Note uploaded"); show("Notes");
  };
}
async function tasksTab(v) {
  const [tasks, subs] = await Promise.all([api("/assignments"), api("/my-subjects")]);
  const teach = user.role === "lecturer";
  v.innerHTML = (teach ? card(`<select id="as">${options(subs)}</select>${field("at", "Title")}${field("ad", "Description")}${field("al", "Deadline", "date")}<button id="create">Create assignment</button>`) : "")
    + (tasks.map(a => card(`<b>${esc(a.title)}</b><small>${esc(a.subject)}, due ${a.deadline}</small><p>${esc(a.details)}</p>` +
      (teach ? `<button data-review="${a.id}">View submissions</button><div id="r${a.id}"></div>`
        : `<small>${a.submitted ? "Submitted on " + a.submitted.slice(0, 10) : "Not submitted"}</small><input type="file" id="f${a.id}"><button data-submit="${a.id}">Submit</button>`))).join("") || card("No assignments yet"));
  if (teach) $("create").onclick = async () => {
    await api("/assignments", {subject_id: +val("as"), title: val("at"), details: val("ad"), deadline: val("al")});
    say("Assignment created"); show("Tasks");
  };
  v.querySelectorAll("[data-submit]").forEach(b => b.onclick = async () => {
    const id = b.dataset.submit, d = new FormData();
    if ($("f" + id).files[0]) d.append("file", $("f" + id).files[0]);
    await upload(`/assignments/${id}/submit`, d); say("Submitted"); show("Tasks");
  });
  v.querySelectorAll("[data-review]").forEach(b => b.onclick = async () => {
    const box = $("r" + b.dataset.review);
    const list = await api(`/assignments/${b.dataset.review}/submissions`);
    box.innerHTML = list.map(x => `<button class="alt" data-sub="${x.id}">${esc(x.name)}, ${x.submitted.slice(0, 10)}</button>`).join("") || "<small>No submissions yet</small>";
    box.querySelectorAll("[data-sub]").forEach(s => s.onclick = () => download(`/submissions/${s.dataset.sub}/file`));
  });
}
async function newsTab(v) {
  const news = await api("/announcements");
  v.innerHTML = (user.role !== "student" ? card(`${field("nh", "Title")}${field("nb", "Message")}<button id="post">Publish</button>`) : "")
    + (news.map(n => card(`<b>${esc(n.title)}${n.seen ? "" : " (new)"}</b><p>${esc(n.body)}</p><small>${esc(n.author)}, ${n.created.slice(0, 10)}</small>`)).join("") || card("No announcements yet"));
  if ($("post")) $("post").onclick = async () => { await api("/announcements", {title: val("nh"), body: val("nb")}); say("Published"); show("News"); };
  await api("/announcements/seen", {});
}
async function profileTab(v) {
  v.innerHTML = card(`<small>Role: ${user.role}</small>${field("pn", "Name")}${field("pp", "New password (optional)", "password")}<button id="ps">Save</button><button class="alt" id="out">Log out</button>`);
  $("pn").value = user.name;
  $("ps").onclick = async () => { await api("/profile", {name: val("pn"), password: val("pp")}); user.name = val("pn").trim(); say("Profile saved"); };
  $("out").onclick = () => { token = user = null; say(""); loginView(); };
}
