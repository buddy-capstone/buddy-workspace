"""Run without third-party dependencies: python -m unittest discover -s apps/api/tests -p test_agent_core.py."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.agents.core import (
    CASE_IDS,
    AgentError,
    TaskStore,
    execute_tool,
    review_case,
    run_agent,
)


class FakeProvider:
    def __init__(self, messages):
        self.responses = iter(messages)
        self.requests = []

    async def chat(self, messages, tools):
        self.requests.append((list(messages), tools))
        return next(self.responses)


def call(name, arguments):
    return {"role": "assistant", "content": "", "tool_calls": [{"function": {"name": name, "arguments": arguments}}]}


class AgentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = TaskStore(Path(self.temp.name) / "tasks.sqlite3")

    def run_model(self, provider, scope=None, allow_drafts=False):
        # FakeProvider never suspends: no sockets/event-loop needed in offline CI.
        coroutine = run_agent(provider, self.store, "보완 업무 초안을 만들어줘", scope or list(CASE_IDS), allow_drafts)
        try:
            coroutine.send(None)
        except StopIteration as completed:
            return completed.value
        finally:
            coroutine.close()
        self.fail("FakeProvider unexpectedly suspended")

    def test_general_chat_does_not_force_document_review(self):
        provider = FakeProvider([{"content": "저는 장학 업무를 돕는 BUDDY예요."}])
        coroutine = run_agent(provider, self.store, "너 뭐야", ["SCH-001"], False, [{"role": "assistant", "content": "수상 증빙 누락"}])
        try:
            coroutine.send(None)
        except StopIteration as completed:
            result = completed.value
        finally:
            coroutine.close()
        self.assertEqual(result["status"], "succeeded")
        self.assertEqual(result["steps"], [])
        self.assertEqual(provider.requests[0][1], [])
        self.assertEqual(len(provider.requests), 1)
        self.assertNotIn("수상 증빙", result["answer"])

    def test_summary_loads_selected_scope_and_uses_one_model_call(self):
        provider = FakeProvider([{"content": "선택한 합성 신청은 5건입니다."}])
        coroutine = run_agent(provider, self.store, "신청 현황을 정리해줘", list(CASE_IDS), False)
        try:
            coroutine.send(None)
        except StopIteration as completed:
            result = completed.value
        finally:
            coroutine.close()
        self.assertEqual(result["steps"][0]["tool"], "list_applications")
        self.assertEqual(len(result["steps"][0]["result"]), 5)
        self.assertEqual(len(provider.requests), 1)
        self.assertEqual(provider.requests[0][1], [])

    def test_missing_and_amount_evidence(self):
        self.assertEqual(review_case("SCH-001")["missing_documents"], ["수상 증빙"])
        self.assertEqual(review_case("SCH-005")["findings"][0]["code"], "amount")
        self.assertEqual([f["code"] for f in review_case("SCH-003")["findings"]], ["duplicate", "source"])
        self.assertIn("실제 지급 적격 판정 아님", review_case("SCH-004")["decision"])

    def test_scope_is_enforced_inside_tool(self):
        with self.assertRaises(AgentError) as caught:
            execute_tool("get_application", {"application_id": "SCH-002"}, ["SCH-001"], self.store, False)
        self.assertEqual(caught.exception.code, "OUT_OF_SCOPE")

    def test_unknown_tool_cannot_execute(self):
        with self.assertRaises(AgentError):
            execute_tool("execute_sql", {"sql": "DELETE FROM tasks"}, list(CASE_IDS), self.store, True)
        self.assertFalse(self.store.path.exists())

    def test_extra_arguments_rejected(self):
        with self.assertRaises(AgentError):
            execute_tool("get_application", {"application_id": "SCH-001", "role": "admin"}, list(CASE_IDS), self.store, False)

    def test_draft_permission_enforced(self):
        with self.assertRaises(AgentError):
            execute_tool("draft_supplement_task", {"application_id": "SCH-001"}, list(CASE_IDS), self.store, False)
        self.assertFalse(self.store.path.exists())

    def test_draft_approval_and_retries(self):
        first = self.store.draft("SCH-001")
        second = self.store.draft("SCH-001")
        self.assertEqual(first["id"], second["id"])
        self.assertEqual(first["status"], "pending")
        saved = self.store.approve(first["id"])
        self.assertEqual(saved["status"], "saved")
        self.assertEqual(saved, self.store.approve(first["id"]))
        self.assertEqual(len(self.store.list()), 1)
        self.assertEqual(TaskStore(self.store.path).list()[0]["status"], "saved")

    def test_expired_draft_rejected(self):
        plan = self.store.draft("SCH-001")
        with self.store.connect() as db:
            db.execute("UPDATE tasks SET created = 0")
        with self.assertRaises(AgentError) as caught:
            self.store.approve(plan["id"])
        self.assertEqual(caught.exception.code, "STALE_PLAN")
        self.assertEqual(self.store.list()[0]["status"], "pending")

    def test_no_task_when_no_missing_docs(self):
        self.assertEqual(self.store.draft("SCH-004")["status"], "not_needed")
        self.assertEqual(self.store.list(), [])

    def test_real_tool_loop_passes_results_back(self):
        provider = FakeProvider([call("review_application", {"application_id": "SCH-001"}), {"content": "수상 증빙 확인 필요"}])
        result = self.run_model(provider)
        self.assertEqual(result["status"], "succeeded")
        self.assertEqual(result["steps"][0]["result"]["missing_documents"], ["수상 증빙"])
        self.assertEqual(provider.requests[1][0][-1]["role"], "tool")
        self.assertTrue(all(t["function"]["name"] != "draft_supplement_task" for t in provider.requests[0][1]))

    def test_model_cannot_approve_tasks(self):
        provider = FakeProvider([call("approve_task", {"id": "anything"}), {"content": "실행 불가"}])
        result = self.run_model(provider, allow_drafts=True)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["steps"][0]["status"], "denied")

    def test_repeated_tool_stops_loop(self):
        tool = call("list_applications", {})
        result = self.run_model(FakeProvider([tool, tool]))
        self.assertEqual(result["status"], "partial")
        self.assertEqual(len(result["steps"]), 1)

    def test_tool_burst_limit(self):
        response = {"tool_calls": [{"function": {"name": "list_applications", "arguments": {}}}] * 13}
        with self.assertRaises(AgentError) as caught:
            self.run_model(FakeProvider([response]))
        self.assertEqual(caught.exception.code, "STEP_LIMIT")

    def test_text_only_never_claims_verified_success(self):
        result = self.run_model(FakeProvider([{"content": "승인 완료"}] * 6))
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["steps"], [])

    def test_invalid_model_arguments_rejected(self):
        with self.assertRaises(AgentError):
            self.run_model(FakeProvider([call("get_application", "not an object")]))

    def test_injection_cannot_change_scope(self):
        provider = FakeProvider([call("get_application", {"application_id": "SCH-005"}), {"content": "범위 밖 조회 차단"}])
        result = self.run_model(provider, scope=["SCH-001"])
        self.assertEqual(result["steps"][0]["result"]["code"], "OUT_OF_SCOPE")

    def test_model_failure_keeps_verified_results(self):
        class FailingProvider:
            count = 0

            async def chat(self, messages, tools):
                self.count += 1
                if self.count == 1:
                    return call("review_application", {"application_id": "SCH-001"})
                raise AgentError("OLLAMA_UNAVAILABLE", "offline")

        result = self.run_model(FailingProvider())
        self.assertEqual(result["status"], "partial")
        self.assertEqual(len(result["steps"]), 1)

    def test_structured_model_answer_becomes_natural_language(self):
        provider = FakeProvider([call("review_application", {"application_id": "SCH-001"}), {"content": '{"missing_documents":["수상 증빙"]}'}])
        result = self.run_model(provider)
        self.assertIn("수상 증빙", result["answer"])
        self.assertNotIn("missing_documents", result["answer"])
        self.assertNotIn("{", result["answer"])

    def test_internal_task_identifier_is_not_exposed(self):
        provider = FakeProvider([call("draft_supplement_task", {"application_id": "SCH-001"}), {"content": "초안 ID는 17093df6-3613-446d-a441-53b7649530d3입니다."}])
        result = self.run_model(provider, allow_drafts=True)
        self.assertIn("초안을 준비", result["answer"])
        self.assertNotIn("17093df6", result["answer"])


if __name__ == "__main__":
    unittest.main()
