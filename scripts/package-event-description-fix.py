"""Reuse the audited two-repository source snapshot packager for this repair."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("audit_snapshot", ROOT / "scripts/package-audit-fixes.py")
snapshot = module_from_spec(spec)
spec.loader.exec_module(snapshot)
snapshot.FILES = [
    "Well_Control_System/precision-white/prototype/AGENTS.md",
    "Well_Control_System/precision-white/prototype/src/App.jsx",
    "Well_Control_System/precision-white/prototype/src/EventProcess.jsx",
    "Well_Control_System/precision-white/prototype/src/eventMeasurements.js",
    "Well_Control_System/precision-white/prototype/src/eventSelection.js",
    "Well_Control_System/precision-white/prototype/src/event-detail.css",
    "Well_Control_System/precision-white/prototype/tests/evidence-quantity.test.mjs",
    "Well_Control_System/src/app/api/warningsApi.ts",
    "Well_Control_System/docs/evidence-measurement-semantics-2026-10-30.md",
    "Well_Control_System/docs/event-description-repair-plan-2026-10-30.md",
    "Well_Control_System/docs/event-evidence-verification-2026-10-30.json",
    "Well_Control_System/docs/event-review-projection-verification-2026-10-30.json",
    "Well_Control_System/tmp/event-title-match-audit/Program.cs",
    "Well_Control_System/tmp/event-title-match-audit/audit.csproj",
    "Well_Control_System/scripts/verify-event-evidence.py",
    "Well_Control_System/scripts/package-audit-fixes.py",
    "Well_Control_System/scripts/package-event-description-fix.py",
    "Well_Control_System/最新设计/事件描述实测一致性修复-2026-10-30.md",
    "Well_Control_System/最新设计/design-gallery.html",
    "Well_Control_System/最新设计/event-evidence-preview.html",
    "Well_Control_System/最新设计/event-evidence-preview.jsx",
    "Well_Control_System/最新设计/event-evidence-fengshen.json",
    "Well_Control_System/最新设计/event-evidence-pengyang.json",
    "kick_detection_system/CONTEXT.md",
    "kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs",
    "kick_detection_system/src/KickDetectionSystem.Application/Contracts/Responses/RealtimeDtos.cs",
    "kick_detection_system/src/KickDetectionSystem.Application/Contracts/Warnings/WarningEventReviewDtos.cs",
    "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs",
    "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MySqlWarningEventReviewService.cs",
    "kick_detection_system/tests/KickDetectionSystem.Domain.Tests/EvidenceDescriptionConsistencyTests.cs",
]
snapshot.OUTPUT = ROOT / "最新设计/event-description-source-2026-10-30.zip"

if __name__ == "__main__":
    snapshot.main("2026-10-30")
