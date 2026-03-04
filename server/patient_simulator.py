"""
patient_simulator.py
--------------------
Senior ML Engineer: Synthetic Streaming Vitals Generator
Generates 1Hz patient vitals as a continuous JSON stream for inference models.

Personas:
  - hypertension   : Chronic high BP with minor HR fluctuations
  - afib           : Stochastic irregular HR with intermittent SpO2 dips
  - heart_attack   : Rising HR/BP → sharp crash over 5 minutes
  - burnout        : Elevated resting HR and slightly high BP during night hours
  - dehydration    : Slow upward Temp/HR, slow downward Systolic BP

Usage:
    python patient_simulator.py --persona hypertension --duration 120
    python patient_simulator.py --persona afib --duration 60 --output file.jsonl
    python patient_simulator.py --persona heart_attack --duration 300 --pretty
"""

import argparse
import json
import sys
import time
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd


# ─────────────────────────────────────────────
# Noise & circadian helpers
# ─────────────────────────────────────────────

def gaussian_noise(scale: float, rng: np.random.Generator) -> float:
    return rng.normal(0, scale)


def circadian_factor(t_seconds: float, hour_offset: float = 0.0) -> float:
    """
    Returns a sine-based circadian modulator in [-1, 1].
    Period = 86400s (24h). Peak ~14:00, trough ~04:00.
    hour_offset shifts the origin (e.g. start simulation at a given hour).
    """
    phase = 2 * np.pi * ((t_seconds / 86400.0) + (hour_offset / 24.0))
    # Shift so peak is at 14h (~2pm) relative to midnight
    return np.sin(phase - np.pi / 2)


def circadian_hr_delta(t: float, amplitude: float = 8.0, hour_offset: float = 0.0) -> float:
    """HR rises during day, falls at night."""
    return amplitude * circadian_factor(t, hour_offset)


def circadian_bp_delta(t: float, amplitude: float = 5.0, hour_offset: float = 0.0) -> float:
    """BP follows a similar diurnal pattern."""
    return amplitude * circadian_factor(t, hour_offset)


# ─────────────────────────────────────────────
# PatientSimulator
# ─────────────────────────────────────────────

