from datetime import datetime, timedelta, timezone
import os
from unittest import TestCase
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError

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
        self.assertEqual(f.TRIAL, timedelta(hours=24))
        for deadline, number in ((NOW, 1), (NOW + f.TRIAL, 97), (NOW + f.TRIAL, 0)):
            with self.assertRaises(f.Stop):
                f.require_time(deadline, number, NOW)
        self.assertFalse(f.next_allowed(96, NOW + f.TRIAL, NOW))
        self.assertFalse(f.next_allowed(95, NOW + f.CHECK, NOW))
        self.assertTrue(f.next_allowed(95, NOW + f.CHECK + timedelta(seconds=1), NOW))

    def test_native_failure_in_current_slot_does_not_restore_previous_streak(self):
        successes = [
            {**ROOT, "id": hour, "event": "schedule",
             "created_at": NOW.replace(hour=hour, minute=39).isoformat()}
            for hour in (9, 10, 11)
        ]
        self.assertEqual(f.native_recovery(successes, NOW), [11, 10, 9])
        failed = {**ROOT, "id": 12, "event": "schedule", "conclusion": "failure",
                  "created_at": NOW.replace(minute=42).isoformat()}
        self.assertEqual(f.native_recovery(successes + [failed], NOW), [])


class Activation(TestCase):
    def setUp(self):
        clock = patch.object(f, "utc_now", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.api = Mock()
        self.api.workflow.return_value = {"id": 88, "state": "active"}
        self.api.run.return_value = ROOT
        self.api.runs.return_value = {"total_count": 1, "workflow_runs": [ROOT]}

    def test_activation_and_parallel_deduplication(self):
        self.assertEqual(f.activation(self.api, 101, NOW)[:2], (101, 1))
        second = {**ROOT, "id": 102, "run_number": 2}
        self.api.run.return_value = second
        self.api.runs.return_value = {"total_count": 2, "workflow_runs": [second, ROOT]}
        self.api.request.return_value = {"jobs": [{"name": f.WAIT_JOB, "conclusion": "success"}]}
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
        self.api.run.side_effect = lambda run_id, **kwargs: parent if run_id == 101 else child
        self.assertEqual(f.activation(self.api, 102, NOW)[:2], (101, 2))
        parent["conclusion"] = "cancelled"
        with self.assertRaisesRegex(f.Stop, "Predecessor completed"):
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
                f.guard(self.api, 101, 301)

    @patch.object(f, "utc_now", return_value=NOW)
    def test_guard_yields_to_pending_native_run(self, _):
        self.api.run.return_value = ROOT
        self.api.runs.side_effect = lambda _, status, **kw: {
            "total_count": int(status in {"in_progress", "pending"}),
            "workflow_runs": [{"id": 301 if status == "in_progress" else 302}],
        }
        with patch.object(f, "snapshot_age", return_value=AGE):
            with self.assertRaisesRegex(f.Stop, "queued"):
                f.guard(self.api, 101, 301)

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
        f.cycle(self.api, 196, 101, 96, NOW + timedelta(minutes=5), NOW - f.CHECK, report)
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

    @patch.object(f.time, "sleep")
    @patch.object(f, "urlopen")
    def test_reads_retry_429_and_503_and_honor_retry_after(self, request, sleep):
        response = Mock()
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        response.read.return_value = b'{"state":"active"}'
        request.side_effect = [
            HTTPError("", 429, "", {"Retry-After": "4"}, None),
            HTTPError("", 503, "", {}, None),
            response,
        ]
        self.assertEqual(f.Github("owner/weather", "mock-token").workflow(f.FALLBACK), {"state": "active"})
        self.assertEqual([x.args[0] for x in sleep.call_args_list], [4, 2])


class ContinuationRace(TestCase):
    def setUp(self):
        self.api = Mock()
        self.elapsed = 0
        self.deadline = NOW + timedelta(hours=1)
        self.current = {**ROOT, "id": 102, "run_number": 2, "actor": {"login": f.BOT},
                        "display_title": f.chain_title(101, 2, 101)}
        self.report = {}
        self.sleep = Mock(side_effect=self.advance)
        for owner, name, value in (
            (f.time, "monotonic", lambda: self.elapsed),
            (f.time, "sleep", self.sleep),
            (f, "utc_now", lambda: NOW + timedelta(seconds=self.elapsed)),
        ):
            p = patch.object(owner, name, value)
            p.start()
            self.addCleanup(p.stop)

    def advance(self, seconds):
        self.elapsed += seconds

    def predecessor(self):
        f.require_predecessor(self.api, self.current, 88, 101, 2, 101, self.deadline, self.report)

    def test_predecessor_runs_then_succeeds_after_stale_api_read(self):
        self.api.run.side_effect = [
            {**ROOT, "status": "in_progress", "conclusion": None},
            {**ROOT, "status": "completed", "conclusion": None},
            ROOT,
        ]
        self.predecessor()
        self.assertEqual(self.report["Predecessor retries"], 2)
        self.assertEqual(self.report["Predecessor status"], "completed/success")
        self.assertEqual(self.elapsed, 10)

    def test_terminal_failure_and_wrong_identity_do_not_retry(self):
        self.api.run.return_value = {**ROOT, "conclusion": "failure"}
        with self.assertRaisesRegex(f.Stop, "conclusion failure"):
            self.predecessor()
        self.api.run.return_value = {**ROOT, "id": 999}
        with self.assertRaisesRegex(f.Stop, "unauthorized"):
            self.predecessor()
        self.sleep.assert_not_called()
        self.api.dispatch.assert_not_called()

    def test_predecessor_retry_limit_and_absolute_deadline(self):
        self.api.run.return_value = {**ROOT, "status": "queued", "conclusion": None}
        with self.assertRaisesRegex(f.Stop, "retry budget"):
            self.predecessor()
        self.assertEqual(self.api.run.call_count, 12)
        self.assertEqual(self.elapsed, 55)
        self.deadline = NOW + timedelta(seconds=55)
        self.api.run.reset_mock()
        with self.assertRaisesRegex(f.Stop, "Trial time"):
            self.predecessor()
        self.api.run.assert_not_called()

    def test_predecessor_recovers_from_transient_api_failure(self):
        self.api.run.side_effect = [f.ApiError("HTTP 429", transient=True, retry_after=8), ROOT]
        self.predecessor()
        self.sleep.assert_called_once_with(8)
        self.assertEqual(self.report["Predecessor retries"], 1)

    def test_duplicate_continuation_does_not_dispatch(self):
        twin = {**self.current, "id": 103, "run_number": 3}
        self.api.workflow.return_value = {"id": 88}
        self.api.run.side_effect = lambda run_id, **kwargs: ROOT if run_id == 101 else self.current
        self.api.runs.return_value = {"total_count": 2, "workflow_runs": [twin, self.current]}
        with self.assertRaisesRegex(f.Stop, "already exists"):
            f.activation(self.api, 102, NOW)
        self.api.dispatch.assert_not_called()

    def test_ambiguous_dispatch_reconciles_exact_bot_run_without_second_post(self):
        self.api.dispatch.side_effect = f.ApiError("HTTP 503", transient=True)
        run = {**self.current, "html_url": "https://github.com/owner/weather/actions/runs/102"}
        self.api.runs.side_effect = [{"workflow_runs": []}, {"workflow_runs": [run]}]
        result = f.send_once(self.api, f.FALLBACK, {}, run["display_title"], self.deadline)
        self.assertEqual(result["workflow_run_id"], 102)
        self.assertTrue(result["reconciled"])
        self.api.dispatch.assert_called_once()

    def test_unconfirmed_dispatch_stops_without_another_post(self):
        self.api.dispatch.side_effect = f.ApiError("network failure", transient=True)
        self.api.runs.return_value = {"workflow_runs": []}
        with self.assertRaisesRegex(f.ApiError, "POST was not repeated"):
            f.send_once(self.api, f.FALLBACK, {}, self.current["display_title"], self.deadline)
        self.api.dispatch.assert_called_once()

    def test_manual_stop_is_a_successful_preflight_without_job_outputs(self):
        self.api.workflow.return_value = {"state": "disabled_manually"}
        env = {
            "GITHUB_RUN_ID": "102", "GITHUB_REPOSITORY": "owner/weather", "GH_TOKEN": "mock",
            "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_ACTOR": f.BOT,
            "GITHUB_RUN_ATTEMPT": "1", "GITHUB_REF": "refs/heads/main",
        }
        with (patch.dict(os.environ, env), patch.object(f.sys, "argv", ["fallback", "preflight"]),
              patch.object(f, "Github", return_value=self.api), patch.object(f, "output") as output,
              patch.object(f, "record") as record):
            self.assertEqual(f.main(), 0)
        output.assert_not_called()
        self.assertEqual(record.call_args.args[0]["Decision"], "STOP")
