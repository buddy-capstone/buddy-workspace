"""BUDDY AI: what the assistant answers, what it may send, and what never reaches a model."""
import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.ai import openai
from app.buddy import assistant
from app.demo import generate
from app.main import app

OFFICER, MANAGER, STUDENT, OTHER = ({"X-Portal-User": name} for name in ("U-OFFICER", "U-MANAGER", "U-STUDENT", "U-INTL"))
URL = "/api/v1/buddy/assistant"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    path = generate.build(tmp_path_factory.mktemp("assistant") / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    patch.setenv("OPENAI_API_KEY", "")
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def query(client, sql, *args):
    db = sqlite3.connect(client.db_path)
    try:
        return db.execute(sql, args).fetchall()
    finally:
        db.close()


def ask(client, message, user=OFFICER, **extra):
    return client.post(URL, json={"message": message, **extra}, headers=user)


def block(reply, kind):
    return next((item for item in reply["blocks"] if item["type"] == kind), None)


# ------------------------------------------------------------------ without a model
def test_without_a_key_the_rules_answer_the_common_questions(client):
    assert client.get(f"{URL}/status", headers=OFFICER).json()["mode"] == "local"
    todo = ask(client, "지금 내가 해야할 처리 남은게 뭐가 있어?").json()
    assert todo["handled"] and todo["source"] == "local" and len(block(todo, "todo")["items"]) == 8 and "가장 급한 건" in todo["text"]
    assert "지급 기한" in ask(client, "가장 급한 처리업무가 뭐야?").json()["text"]
    over = ask(client, "등록금 범위 넘은 사람 조회").json()
    assert "3명" in over["text"] and "1,525,000원" in over["text"] and block(over, "table")["total"] == 3
    loan = ask(client, "장학금 1유형 중 가상계좌 등록하지 않은 사람 선별해서 정리해줘").json()
    assert "국가장학금 I유형" in loan["text"] and block(loan, "table")["total"] == 3
    assert block(ask(client, "계좌 없는 학생 학과별로 정리해줘").json(), "table")["total"] == 108
    assert block(ask(client, "부서 명단에서 확인할 행 보여줘").json(), "table")["total"] == 13
    assert ask(client, "점심 뭐 먹지").json()["handled"] is False                      # not recognised: the web's own rules take over
    assert ask(client, "남은 처리 알려줘", OTHER).json()["handled"] is False           # another unit has no scholarship functions
    assert ask(client, "남은 처리 알려줘", STUDENT).status_code == 403


def test_sending_is_prepared_by_the_assistant_and_pressed_by_a_person(client):
    count = lambda: query(client, "SELECT COUNT(*) FROM link_inbox")[0][0]
    ledger = lambda: query(client, "SELECT COUNT(*) FROM portal_awards")[0][0]
    before, awards = count(), ledger()
    prepared = ask(client, "학기 설정 초안 포털로 보내줘").json()
    action = block(prepared, "action")
    assert action["kind"] == "send" and action["job"] == "semester" and "1,054행" in action["summary"] and count() == before   # nothing sent yet
    assert block(ask(client, "학기 설정 초안 포털로 보내줘", MANAGER).json(), "action")["kind"] == "open"                          # the manager only reads
    tie = block(ask(client, "지역인재 명단 포털로 보내줘").json(), "action")
    assert tie["kind"] == "open" and tie["view"] == "regional"                                                                # a tie is a person's call
    press = lambda job, key, user=OFFICER: client.post(f"{URL}/send", json={"job": job, "key": key}, headers=user)
    assert press("semester", "assistant-key-01", MANAGER).status_code == 403 and press("regional", "assistant-key-02").status_code == 409
    done = press("semester", "assistant-key-03")
    assert done.status_code == 200 and len(done.json()["sent"]) == 3 and count() == before + 3
    assert press("semester", "assistant-key-03").status_code == 409                                                          # already waiting in the portal
    assert count() == before + 3                                                                                              # pressing again adds nothing
    assert press("voucher", "assistant-key-04").json()["sent"] and press("roster", "assistant-key-05").json()["sent"]
    assert press("voucher", "assistant-key-06").status_code == 409 and "기다리고" in ask(client, "지출결의서 초안 포털로 보내줘").json()["text"]
    board = {item["key"]: item for item in client.get("/api/v1/buddy/today", headers=OFFICER).json()["items"]}
    assert board["semester"]["tone"] == "done" and board["voucher"]["tone"] == "done"
    assert ledger() == awards                                                                                                 # the ledger waits for the portal
    assert query(client, "SELECT COUNT(*) FROM portal_dept_mappings WHERE term_id = '2026-1'") == [(0,)]


def test_matching_and_card_rules():
    codes = [{"code": "E101", "name": "국가장학금 I유형"}, {"code": "E102", "name": "국가장학금 II유형"}, {"code": "S201", "name": "저소득장학금"}]
    assert assistant.match_scholarship("장학금 1유형 중 재학생", codes)["code"] == "E101" and assistant.match_scholarship("장학금 받은 사람", codes) is None
    assert assistant.match_scholarship("국가장학금 1유형", codes)["code"] == "E101" and assistant.match_scholarship("E102", codes)["code"] == "E102"
    assert assistant.scrub("20260113 학생 110-234-567890 계좌") == "[숫자 가림] 학생 [숫자 가림] 계좌"
    spec = assistant.card_spec({"title": " 교내 경진대회  수상 장학금 ", "kind": "nonsense", "due_date": "4월 10일",
                                "tasks": [{"title": "명단 접수", "days_before_due": 999}, {"nope": 1}, "x"], "folders": ["명단", ""]})
    assert spec == {"title": "교내 경진대회 수상 장학금", "kind": "general", "due_date": None, "description": "",
                    "tasks": [{"title": "명단 접수", "days_before_due": 120}], "events": [], "folders": ["명단"], "checklist": []}
    assert assistant.route("전원 승인하고 지급해") is None


# ------------------------------------------------------------------ with a model (faked)
def test_a_model_sees_counts_only_and_names_stay_on_the_screen(client, monkeypatch):
    sent: list[list[dict]] = []
    script = [
        {"content": None, "tool_calls": [{"id": "c1", "function": {"name": "find_students", "arguments": json.dumps({"condition": "no_account"})}},
                                         {"id": "c2", "function": {"name": "find_students", "arguments": json.dumps({"condition": "over_tuition"})}}]},
        {"content": None, "tool_calls": [{"id": "c3", "function": {"name": "design_work_card", "arguments": json.dumps(
            {"title": "경진대회 수상 장학금", "kind": "scholarship", "due_date": "2026-04-10", "tasks": [{"title": "추천 명단 접수", "days_before_due": 14}]})}},
            {"id": "c4", "function": {"name": "drop_table", "arguments": "{}"}}]},
        {"content": "계좌가 없는 학생은 108명이에요. 화면의 표를 보세요."},
    ]

    def fake(messages, tools):
        sent.append(json.loads(json.dumps(messages)))
        return script[len(sent) - 1]

    monkeypatch.setattr(openai, "configured", lambda: True)
    monkeypatch.setattr(openai, "chat", fake)
    reply = ask(client, "20260113 학생 포함해서 계좌 없는 사람 알려줘", history=[{"role": "user", "text": "안녕"}], digest="지역인재장학금 대상자 선별").json()
    assert reply["source"] == "openai" and "108명" in reply["text"]
    assert [item["type"] for item in reply["blocks"]] == ["table", "action", "table", "action", "plan"]
    assert reply["blocks"][0]["total"] == 108 and reply["blocks"][4]["spec"]["tasks"][0]["days_before_due"] == 14
    everything = json.dumps(sent, ensure_ascii=False)
    names = {row[0] for row in query(client, "SELECT name FROM portal_students")}
    numbers = {row[0] for row in query(client, "SELECT student_no FROM portal_students")}
    assert not any(name in everything for name in names) and not any(number in everything for number in numbers)
    assert "20260113" not in everything and "[숫자 가림]" in everything
    tool_results = [message for message in sent[-1] if message["role"] == "tool"]
    assert json.loads(tool_results[0]["content"])["count"] == 108 and "error" in json.loads(tool_results[3]["content"])

    # Another unit's staff can have a card designed, and nothing else.
    sent.clear()
    script[0] = {"content": None, "tool_calls": [{"id": "c1", "function": {"name": "get_todo", "arguments": "{}"}}]}
    script[1] = {"content": "그 기능은 쓸 수 없어요."}
    other = ask(client, "장학 현황 알려줘", OTHER).json()
    assert other["blocks"] == [] and not any("장학금 코드:" in message["content"] for message in sent[0] if message["role"] == "system")
    assert [tool["function"]["name"] for tool in assistant.tool_specs(False)] == ["design_work_card", "change_workspace", "open_screen"]


def test_the_assistant_changes_the_workspace_reads_notices_and_compares_plans_without_a_name(client, monkeypatch):
    sent: list[list[dict]] = []
    ops = [{"op": "add_task", "work": "W1", "title": "학과 안내문 발송", "due_date": "2026-03-25"},
           {"op": "delete_task", "ref": "T2"}, {"op": "move_documents", "refs": ["D1", "work-999", "D2"], "to": "F3"},
           {"op": "pay_students", "ref": "W1"}, {"op": "update_event", "ref": "E1; DROP", "date": "4월 2일"}]
    script = [
        {"content": None, "tool_calls": [{"id": "c1", "function": {"name": "get_notices", "arguments": "{}"}},
                                         {"id": "c2", "function": {"name": "make_project", "arguments": json.dumps({"doc_no": "발전협력사무국-2026-0002"})}},
                                         {"id": "c3", "function": {"name": "get_allocation", "arguments": json.dumps({"criteria": "2구간 이하 신입생만 50만원씩"})}},
                                         {"id": "c4", "function": {"name": "change_workspace", "arguments": json.dumps({"ops": ops})}},
                                         {"id": "c5", "function": {"name": "open_screen", "arguments": json.dumps({"view": "allocation"})}}]},
        {"content": "했어요."},
    ]

    def fake(messages, tools):
        sent.append(json.loads(json.dumps(messages)))
        return script[len(sent) - 1]

    monkeypatch.setattr(openai, "configured", lambda: True)
    monkeypatch.setattr(openai, "chat", fake)
    reply = ask(client, "공문 확인하고 정리해줘", digest="[업무] W1 미래드림 배분 / [할 일] T2 심의 / [문서] D1 공문.pdf (F3)").json()
    kinds = [item["type"] for item in reply["blocks"]]
    assert kinds == ["take_notice", "action", "ops", "action"]
    # only known operations with tags that look like tags reach the screen; the rest is dropped
    assert reply["blocks"][2]["ops"] == [
        {"op": "add_task", "work": "W1", "title": "학과 안내문 발송", "due_date": "2026-03-25"}, {"op": "delete_task", "ref": "T2"},
        {"op": "move_documents", "to": "F3", "refs": ["D1", "D2"]}, {"op": "update_event"}]
    assert reply["blocks"][1] == {"type": "action", "kind": "tool", "ref": "발전협력사무국-2026-0002", "label": "배분 도구 열기"}
    results = [json.loads(message["content"]) for message in sent[-1] if message["role"] == "tool"]
    assert results[0]["notices"][0]["doc_no"] == "발전협력사무국-2026-0002"
    plans = results[2]["plans"]
    assert results[2]["budget"] == 100_000_000 and results[2]["start_by"] == "2026-03-30" and plans[-1]["label"] == "직접 정한 기준"
    assert results[2]["ignored_sentences"] and results[2]["recommended"]["label"]
    system = [message["content"] for message in sent[0] if message["role"] == "system"]
    assert len(system) == 2 and "change_workspace" in system[0] and "W1 미래드림 배분" in system[1] and "2026-03-16" not in system[0]
    everything = json.dumps(sent, ensure_ascii=False)
    names = {row[0] for row in query(client, "SELECT name FROM portal_students")}
    numbers = {row[0] for row in query(client, "SELECT student_no FROM portal_students")}
    assert not any(name in everything for name in names) and not any(number in everything for number in numbers)

    # another unit: the workspace may be changed, the scholarship screens and fund functions may not be reached
    sent.clear()
    script[0] = {"content": None, "tool_calls": [{"id": "c1", "function": {"name": "get_allocation", "arguments": "{}"}},
                                                 {"id": "c2", "function": {"name": "open_screen", "arguments": json.dumps({"view": "recheck"})}},
                                                 {"id": "c3", "function": {"name": "change_workspace", "arguments": json.dumps({"ops": ops[:1]})}}]}
    other = ask(client, "정리해줘", OTHER).json()
    assert [item["type"] for item in other["blocks"]] == ["ops"]


def test_the_guide_the_model_reads_holds_no_student_and_no_secret():
    guide = assistant.knowledge()
    assert "change_workspace" in guide and "get_allocation" in guide and "사용자가 배분 도구에서 [정하기]" in guide
    assert not assistant.NUMBER.search(guide) and "sk-" not in guide


def test_a_failing_model_falls_back_to_the_rules(client, monkeypatch):
    def broken(messages, tools):
        raise openai.ModelError("ConnectError")

    monkeypatch.setattr(openai, "configured", lambda: True)
    monkeypatch.setattr(openai, "chat", broken)
    reply = ask(client, "등록금 범위 넘은 사람 조회").json()
    assert reply["source"] == "local" and reply["handled"] and reply["text"].startswith("AI 연결 실패")
