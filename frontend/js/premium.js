const P = {
  Home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  Attendance: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  Timetable: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  Notes: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M8 7h7M8 11h5"/>',
  Tasks: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  News: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  AI: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/>',
  Report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  Profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  More: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;
const moreTabs = () => user.role === "student" ? ["Notes", "News", "AI", "Profile"] : ["News", "Profile"];
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const tile = (label, value, go) => `<div class="tile" data-go="${go}"><b>${value}</b><small>${label}</small></div>`;

loginView = function () {
  document.body.classList.add("auth");
  app.innerHTML = `<section class="login"><div class="logo">C</div><h1>CAMPORA</h1><p>Your Campus. One Smart Platform.</p>
    <div class="card">${field("email", "Email", "email")}${field("password", "Password", "password")}
    <button id="go">Log in</button><button class="alt" id="reg">Create student account</button></div><button class="link" id="srv">Server settings</button></section>`;
  $("go").onclick = async () => {
    const r = await api("/login", {email: val("email"), password: val("password")});
    token = r.token; user = r.user; say(""); home();
  };
  $("reg").onclick = registerView;
  $("srv").onclick = () => {
    app.innerHTML = card(`${field("url", "Server URL (https://...)", "url")}<button id="ss">Save</button>`);
    $("url").value = API_BASE;
    $("ss").onclick = () => { localStorage.setItem("server", val("url").trim().replace(/\/$/, "")); location.reload(); };
  };
};

const plainDashboard = dashboard;
dashboard = async function (v) {
  if (user.role !== "student") return plainDashboard(v);
  const [att, tt, tasks, news] = await Promise.all([api("/me/attendance"), api("/timetable"), api("/assignments"), api("/announcements")]);
  const tot = att.subjects.reduce((a, s) => a + s.total, 0), pr = att.subjects.reduce((a, s) => a + s.present, 0), pct = tot ? pr * 100 / tot : 0;
  const pending = tasks.filter(a => !a.submitted).length, unread = news.filter(n => !n.seen).length;
  const today = tt.filter(t => t.weekday === new Date().getDay());
  v.innerHTML = `<section class="hero"><div><small>${greet()}</small><h2>${esc(user.name)}</h2>
    <p>${tot ? (pct >= 75 ? "You are above the 75% target" : "Below 75%. Attend regularly") : "No attendance marked yet"}</p></div>${tot ? ring(pct, 88) : ""}</section>
    <div class="tiles">${tile("Attendance", tot ? Math.round(pct) + "%" : "-", "Attendance")}${tile("Pending", pending, "Tasks")}${tile("New news", unread, "News")}</div>
    ${card(`<h3>Today</h3>${today.length ? today.map(t => `<div class="slot"><i>${t.start} to ${t.finish}</i><span>${t.is_break ? "Break" : esc(t.subject)}</span></div>`).join("") : "<small>No classes today</small>"}`)}
    ${card(`<h3>Latest news</h3>${news.slice(0, 3).map(n => `<div class="slot"><span>${esc(n.title)}<small>${n.created.slice(0, 10)}</small></span></div>`).join("") || "<small>Nothing yet</small>"}`)}`;
  v.querySelectorAll("[data-go]").forEach(b => b.onclick = () => show(b.dataset.go));
};

home = async function () {
  document.body.classList.remove("auth");
  const tabs = {student: ["Home", "Attendance", "Timetable", "Tasks", "More"], lecturer: ["Home", "Timetable", "Notes", "Tasks", "More"], admin: ["Home", "Timetable", "News", "Report", "Profile"]}[user.role];
  app.innerHTML = `<div class="top"><div><small>${new Date().toLocaleDateString("en-IN", {weekday: "long", day: "numeric", month: "long"})}</small><b class="brand">CAMPORA</b></div>
    <div class="avatar">${esc(user.name[0].toUpperCase())}</div></div><div id="view"></div>
    <nav>${tabs.map(t => `<button data-tab="${t}">${ic(t)}${t}</button>`).join("")}</nav>`;
  document.querySelectorAll("nav [data-tab]").forEach(b => b.onclick = () => { say(""); show(b.dataset.tab); });
  await show("Home");
};

const plainShow = show;
show = async function (tab) {
  if (tab === "More") {
    currentTab = "More";
    $("view").innerHTML = moreTabs().map(t => `<button class="alt menu" data-go="${t}">${ic(t)}${t === "AI" ? "AI Study Assistant" : t}</button>`).join("");
    $("view").querySelectorAll("[data-go]").forEach(b => b.onclick = () => show(b.dataset.go));
  } else await plainShow(tab);
  document.querySelectorAll("nav [data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === tab || (b.dataset.tab === "More" && moreTabs().includes(tab))));
  scrollTo(0, 0);
};
if (!user && localStorage.getItem("seen")) loginView();
