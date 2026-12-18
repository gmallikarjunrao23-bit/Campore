CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN('student','lecturer','admin')), class_id INTEGER REFERENCES classes(id));
CREATE TABLE IF NOT EXISTS subjects(id INTEGER PRIMARY KEY, name TEXT NOT NULL, class_id INTEGER NOT NULL REFERENCES classes(id), lecturer_id INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS attendance(id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id), subject_id INTEGER NOT NULL REFERENCES subjects(id),
 day TEXT NOT NULL, present INTEGER NOT NULL CHECK(present IN(0,1)), UNIQUE(student_id,subject_id,day));
CREATE TABLE IF NOT EXISTS timetable(id INTEGER PRIMARY KEY, class_id INTEGER REFERENCES classes(id), subject_id INTEGER REFERENCES subjects(id), weekday INTEGER, start TEXT, finish TEXT, is_break INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, subject_id INTEGER REFERENCES subjects(id), title TEXT, filename TEXT, uploaded TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS assignments(id INTEGER PRIMARY KEY, subject_id INTEGER REFERENCES subjects(id), title TEXT, details TEXT, deadline TEXT);
CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY, assignment_id INTEGER REFERENCES assignments(id), student_id INTEGER REFERENCES users(id), filename TEXT, submitted TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(assignment_id,student_id));
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES users(id), title TEXT, body TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), announcement_id INTEGER REFERENCES announcements(id), seen INTEGER DEFAULT 0);
