"""Audit recorded C# evidence statistics and export its raw observations for UI review.

This reads existing replay output only. It does not detect or qualify events.
"""
from pathlib import Path
from datetime import datetime
from statistics import median
import argparse
import hashlib
import json
import math

ROOT = Path(__file__).resolve().parents[1]
REPLAY = ROOT.parent / "kick_detection_system/output/event_description_consistency_20261030"
CASES = (("fengshen", "丰深1-EV-0001"), ("pengyang", "蓬阳113-EV-0001"))


def time(value):
    return datetime.fromisoformat(value)


def raw_value(frame, comparison):
    if comparison["unit"] == "m³":
        return frame["poolRaw"]
    if comparison["quantity"] == "standpipe_pressure":
        return frame["spp"]
    if comparison["quantity"] == "standpipe_plus_aligned_casing":
        assert frame["pressureQuantity"] == comparison["quantity"]
        return frame["comparedPressureMpa"]
    raise AssertionError(f"No audited raw mapping for {comparison['channel']}")


def trend_point(frame, event_start):
    return {
        "sampleTime": frame["sampleTime"], "inletFlow": frame["inletRaw"],
        "outletFlow": frame["outletRaw"], "pitVolume": frame["poolRaw"],
        "standpipePressure": frame["spp"], "casingPressure": frame["cp"],
        "outletDensity": frame["outletDensity"], "outletUnit": frame["outletUnit"],
        "inletUnit": frame["inletUnit"], "pressureQuantity": frame["pressureQuantity"],
        "comparedPressureMpa": frame["comparedPressureMpa"]
        if frame["pressureQuantity"] == "standpipe_plus_aligned_casing" else None,
        "wellDepth": frame["wellDepth"], "bitDepth": frame["bitDepth"],
        "isReferenceContext": time(frame["sampleTime"]) < time(event_start),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rebuild-preview", action="store_true")
    args = parser.parse_args()
    report = []
    exports = []
    for key, case in CASES:
        preview_path = ROOT / f"最新设计/event-evidence-{key}.json"
        preview = json.loads(preview_path.read_text(encoding="utf-8"))
        detail = preview["detail"]
        source = REPLAY / case / "api-frames.json"
        source_bytes = source.read_bytes()
        source_hash = hashlib.sha256(source_bytes).hexdigest()
        frames = json.loads(source_bytes.decode("utf-8-sig"))
        decision = next(frame for frame in frames
                        if time(frame["sampleTime"]) == time(detail["descriptionSampleTime"]))
        comparisons = decision["eventPresentation"]["comparisons"]
        assert comparisons == detail["evidenceComparisons"], "Preview lost source comparisons"
        checks = []
        for item in comparisons:
            for prefix in ("reference", "observed"):
                if item[f"{prefix}Statistic"] != "median":
                    continue
                start, end = item[f"{prefix}WindowStart"], item[f"{prefix}WindowEnd"]
                assert start and end, "A known median must carry its actual sample window"
                values = [raw_value(frame, item) for frame in frames
                          if time(start) <= time(frame["sampleTime"]) <= time(end)]
                values = [value for value in values if value is not None]
                assert values, "Recorded median window has no raw observations"
                measured = median(values)
                recorded = item[f"{prefix}Value"]
                assert math.isclose(measured, recorded, abs_tol=1e-9, rel_tol=0), (case, item["channel"], prefix, measured, recorded)
                checks.append({"channel": item["channel"], "side": prefix,
                               "start": start, "end": end, "samples": len(values),
                               "recomputedMedian": measured, "recordedValue": recorded})
            assert math.isclose(item["observedValue"] - item["referenceValue"], item["change"], abs_tol=1e-9, rel_tol=0)
        event_start = detail["event"]["startTime"]
        starts = [event_start] + [item[field] for item in comparisons
                                  for field in ("referenceWindowStart", "observedWindowStart") if item[field]]
        trend_start = min(starts, key=time)
        trend = [trend_point(frame, event_start) for frame in frames
                 if time(trend_start) <= time(frame["sampleTime"]) <= time(detail["event"]["updatedAt"])]
        detail.update(trend=trend, trendWindowStart=trend_start,
                      trendIncludesReferenceContext=any(row["isReferenceContext"] for row in trend))
        preview["runtimeMeasurements"] = [{
            **trend_point(frame, event_start), "time": frame["sampleTime"],
            "flowIn": frame["inletRaw"], "flowOut": frame["outletRaw"], "spp": frame["spp"], "cp": frame["cp"],
            "backendLevel": frame["warning"]["level"], "eventId": frame["eventId"],
            "eventState": (frame.get("incident") or {}).get("state", ""),
            "eventTitle": frame["eventPresentation"]["title"], "eventDescription": frame["eventPresentation"]["description"],
        } for frame in frames if time(trend_start) <= time(frame["sampleTime"]) <= time(detail["event"]["updatedAt"])]
        preview["provenance"].update(source=str(source), sourceSha256=source_hash)
        report.append({"case": case, "sourceSha256": source_hash, "frames": len(frames),
                       "medianChecks": checks, "allRecordedDifferencesMatch": True,
                       "trendWindowStart": trend_start, "previewPoints": len(trend),
                       "eventStartUnchanged": event_start})
        exports.append((preview_path, preview))
    # Only update previews after every actual-data assertion has passed.
    if args.rebuild_preview:
        for path, preview in exports:
            path.write_text(json.dumps(preview, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "docs/event-evidence-verification-2026-10-30.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {sum(len(case['medianChecks']) for case in report)} recorded median windows; "
          f"{sum(case['frames'] for case in report)} C# replay frames; all differences match.")


if __name__ == "__main__":
    main()
