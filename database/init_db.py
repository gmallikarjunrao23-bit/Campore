import os, sqlite3, pathlib
from werkzeug.security import generate_password_hash
here = pathlib.Path(__file__).parent
pw = os.environ.get("DEMO_PASSWORD")
if not pw or len(pw) < 8: raise SystemExit("Set DEMO_PASSWORD (8+ characters) first")
db = sqlite3.connect(os.environ.get("DB_PATH", here / "campora.db"))
db.executescript((here / "schema.sql").read_text())
h = generate_password_hash(pw)
db.execute("INSERT OR IGNORE INTO classes VALUES(1,'DCME 1st Year')")
for i, n, e, r, c in [(1,'Demo Admin','admin@demo.in','admin',None),(2,'Demo Lecturer','lecturer@demo.in','lecturer',None),(3,'Demo Student','student@demo.in','student',1)]:
    db.execute("INSERT OR IGNORE INTO users VALUES(?,?,?,?,?,?)", (i,n,e,h,r,c))
db.execute("INSERT OR IGNORE INTO subjects VALUES(1,'Engineering Mathematics',1,2)")
db.commit(); print("Database ready")
