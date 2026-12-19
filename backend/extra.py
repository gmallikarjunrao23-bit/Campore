import os, json, urllib.request, urllib.error
from flask import jsonify, g
from werkzeug.security import generate_password_hash

def register(app, role, rows, run, fail, body):
    @app.post("/api/ai")
    @role("student")
    def ai():
        q = str(body().get("question", "")).strip()
        if not q or len(q) > 1000: return fail("Type a question under 1000 characters")
        groq = os.environ.get("GROQ_API_KEY", "").strip()
        key = groq or os.environ.get("AI_API_KEY", "").strip()
        if not key:
            return fail("AI is not configured. Contact your college administrator.", 503)
        prompt = "You are a study assistant for diploma students. Answer academic questions simply with a short example. Plain text only."
        messages = [{"role": "user", "content": q}]
        data = {"max_tokens": 1000, "messages": messages}
        headers = {"Content-Type": "application/json"}
        if groq:
            url = "https://api.groq.com/openai/v1/chat/completions"
            headers["Authorization"] = "Bearer " + groq
            data["model"] = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
            messages.insert(0, {"role": "system", "content": prompt})
        else:
            url = "https://api.anthropic.com/v1/messages"
            headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
            data.update(model=os.environ.get("AI_MODEL", "claude-haiku-5-5"), system=prompt)
        req = urllib.request.Request(url, json.dumps(data).encode(), headers)
        try:
            with urllib.request.urlopen(req, timeout=15) as response:
                out = json.load(response)
            if groq:
                answer = out["choices"][0]["message"]["content"]
            else:
                answer = "".join(b.get("text", "") for b in out["content"])
            if isinstance(answer, str) and answer.strip():
                return jsonify(answer=answer.strip())
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                return fail("Too many questions. Please wait and try again.", 429)
            app.logger.warning("AI provider status %s", exc.code)
        except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError):
            app.logger.warning("AI provider unavailable or returned an invalid response")
        return fail("AI service failed. Try again later.", 502)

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
