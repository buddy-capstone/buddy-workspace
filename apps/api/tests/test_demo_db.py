import hashlib
import sqlite3

import pytest

from app.demo import generate, verify


@pytest.fixture(scope="module")
def demo_db(tmp_path_factory):
    return generate.build(tmp_path_factory.mktemp("demo") / "demo.sqlite3")


def digest(path):
    db = sqlite3.connect(path)
    try:
        return hashlib.sha256("\n".join(db.iterdump()).encode()).hexdigest()
    finally:
        db.close()


def test_every_integrity_check_passes(demo_db):
    failed = [check for check in verify.verify(demo_db) if not check.ok]
    assert failed == []


def test_same_seed_builds_the_same_database(demo_db, tmp_path):
    assert digest(generate.build(tmp_path / "again.sqlite3")) == digest(demo_db)


def test_regional_screening_reference(demo_db):
    db = sqlite3.connect(demo_db)
    try:
        result = verify.regional_screening(db)
    finally:
        db.close()
    assert (result["qualified"], result["clear"], len(result["tied"]), result["funded"]) == (71, 45, 2, 46)


def test_verifier_notices_a_broken_ledger(demo_db, tmp_path):
    broken = generate.build(tmp_path / "broken.sqlite3")
    db = sqlite3.connect(broken)
    db.execute("UPDATE portal_resolutions SET total_amount = total_amount + 1 WHERE id = (SELECT MIN(id) FROM portal_resolutions)")
    db.commit()
    db.close()
    failed = {check.name for check in verify.verify(broken) if not check.ok}
    assert failed == {"resolutions.totals"}
