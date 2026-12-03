from datetime import datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import Mock, patch
from urllib.error import URLError

from scheduler import fallback as f


NOW = datetime(2026, 12, 3, 12, 45, tzinfo=timezone.utc)
ROOT = {
    "id": 101, "run_number": 1, "workflow_id": 88, "head_branch": "main",
    "event": "workflow_dispatch", "run_attempt": 1, "display_title": f.START,
    "actor": {"login": "owner"}, "created_at": (NOW - timedelta(hours=1)).isoformat(),
    "status": "completed", "conclusion": "success",
}
AGE = timedelta(minutes=70)


class Decisions(TestCase):
    def test_freshness_boundary(self):
        for minutes in (0, 60):
            self.assertEqual(f.decision(timedelta(minutes=minutes), False, [])[0], "SKIP")
        self.assertEqual(f.decision(AGE, False, [])[0], "DISPATCH")

    def test_running_and_pending_states(self):
        for occupied in f.ACTIVE:
            api = Mock()
            api.runs.side_effect = lambda _, status, **kw: {"total_count": int(status == occupied)}
            self.assertTrue(f.weather_busy(api))
            self.assertEqual(f.decision(AGE, f.weather_busy(api), [])[0], "SKIP")

    def test_only_three_consecutive_native_slots_qualify(self):
        runs = [
            {**ROOT, "id": i + 1, "created_at": NOW.replace(hour=hour, minute=39).isoformat(),
             "event": "schedule"}
            for i, hour in enumerate((10, 11, 12))
        ]
        self.assertEqual(f.native_recovery(runs, NOW), [3, 2, 1])
        self.assertEqual(f.decision(AGE, False, [3, 2, 1])[0], "STOP")
        for alteration in ({"event": "push"}, {"event": "workflow_dispatch"}, {"conclusion": "failure"},
                           {"run_attempt": 2}, {"created_at": NOW.replace(hour=11, minute=58).isoformat()}):
            self.assertEqual(f.native_recovery([runs[0], {**runs[1], **alteration}, runs[2]], NOW), [])
        self.assertEqual(f.native_recovery(runs + [{**runs[1], "id": 9}], NOW), [])

    def test_time_and_cycle_limits(self):
        for deadline, number in ((NOW, 1), (NOW + f.TRIAL, 49), (NOW + f.TRIAL, 0)):
            with self.assertRaises(f.Stop):
                f.require_time(deadline, number, NOW)
        self.assertFalse(f.next_allowed(48, NOW + f.TRIAL, NOW))
        self.assertFalse(f.next_allowed(47, NOW + f.CHECK, NOW))
        self.assertTrue(f.next_allowed(47, NOW + f.CHECK + timedelta(seconds=1), NOW))


class Activation(TestCase):
    def setUp(self):
        self.api = Mock()
        self.api.workflow.return_value = {"id": 88, "state": "active"}
        self.api.run.return_value = ROOT
        self.api.runs.return_value = {"total_count": 1, "workflow_runs": [ROOT]}

    def test_activation_and_parallel_deduplication(self):
        self.assertEqual(f.activation(self.api, 101, NOW)[:2], (101, 1))
        second = {**ROOT, "id": 102, "run_number": 2}
        self.api.run.return_value = second
        self.api.runs.return_value = {"total_count": 2, "workflow_runs": [second, ROOT]}
        self.api.request.return_value = {"jobs": [{"name": f.PREFLIGHT, "conclusion": "success"}]}
        with self.assertRaisesRegex(f.Stop, "already owns"):
            f.activation(self.api, 102, NOW)
        # A newer request may have entered GitHub's concurrency queue first.
        self.api.run.return_value = ROOT
        with self.assertRaisesRegex(f.Stop, "already owns"):
            f.activation(self.api, 101, NOW)

    def test_only_bot_can_continue_and_predecessor_must_finish(self):
        child = {**ROOT, "id": 102, "run_number": 2, "display_title": f.chain_title(101, 2, 101),
                 "actor": {"login": f.BOT}}
        parent = dict(ROOT)
        self.api.run.side_effect = lambda run_id: parent if run_id == 101 else child
        self.assertEqual(f.activation(self.api, 102, NOW)[:2], (101, 2))
        parent["conclusion"] = "cancelled"
        with self.assertRaisesRegex(f.Stop, "predecessor"):
            f.activation(self.api, 102, NOW)
        parent["conclusion"] = "success"
        child["actor"] = ROOT["actor"]
        with self.assertRaisesRegex(f.Stop, "workflow token"):
            f.activation(self.api, 102, NOW)

    def test_disabled_workflow(self):
        self.api.workflow.return_value["state"] = "disabled_manually"
        with self.assertRaisesRegex(f.Stop, "disabled"):
            f.require_active(self.api)


