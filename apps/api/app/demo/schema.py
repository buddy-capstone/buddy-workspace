"""Demo database schema (SQLite).

Three groups of tables share one file:
- ``portal_*``: the mock university portal. It is the system of record.
- ``link_*``: the hand-over area between the portal and BUDDY.
- ``buddy_*``: BUDDY's own workspace records (work cards, tasks, calendar, files).
- ``demo_*``: bookkeeping for the generator (seed, planted cases).

Amounts are integer KRW. Dates are ``YYYY-MM-DD`` text, timestamps are ISO 8601
text. Everything here is synthetic.
"""

SCHEMA_VERSION = "5"

SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE demo_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Cases planted on purpose for the presentation and for tests.
CREATE TABLE demo_plants (
  key  TEXT PRIMARY KEY,
  ref  TEXT NOT NULL,
  note TEXT NOT NULL
);

-- ---------------------------------------------------------------- organisation
CREATE TABLE portal_units (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('SCHOLARSHIP', 'PARTNER', 'SUPPORT'))
);

CREATE TABLE portal_users (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  unit_id    TEXT REFERENCES portal_units(id),
  role       TEXT NOT NULL CHECK (role IN (
    'SCHOLARSHIP_OFFICER', 'NATIONAL_AID_OFFICER', 'TEAM_MANAGER',
    'UNIT_STAFF', 'FINANCE', 'IT_ADMIN', 'STUDENT')),
  student_no TEXT REFERENCES portal_students(student_no),
  -- Filled for accounts the computing centre adds on the account screen.
  created_by TEXT REFERENCES portal_users(id),
  created_at TEXT
);

CREATE TABLE portal_menus (
  id        TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES portal_menus(id),
  service   TEXT NOT NULL CHECK (service IN ('ADMIN', 'STUDENT')),
  label     TEXT NOT NULL,
  sort      INTEGER NOT NULL
);

CREATE TABLE portal_role_menus (
  role    TEXT NOT NULL,
  menu_id TEXT NOT NULL REFERENCES portal_menus(id),
  PRIMARY KEY (role, menu_id)
);

CREATE TABLE portal_notices (
  id        INTEGER PRIMARY KEY,
  title     TEXT NOT NULL,
  posted_on TEXT NOT NULL,
  author    TEXT NOT NULL
);

