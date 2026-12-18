const native = window.Capacitor?.isNativePlatform?.();
const SKELETON = "<div class=\"sk\"></div><div class=\"sk\"></div><div class=\"sk\"></div>";
let currentTab = "Home";
document.documentElement.dataset.theme = localStorage.getItem("theme") || "dark";
const ICONS = {Home:"🏠",Attendance:"✅",Timetable:"🗓️",Notes:"📚",Tasks:"📝",News:"📢",AI:"🤖",Report:"📊",Profile:"👤"};

home = async function () {
  const tabs = {student: ["Home","Attendance","Timetable","Notes","Tasks","News","AI","Profile"],
    lecturer: ["Home","Timetable","Notes","Tasks","News","Profile"], admin: ["Home","Timetable","News","Report","Profile"]}[user.role];
  app.innerHTML = `<h2>Welcome, ${esc(user.name)}</h2><div id="view"></div><nav>${tabs.map(t => `<button data-tab="${t}"><span>${ICONS[t]}</span>${t}</button>`).join("")}</nav>`;
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { say(""); show(b.dataset.tab); });
  await show("Home");
};
show = async function (tab) {
  const v = $("view");
  currentTab = tab;
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  v.innerHTML = SKELETON;
  await ({Home: dashboard, Attendance: student, Timetable: timetableTab, Notes: notesTab, Tasks: tasksTab, News: newsTab, AI: aiTab, Report: reportTab, Profile: profileTab})[tab](v);
  if (user.role !== "admin") return;
  if (tab === "Home") await adminDelete(v);
  if (tab === "Timetable") await removeButtons(v, "/timetable", t => `${DAYS[t.weekday]} ${t.start}, ${t.is_break ? "Break" : t.subject}`);
  if (tab === "News") await removeButtons(v, "/announcements", n => n.title);
};
async function removeButtons(v, path, label) {
  const list = await api(path);
  v.insertAdjacentHTML("beforeend", card("<b>Delete</b>" + list.map(x => `<button class="alt" data-del="${x.id}">Delete: ${esc(label(x))}</button>`).join("")));
  v.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
    if (!confirm("Delete this?")) return;
    await api(`${path}/${b.dataset.del}/delete`, {}); show(currentTab);
  });
}
async function adminDelete(v) {
  const users = await api("/admin/users");
  v.insertAdjacentHTML("beforeend", card(`<b>Manage account</b><select id="mu">${options(users, u => u.name + ", " + u.role)}</select>
    ${field("mp", "New password", "password")}<button id="rp">Reset password</button><button class="alt" id="du">Delete account</button>`));
  $("rp").onclick = async () => { await api(`/admin/users/${val("mu")}/password`, {password: val("mp")}); say("Password changed"); };
  $("du").onclick = async () => { if (!confirm("Delete this account and its records?")) return; await api(`/admin/users/${val("mu")}/delete`, {}); show("Home"); };
}
async function reportTab(v) {
  const list = await api("/admin/report");
  v.innerHTML = card("<b>Attendance report</b>" + list.map(s => `<small>${esc(s.name)}: ${s.total ? Math.round(s.present * 100 / s.total) + "% (" + s.present + "/" + s.total + ")" : "not marked"}</small>`).join(""));
}
async function aiTab(v) {
  v.innerHTML = `<div id="chat"></div>${card(`${field("q", "Ask a study question")}<button id="ask">Ask</button>`)}`;
  const add = (who, text) => $("chat").insertAdjacentHTML("beforeend", card(`<b>${who}</b><p class="pre">${esc(text)}</p>`));
  $("ask").onclick = async () => {
    const question = val("q").trim();
    if (!question) return;
    add("You", question); $("q").value = ""; $("ask").disabled = true; say("Thinking");
    try { const r = await api("/ai", {question}); add("Assistant", r.answer); say(""); }
    finally { if ($("ask")) $("ask").disabled = false; }
  };
}
const webDownload = download;
download = async function (path) {
  if (!native) return webDownload(path);
  const r = await fetch(API_BASE + "/api" + path, {headers: {Authorization: "Bearer " + token}});
  if (!r.ok) return say("Download failed");
  const name = (r.headers.get("Content-Disposition") || "").split("filename=")[1]?.replace(/"/g, "") || "file";
  const data = await new Promise(async done => { const f = new FileReader(); f.onload = () => done(f.result.split(",")[1]); f.readAsDataURL(await r.blob()); });
  const {Filesystem, Share} = Capacitor.Plugins;
  const saved = await Filesystem.writeFile({path: name, data, directory: "CACHE"});
  await Share.share({title: name, url: saved.uri});
};
if (native) Capacitor.Plugins.App.addListener("backButton", () => {
  if (user && currentTab !== "Home") show("Home"); else Capacitor.Plugins.App.exitApp();
});

const plainLogin = loginView;
loginView = function () {
  plainLogin();
  app.insertAdjacentHTML("beforeend", `<button class="alt" id="srv">Server settings</button>`);
  $("srv").onclick = () => {
    app.innerHTML = card(`${field("url", "Server URL (https://...)", "url")}<button id="ss">Save</button>`);
    $("url").value = API_BASE;
    $("ss").onclick = () => { localStorage.setItem("server", val("url").trim().replace(/\/$/, "")); location.reload(); };
  };
};
function onboarding() {
  app.innerHTML = card(`<h2>Your campus in one place</h2><p>Check attendance and timetable, get notes, submit assignments and ask study doubts.</p><button id="start">Get started</button>`);
  $("start").onclick = () => { localStorage.setItem("seen", "1"); loginView(); };
}
document.body.insertAdjacentHTML("beforeend", `<div id="splash"><h1>CAMPORA</h1><p>Your Campus. One Smart Platform.</p></div>`);
setTimeout(() => $("splash").remove(), 1200);
localStorage.getItem("seen") ? loginView() : onboarding();

const ring = (pct, size = 72) => {
  const r = 28, c = 2 * Math.PI * r, col = pct >= 75 ? "var(--ok)" : pct >= 60 ? "var(--warn)" : "var(--bad)";
  return `<svg width="${size}" height="${size}" viewBox="0 0 72 72"><circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--line)" stroke-width="8"/>
  <circle cx="36" cy="36" r="${r}" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c * pct / 100} ${c}" transform="rotate(-90 36 36)"/>
  <text x="36" y="41" text-anchor="middle" font-size="16" font-weight="700" fill="currentColor">${Math.round(pct)}%</text></svg>`;
};
student = async function () {
  const r = await api("/me/attendance");
  const t = r.subjects.reduce((a, s) => a + s.total, 0), p = r.subjects.reduce((a, s) => a + s.present, 0);
  $("view").innerHTML = (t ? card(`<div class="ring">${ring(p * 100 / t, 84)}<div><b>Overall attendance</b><small>${p} of ${t} classes. Target 75%</small></div></div>`) : "")
    + r.subjects.map(s => card(s.total ? `<div class="ring">${ring(s.percent)}<div><b>${esc(s.name)}</b><small>${s.present}/${s.total} classes</small>
      <span class="pill">${s.need ? `Attend next ${s.need} to reach 75%` : `Can miss ${s.can_skip} more`}</span></div></div>` : `<b>${esc(s.name)}</b><small>No classes marked yet</small>`)).join("")
    + card(`<b>History</b>${r.history.map(h => `<small>${esc(h.day)}, ${esc(h.name)}: ${h.present ? "Present" : "Absent"}</small>`).join("") || "<small>Nothing yet</small>"}`);
};
const plainProfile = profileTab;
profileTab = async function (v) {
  await plainProfile(v);
  v.insertAdjacentHTML("beforeend", card(`<button class="alt" id="theme">Switch to ${document.documentElement.dataset.theme === "dark" ? "light" : "dark"} theme</button>`));
  $("theme").onclick = () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", t); document.documentElement.dataset.theme = t; show("Profile");
  };
};
