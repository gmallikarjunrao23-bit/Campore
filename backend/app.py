import os, sqlite3, pathlib, secrets, datetime
from functools import wraps
from flask import Flask, request, jsonify, g, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadData

ROOT = pathlib.Path(__file__).resolve().parent.parent
app = Flask(__name__, static_folder=None)
signer = URLSafeTimedSerializer(os.environ.get("SECRET_KEY") or secrets.token_hex(32), salt="campora-volume-v1")

def db():
    if "db" not in g:
        g.db = sqlite3.connect(os.environ.get("DB_PATH", ROOT / "database/campora.db"), timeout=5)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db

@app.teardown_appcontext
def close(_):
    if "db" in g: g.db.close()

@app.after_request
def cors(r):
    r.headers["Access-Control-Allow-Origin"] = "*"
    r.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
    r.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    r.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
    return r

def rows(sql, *a): return [dict(x) for x in db().execute(sql, a)]
def fail(msg, code=400): return jsonify(error=msg), code

def run(sql, *a):
    cur = db().execute(sql, a); db().commit(); return cur.lastrowid

def role(*allowed):
    def wrap(f):
        @wraps(f)
        def inner(*a, **k):
            try: uid = signer.loads(request.headers.get("Authorization", "")[7:], max_age=86400)
            except BadData: return fail("Please log in again", 401)
            u = rows("SELECT id,name,email,role,class_id FROM users WHERE id=?", uid)
            if not u: return fail("Please log in again", 401)
            if allowed and u[0]["role"] not in allowed: return fail("Not allowed", 403)
            g.user = u[0]
            return f(*a, **k)
        return inner
    return wrap

def body(): return request.get_json(silent=True) or {}

def add_user(d, kind):
    name, email, pw = [str(d.get(k, "")).strip() for k in ("name", "email", "password")]
    if not name or "@" not in email or len(pw) < 8: return fail("Name, valid email and 8+ character password needed")
    cls = d.get("class_id") if kind == "student" else None
    if kind == "student" and not rows("SELECT 1 FROM classes WHERE id=?", cls): return fail("Choose a class")
    try: run("INSERT INTO users(name,email,password,role,class_id) VALUES(?,?,?,?,?)", name, email.lower(), generate_password_hash(pw), kind, cls)
    except sqlite3.IntegrityError: return fail("Email already registered", 409)
    return jsonify(ok=True), 201

@app.get("/api/classes")
def classes(): return jsonify(rows("SELECT * FROM classes"))

@app.post("/api/register")
def register(): return add_user(body(), "student")

@app.post("/api/login")
def login():
    d = body()
    u = rows("SELECT * FROM users WHERE email=?", str(d.get("email", "")).strip().lower())
    if not u or not check_password_hash(u[0]["password"], str(d.get("password", ""))): return fail("Wrong email or password", 401)
    return jsonify(token=signer.dumps(u[0]["id"]), user={k: u[0][k] for k in ("id", "name", "role")})

@app.post("/api/admin/users")
@role("admin")
def admin_user():
    d = body()
    if d.get("role") not in ("student", "lecturer"): return fail("Role must be student or lecturer")
    return add_user(d, d["role"])

@app.get("/api/admin/users")
@role("admin")
def users(): return jsonify(rows("SELECT id,name,email,role FROM users ORDER BY role,name"))

@app.post("/api/admin/classes")
@role("admin")
def add_class():
    name = str(body().get("name", "")).strip()
    if not name: return fail("Class name needed")
    try: run("INSERT INTO classes(name) VALUES(?)", name)
    except sqlite3.IntegrityError: return fail("Class already exists", 409)
    return jsonify(ok=True), 201

@app.post("/api/admin/subjects")
@role("admin")
def add_subject():
    d = body(); name = str(d.get("name", "")).strip()
    if not name or not rows("SELECT 1 FROM classes WHERE id=?", d.get("class_id")) or not rows("SELECT 1 FROM users WHERE id=? AND role='lecturer'", d.get("lecturer_id")):
        return fail("Name, class and lecturer needed")
    run("INSERT INTO subjects(name,class_id,lecturer_id) VALUES(?,?,?)", name, d["class_id"], d["lecturer_id"])
    return jsonify(ok=True), 201

@app.get("/api/subjects")
@role("lecturer")
def subjects(): return jsonify(rows("SELECT s.id,s.name,c.name class_name FROM subjects s JOIN classes c ON c.id=s.class_id WHERE lecturer_id=?", g.user["id"]))

def own_subject(sid):
    s = rows("SELECT * FROM subjects WHERE id=? AND lecturer_id=?", sid, g.user["id"])
    return s[0] if s else None

@app.get("/api/subjects/<int:sid>/attendance")
@role("lecturer")
def sheet(sid):
    s = own_subject(sid)
    if not s: return fail("Not your subject", 403)
    return jsonify(rows("SELECT u.id,u.name,a.present FROM users u LEFT JOIN attendance a ON a.student_id=u.id AND a.subject_id=? AND a.day=? WHERE u.role='student' AND u.class_id=? ORDER BY u.name",
                        sid, request.args.get("day", ""), s["class_id"]))

@app.post("/api/subjects/<int:sid>/attendance")
@role("lecturer")
def mark(sid):
    s = own_subject(sid)
    if not s: return fail("Not your subject", 403)
    d = body(); marks = d.get("marks")
    try: day = datetime.date.fromisoformat(d.get("day", "")).isoformat()
    except (ValueError, TypeError): return fail("Valid date needed")
    valid = {str(x["id"]) for x in rows("SELECT id FROM users WHERE role='student' AND class_id=?", s["class_id"])}
    if not isinstance(marks, dict) or not marks or not set(marks) <= valid: return fail("Invalid student list")
    for uid, p in marks.items():
        db().execute("INSERT INTO attendance(student_id,subject_id,day,present) VALUES(?,?,?,?) ON CONFLICT(student_id,subject_id,day) DO UPDATE SET present=excluded.present",
                     (int(uid), sid, day, 1 if p else 0))
    db().commit()
    return jsonify(ok=True)

@app.get("/api/me/attendance")
@role("student")
def mine():
    data = rows("SELECT s.name, COUNT(a.id) total, COALESCE(SUM(a.present),0) present FROM subjects s LEFT JOIN attendance a ON a.subject_id=s.id AND a.student_id=? WHERE s.class_id=? GROUP BY s.id",
                g.user["id"], g.user["class_id"])
    for x in data:
        t, p = x["total"], x["present"]
        x["percent"] = round(p * 100 / t, 1) if t else None
        x["need"] = max(0, 3 * t - 4 * p)          # classes to attend to reach 75%
        x["can_skip"] = max(0, (4 * p - 3 * t) // 3)  # classes that can be missed
    history = rows("SELECT a.day,s.name,a.present FROM attendance a JOIN subjects s ON s.id=a.subject_id WHERE student_id=? ORDER BY day DESC LIMIT 60", g.user["id"])
    return jsonify(subjects=data, history=history)

@app.get("/")
def home(): return send_from_directory(ROOT / "frontend", "index.html")

@app.get("/<any(css,js):folder>/<path:name>")
def static_files(folder, name): return send_from_directory(ROOT / "frontend" / folder, name)

from more import register as register_more
register_more(app, ROOT, role, rows, run, fail, body)
from extra import register as register_extra
register_extra(app, role, rows, run, fail, body)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