-- ---------------------------------------------------------------- academics
CREATE TABLE portal_colleges (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE portal_departments (
  id                    TEXT PRIMARY KEY,
  college_id            TEXT NOT NULL REFERENCES portal_colleges(id),
  name                  TEXT NOT NULL UNIQUE,
  status                TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CLOSED')),
  tuition               INTEGER NOT NULL CHECK (tuition > 0),
  career_lecture_exempt INTEGER NOT NULL DEFAULT 0 CHECK (career_lecture_exempt IN (0, 1))
);

-- A department that was renamed or merged. Students admitted before
-- ``from_admission_year`` stay in the old department.
CREATE TABLE portal_dept_reorgs (
  id                  INTEGER PRIMARY KEY,
  old_dept_id         TEXT NOT NULL REFERENCES portal_departments(id),
  new_dept_id         TEXT NOT NULL REFERENCES portal_departments(id),
  from_admission_year INTEGER NOT NULL
);

CREATE TABLE portal_terms (
  id         TEXT PRIMARY KEY,
  year       INTEGER NOT NULL,
  semester   INTEGER NOT NULL CHECK (semester IN (1, 2)),
  starts_on  TEXT NOT NULL,
  ends_on    TEXT NOT NULL,
  is_current INTEGER NOT NULL CHECK (is_current IN (0, 1))
);

CREATE TABLE portal_term_schedules (
  id        INTEGER PRIMARY KEY,
  term_id   TEXT NOT NULL REFERENCES portal_terms(id),
  name      TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on   TEXT NOT NULL
);

-- The per-term grouping the scholarship office re-enters every semester.
CREATE TABLE portal_dept_mappings (
  term_id        TEXT NOT NULL REFERENCES portal_terms(id),
  dept_id        TEXT NOT NULL REFERENCES portal_departments(id),
  year_level     INTEGER NOT NULL CHECK (year_level BETWEEN 1 AND 4),
  mapped_dept_id TEXT NOT NULL REFERENCES portal_departments(id),
  PRIMARY KEY (term_id, dept_id, year_level)
);

CREATE TABLE portal_highschools (
  code     TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  region   TEXT NOT NULL,
  is_metro INTEGER NOT NULL CHECK (is_metro IN (0, 1))
);

CREATE TABLE portal_students (
  student_no      TEXT PRIMARY KEY CHECK (student_no GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' AND length(student_no) = 8),
  name            TEXT NOT NULL,
  dept_id         TEXT NOT NULL REFERENCES portal_departments(id),
  admission_year  INTEGER NOT NULL,
  year_level      INTEGER NOT NULL CHECK (year_level BETWEEN 1 AND 4),
  status          TEXT NOT NULL CHECK (status IN ('ENROLLED', 'LEAVE', 'WITHDRAWN')),
  highschool_code TEXT REFERENCES portal_highschools(code)
);
CREATE INDEX idx_students_dept ON portal_students(dept_id, year_level);

-- Raw high-school records of this year's freshmen: one row per subject.
-- ``grade_rank`` is NULL for subjects graded by achievement level only.
CREATE TABLE portal_highschool_grades (
  id           INTEGER PRIMARY KEY,
  student_no   TEXT NOT NULL REFERENCES portal_students(student_no),
  hs_year      INTEGER NOT NULL CHECK (hs_year BETWEEN 1 AND 3),
  hs_semester  INTEGER NOT NULL CHECK (hs_semester IN (1, 2)),
  subject      TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('GENERAL', 'CAREER')),
  grade_rank   INTEGER CHECK (grade_rank BETWEEN 1 AND 9),
  achievement  TEXT CHECK (achievement IN ('A', 'B', 'C')),
  UNIQUE (student_no, hs_year, hs_semester, subject)
);
CREATE INDEX idx_hs_grades_student ON portal_highschool_grades(student_no);

CREATE TABLE portal_tuition_bills (
  id         INTEGER PRIMARY KEY,
  student_no TEXT NOT NULL REFERENCES portal_students(student_no),
  term_id    TEXT NOT NULL REFERENCES portal_terms(id),
  amount     INTEGER NOT NULL CHECK (amount > 0),
  status     TEXT NOT NULL CHECK (status IN ('PAID', 'UNPAID')),
  UNIQUE (student_no, term_id)
);

-- Account the student typed into the portal. Numbers are masked from the start.
CREATE TABLE portal_bank_accounts (
  student_no     TEXT PRIMARY KEY REFERENCES portal_students(student_no),
  bank           TEXT NOT NULL,
  account_masked TEXT NOT NULL CHECK (account_masked GLOB '[*][*][*]-[*][*][*]-[0-9][0-9][0-9][0-9]'),
  registered_on  TEXT NOT NULL
);

-- Account the student gave to the national aid foundation. The portal only
-- knows that one exists; it is never used for payment without the student.
CREATE TABLE portal_foundation_accounts (
  student_no     TEXT PRIMARY KEY REFERENCES portal_students(student_no),
  bank           TEXT NOT NULL,
  account_masked TEXT NOT NULL CHECK (account_masked GLOB '[*][*][*]-[*][*][*]-[0-9][0-9][0-9][0-9]')
);

-- ---------------------------------------------------------------- scholarships
CREATE TABLE portal_scholarship_codes (
  code          TEXT PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  origin        TEXT NOT NULL CHECK (origin IN ('INTERNAL', 'EXTERNAL')),
  category      TEXT NOT NULL,
  tuition_bound INTEGER NOT NULL CHECK (tuition_bound IN (0, 1)),
  unit_id       TEXT REFERENCES portal_units(id)
);

CREATE TABLE portal_budgets (
  id               INTEGER PRIMARY KEY,
  fiscal_year      INTEGER NOT NULL,
  unit_id          TEXT NOT NULL REFERENCES portal_units(id),
  scholarship_code TEXT REFERENCES portal_scholarship_codes(code),
  amount           INTEGER NOT NULL CHECK (amount >= 0)
);

CREATE TABLE portal_merit_criteria (
  term_id TEXT NOT NULL REFERENCES portal_terms(id),
  tier    TEXT NOT NULL,
  quota   INTEGER NOT NULL CHECK (quota >= 0),
  rate    INTEGER NOT NULL CHECK (rate BETWEEN 1 AND 100),  -- share of tuition, percent
  PRIMARY KEY (term_id, tier)
);

-- National aid application and income bracket per term (0 = basic livelihood /
-- near poverty, 1-10 = bracket, NULL = not decided or not applied).
CREATE TABLE portal_aid_applications (
  term_id    TEXT NOT NULL REFERENCES portal_terms(id),
  student_no TEXT NOT NULL REFERENCES portal_students(student_no),
  applied    INTEGER NOT NULL CHECK (applied IN (0, 1)),
  bracket    INTEGER CHECK (bracket BETWEEN 0 AND 10),
  PRIMARY KEY (term_id, student_no),
  CHECK (applied = 1 OR bracket IS NULL)
);

-- Outside requirements typed in by the office (career lecture completion).
CREATE TABLE portal_external_completions (
  term_id    TEXT NOT NULL REFERENCES portal_terms(id),
  student_no TEXT NOT NULL REFERENCES portal_students(student_no),
  kind       TEXT NOT NULL CHECK (kind IN ('CAREER_LECTURE')),
  completed  INTEGER NOT NULL CHECK (completed IN (0, 1)),
  PRIMARY KEY (term_id, student_no, kind)
);

CREATE TABLE portal_edocs (
  doc_no          TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN (
    'PAYMENT_BASIS', 'ROSTER', 'COMPLETION_LIST', 'NEW_SCHOLARSHIP', 'REORG_NOTICE', 'BUDGET_NOTICE', 'RAW_DATA', 'FUND_NOTICE')),
  sender_unit_id  TEXT NOT NULL REFERENCES portal_units(id),
  receiver_unit_id TEXT NOT NULL REFERENCES portal_units(id),
  status          TEXT NOT NULL CHECK (status IN ('IN_PROGRESS', 'APPROVED')),
  dated_on        TEXT NOT NULL,
  attachment_name TEXT,
  scholarship_hint TEXT,
  -- The text of the document. Kept only for a fund notice (FUND_NOTICE), which BUDDY reads to plan an allocation.
  body            TEXT
);

