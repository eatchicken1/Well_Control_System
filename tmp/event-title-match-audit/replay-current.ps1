$ErrorActionPreference = 'Stop'
$backendRoot = 'D:\swpu_research\project\kick_detection_system'
$outputRoot = Join-Path $backendRoot 'output\event_description_consistency_20261030'
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
$runnerDir = Join-Path $outputRoot 'runner'
dotnet build (Join-Path $backendRoot 'tools\ret_runner_workspace\ret_runner_workspace.csproj') -c Release -o $runnerDir --nologo -v minimal
if ($LASTEXITCODE -ne 0) { throw 'Replay runner build failed' }
foreach ($eventKey in @('丰深1-EV-0001', '蓬阳113-EV-0001')) {
    $caseOut = Join-Path $outputRoot $eventKey
    & (Join-Path $backendRoot 'tools\ret_runner_workspace\run_all_event_windows.ps1') -EventId @($eventKey) -OutputDir $caseOut -SkipBuild -RunnerDllPath (Join-Path $runnerDir 'ret_runner_workspace.dll') -SkipFigures -PersistFullReplay -ExtraRunnerArgs @('--api-frames-json', (Join-Path $caseOut 'api-frames.json'))
    if ($LASTEXITCODE -ne 0) { throw "Replay failed: $eventKey" }
}
