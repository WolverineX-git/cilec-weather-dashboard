"""Bounded GitHub Actions fallback for the weather workflow."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

CONFIG = json.loads(Path(__file__).with_name("config.json").read_text())
FALLBACK = "fallback-scheduler.yml"
WEATHER = "weather.yml"
ENVIRONMENT = "fallback-scheduler"
BOT = "github-actions[bot]"
START = "fallback/start"
CHAIN_TITLE = re.compile(r"fallback/([1-9][0-9]*)/([1-9][0-9]*)/([1-9][0-9]*)")
WAIT_JOB = "Check weather after Wait Timer"
CHECK = timedelta(minutes=CONFIG["check_minutes"])
TRIAL = timedelta(hours=CONFIG["trial_hours"])
TARGET = timedelta(minutes=CONFIG["target_minutes"])
ACTIVE = ("queued", "in_progress", "pending", "requested", "waiting")


class Stop(ValueError):
    """The chain must not continue."""


class ApiError(RuntimeError):
    """A read failed or a write could not be confirmed."""

    def __init__(self, message, *, transient=False, retry_after=0):
        super().__init__(message)
        self.transient = transient
        self.retry_after = retry_after


def utc_now():
    return datetime.now(timezone.utc)


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("GitHub timestamp has no timezone.")
    return parsed.astimezone(timezone.utc)


def workflow_path(file):
    return f"actions/workflows/{file}"


def run_path(run_id):
    return f"actions/runs/{int(run_id)}"


def chain_title(root, number, parent):
    return f"fallback/{root}/{number}/{parent}"


class Github:
    def __init__(self, repository, token):
        self.repository = repository
        self.token = token

    def request(self, path, *, query=None, data=None, until=None, attempts=None):
        url = f"https://api.github.com/repos/{self.repository}/{path}"
        if query:
            url += "?" + urlencode(query)
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10",
        }
        request = Request(url, headers=headers)
        if data is not None:
            request = Request(url, json.dumps(data).encode(), {**headers, "Content-Type": "application/json"})
        attempts = attempts if attempts is not None else (3 if data is None else 1)
        for attempt in range(attempts):
            timeout = 12 if until is None else min(12, until - time.monotonic())
            if timeout <= 0:
                raise ApiError(f"{request.get_method()} {path}: request budget exhausted", transient=True)
            try:
                with urlopen(request, timeout=timeout) as response:
                    body = response.read()
                    return json.loads(body) if body else {}
            except HTTPError as error:
                delay = error.headers.get("Retry-After")
                if error.headers.get("X-RateLimit-Remaining") == "0" or (delay is not None and not delay.isdigit()):
                    raise ApiError(f"{request.get_method()} {path}: HTTP {error.code}, rate limited") from None
                transient = error.code in {429, 500, 502, 503, 504}
                pause = int(delay) if delay is not None else attempt + 1
                if not transient or attempt + 1 == attempts or pause > 5:
                    raise ApiError(f"{request.get_method()} {path}: HTTP {error.code}",
                                   transient=transient, retry_after=pause) from None
                time.sleep(pause)
            except (URLError, TimeoutError):
                if attempt + 1 == attempts:
                    raise ApiError(f"{request.get_method()} {path}: network failure", transient=True) from None
                time.sleep(attempt + 1)

    def workflow(self, file):
        return self.request(workflow_path(file))

    def run(self, run_id, **options):
        return self.request(run_path(run_id), **options)

    def runs(self, file, *, until=None, attempts=None, **query):
        return self.request(f"{workflow_path(file)}/runs", query={"branch": "main", **query},
                            until=until, attempts=attempts)

    def dispatch(self, file, inputs):
        return self.request(f"{workflow_path(file)}/dispatches", data={"ref": "main", "inputs": inputs})


def require_active(api):
    if api.workflow(FALLBACK)["state"] != "active":
        raise Stop("Fallback workflow was disabled.")


def require_environment(api):
    path = f"environments/{ENVIRONMENT}"
    environment = api.request(path)
    rules = {rule["type"]: rule for rule in environment["protection_rules"]}
    policy = environment["deployment_branch_policy"] or {}
    if set(rules) != {"wait_timer", "branch_policy"} or (
        rules["wait_timer"]["wait_timer"] != CONFIG["check_minutes"]
    ) or policy != {"protected_branches": False, "custom_branch_policies": True}:
        raise Stop("Environment requires a 15-minute Wait Timer and a custom main branch policy.")
    branches = api.request(f"{path}/deployment-branch-policies")
    if branches["total_count"] != 1 or [
        (branch["name"], branch["type"]) for branch in branches["branch_policies"]
    ] != [("main", "branch")]:
        raise Stop("Environment must allow only the main branch.")


def validate_run(run, workflow_id):
    if (
        run["workflow_id"] != workflow_id
        or run["head_branch"] != "main"
        or run["event"] != "workflow_dispatch"
        or run["run_attempt"] != 1
    ):
        raise Stop("Wrong workflow, branch, event or run attempt.")


def root_deadline(root, workflow_id):
    validate_run(root, workflow_id)
    if root["display_title"] != START or root["actor"]["login"] == BOT:
        raise Stop("The chain must start with a human dispatch.")
    return timestamp(root["created_at"]) + TRIAL


def require_time(deadline, number, now):
    if not 1 <= number <= CONFIG["max_cycles"] or now >= deadline:
        raise Stop("Trial time or cycle limit reached.")


def require_predecessor(api, current, workflow_id, root_id, number, parent_id, deadline, report):
    interval = CONFIG["predecessor_retry_seconds"]
    until = time.monotonic() + min(CONFIG["predecessor_timeout_seconds"],
                                   max(0, (deadline - utc_now()).total_seconds()))
    report["Predecessor retries"] = 0
    report["Predecessor ID"] = parent_id
    while True:
        require_time(deadline, number, utc_now())
        if time.monotonic() >= until:
            raise Stop("Predecessor completion could not be confirmed within the retry budget.")
        delay = interval
        try:
            parent = api.run(parent_id, until=until, attempts=1)
        except ApiError as error:
            if not error.transient:
                raise
            report["Predecessor status"] = str(error)
            delay = max(interval, error.retry_after)
        else:
            validate_run(parent, workflow_id)
            parent_title = CHAIN_TITLE.fullmatch(parent["display_title"])
            expected_parent = (
                number == 2 and parent["id"] == root_id and parent["display_title"] == START
            ) or (
                number > 2 and parent_title and tuple(map(int, parent_title.groups()[:2])) == (root_id, number - 1)
                and parent["actor"]["login"] == BOT
            )
            if parent["id"] != parent_id or not expected_parent or parent["run_number"] >= current["run_number"]:
                raise Stop("Continuation has an unauthorized predecessor.")
            status, conclusion = parent["status"], parent["conclusion"]
            report["Predecessor status"] = f"{status}/{conclusion or 'unset'}"
            require_time(deadline, number, utc_now())
            if status == "completed" and conclusion:
                if time.monotonic() >= until:
                    raise Stop("Predecessor completion could not be confirmed within the retry budget.")
                if conclusion != "success":
                    raise Stop(f"Predecessor completed with conclusion {conclusion}.")
                return
        if time.monotonic() + delay >= until or utc_now() + timedelta(seconds=delay) >= deadline:
            raise Stop("Predecessor completion could not be confirmed within the retry budget.")
        time.sleep(delay)
        report["Predecessor retries"] += 1


def activation(api, run_id, now, report=None):
    """Admit one human activation per trial and only its ordered continuations."""
    workflow_id = api.workflow(FALLBACK)["id"]
    current = api.run(run_id)
    validate_run(current, workflow_id)
    title = current["display_title"]
    match = CHAIN_TITLE.fullmatch(title)
    if report is None:
        report = {}
    if title == START:
        root, number = current, 1
    elif match and current["actor"]["login"] == BOT:
        root_id, number, parent_id = map(int, match.groups())
        root = api.run(root_id)
        deadline = root_deadline(root, workflow_id)
        report["Remaining"] = str(max(timedelta(), deadline - utc_now()))
        require_time(deadline, number, utc_now())
        require_predecessor(api, current, workflow_id, root_id, number, parent_id, deadline, report)
    else:
        raise Stop("Continuation must be dispatched by the workflow token.")

    deadline = root_deadline(root, workflow_id)
    require_time(deadline, number, now)
    window_start = (now - TRIAL).isoformat(timespec="seconds")
    history_query = dict(event="workflow_dispatch", created=f">={window_start}", per_page=100)
    history = api.runs(FALLBACK, **history_query)
    previous_runs = history["workflow_runs"]
    if 100 < history["total_count"] <= 200:
        previous_runs += api.runs(FALLBACK, **history_query, page=2)["workflow_runs"]
    if history["total_count"] > len({run["id"] for run in previous_runs}):
        raise Stop("Fallback run history exceeds the safe inspection limit.")
    for previous in previous_runs:
        if previous["id"] == current["id"] or previous["display_title"] != title:
            continue
        if number > 1:
            raise Stop("Continuation for this predecessor already exists.")
        if previous["run_number"] < current["run_number"] and previous["status"] != "completed":
            raise Stop("An earlier activation is still pending.")
        jobs = api.request(f"{run_path(previous['id'])}/jobs")["jobs"]
        if any(job["name"] == WAIT_JOB and job["conclusion"] != "skipped" for job in jobs):
            raise Stop("A human activation already owns the current 24-hour window.")
    require_time(deadline, number, utc_now())
    return root["id"], number, deadline


def snapshot_age(api):
    sha = api.request("git/ref/heads/weather-data")["object"]["sha"]
    committed = timestamp(api.request(f"git/commits/{sha}")["committer"]["date"])
    now = utc_now()
    if committed > now:
        raise Stop("Snapshot commit is dated in the future.")
    return now - committed


def deployment_summary(api):
    deployments = api.request("deployments", query={"environment": "github-pages", "per_page": 10})
    newest = ""
    for deployment in deployments:
        states = api.request(f"deployments/{deployment['id']}/statuses", query={"per_page": 20})
        if not newest:
            newest = f"{deployment['id']} / {states[0]['state'] if states else 'no status'}"
        for state in states:
            if state["state"] == "success":
                return f"latest {newest}, last success {deployment['id']} at {state['created_at']}"
    raise Stop("No successful GitHub Pages deployment found in the last ten deployments.")


def weather_busy(api, except_run_id=None):
    for status in ACTIVE:
        runs = api.runs(WEATHER, status=status, per_page=2)
        if runs["total_count"] and (
            except_run_id is None or runs["total_count"] > 1
            or any(run["id"] != except_run_id for run in runs["workflow_runs"])
        ):
            return True
    return False


def native_recovery(runs, now):
    """Count only success near distinct nominal UTC slots for the native cron."""
    slot = now.replace(minute=CONFIG["native_minute_utc"], second=0, microsecond=0)
    if slot > now:
        slot -= timedelta(hours=1)
    hour = timedelta(hours=1)
    lateness = timedelta(minutes=CONFIG["native_lateness_minutes"])
    scheduled = [run for run in runs if run["event"] == "schedule" and run["head_branch"] == "main"
                 and run["run_attempt"] == 1]
    latest_failed = any(slot <= timestamp(run["created_at"]) <= now
                        and run["status"] == "completed" and run["conclusion"] != "success"
                        for run in scheduled)
    for latest in (slot, slot - hour):
        # Allow the most recent slot its normal delivery grace period.
        if latest < slot and (latest_failed or now >= slot + lateness):
            continue
        winners = []
        for offset in range(CONFIG["native_successes"]):
            expected = latest - offset * hour
            matches = [
                run for run in scheduled
                if expected <= timestamp(run["created_at"]) < expected + lateness
                and timestamp(run["created_at"]) <= now
            ]
            if len(matches) != 1 or matches[0]["conclusion"] != "success":
                break
            winners.append(matches[0]["id"])
        if len(winners) == CONFIG["native_successes"]:
            return winners
    return []


def decision(age, busy, native_ids):
    if native_ids:
        return "STOP", f"Native schedule recovered with run IDs {', '.join(map(str, native_ids))}."
    if busy:
        return "SKIP", "Weather workflow already running or queued."
    if age <= TARGET:
        return "SKIP", "Snapshot is within the target age."
    return "DISPATCH", "Snapshot is older than the target interval."


def next_allowed(number, deadline, now):
    return number < CONFIG["max_cycles"] and now + CHECK < deadline


def guard(api, caller_id, run_id):
    """Runs inside the serialized weather workflow immediately before collection."""
    require_active(api)
    require_environment(api)
    caller = api.run(caller_id)
    workflow_id = api.workflow(FALLBACK)["id"]
    validate_run(caller, workflow_id)
    title = caller["display_title"]
    match = CHAIN_TITLE.fullmatch(title)
    if title == START:
        root, number = caller, 1
    elif match and caller["actor"]["login"] == BOT:
        root, number = api.run(match[1]), int(match[2])
    else:
        raise Stop("Unrecognized fallback caller.")
    require_time(root_deadline(root, workflow_id), number, utc_now())
    if snapshot_age(api) <= TARGET:
        raise Stop("A previous weather run refreshed the snapshot before fallback collection.")
    if weather_busy(api, except_run_id=run_id):
        raise Stop("Another weather run is queued. Yielding the concurrency group.")


def output(name, value):
    with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
        print(f"{name}={value}", file=stream)


def record(report):
    message = "\n".join(f"{key}: {value}" for key, value in report.items())
    print(message, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as stream:
        stream.write("\n".join(f"- **{key}** — {value}" for key, value in report.items()) + "\n")


def send_once(api, file, inputs, title, deadline):
    try:
        return api.dispatch(file, inputs)
    except ApiError as error:
        if not error.transient:
            raise
        # A failed response can follow a successful POST. Only reconcile by reading.
        until = time.monotonic() + min(15, max(0, (deadline - utc_now()).total_seconds()))
        if error.retry_after:
            if time.monotonic() + error.retry_after >= until:
                raise
            time.sleep(error.retry_after)
        while time.monotonic() < until and utc_now() < deadline:
            try:
                result = api.runs(file, event="workflow_dispatch", per_page=30, until=until, attempts=1)
            except ApiError as read_error:
                if not read_error.transient:
                    break
                delay = max(3, read_error.retry_after)
            else:
                delay = 3
                matches = [r for r in result["workflow_runs"] if r["display_title"] == title
                           and r["event"] == "workflow_dispatch" and r["head_branch"] == "main"
                           and r["actor"]["login"] == BOT and r["run_attempt"] == 1]
                if len(matches) == 1:
                    return {"workflow_run_id": matches[0]["id"], "html_url": matches[0]["html_url"],
                            "reconciled": True}
                if len(matches) > 1:
                    break
            if time.monotonic() + delay >= until:
                break
            time.sleep(delay)
        raise ApiError(f"{error}. Dispatch was not confirmed; POST was not repeated.") from error


def cycle(api, run_id, root, number, deadline, admitted, report):
    require_active(api)
    require_environment(api)
    now = utc_now()
    require_time(deadline, number, now)
    if now - admitted < CHECK:
        raise Stop("Wait Timer did not hold the job for 15 minutes.")
    native = api.runs(WEATHER, event="schedule", per_page=20)["workflow_runs"]
    native_ids = native_recovery(native, now)
    report["Native scheduler"] = (
        f"recovered ({', '.join(map(str, native_ids))})" if native_ids else
        f"unconfirmed, {len(native)} recent schedule runs"
    )
    age = snapshot_age(api)
    report["Snapshot age"] = f"{age.total_seconds() / 60:.1f} min"
    if age > timedelta(minutes=CONFIG["max_age_minutes"]):
        report["Snapshot age"] += " (above 90-minute tolerance)"
    report["Pages"] = deployment_summary(api)
    result, reason = decision(age, weather_busy(api), native_ids)
    report.update(Decision=result, Reason=reason)
    if result == "STOP":
        return
    if result == "DISPATCH":
        require_active(api)
        require_time(deadline, number, utc_now())
        if weather_busy(api):
            report.update(Decision="SKIP", Reason="Weather workflow became active before dispatch.")
        else:
            require_time(deadline, number, utc_now())
            report["Weather run"] = f"https://github.com/{api.repository}/actions/workflows/{WEATHER}"
            response = send_once(api, WEATHER, {"fallback_run_id": str(run_id)},
                                 f"fallback_scheduler/{run_id}", deadline)
            report["Weather run"] = response.get("html_url") or report["Weather run"]
            if response.get("reconciled"):
                report["Weather dispatch reconciliation"] = "Confirmed by run history"
            if response.get("workflow_run_id"):
                report["Weather run ID"] = response["workflow_run_id"]
    if not next_allowed(number, deadline, utc_now()):
        report["Chain"] = f"{root} (final cycle, time or cycle limit)"
        report.update(Decision="STOP", Reason=f"{report['Reason']} Time or cycle limit reached.")
        return
    require_active(api)
    if not next_allowed(number, deadline, utc_now()):
        raise Stop("Trial limit reached before next dispatch.")
    response = send_once(api, FALLBACK, {
        "chain": str(root), "cycle": str(number + 1), "previous": str(run_id),
    }, chain_title(root, number + 1, run_id), deadline)
    if response.get("reconciled"):
        report["Continuation reconciliation"] = "Confirmed by run history"
    report["Next cycle"] = response.get("html_url") or f"accepted, chain {root}, cycle {number + 1}"


def main():
    mode = sys.argv[1]
    now = utc_now()
    run_id = int(os.environ["GITHUB_RUN_ID"])
    api = Github(os.environ["GITHUB_REPOSITORY"], os.environ["GH_TOKEN"])
    report = {
        "UTC": now.isoformat(timespec="seconds"),
        "Scheduler version": CONFIG["version"],
        "GitHub event": os.environ["GITHUB_EVENT_NAME"],
        "Origin": "fallback_scheduler" if mode == "admit" or os.environ["GITHUB_ACTOR"] == BOT else "manual_dispatch",
        "Chain": os.environ.get("CHAIN", "") or str(run_id),
        "Cycle": os.environ.get("CYCLE", "") or "1",
        "Snapshot age": "unknown", "Pages": "unknown", "Native scheduler": "unknown",
        "Weather run": "—", "Remaining": "unknown", "Predecessor retries": 0,
    }
    try:
        if os.environ["GITHUB_REF"] != "refs/heads/main" or os.environ["GITHUB_RUN_ATTEMPT"] != "1":
            raise Stop("Only a first attempt on main is allowed.")
        if mode == "admit":
            if os.environ["GITHUB_ACTOR"] != BOT:
                raise Stop("Fallback weather dispatch must originate from the workflow token.")
            guard(api, os.environ["FALLBACK_RUN_ID"], run_id)
            output("run", "true")
            report.update(Decision="SKIP", Reason="Admission passed. The weather job can collect.")
        elif mode == "preflight":
            require_active(api)
            root, number, deadline = activation(api, run_id, now, report)
            report.update(Chain=root, Cycle=number, Remaining=str(deadline - now))
            require_environment(api)
            require_active(api)
            require_time(deadline, number, utc_now())
            output("root", root)
            output("cycle", number)
            output("deadline", deadline.isoformat())
            output("admitted", utc_now().isoformat())
            report.update(Decision="SKIP", Reason="Activation validated. Job must first pass the Wait Timer.")
        elif mode == "check":
            deadline = timestamp(os.environ["DEADLINE"])
            number = int(os.environ["CYCLE"])
            root = int(os.environ["CHAIN"])
            report["Remaining"] = str(max(timedelta(), deadline - now))
            cycle(api, run_id, root, number, deadline, timestamp(os.environ["ADMITTED"]), report)
        else:
            raise Stop("Unknown scheduler phase.")
    except Stop as error:
        report.update(Decision="STOP", Reason=str(error))
        record(report)
        return 0
    except (ApiError, ValueError, KeyError, TypeError) as error:
        report.update(Decision="ERROR", Reason=str(error))
        record(report)
        return 1
    record(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
