// Toast messages: #msg floats on top, turns red for errors, hides itself
(() => {
  const msg = $("msg");
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    const text = msg.textContent.trim();
    msg.classList.toggle("bad", /error|cannot|wrong|fail|not allowed|needed|invalid|already|log in again/i.test(text));
    if (text) timer = setTimeout(() => { msg.textContent = ""; }, 3500);
  }).observe(msg, {childList: true, characterData: true, subtree: true});
})();

// Stay logged in: expired sessions send the user back to login
const plainApi = api;
api = async function (...args) {
  try { return await plainApi(...args); }
  catch (e) {
    if (e.message === "Please log in again") { token = user = null; loginView(); }
    throw e;
  }
};
const savedHome = home;
home = async function () {
  localStorage.setItem("auth", JSON.stringify({token, user}));
  return savedHome();
};
const savedLogin = loginView;
loginView = function () {
  if (!user) localStorage.removeItem("auth");
  savedLogin();
};
try {
  const saved = JSON.parse(localStorage.getItem("auth"));
  if (saved?.token) { token = saved.token; user = saved.user; home(); }
  else if (localStorage.getItem("seen")) loginView();
} catch { loginView(); }