-- Rows of a list attached to a received document (nominee roster or
-- completion list), kept exactly as the sending unit wrote them.
CREATE TABLE portal_edoc_rows (
  id         INTEGER PRIMARY KEY,
  doc_no     TEXT NOT NULL REFERENCES portal_edocs(doc_no),
  line_no    INTEGER NOT NULL,
  student_no TEXT NOT NULL,
  name       TEXT NOT NULL,
  dept_name  TEXT NOT NULL,
  amount     INTEGER,
  note       TEXT NOT NULL DEFAULT '',
  UNIQUE (doc_no, line_no)
);

CREATE TABLE portal_resolutions (
  id               TEXT PRIMARY KEY,
  term_id          TEXT NOT NULL REFERENCES portal_terms(id),
  title            TEXT NOT NULL,
  scholarship_code TEXT NOT NULL REFERENCES portal_scholarship_codes(code),
  status           TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'CONFIRMED')),
  edoc_no          TEXT REFERENCES portal_edocs(doc_no),
  funds_received_on TEXT,
  drafted_on       TEXT NOT NULL,
  paid_on          TEXT,
  headcount        INTEGER NOT NULL CHECK (headcount > 0),
  total_amount     INTEGER NOT NULL,
  -- Filled on vouchers written or edited on the voucher screen; NULL on the generated history.
  summary          TEXT,
  note             TEXT NOT NULL DEFAULT '',
  drafted_by       TEXT REFERENCES portal_users(id),
  submitted_by     TEXT REFERENCES portal_users(id),
  submitted_at     TEXT,
  CHECK (status = 'DRAFT' OR edoc_no IS NOT NULL)
);

-- The scholarship ledger: one row per student, term and scholarship.
CREATE TABLE portal_awards (
  id               INTEGER PRIMARY KEY,
  term_id          TEXT NOT NULL REFERENCES portal_terms(id),
  student_no       TEXT NOT NULL REFERENCES portal_students(student_no),
  scholarship_code TEXT NOT NULL REFERENCES portal_scholarship_codes(code),
  amount           INTEGER NOT NULL CHECK (amount > 0),
  pay_type         TEXT NOT NULL CHECK (pay_type IN ('CASH', 'TUITION_WAIVER', 'LOAN_REPAY')),
  status           TEXT NOT NULL CHECK (status IN ('CREATED', 'REGISTERED', 'RESOLVED', 'PAID')),
  source_unit_id   TEXT NOT NULL REFERENCES portal_units(id),
  resolution_id    TEXT REFERENCES portal_resolutions(id),
  UNIQUE (term_id, student_no, scholarship_code)
);
CREATE INDEX idx_awards_student ON portal_awards(student_no, term_id);
CREATE INDEX idx_awards_resolution ON portal_awards(resolution_id);

-- Rows waiting on the "장학생 생성" screen: brought in from the BUDDY inbox (or
-- an upload), not on the ledger until a person presses save there.
CREATE TABLE portal_award_drafts (
  id               INTEGER PRIMARY KEY,
  inbox_id         INTEGER REFERENCES link_inbox(id),
  term_id          TEXT NOT NULL REFERENCES portal_terms(id),
  student_no       TEXT NOT NULL,
  scholarship_code TEXT NOT NULL REFERENCES portal_scholarship_codes(code),
  amount           INTEGER NOT NULL,
  pay_type         TEXT NOT NULL CHECK (pay_type IN ('CASH', 'TUITION_WAIVER', 'LOAN_REPAY')),
  source_unit_id   TEXT NOT NULL REFERENCES portal_units(id),
  imported_by      TEXT NOT NULL REFERENCES portal_users(id),
  imported_at      TEXT NOT NULL
);

