"""Extend the existing verified source snapshot with event-curve repairs."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("description_snapshot", ROOT / "scripts/package-event-description-fix.py")
previous = module_from_spec(spec)
spec.loader.exec_module(previous)
snapshot = previous.snapshot
snapshot.FILES = list(dict.fromkeys(snapshot.FILES + [
    "Well_Control_System/precision-white/prototype/src/backendRuntime.js",
    "Well_Control_System/precision-white/prototype/src/eventWorkspace.js",
    "Well_Control_System/precision-white/prototype/tests/event-curve-query.test.mjs",
    "Well_Control_System/src/app/PrecisionWorkspace.tsx",
    "Well_Control_System/src/app/context/WellControlContext.tsx",
    "Well_Control_System/src/app/lib/monitoringEventStream.ts",
    "Well_Control_System/src/app/lib/monitoringEventStream.test.ts",
    "Well_Control_System/src/app/api/warningsApi.test.ts",
    "Well_Control_System/docs/event-curve-anchor-performance-plan-2026-10-30.md",
    "Well_Control_System/docs/event-curve-payload-benchmark-2026-10-30.json",
    "Well_Control_System/最新设计/详情锚点与查询性能修复-2026-10-30.md",
    "Well_Control_System/scripts/package-event-curve-fix.py",
    "kick_detection_system/src/KickDetectionSystem.Application/Abstractions/IWarningEventReviewService.cs",
    "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MonitoringEventPersistenceRepository.cs",
    "kick_detection_system/src/KickDetectionSystem.Api/Controllers/WarningsController.cs",
    "kick_detection_system/tests/KickDetectionSystem.Domain.Tests/EventCurveQueryTests.cs",
]))
snapshot.OUTPUT = ROOT / "最新设计/event-curve-source-2026-10-30.zip"

if __name__ == "__main__":
    snapshot.main("2026-10-30")
