"""Package the two-repository audit fix snapshot without environment files or credentials."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
FILES = [
  "Well_Control_System/precision-white/prototype/src/App.jsx",
  "Well_Control_System/precision-white/prototype/src/SettingsPanels.jsx",
  "Well_Control_System/precision-white/prototype/src/backendRuntime.js",
  "Well_Control_System/precision-white/prototype/src/referenceMeasurements.js",
  "Well_Control_System/precision-white/prototype/tests/reference-measurements.test.mjs",
  "Well_Control_System/precision-white/prototype/tests/stop-confirmation.test.mjs",
  "Well_Control_System/src/app/PrecisionWorkspace.tsx",
  "Well_Control_System/src/app/api/authApi.ts",
  "Well_Control_System/src/app/api/authToken.test.ts",
  "Well_Control_System/src/app/api/authToken.ts",
  "Well_Control_System/src/app/api/monitoringSessionApi.test.ts",
  "Well_Control_System/src/app/api/monitoringSessionApi.ts",
  "Well_Control_System/src/app/api/warningsApi.ts",
  "Well_Control_System/src/app/context/AuthContext.tsx",
  "Well_Control_System/src/app/context/WellControlContext.tsx",
  "Well_Control_System/最新设计/design-gallery.html",
  "Well_Control_System/最新设计/review.jsx",
  "Well_Control_System/最新设计/修复交接-2026-10-29.md",
  "kick_detection_system/src/KickDetectionSystem.Api/Auth/TokenAuthenticationHandler.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/AuthController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/MonitoringController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/RealtimeController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/SystemController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/WarningsController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Controllers/WellManagementController.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Extensions/ServiceCollectionExtensions.cs",
  "kick_detection_system/src/KickDetectionSystem.Api/Program.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Abstractions/IRealtimeMonitoringService.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Abstractions/IWarningEventReviewService.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Contracts/Auth/AuthUserResponse.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Contracts/Auth/LoginRequest.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Contracts/Warnings/WarningEventReviewDtos.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Security/PublicSystemSettings.cs",
  "kick_detection_system/src/KickDetectionSystem.Application/Security/WellControlPermissions.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/AuthPassword.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MonitoringEventPersistenceRepository.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MonitoringRuntimeManager.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MySqlAuthUserService.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MySqlSystemSettingsService.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MySqlTokenSessionService.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/MySqlWarningEventReviewService.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/RealtimeMonitoringService.cs",
  "kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/RealtimeTelemetryRepository.cs",
  "kick_detection_system/tests/KickDetectionSystem.Domain.Tests/AuditHttpRegressionTests.cs",
  "kick_detection_system/tests/KickDetectionSystem.Domain.Tests/AuditSecurityRegressionTests.cs",
  "kick_detection_system/tests/KickDetectionSystem.Domain.Tests/KickDetectionSystem.Domain.Tests.csproj"
]
OUTPUT = ROOT / "最新设计" / "audit-fix-source-2026-10-29.zip"

def main(date="2026-10-29"):
    manifest = {"date": date, "kind": "selected-working-copy-snapshot",
                "note": "Supplementary source snapshot; includes pre-existing working-copy changes in selected files. Not a standalone project or an automatic patch. No production database validation is claimed.",
                "files": {}}
    with ZipFile(OUTPUT, "w", ZIP_DEFLATED) as archive:
        for relative in FILES:
            path = ROOT.parent / relative
            assert path.is_file(), relative
            assert not any(part in {".git", "node_modules", "bin", "obj"} or part.startswith(".env") for part in path.parts)
            raw = path.read_bytes()
            decoded = raw.decode("utf-8-sig", errors="strict")
            assert "\ufffd" not in decoded and chr(63) * 3 not in decoded, relative
            archive.writestr(relative, raw)
            manifest["files"][relative] = hashlib.sha256(raw).hexdigest()
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8"))
    with ZipFile(OUTPUT) as archive:
        assert archive.testzip() is None
        for relative, expected in manifest["files"].items():
            assert hashlib.sha256(archive.read(relative)).hexdigest() == expected
    print(f"Verified {len(FILES)} UTF-8 source files with SHA-256 in {OUTPUT.name}")

if __name__ == "__main__":
    main()