class TimerAndDispatch(TestCase):
    def setUp(self):
        self.api = Mock()
        self.api.repository = "owner/weather"
        self.api.runs.return_value = {"total_count": 0, "workflow_runs": []}
        self.api.workflow.return_value = {"id": 88, "state": "active"}
        self.timer = {"type": "wait_timer", "wait_timer": 15}
        self.environment = {
            "protection_rules": [self.timer, {"type": "branch_policy"}],
            "deployment_branch_policy": {"protected_branches": False, "custom_branch_policies": True},
        }
        self.allowed_branches = {"total_count": 1, "branch_policies": [{"name": "main", "type": "branch"}]}
        self.api.request.side_effect = [self.environment, self.allowed_branches]

    def test_missing_or_wrong_wait_timer_and_branch(self):
        self.timer["wait_timer"] = 0
        with self.assertRaisesRegex(f.Stop, "15-minute"):
            f.require_environment(self.api)
        self.environment["protection_rules"].remove(self.timer)
        self.api.request.side_effect = [self.environment]
        with self.assertRaises(f.Stop):
            f.require_environment(self.api)
        self.timer["wait_timer"] = 15
        self.environment["protection_rules"].append(self.timer)
        self.allowed_branches["branch_policies"][0]["type"] = "tag"
        self.api.request.side_effect = [self.environment, self.allowed_branches]
        with self.assertRaisesRegex(f.Stop, "main branch"):
            f.require_environment(self.api)

    def test_missing_environment_fails_closed(self):
        self.api.request.side_effect = f.ApiError("GET environment: HTTP 404")
        with self.assertRaisesRegex(f.ApiError, "404"):
            f.require_environment(self.api)
        self.api.dispatch.assert_not_called()

    @patch.object(f, "utc_now", return_value=NOW)
    def test_timer_bypassed_stops_without_dispatch(self, _):
        with self.assertRaisesRegex(f.Stop, "did not hold"):
            f.cycle(self.api, 101, 101, 1, NOW + f.TRIAL, NOW - f.CHECK + timedelta(seconds=2), {})
        self.api.dispatch.assert_not_called()

    @patch.object(f, "utc_now", return_value=NOW)
    def test_guard_after_native_update_in_weather_queue(self, _):
        self.api.run.return_value = ROOT
        with patch.object(f, "snapshot_age", return_value=timedelta(minutes=1)):
            with self.assertRaisesRegex(f.Stop, "refreshed"):
                f.guard(self.api, 101, 301, NOW)

    @patch.object(f, "utc_now", return_value=NOW)
    def test_guard_yields_to_pending_native_run(self, _):
        self.api.run.return_value = ROOT
        self.api.runs.side_effect = lambda _, status, **kw: {
            "total_count": int(status in {"in_progress", "pending"}),
            "workflow_runs": [{"id": 301 if status == "in_progress" else 302}],
        }
        with patch.object(f, "snapshot_age", return_value=AGE):
            with self.assertRaisesRegex(f.Stop, "queued"):
                f.guard(self.api, 101, 301, NOW)

    @patch.object(f, "utc_now", return_value=NOW)
    @patch.object(f, "snapshot_age", return_value=AGE)
    @patch.object(f, "deployment_summary", return_value="success")
    def test_stale_dispatch_then_one_continuation(self, _pages, _age, _now):
        self.api.dispatch.side_effect = [{"workflow_run_id": 301}, {"workflow_run_id": 102}]
        report = {"Chain": 101}
        f.cycle(self.api, 101, 101, 1, NOW + f.TRIAL, NOW - f.CHECK, report)
        self.assertEqual([call.args[0] for call in self.api.dispatch.call_args_list], [f.WEATHER, f.FALLBACK])
        self.assertEqual(report["Weather run ID"], 301)
        self.assertEqual(report["Decision"], "DISPATCH")

    @patch.object(f, "utc_now", return_value=NOW)
    @patch.object(f, "snapshot_age", return_value=AGE)
    @patch.object(f, "deployment_summary", return_value="success")
    def test_weather_goes_busy_before_send(self, _pages, _age, _now):
        self.api.dispatch.return_value = {}
        with patch.object(f, "weather_busy", side_effect=[False, True]):
            report = {"Chain": 101}
            f.cycle(self.api, 101, 101, 1, NOW + f.TRIAL, NOW - f.CHECK, report)
        self.api.dispatch.assert_called_once_with(f.FALLBACK, {"chain": "101", "cycle": "2", "previous": "101"})
        self.assertEqual(report["Decision"], "SKIP")

    @patch.object(f, "utc_now", return_value=NOW)
    @patch.object(f, "snapshot_age", return_value=AGE)
    @patch.object(f, "deployment_summary", return_value="success")
    def test_failed_weather_dispatch_never_sends_continuation(self, _pages, _age, _now):
        self.api.dispatch.side_effect = f.ApiError("uncertain response")
        with self.assertRaises(f.ApiError):
            f.cycle(self.api, 101, 101, 1, NOW + f.TRIAL, NOW - f.CHECK, {"Chain": 101})
        self.api.dispatch.assert_called_once_with(f.WEATHER, {"fallback_run_id": "101"})

    @patch.object(f, "utc_now", return_value=NOW)
    @patch.object(f, "snapshot_age", return_value=timedelta(minutes=30))
    @patch.object(f, "deployment_summary", return_value="success")
    def test_final_cycle_does_not_dispatch(self, _pages, _age, _now):
        report = {"Chain": 101}
        f.cycle(self.api, 148, 101, 48, NOW + timedelta(minutes=5), NOW - f.CHECK, report)
        self.api.dispatch.assert_not_called()
        self.assertEqual(report["Decision"], "STOP")

    @patch.object(f, "utc_now", return_value=NOW)
    @patch.object(f, "snapshot_age", return_value=AGE)
    @patch.object(f, "deployment_summary", return_value="success")
    @patch.object(f, "native_recovery", return_value=[203, 202, 201])
    def test_recovered_native_schedule_ends_chain(self, _native, _pages, _age, _now):
        report = {"Chain": 101}
        f.cycle(self.api, 101, 101, 1, NOW + f.TRIAL, NOW - f.CHECK, report)
        self.api.dispatch.assert_not_called()
        self.assertEqual(report["Decision"], "STOP")
        self.assertIn("203, 202, 201", report["Reason"])


class ApiRetries(TestCase):
    @patch.object(f.time, "sleep")
    @patch.object(f, "urlopen", side_effect=URLError("timeout"))
    def test_reads_bounded_writes_not_retried(self, request, sleep):
        api = f.Github("owner/weather", "mock-token")
        with self.assertRaises(f.ApiError):
            api.workflow(f.WEATHER)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(sleep.call_count, 2)
        request.reset_mock()
        with self.assertRaises(f.ApiError):
            api.dispatch(f.WEATHER, {"fallback_run_id": "101"})
        self.assertEqual(request.call_count, 1)
