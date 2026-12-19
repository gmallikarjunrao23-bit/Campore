import os, pathlib, uuid, datetime
from flask import request, jsonify, g, send_from_directory
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash

def register(app, ROOT, role, rows, run, fail, body):
    UP = pathlib.Path(os.environ.get("UPLOAD_DIR", ROOT / "backend/uploads"))
    UP.mkdir(parents=True, exist_ok=True)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
    ALLOWED = {"pdf", "doc", "docx", "ppt", "pptx", "txt", "jpg", "png"}

    def save_file():
        f = request.files.get("file")
        name = secure_filename(f.filename) if f else ""
        if "." not in name or name.rsplit(".", 1)[1].lower() not in ALLOWED: return None
        stored = uuid.uuid4().hex + "_" + name
        f.save(UP / stored)
        return stored

    def my_subjects():
        u = g.user
        if u["role"] == "student": return rows("SELECT id,name FROM subjects WHERE class_id=?", u["class_id"])
        return rows("SELECT id,name FROM subjects WHERE lecturer_id=?", u["id"])

    def allowed(sid): return str(sid) in {str(s["id"]) for s in my_subjects()}
    def marks(): return ",".join(str(s["id"]) for s in my_subjects()) or "0"   # ids come from our database

    @app.get("/api/my-subjects")
    @role("student", "lecturer")
    def subs(): return jsonify(my_subjects())

    @app.get("/api/timetable")
    @role()
    def timetable():
        u = g.user
        where, arg = {"student": ("t.class_id=?", u["class_id"]), "lecturer": ("s.lecturer_id=?", u["id"]), "admin": ("1=?", 1)}[u["role"]]
        return jsonify(rows(f"SELECT t.id,t.weekday,t.start,t.finish,t.is_break,s.name subject,l.name lecturer,c.name class_name FROM timetable t JOIN classes c ON c.id=t.class_id LEFT JOIN subjects s ON s.id=t.subject_id LEFT JOIN users l ON l.id=s.lecturer_id WHERE {where} ORDER BY t.weekday,t.start", arg))

    @app.get("/api/all-subjects")
    @role("admin")
    def all_subjects(): return jsonify(rows("SELECT id,name,class_id FROM subjects"))

    @app.post("/api/timetable")
    @role("admin")
    def add_period():
        d = body()
        brk = bool(d.get("is_break"))
        start, finish, day, cls = d.get("start", ""), d.get("finish", ""), d.get("weekday"), d.get("class_id")
        sid = None if brk else d.get("subject_id")
        if not rows("SELECT 1 FROM classes WHERE id=?", cls) or day not in range(1, 7) or not start or start >= finish: return fail("Check class, day and time")
        if not brk and not rows("SELECT 1 FROM subjects WHERE id=? AND class_id=?", sid, cls): return fail("Subject does not belong to this class")
        run("INSERT INTO timetable(class_id,subject_id,weekday,start,finish,is_break) VALUES(?,?,?,?,?,?)", cls, sid, day, start, finish, int(brk))
        return jsonify(ok=True), 201

    @app.get("/api/notes")
    @role("student", "lecturer")
    def notes(): return jsonify(rows(f"SELECT n.id,n.title,n.uploaded,s.name subject FROM notes n JOIN subjects s ON s.id=n.subject_id WHERE s.id IN ({marks()}) ORDER BY n.id DESC"))

    @app.post("/api/notes")
    @role("lecturer")
    def add_note():
        sid, title = request.form.get("subject_id"), request.form.get("title", "").strip()
        if not allowed(sid) or not title: return fail("Subject and title needed")
        stored = save_file()
        if not stored: return fail("Choose a PDF, Office, text or image file")
        run("INSERT INTO notes(subject_id,title,filename) VALUES(?,?,?)", sid, title, stored)
        return jsonify(ok=True), 201

    def send(stored): return send_from_directory(UP, stored, as_attachment=True, download_name=stored.split("_", 1)[1])

    @app.get("/api/notes/<int:i>/file")
    @role("student", "lecturer")
    def note_file(i):
        r = rows("SELECT * FROM notes WHERE id=?", i)
        return send(r[0]["filename"]) if r and allowed(r[0]["subject_id"]) else fail("Not found", 404)

    @app.get("/api/assignments")
    @role("student", "lecturer")
    def assignments():
        return jsonify(rows(f"SELECT a.id,a.title,a.details,a.deadline,s.name subject,x.submitted FROM assignments a JOIN subjects s ON s.id=a.subject_id LEFT JOIN submissions x ON x.assignment_id=a.id AND x.student_id=? WHERE s.id IN ({marks()}) ORDER BY a.deadline", g.user["id"]))

    @app.post("/api/assignments")
    @role("lecturer")
    def add_assignment():
        d = body()
        try: due = datetime.date.fromisoformat(d.get("deadline", "")).isoformat()
        except (ValueError, TypeError): return fail("Valid deadline needed")
        if not allowed(d.get("subject_id")) or not str(d.get("title", "")).strip(): return fail("Subject and title needed")
        run("INSERT INTO assignments(subject_id,title,details,deadline) VALUES(?,?,?,?)", d["subject_id"], d["title"].strip(), str(d.get("details", "")), due)
        return jsonify(ok=True), 201

    def assignment(i):
        r = rows("SELECT * FROM assignments WHERE id=?", i)
        return r[0] if r and allowed(r[0]["subject_id"]) else None

    @app.post("/api/assignments/<int:i>/submit")
    @role("student")
    def submit(i):
        if not assignment(i): return fail("Not found", 404)
        stored = save_file()
        if not stored: return fail("Choose a PDF, Office, text or image file")
        run("INSERT INTO submissions(assignment_id,student_id,filename) VALUES(?,?,?) ON CONFLICT(assignment_id,student_id) DO UPDATE SET filename=excluded.filename, submitted=CURRENT_TIMESTAMP", i, g.user["id"], stored)
        return jsonify(ok=True)

    @app.get("/api/assignments/<int:i>/submissions")
    @role("lecturer")
    def submissions(i):
        if not assignment(i): return fail("Not found", 404)
        return jsonify(rows("SELECT x.id,u.name,x.submitted FROM submissions x JOIN users u ON u.id=x.student_id WHERE assignment_id=?", i))

    @app.get("/api/submissions/<int:i>/file")
    @role("lecturer")
    def submission_file(i):
        r = rows("SELECT * FROM submissions WHERE id=?", i)
        return send(r[0]["filename"]) if r and assignment(r[0]["assignment_id"]) else fail("Not found", 404)

    @app.get("/api/announcements")
    @role()
    def announcements():
        return jsonify(rows("SELECT a.id,a.title,a.body,a.created,u.name author,COALESCE(n.seen,1) seen FROM announcements a JOIN users u ON u.id=a.author_id LEFT JOIN notifications n ON n.announcement_id=a.id AND n.user_id=? ORDER BY a.id DESC", g.user["id"]))

    @app.post("/api/announcements")
    @role("lecturer", "admin")
    def announce():
        title, text = str(body().get("title", "")).strip(), str(body().get("body", "")).strip()
        if not title or not text: return fail("Title and message needed")
        i = run("INSERT INTO announcements(author_id,title,body) VALUES(?,?,?)", g.user["id"], title, text)
        run("INSERT INTO notifications(user_id,announcement_id) SELECT id,? FROM users WHERE id<>?", i, g.user["id"])
        return jsonify(ok=True), 201

    @app.post("/api/announcements/seen")
    @role()
    def seen():
        run("UPDATE notifications SET seen=1 WHERE user_id=?", g.user["id"])
        return jsonify(ok=True)

    @app.post("/api/profile")
    @role()
    def profile():
        name, pw = str(body().get("name", "")).strip(), str(body().get("password", ""))
        if not name or (pw and len(pw) < 8): return fail("Name needed; new password must be 8+ characters")
        run("UPDATE users SET name=? WHERE id=?", name, g.user["id"])
        if pw: run("UPDATE users SET password=? WHERE id=?", generate_password_hash(pw), g.user["id"])
        return jsonify(ok=True)
