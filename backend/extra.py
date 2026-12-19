import os, json, urllib.request, urllib.error
from functools import lru_cache
from groq import Groq, APIStatusError, APIError
from flask import jsonify, g
from werkzeug.security import generate_password_hash

PROMPT = "You are a study assistant for diploma students. Answer academic questions simply with a short example. Plain text only."


@lru_cache(maxsize=1)
def active_model():
    """Select an available chat model from the account's published catalogue."""
    with Groq(timeout=5, max_retries=0) as client:
        ids = {m.id for m in client.models.list().data if getattr(m, "active", True)}
    for name in (os.getenv("GROQ_MODEL"), "openai/gpt-oss-20b", "llama-3.1-8b-instant",
                 "openai/gpt-oss-120b", "qwen/qwen3-32b", "groq/compound-mini"):
        if name and name in ids:
            return name
    raise ValueError("No supported model available")


def groq_answer(question, limit=1000):
    """Use the server's configured Groq account without logging conversation data."""
    with Groq(timeout=15, max_retries=0) as client:
        result = client.chat.completions.create(
            model=active_model(),
            messages=[{"role": "system", "content": PROMPT},
                      {"role": "user", "content": question}],
            max_completion_tokens=limit,
        )
        return result.choices[0].message.content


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
        try:
            if groq:
                answer = groq_answer(q)
            else:
                data = {"model": os.environ.get("AI_MODEL", "claude-haiku-5-5"),
                        "max_tokens": 1000, "system": PROMPT,
                        "messages": [{"role": "user", "content": q}]}
                headers = {"Content-Type": "application/json", "x-api-key": key,
                           "anthropic-version": "2023-06-01"}
                req = urllib.request.Request("https://api.anthropic.com/v1/messages",
                                             json.dumps(data).encode(), headers)
                with urllib.request.urlopen(req, timeout=15) as response:
                    out = json.load(response)
                answer = "".join(b.get("text", "") for b in out["content"])
            if isinstance(answer, str) and answer.strip():
                return jsonify(answer=answer.strip())
        except (APIStatusError, urllib.error.HTTPError) as exc:
            status = exc.status_code if isinstance(exc, APIStatusError) else exc.code
            app.logger.warning("AI provider status %s", status)
            if status in (401, 403):
                return fail("The AI provider denied access. Ask your college administrator to check the AI configuration.", 503)
            if status == 429:
                return fail("Too many questions. Please wait and try again.", 429)
        except (APIError, OSError, ValueError, KeyError, IndexError, TypeError, AttributeError):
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


if __name__ == "__main__" or os.getenv("CAMPORA_AI_CHECK") == "1":
    # Optional operator check. Never print a response body or a credential.
    try:
        print("AI check model", active_model(), flush=True)
        result = groq_answer("What is two plus two? Reply with the digit only.", 512)
        print("AI check", "passed" if result and result.strip() == "4" else "unexpected response", flush=True)
    except APIStatusError as error:
        code = getattr(error, "code", None)
        reason = code if isinstance(code, str) and code in {
            "invalid_api_key", "model_decommissioned", "model_not_found",
            "model_permission_blocked_org", "model_permission_blocked_project",
            "organization_restricted", "rate_limit_exceeded"
        } else "unknown"
        print("AI check status", error.status_code, reason, flush=True)
    except Exception as error:
        print("AI check failed", type(error).__name__, flush=True)
