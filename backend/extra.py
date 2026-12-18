import os, json, urllib.request
from flask import jsonify, g
from werkzeug.security import generate_password_hash

def register(app, role, rows, run, fail, body):
    @app.post("/api/ai")
    @role("student")
    def ai():
        q = str(body().get("question", "")).strip()
        if not q or len(q) > 1000: return fail("Type a question under 1000 characters")
        key = os.environ.get("AI_API_KEY")
        if not key: return fail("AI is not configured. Set AI_API_KEY on the server.", 503)
        data = {"model": os.environ.get("AI_MODEL", "claude-haiku-5-5"), "max_tokens": 1000,
                "system": "You are a study assistant for diploma students. Answer academic questions simply with a short example. Plain text only.",
                "messages": [{"role": "user", "content": q}]}
        req = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(data).encode(),
              {"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r: out = json.load(r)
        except Exception as e:
            app.logger.warning("AI request failed: %s", e)
            return fail("AI service failed. Try again later.", 502)
        return jsonify(answer="".join(b.get("text", "") for b in out.get("content", [])))

    @app.post("/api/admin/users/<int:i>/delete")
    @role("admin")
    def delete_user(i):
        if i == g.user["id"]: return fail("You cannot delete yourself")
        run("DELETE FROM notifications WHERE user_id=? OR announcement_id IN (SELECT id FROM announcements WHERE author_id=?)", i, i)
        for sql in ("DELETE FROM attendance WHERE student_id=?", "DELETE FROM submissions WHERE student_id=?",
                    "DELETE FROM announcements WHERE author_id=?", "UPDATE subjects SET lecturer_id=NULL WHERE lecturer_id=?", "DELETE FROM users WHERE id=?"):
            run(sql, i)
        return jsonify(ok=True)

    @app.post("/api/admin/users/<int:i>/password")
    @role("admin")
    def reset_password(i):
        pw = str(body().get("password", ""))
        if len(pw) < 8: return fail("8+ characters needed")
        run("UPDATE users SET password=? WHERE id=?", generate_password_hash(pw), i)
        return jsonify(ok=True)

    @app.post("/api/announcements/<int:i>/delete")
    @role("admin")
    def delete_news(i):
        run("DELETE FROM notifications WHERE announcement_id=?", i)
        run("DELETE FROM announcements WHERE id=?", i)
        return jsonify(ok=True)

    @app.post("/api/timetable/<int:i>/delete")
    @role("admin")
    def delete_period(i):
        run("DELETE FROM timetable WHERE id=?", i)
        return jsonify(ok=True)

    @app.get("/api/admin/report")
    @role("admin")
    def report():
        return jsonify(rows("SELECT u.name, COUNT(a.id) total, COALESCE(SUM(a.present),0) present FROM users u LEFT JOIN attendance a ON a.student_id=u.id WHERE u.role='student' GROUP BY u.id ORDER BY u.name"))
