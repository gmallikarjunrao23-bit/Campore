const $ = id => document.getElementById(id);
const app = $("app");
let token = null, user = null;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const say = t => $("msg").textContent = t;
async function api(path, data) {
  let r;
  try {
    r = await fetch(API_BASE + "/api" + path, {
      method: data ? "POST" : "GET",
      headers: {"Content-Type": "application/json", ...(token && {Authorization: "Bearer " + token})},
      body: data && JSON.stringify(data)
    });
  } catch { say("Cannot reach the server"); throw new Error("network"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { say(j.error || "Server error"); throw new Error(j.error); }
  return j;
}
const field = (id, label, type = "text") => `<input id="${id}" type="${type}" placeholder="${label}" aria-label="${label}">`;
const options = (list, text = x => x.name) => list.map(x => `<option value="${x.id}">${esc(text(x))}</option>`).join("");
const val = id => $(id).value;

function loginView() {
  app.innerHTML = `<div class="card">${field("email","Email","email")}${field("password","Password","password")}
  <button id="go">Log in</button><button class="alt" id="reg">Register as student</button></div>`;
  $("go").onclick = async () => {
    const r = await api("/login", {email: val("email"), password: val("password")});
    token = r.token; user = r.user; say(""); home();
  };
  $("reg").onclick = registerView;
}
async function registerView() {
  const classes = await api("/classes");
  app.innerHTML = `<div class="card">${field("name","Name")}${field("email","Email","email")}${field("password","Password (8+ characters)","password")}
  <select id="cls">${options(classes)}</select><button id="go">Register</button><button class="alt" id="back">Back</button></div>`;
  $("go").onclick = async () => {
    await api("/register", {name: val("name"), email: val("email"), password: val("password"), class_id: +val("cls")});
    loginView(); say("Registered. Log in now.");
  };
  $("back").onclick = loginView;
}
async function home() {
  app.innerHTML = `<h2>Welcome, ${esc(user.name)}</h2><div id="view"></div><button class="alt" id="out">Log out</button>`;
  $("out").onclick = () => { token = user = null; say(""); loginView(); };
  await ({student, lecturer, admin})[user.role]();
}
async function student() {
  const r = await api("/me/attendance");
  $("view").innerHTML = r.subjects.map(s => `<div class="card"><b>${esc(s.name)}</b>
    ${s.total ? `<progress max="100" value="${s.percent}"></progress>${s.percent}% (${s.present}/${s.total})
    <small>${s.need ? `Attend next ${s.need} classes to reach 75%` : `You can miss ${s.can_skip} classes`}</small>` : "<small>No classes marked yet</small>"}</div>`).join("")
    + `<div class="card"><b>History</b>${r.history.map(h => `<small>${esc(h.day)}, ${esc(h.name)}: ${h.present ? "Present" : "Absent"}</small>`).join("")}</div>`;
}
async function lecturer() {
  const subs = await api("/subjects");
  if (!subs.length) return $("view").innerHTML = "<p>No subjects assigned. Ask the admin.</p>";
  $("view").innerHTML = `<div class="card"><select id="sub">${options(subs, s => s.name + ", " + s.class_name)}</select>
    <input id="day" type="date"><div id="list"></div><button id="save">Save attendance</button></div>`;
  $("day").value = new Date().toLocaleDateString("en-CA");
  const load = async () => {
    const list = await api(`/subjects/${val("sub")}/attendance?day=${val("day")}`);
    $("list").innerHTML = list.map(s => `<label class="row">${esc(s.name)}<input type="checkbox" data-id="${s.id}" ${s.present === 0 ? "" : "checked"}></label>`).join("") || "<small>No students yet</small>";
  };
  $("sub").onchange = $("day").onchange = load;
  $("save").onclick = async () => {
    const marks = Object.fromEntries([...document.querySelectorAll("[data-id]")].map(c => [c.dataset.id, c.checked]));
    await api(`/subjects/${val("sub")}/attendance`, {day: val("day"), marks});
    say("Attendance saved");
  };
  await load();
}
async function admin() {
  const [users, classes] = await Promise.all([api("/admin/users"), api("/classes")]);
  const lecturers = users.filter(u => u.role === "lecturer");
  $("view").innerHTML = `<div class="card"><b>Add user</b>${field("name","Name")}${field("email","Email","email")}${field("password","Password","password")}
    <select id="role"><option>student</option><option>lecturer</option></select><select id="cls">${options(classes)}</select><button id="addU">Add user</button></div>
    <div class="card"><b>Add class</b>${field("cname","Class name")}<button id="addC">Add class</button></div>
    <div class="card"><b>Add subject</b>${field("sname","Subject name")}<select id="scls">${options(classes)}</select><select id="lec">${options(lecturers)}</select><button id="addS">Add subject</button></div>
    <div class="card"><b>Users</b>${users.map(u => `<small>${esc(u.name)}, ${u.role}, ${esc(u.email)}</small>`).join("")}</div>`;
  const send = async (path, data) => { await api(path, data); say("Saved"); home(); };
  $("addU").onclick = () => send("/admin/users", {name: val("name"), email: val("email"), password: val("password"), role: val("role"), class_id: +val("cls")});
  $("addC").onclick = () => send("/admin/classes", {name: val("cname")});
  $("addS").onclick = () => send("/admin/subjects", {name: val("sname"), class_id: +val("scls"), lecturer_id: +val("lec")});
}
loginView();