-- Settings rows brought in from the BUDDY inbox, waiting on their settings screen until a person saves them.
CREATE TABLE portal_setting_drafts (
  id          INTEGER PRIMARY KEY,
  inbox_id    INTEGER REFERENCES link_inbox(id),
  section     TEXT NOT NULL CHECK (section IN ('MAPPING', 'CODES', 'COMPLETIONS')),
  term_id     TEXT NOT NULL REFERENCES portal_terms(id),
  payload     TEXT NOT NULL,
  imported_by TEXT NOT NULL REFERENCES portal_users(id),
  imported_at TEXT NOT NULL
);

CREATE TABLE portal_aid_changes (
  id               INTEGER PRIMARY KEY,
  term_id          TEXT NOT NULL REFERENCES portal_terms(id),
  student_no       TEXT NOT NULL REFERENCES portal_students(student_no),
  scholarship_code TEXT NOT NULL REFERENCES portal_scholarship_codes(code),
  old_amount       INTEGER NOT NULL,
  new_amount       INTEGER NOT NULL,
  changed_on       TEXT NOT NULL,
  reason           TEXT NOT NULL
);

CREATE TABLE portal_loans (
  id                     INTEGER PRIMARY KEY,
  term_id                TEXT NOT NULL REFERENCES portal_terms(id),
  student_no             TEXT NOT NULL REFERENCES portal_students(student_no),
  lender                 TEXT NOT NULL,
  amount                 INTEGER NOT NULL CHECK (amount > 0),
  virtual_account_masked TEXT,
  UNIQUE (term_id, student_no)
);

-- ---------------------------------------------------------------- link area
-- Upload drafts BUDDY puts in front of the portal. Nothing reaches the ledger
-- until a person imports the draft inside the portal.
CREATE TABLE link_inbox (
  id           INTEGER PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('AWARD_ROSTER', 'RESOLUTION_DRAFT', 'SETTINGS_DRAFT')),
  title        TEXT NOT NULL,
  file_name    TEXT NOT NULL,
  payload      TEXT NOT NULL,
  row_count    INTEGER NOT NULL,
  total_amount INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL CHECK (status IN ('PENDING', 'IMPORTED', 'RETURNED')),
  created_by   TEXT NOT NULL REFERENCES portal_users(id),
  created_at   TEXT NOT NULL,
  handled_by   TEXT REFERENCES portal_users(id),
  handled_at   TEXT,
  note         TEXT NOT NULL DEFAULT '',   -- why it was returned
  idem_key     TEXT UNIQUE                 -- same key, same item: a repeated send makes no second draft
);

-- Rows a person picked on a portal screen and handed to BUDDY to prepare.
CREATE TABLE link_outbox (
  id           INTEGER PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('AWARD_SELECTION')),
  title        TEXT NOT NULL,
  payload      TEXT NOT NULL,
  row_count    INTEGER NOT NULL,
  total_amount INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL CHECK (status IN ('NEW', 'TAKEN')),
  created_by   TEXT NOT NULL REFERENCES portal_users(id),
  created_at   TEXT NOT NULL
);

CREATE TABLE link_sync_log (
  id         INTEGER PRIMARY KEY,
  interface  TEXT NOT NULL,
  actor      TEXT NOT NULL REFERENCES portal_users(id),
  row_count  INTEGER NOT NULL,
  at         TEXT NOT NULL
);

CREATE TABLE link_events (
  id          INTEGER PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN (
    'ACCOUNT_REGISTERED', 'AID_AMOUNT_CHANGED', 'ENROLLMENT_CHANGED', 'RESOLUTION_STATUS_CHANGED')),
  ref         TEXT NOT NULL,
  detail      TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

-- ---------------------------------------------------------------- BUDDY workspace
-- Work cards, tasks, calendar entries, folders, file records and history of one unit's shared
-- workspace. One row per record, kept as the JSON the web app works with. No portal data lives here.
CREATE TABLE buddy_records (
  unit_id    TEXT NOT NULL REFERENCES portal_units(id),
  collection TEXT NOT NULL CHECK (collection IN ('works', 'tasks', 'events', 'folders', 'documents', 'plans', 'audit')),
  id         TEXT NOT NULL,
  body       TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES portal_users(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (unit_id, collection, id)
);

-- Per-account preferences and per-unit flags (for example "the starter records were put in").
CREATE TABLE buddy_meta (
  scope TEXT NOT NULL,
  key   TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (scope, key)
);
"""