class PatientSimulator:
    """
    Generates synthetic 1Hz streaming vitals for a given patient persona.

    Parameters
    ----------
    persona : str
        One of: hypertension | afib | heart_attack | burnout | dehydration
    start_hour : float
        Simulated clock hour at t=0 (0–23). Affects circadian rhythms.
    seed : int | None
        RNG seed for reproducibility.
    """

    PERSONAS = ("healthy", "hypertension", "afib", "heart_attack", "burnout", "dehydration")

    # Baseline healthy adult
    _BASE = dict(hr=70.0, sys_bp=118.0, dia_bp=76.0,
                 wrist_temp=36.6, spo2=98.5)

    def __init__(self, persona: str, start_hour: float = 8.0, seed: int | None = None):
        persona = persona.lower().replace("-", "_")
        if persona not in self.PERSONAS:
            raise ValueError(f"persona must be one of {self.PERSONAS}, got '{persona}'")
        self.persona = persona
        self.start_hour = start_hour
        self.rng = np.random.default_rng(seed)
        self._t = 0  # seconds elapsed
        self._state: dict = {}  # persona-specific mutable state
        self._init_state()

    # ── state initialisation ──────────────────

    def _init_state(self):
        p = self.persona
        if p == "healthy":
            self._state = dict(
                hr_base=70.0,
                sys_base=118.0,
                dia_base=76.0,
                temp_base=36.6,
                spo2_base=98.5,
            )
        elif p == "hypertension":
            self._state = dict(
                hr_base=74.0,
                sys_base=148.0,
                dia_base=94.0,
                temp_base=36.7,
                spo2_base=97.8,
            )
        elif p == "afib":
            self._state = dict(
                hr_base=78.0,
                sys_base=120.0,
                dia_base=78.0,
                temp_base=36.6,
                spo2_base=97.5,
                next_rr=0.0,       # time of next "beat" irregularity
                spo2_dip_end=0.0,  # when current SpO2 dip ends
            )
        elif p == "heart_attack":
            self._state = dict(
                hr_base=72.0,
                sys_base=122.0,
                dia_base=80.0,
                temp_base=36.6,
                spo2_base=98.0,
                phase="rising",    # rising → crash
                phase_start=0.0,
                rise_duration=180, # 3 min rise
                crash_start=180,
                crash_duration=120,# 2 min crash
            )
        elif p == "burnout":
            self._state = dict(
                hr_base=80.0,
                sys_base=128.0,
                dia_base=83.0,
                temp_base=36.65,
                spo2_base=97.9,
            )
        elif p == "dehydration":
            self._state = dict(
                hr_base=70.0,
                sys_base=118.0,
                dia_base=76.0,
                temp_base=36.5,
                spo2_base=98.2,
                elapsed=0.0,       # track elapsed for trend
            )

    # ── per-persona sample logic ──────────────

    def _sample_healthy(self) -> dict:
        s = self._state
        t = self._t
        circ_hr = circadian_hr_delta(t, amplitude=8.0, hour_offset=self.start_hour)
        circ_bp = circadian_bp_delta(t, amplitude=5.0, hour_offset=self.start_hour)
        return dict(
            hr=s["hr_base"] + circ_hr + gaussian_noise(2.0, self.rng),
            sys_bp=s["sys_base"] + circ_bp + gaussian_noise(2.0, self.rng),
            dia_bp=s["dia_base"] + circ_bp * 0.5 + gaussian_noise(1.5, self.rng),
            wrist_temp=s["temp_base"] + gaussian_noise(0.05, self.rng),
            spo2=min(100.0, s["spo2_base"] + gaussian_noise(0.2, self.rng)),
        )

    def _sample_hypertension(self) -> dict:
        s = self._state
        t = self._t
        circ_hr = circadian_hr_delta(t, amplitude=5.0, hour_offset=self.start_hour)
        circ_bp = circadian_bp_delta(t, amplitude=4.0, hour_offset=self.start_hour)

        hr = s["hr_base"] + circ_hr + gaussian_noise(2.5, self.rng)
        sys_bp = s["sys_base"] + circ_bp + gaussian_noise(3.0, self.rng)
        dia_bp = s["dia_base"] + circ_bp * 0.5 + gaussian_noise(2.0, self.rng)
        temp = s["temp_base"] + gaussian_noise(0.05, self.rng)
        spo2 = s["spo2_base"] + gaussian_noise(0.2, self.rng)

        return dict(hr=hr, sys_bp=sys_bp, dia_bp=dia_bp,
                    wrist_temp=temp, spo2=min(100.0, spo2))

    def _sample_afib(self) -> dict:
        s = self._state
        t = self._t

        # AFib: HR jumps irregularly every few seconds
        if t >= s["next_rr"]:
            # Next irregular beat interval: 0.3–1.5s (30–200 bpm equivalent)
            rr_interval = self.rng.uniform(0.4, 1.5)
            s["next_rr"] = t + rr_interval
            s["hr_base"] = 60.0 / rr_interval + gaussian_noise(6.0, self.rng)
            s["hr_base"] = np.clip(s["hr_base"], 40.0, 180.0)

        hr = s["hr_base"] + gaussian_noise(4.0, self.rng)

        # Intermittent SpO2 dips: random onset, 15–45s duration, dip to 88–93%
        if t >= s["spo2_dip_end"]:
            if self.rng.random() < 0.005:  # ~0.5% chance each second
                dip_duration = self.rng.uniform(15, 45)
                s["spo2_dip_end"] = t + dip_duration
                s["spo2_dip_level"] = self.rng.uniform(88.0, 93.5)
            else:
                s["spo2_dip_level"] = 97.5

        spo2 = s.get("spo2_dip_level", 97.5) + gaussian_noise(0.5, self.rng)

        circ_bp = circadian_bp_delta(t, amplitude=3.0, hour_offset=self.start_hour)
        sys_bp = s["sys_base"] + circ_bp + gaussian_noise(4.0, self.rng)
        dia_bp = s["dia_base"] + circ_bp * 0.5 + gaussian_noise(2.5, self.rng)
        temp = s["temp_base"] + gaussian_noise(0.05, self.rng)

        return dict(hr=hr, sys_bp=sys_bp, dia_bp=dia_bp,
                    wrist_temp=temp, spo2=np.clip(spo2, 70.0, 100.0))

    def _sample_heart_attack(self) -> dict:
        s = self._state
        t = self._t

        rise = s["rise_duration"]
        crash_start = s["crash_start"]
        crash_end = crash_start + s["crash_duration"]

        if t <= rise:
            # Phase 1: gradual rise in HR (+30) and BP (+25 sys)
            frac = t / rise
            hr_delta = 30.0 * frac
            sys_delta = 25.0 * frac
            dia_delta = 12.0 * frac
            spo2_delta = 0.0
            temp_delta = 0.3 * frac

        elif t <= crash_end:
            # Phase 2: sharp crash — BP and SpO2 collapse
            frac = (t - crash_start) / s["crash_duration"]
            frac = np.clip(frac, 0.0, 1.0)
            hr_delta = 30.0 + 20.0 * frac           # HR keeps spiking then may slow
            sys_delta = 25.0 - 60.0 * frac          # BP crashes hard
            dia_delta = 12.0 - 30.0 * frac
            spo2_delta = -10.0 * frac               # SpO2 dips to ~88
            temp_delta = 0.3 - 0.5 * frac           # skin goes cold

        else:
            # Phase 3: sustained critical state
            hr_delta = 45.0 + gaussian_noise(8.0, self.rng)
            sys_delta = -35.0
            dia_delta = -18.0
            spo2_delta = -10.0
            temp_delta = -0.2

        hr = s["hr_base"] + hr_delta + gaussian_noise(3.0, self.rng)
        sys_bp = s["sys_base"] + sys_delta + gaussian_noise(4.0, self.rng)
        dia_bp = s["dia_base"] + dia_delta + gaussian_noise(2.5, self.rng)
        temp = s["temp_base"] + temp_delta + gaussian_noise(0.06, self.rng)
        spo2 = s["spo2_base"] + spo2_delta + gaussian_noise(0.5, self.rng)

        return dict(hr=np.clip(hr, 30, 220),
                    sys_bp=np.clip(sys_bp, 60, 220),
                    dia_bp=np.clip(dia_bp, 30, 130),
                    wrist_temp=np.clip(temp, 33.0, 38.5),
                    spo2=np.clip(spo2, 70.0, 100.0))

    def _sample_burnout(self) -> dict:
        s = self._state
        t = self._t

        # Compute simulated hour (0–23)
        sim_hour = (self.start_hour + t / 3600.0) % 24.0
        is_night = (sim_hour >= 22.0 or sim_hour < 6.0)

        # Burnout: HR won't drop normally at night — stays elevated
        night_factor = 1.0 if is_night else 0.0

        circ_hr = circadian_hr_delta(t, amplitude=6.0, hour_offset=self.start_hour)
        circ_bp = circadian_bp_delta(t, amplitude=4.0, hour_offset=self.start_hour)

        # Normal circadian would reduce HR at night; burnout prevents this
        hr_night_penalty = 8.0 * night_factor  # keeps HR ~8 bpm higher at night
        hr = s["hr_base"] + circ_hr + hr_night_penalty + gaussian_noise(3.0, self.rng)
        sys_bp = s["sys_base"] + circ_bp + 4.0 * night_factor + gaussian_noise(3.5, self.rng)
        dia_bp = s["dia_base"] + circ_bp * 0.5 + 2.0 * night_factor + gaussian_noise(2.0, self.rng)
        temp = s["temp_base"] + gaussian_noise(0.05, self.rng)
        spo2 = 97.9 + gaussian_noise(0.3, self.rng)

        return dict(hr=hr, sys_bp=sys_bp, dia_bp=dia_bp,
                    wrist_temp=temp, spo2=np.clip(spo2, 94.0, 100.0))

    def _sample_dehydration(self) -> dict:
        s = self._state
        t = self._t

        # Trends per hour: HR +5bpm, Temp +0.3°C, SysBP -10mmHg
        hours = t / 3600.0
        hr_trend = 5.0 * hours
        temp_trend = 0.3 * hours
        sys_trend = -10.0 * hours
        dia_trend = -4.0 * hours

        circ_hr = circadian_hr_delta(t, amplitude=5.0, hour_offset=self.start_hour)
        circ_bp = circadian_bp_delta(t, amplitude=3.0, hour_offset=self.start_hour)

        hr = s["hr_base"] + hr_trend + circ_hr + gaussian_noise(2.5, self.rng)
        sys_bp = s["sys_base"] + sys_trend + circ_bp + gaussian_noise(3.0, self.rng)
        dia_bp = s["dia_base"] + dia_trend + circ_bp * 0.5 + gaussian_noise(2.0, self.rng)
        temp = s["temp_base"] + temp_trend + gaussian_noise(0.07, self.rng)
        spo2 = 98.2 - 0.5 * hours + gaussian_noise(0.3, self.rng)

        return dict(hr=np.clip(hr, 50, 160),
                    sys_bp=np.clip(sys_bp, 70, 180),
                    dia_bp=np.clip(dia_bp, 40, 110),
                    wrist_temp=np.clip(temp, 35.0, 39.5),
                    spo2=np.clip(spo2, 90.0, 100.0))

    # ── main sample method ────────────────────

    def sample(self) -> dict:
        """Generate a single 1Hz vitals record."""
        dispatch = {
            "healthy":       self._sample_healthy,
            "hypertension":  self._sample_hypertension,
            "afib":         self._sample_afib,
            "heart_attack": self._sample_heart_attack,
            "burnout":      self._sample_burnout,
            "dehydration":  self._sample_dehydration,
        }
        vitals = dispatch[self.persona]()

        sim_dt = datetime.now(timezone.utc) + timedelta(seconds=self._t)

        record = {
            "timestamp":    sim_dt.isoformat(timespec="milliseconds") + "Z",
            "t_elapsed_s":  self._t,
            "persona":      self.persona,
            "vitals": {
                "heart_rate_bpm":        round(vitals["hr"], 2),
                "sys_bp_mmhg":           round(vitals["sys_bp"], 2),
                "dia_bp_mmhg":           round(vitals["dia_bp"], 2),
                "wrist_temp_celsius":    round(vitals["wrist_temp"], 3),
                "spo2_pct":              round(vitals["spo2"], 2),
            },
            "meta": {
                "sim_hour":   round((self.start_hour + self._t / 3600.0) % 24.0, 3),
                "sample_hz":  1,
            }
        }

        self._t += 1  # advance clock by 1 second
        return record

    def stream(self, duration_s: int = 60):
        """Yield `duration_s` records, one per second."""
        for _ in range(duration_s):
            yield self.sample()

    def to_dataframe(self, duration_s: int = 60) -> pd.DataFrame:
        """Collect `duration_s` samples into a tidy DataFrame."""
        rows = []
        for rec in self.stream(duration_s):
            flat = {"timestamp": rec["timestamp"],
                    "t_elapsed_s": rec["t_elapsed_s"],
                    **rec["vitals"],
                    "sim_hour": rec["meta"]["sim_hour"]}
            rows.append(flat)
        return pd.DataFrame(rows)


