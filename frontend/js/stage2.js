const initial = n => esc((n || "?")[0].toUpperCase());
const person = (name, sub, right) => `<div class="person"><div class="avatar">${initial(name)}</div><div><b>${esc(name)}</b><small>${esc(sub)}</small></div>${right}</div>`;
const chips = (items, attr) => `<div class="seg">${items.map((x, i) => `<button class="chip${i ? "" : " on"}" ${attr}="${x.id ?? x}">${esc(x.name ?? x)}</button>`).join("")}</div>`;
const pick = (box, attr, fn) => box.querySelectorAll(`[${attr}]`).forEach(b => b.onclick = () => {
  box.querySelectorAll(`[${attr}]`).forEach(x => x.classList.toggle("on", x === b));
  fn(b.getAttribute(attr));
});

async function lecturerHome(v) {
  const [subs, tasks, notes] = await Promise.all([api("/subjects"), api("/assignments"), api("/notes")]);
  v.innerHTML = `<section class="hero"><div><small>${greet()}</small><h2>${esc(user.name)}</h2><p>${subs.length} subject${subs.length === 1 ? "" : "s"} assigned</p></div></section>
    <div class="tiles">${tile("Subjects", subs.length, "Home")}${tile("Assignments", tasks.length, "Tasks")}${tile("Notes", notes.length, "Notes")}</div><div id="marker"></div>`;
  v.querySelectorAll("[data-go]").forEach(b => b.onclick = () => show(b.dataset.go));
  if (!subs.length) return $("marker").innerHTML = card("<b>No subjects assigned</b><small>Ask the admin to assign you a subject.</small>");
  const box = $("marker");
  box.innerHTML = card(`<h3>Mark attendance</h3>${chips(subs, "data-s")}<input id="day" type="date">
    <div class="count" id="cnt"></div><button class="alt" id="all">Mark all present</button><div id="rows"></div><button id="save">Save attendance</button>`);
  let sid = subs[0].id, marks = {}, names = {};
  $("day").value = new Date().toLocaleDateString("en-CA");
  const draw = () => {
    const ids = Object.keys(marks), p = ids.filter(i => marks[i]).length;
    $("cnt").innerHTML = ids.length ? `<b>${p}</b> of ${ids.length} present` : "No students in this class yet";
    $("rows").innerHTML = ids.map(i => person(names[i], marks[i] ? "Present" : "Absent", `<button class="pa ${marks[i] ? "p" : "a"}" data-id="${i}">${marks[i] ? "Present" : "Absent"}</button>`)).join("");
    $("rows").querySelectorAll("[data-id]").forEach(b => b.onclick = () => { marks[b.dataset.id] = !marks[b.dataset.id]; draw(); });
  };
  const load = async () => {
    const list = await api(`/subjects/${sid}/attendance?day=${$("day").value}`);
    marks = {}; names = {};
    list.forEach(s => { marks[s.id] = s.present !== 0; names[s.id] = s.name; });
    draw();
  };
  pick(box, "data-s", id => { sid = +id; load(); });
  $("day").onchange = load;
  $("all").onclick = () => { Object.keys(marks).forEach(i => marks[i] = true); draw(); };
  $("save").onclick = async () => {
    if (!Object.keys(marks).length) return say("No students to save");
    await api(`/subjects/${sid}/attendance`, {day: $("day").value, marks}); say("Attendance saved");
  };
  await load();
}

async function adminHome(v) {
  const [users, classes] = await Promise.all([api("/admin/users"), api("/classes")]);
  const lecs = users.filter(u => u.role === "lecturer"), studs = users.filter(u => u.role === "student");
  const save = async (path, data) => { await api(path, data); say("Saved"); show("Home"); };
  v.innerHTML = `<section class="hero"><div><small>Admin console</small><h2>${esc(user.name)}</h2><p>Manage people, classes and subjects</p></div></section>
    <div class="tiles">${tile("Students", studs.length, "Home")}${tile("Lecturers", lecs.length, "Home")}${tile("Classes", classes.length, "Timetable")}</div>
    <div class="card" id="mk"><h3>Quick add</h3>${chips(["User", "Class", "Subject"], "data-p")}
      <div class="panel" data-panel="User">${field("nm", "Name")}${field("em", "Email", "email")}${field("pw", "Password (8+ characters)", "password")}
        <select id="rl"><option>student</option><option>lecturer</option></select><select id="cl">${options(classes)}</select><button id="addU">Add user</button></div>
      <div class="panel" data-panel="Class" hidden>${field("cn", "Class name")}<button id="addC">Add class</button></div>
      <div class="panel" data-panel="Subject" hidden>${field("sn", "Subject name")}<select id="sc">${options(classes)}</select>
        <select id="sl">${options(lecs)}</select><button id="addS">Add subject</button></div></div>
    <div class="card"><h3>People (${users.length})</h3>${field("q", "Search by name or email")}<div id="ppl"></div></div>`;
  v.querySelectorAll("[data-go]").forEach(b => b.onclick = () => show(b.dataset.go));
  pick($("mk"), "data-p", p => $("mk").querySelectorAll("[data-panel]").forEach(x => x.hidden = x.dataset.panel !== p));
  const list = () => {
    const q = val("q").toLowerCase();
    $("ppl").innerHTML = users.filter(u => (u.name + u.email).toLowerCase().includes(q)).map(u => person(u.name, u.email, `<span class="pill">${u.role}</span>`)).join("") || "<small>No matches</small>";
  };
  $("q").oninput = list; list();
  $("addU").onclick = () => save("/admin/users", {name: val("nm"), email: val("em"), password: val("pw"), role: val("rl"), class_id: +val("cl")});
  $("addC").onclick = () => save("/admin/classes", {name: val("cn")});
  $("addS").onclick = () => save("/admin/subjects", {name: val("sn"), class_id: +val("sc"), lecturer_id: +val("sl")});
}

const studentDashboard = dashboard;
dashboard = async function (v) {
  if (user.role === "lecturer") return lecturerHome(v);
  if (user.role === "admin") return adminHome(v);
  return studentDashboard(v);
};
