"""The browser engine (public/js/engine.js) must give the same answers as the Python engines.

Runs tests/parity.cjs with Node. Skipped when Node is not installed.
"""
import json
import os
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")


@pytest.fixture(scope="module")
def js(tmp_path_factory):
    h = pd.read_csv(os.path.join(ROOT, "data", "heats.csv"))
    R = json.load(open(os.path.join(ROOT, "public", "data", "results.json")))
    cols = ["day", "heat_no", "start_min", "end_min", "charge_kg", "furnace_kwh", "hold_min", "superheat_c", "slag_pct", "lid_open", "liquid_t", "first_heat"]
    fx = dict(heats=h[cols].to_dict("records"), profile=R["tod"]["profile_kwh"], reline_day=R["headline"]["reline_day"])
    p = tmp_path_factory.mktemp("parity") / "fx.json"
    p.write_text(json.dumps(fx))
    res = subprocess.run(["node", os.path.join(ROOT, "tests", "parity.cjs"), str(p)], capture_output=True, text=True, timeout=300)
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout), R, json.load(open(os.path.join(ROOT, "public", "data", "ai.json")))


def test_tariff_matches(js):
    out, R, _ = js
    assert out["hourly"] == R["tariffs"]["GJ"]["hourly"]


def test_explainable_model_matches(js):
    out, _, ai = js
    assert out["first_heat_match"]
    M = ai["model"]
    for f in M["features"]:
        assert out["ridge"]["coef"][f["key"]] == pytest.approx(f["coef"], abs=2e-3)
    assert out["ridge"]["typical"] == pytest.approx(M["typical"], abs=0.05)
    assert out["ridge"]["r2"] == pytest.approx(M["r2"], abs=2e-3)
    assert out["ridge"]["cv_mae"] == pytest.approx(M["cv_mae"], abs=0.05)
    assert out["ridge"]["n_train"] == M["n_train"]
    assert out["ridge"]["flagged"] == ai["anomaly"]["n_flagged"]


def test_option_b_matches(js):
    out, R, _ = js
    b = R["mv"]["option_b"]
    assert out["mv"]["n"] == b["baseline_points"] and out["mv"]["m"] == b["reporting_points"]
    assert out["mv"]["saved"] == pytest.approx(b["savings_kwh"], rel=1e-6)
    assert out["mv"]["fsu"] == pytest.approx(b["fsu_90"], rel=1e-6)


def test_planner_finds_the_milp_optimum(js):
    out, R, _ = js
    plans = R["tod"]["states"]["GJ"]["plans"]
    for n in ("9", "10", "11"):
        # HiGHS stops within its default relative MIP gap (1e-4); the dynamic programme is exact,
        # so it must be at least as cheap and within that gap
        assert out["plans"][n]["cost"] <= plans[n]["plan_cost_rs"] + 1e-6
        assert out["plans"][n]["cost"] == pytest.approx(plans[n]["plan_cost_rs"], rel=1e-4)
        s = out["plans"][n]["starts"]
        assert len(s) == int(n)
        D = len(R["tod"]["profile_kwh"]) * 5 / 60
        assert s[0] >= 6 and s[-1] + D <= 23 + 1e-9                       # crew window
        assert all(b - a >= D - 1e-9 for a, b in zip(s, s[1:]))           # one furnace, no overlap
        assert sum(6 <= x < 14 for x in s) <= 7 and sum(14 <= x < 23 for x in s) <= 7   # crew limit per shift
        # and the cost is the plan's own cost on the tariff
        prof, hourly = R["tod"]["profile_kwh"], R["tariffs"]["GJ"]["hourly"]
        own = sum(p * hourly[int(((x * 60 + 5 * i + 2.5) % 1440) // 60)] for x in s for i, p in enumerate(prof))
        assert own == pytest.approx(out["plans"][n]["cost"], rel=1e-3)          # hourly rates are rounded to 3 decimals


def test_sample_log_end_to_end(js):
    out, R, _ = js
    s = out["sample"]
    assert s["heats"] == 901 and s["skipped"] == 0
    assert s["alarm_day"] is not None and 58 <= s["alarm_day"] <= R["headline"]["reline_day"]   # catches the injected lining fault
    assert s["explain_ok"] and s["r2"] > 0.8 and s["mv_ok"] and s["fc_ok"] and s["fc_mape"] < 0.05
    assert s["plan_annual"] > 0 and 1 <= s["brief_acts"] <= 3
    for t in (s["text_en"], s["text_hi"]):
        assert "—" not in t and "--" not in t


def test_repair_date_clears_the_alarm(js):
    out, _, _ = js
    a = out["after_repair"]
    assert a["segs"] == 2 and a["alarms"] == 1 and a["alarm_now"] is None and a["active"]
    assert len(a["excluded"]) == 1 and a["excluded"][0][1] != "9999"    # wear days dropped from the model's "normal"


def test_vercel_functions_with_mocked_model():
    res = subprocess.run(["node", os.path.join(ROOT, "tests", "api.test.mjs")], capture_output=True, text=True, timeout=60)
    assert res.returncode == 0, res.stderr + res.stdout


def test_data_entry_checks(js):
    e = js[0]["entry"]
    assert e["errors"] == [True, True, True]                     # implausible kWh/t, tap temperature, date
    assert e["good"] == ["2026-12-31", "06:05", "07:00", 0.2]    # DD/MM/YYYY, H:MM, H.MM and a lid percentage
    assert e["merged"] == [2, 1, 1]                              # same date and heat number replaces
    assert e["alias"] == 1 and abs(e["overnight_hours"] - 100 / 60) < 1e-9   # header aliases; a heat across midnight