# ─────────────────────────────────────────────
# CLI entry point
# ─────────────────────────────────────────────

def parse_args():
    p = argparse.ArgumentParser(
        description="Stream synthetic patient vitals as JSON (1Hz).",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    p.add_argument("--persona", required=True,
                   choices=PatientSimulator.PERSONAS,
                   help="Patient persona to simulate.")
    p.add_argument("--duration", type=int, default=60,
                   help="Duration in seconds (default: 60).")
    p.add_argument("--start-hour", type=float, default=8.0,
                   help="Simulated start hour 0–23 (default: 8.0 = 8 AM).")
    p.add_argument("--seed", type=int, default=None,
                   help="RNG seed for reproducibility.")
    p.add_argument("--output", default=None,
                   help="Write to JSONL file instead of stdout.")
    p.add_argument("--pretty", action="store_true",
                   help="Pretty-print JSON (for debugging; disable for streaming).")
    p.add_argument("--realtime", action="store_true",
                   help="Add 1s sleep between records to simulate real-time streaming.")
    return p.parse_args()


def emit(record: dict, pretty: bool, sink) -> None:
    indent = 2 if pretty else None
    line = json.dumps(record, indent=indent)
    sink.write(line + "\n")
    sink.flush()


def main():
    args = parse_args()
    sim = PatientSimulator(
        persona=args.persona,
        start_hour=args.start_hour,
        seed=args.seed,
    )

    sink = open(args.output, "w") if args.output else sys.stdout

    try:
        print(
            json.dumps({
                "stream_meta": {
                    "persona":     args.persona,
                    "duration_s":  args.duration,
                    "start_hour":  args.start_hour,
                    "sample_rate": "1Hz",
                    "seed":        args.seed,
                    "generated":   datetime.now(timezone.utc).isoformat() + "Z",
                }
            }) + "\n",
            end="",
            file=sink,
            flush=True,
        )

        for record in sim.stream(args.duration):
            emit(record, args.pretty, sink)
            if args.realtime:
                time.sleep(1.0)

    finally:
        if args.output:
            sink.close()
            print(f"[✓] Wrote {args.duration} records → {args.output}", file=sys.stderr)


if __name__ == "__main__":
    main()