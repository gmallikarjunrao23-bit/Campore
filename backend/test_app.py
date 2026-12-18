import os, sys, io, pathlib, runpy, tempfile
root = pathlib.Path(__file__).resolve().parent.parent
os.environ.update(DEMO_PASSWORD="testpass123", DB_PATH=os.path.join(tempfile.mkdtemp(), "t.db"))
os.environ.pop("AI_API_KEY", None)
runpy.run_path(str(root / "database/init_db.py"))
sys.path.insert(0, str(root / "backend"))
from app import app
c = app.test_client()
def H(e): return {"Authorization": "Bearer " + c.post("/api/login", json={"email": e, "password": "testpass123"}).json["token"]}
def P(u, h=None, **k): return c.post(u, headers=h, **k).status_code
l, s, a = H("lecturer@demo.in"), H("student@demo.in"), H("admin@demo.in")
assert P("/api/register", json={"name": "X", "email": "x@y.in", "password": "abcdefgh", "class_id": 1}) == 201
assert c.get("/api/admin/users", headers=s).status_code == 403
assert P("/api/subjects/1/attendance", l, json={"day": "2026-12-17", "marks": {"3": True}}) == 200
assert c.get("/api/me/attendance", headers=s).json["subjects"][0]["percent"] == 100
assert P("/api/timetable", a, json={"class_id": 1, "weekday": 4, "subject_id": 1, "start": "09:00", "finish": "10:00"}) == 201
assert P("/api/notes", l, data={"subject_id": "1", "title": "U1", "file": (io.BytesIO(b"hi"), "u1.txt")}) == 201
assert c.get("/api/notes/1/file", headers=s).data == b"hi"
assert P("/api/assignments", l, json={"subject_id": 1, "title": "A1", "deadline": "2026-12-30"}) == 201
assert P("/api/assignments/1/submit", s, data={"file": (io.BytesIO(b"ans"), "a.txt")}) == 200
assert P("/api/announcements", l, json={"title": "T", "body": "B"}) == 201
assert P("/api/ai", s, json={"question": "What is Ohm's law?"}) == 503
assert P("/api/timetable/1/delete", a) == 200
assert P("/api/announcements/1/delete", a) == 200
assert P("/api/admin/users/3/delete", a) == 200
assert P("/api/admin/users/2/delete", a) == 200
for f in (root / "backend/uploads").glob("*_u1.txt"): f.unlink()
for f in (root / "backend/uploads").glob("*_a.txt"): f.unlink()
print("ALL TESTS PASS")
