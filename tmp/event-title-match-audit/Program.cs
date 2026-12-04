using System.Globalization;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using KickDetection;
using KickDetectionSystem.Application.Contracts.Responses;
using KickDetectionSystem.Infrastructure.Services;

var web = new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
var snake = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower, PropertyNameCaseInsensitive = true };
snake.Converters.Add(new JsonStringEnumConverter());
var review = typeof(MySqlWarningEventReviewService).GetMethod("BuildOperatorPresentation", BindingFlags.NonPublic | BindingFlags.Static)!;
if (args[0] == "--trend-payload-probe")
{
    var compact = new JsonSerializerOptions(JsonSerializerDefaults.Web);
    var frames = JsonSerializer.Deserialize<RealtimeFrameResponse[]>(File.ReadAllText(args[2]), web)!.Take(2000).ToArray();
    var payloads = frames.Select(frame => JsonSerializer.Serialize(frame, compact)).ToArray();
    var timer = System.Diagnostics.Stopwatch.StartNew();
    var before = GC.GetAllocatedBytesForCurrentThread();
    foreach (var text in payloads) _ = JsonSerializer.Deserialize<RealtimeFrameResponse>(text, compact);
    var oldMs = timer.Elapsed.TotalMilliseconds;
    var oldAllocation = GC.GetAllocatedBytesForCurrentThread() - before;
    timer.Restart(); before = GC.GetAllocatedBytesForCurrentThread();
    var projected = frames.Select(frame => new KickDetectionSystem.Application.Contracts.Warnings.WarningEventTrendPointResponse
    {
        SampleTime = frame.SampleTime, InletFlow = frame.InletRaw, OutletFlow = frame.OutletRaw, PitVolume = frame.PoolRaw,
        StandpipePressure = frame.Spp, CasingPressure = frame.Cp, PressureQuantity = frame.PressureQuantity,
        ComparedPressureMpa = frame.PressureQuantity == "standpipe_plus_aligned_casing" ? frame.ComparedPressureMpa : null,
        OutletDensity = frame.OutletDensity, InletDensity = frame.InletDensity, Wob = frame.Wob, HookLoad = frame.HookLoad,
        RotaryRpm = frame.RotaryRpm, Torque = frame.Torque, TotalGas = frame.Gas,
    }).ToArray();
    var newMs = timer.Elapsed.TotalMilliseconds;
    var newAllocation = GC.GetAllocatedBytesForCurrentThread() - before;
    var oldBytes = payloads.Sum(text => (long)System.Text.Encoding.UTF8.GetByteCount(text));
    var scalarBytes = projected.Sum(point => (long)JsonSerializer.SerializeToUtf8Bytes(point, compact).Length);
    var report = new { source = args[2], points = frames.Length, fullRecordBytes = oldBytes, scalarProjectionBytes = scalarBytes,
        payloadReductionPercent = 100d * (oldBytes - scalarBytes) / oldBytes,
        fullRecordDecodeMs = oldMs, scalarProjectionMappingMs = newMs, fullRecordDecodeAllocatedBytes = oldAllocation,
        scalarMappingAllocatedBytes = newAllocation, scope = "Local recorded-frame payload/projection benchmark; not live MySQL query timing" };
    File.WriteAllText(args[1], JsonSerializer.Serialize(report, web));
    Console.WriteLine(JsonSerializer.Serialize(report, web));
    return;
}
if (args[0] == "--query-probe")
{
    var settingsPath = Path.GetFullPath("../kick_detection_system/src/KickDetectionSystem.Api/appsettings.json");
    using var settings = JsonDocument.Parse(File.ReadAllText(settingsPath));
    var options = JsonSerializer.Deserialize<KickDetectionSystem.Infrastructure.Options.KickDetectionBackendOptions>(
        settings.RootElement.GetProperty("KickDetectionBackend").GetRawText(), web)!;
    var service = new MySqlWarningEventReviewService(Microsoft.Extensions.Options.Options.Create(options));
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
    try
    {
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var events = await service.ListAsync(new() { PageSize = 3 }, timeout.Token);
        var listMs = timer.Elapsed.TotalMilliseconds;
        var item = args.Length > 2 ? args[2] : events.Events.FirstOrDefault()?.EventId;
        if (item is null) { Console.WriteLine("Read-only database probe found no events."); return; }
        timer.Restart();
        var detail = await service.GetDetailAsync(item, timeout.Token);
        var detailMs = timer.Elapsed.TotalMilliseconds;
        if (detail is null) throw new InvalidOperationException("Event not found");
        var data = JsonSerializer.Serialize(detail, web);
        File.WriteAllText(args[1], data);
        Console.WriteLine(JsonSerializer.Serialize(new { listMs, detailMs, detail.Event.EventId,
            detail.Event.StartTime, detail.Event.EndTime, latest = detail.LatestFrame?.SampleTime,
            points = detail.Trend.Count, comparisons = detail.EvidenceComparisons.Count,
            responseBytes = System.Text.Encoding.UTF8.GetByteCount(data), hasMore = detail.TrendNextCursor is not null }, web));
    }
    catch (Exception error) { Console.WriteLine($"Read-only database probe unavailable: {error.GetType().Name}; code={(error is MySqlConnector.MySqlException db ? db.Number : 0)}"); Environment.ExitCode = 2; }
    return;
}
if (args[0] == "--review-frames")
{
    var checks = new List<object>();
    foreach (var path in args.Skip(2))
    {
        var frames = JsonSerializer.Deserialize<RealtimeFrameResponse[]>(File.ReadAllText(path), web)!;
        var compared = 0;
        foreach (var frame in frames.Where(frame => frame.Warning.Level > 0 && frame.EventPresentation.AbnormalParameters.Count > 0))
        {
            var expected = PersistedEvidencePresentation.Build(frame);
            if (expected.AbnormalParameters.Count == 0) continue;
            var actual = JsonSerializer.SerializeToElement(review.Invoke(null, [frame.Warning.Level,
                frame.EventPresentation.PrimaryParameter, frame.EventPresentation.AbnormalParameters,
                frame.EventPresentation.Description, frame]), web);
            if (actual.GetProperty("title").GetString() != expected.Title
                || actual.GetProperty("description").GetString() != expected.Description)
                throw new InvalidOperationException($"Review changed its source observation at {frame.SampleTime}");
            compared++;
        }
        checks.Add(new { source = path, frames = frames.Length, comparedNarratives = compared,
            mismatches = 0, sourceSha256 = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(path))) });
    }
    File.WriteAllText(args[1], JsonSerializer.Serialize(checks, web));
    Console.WriteLine("Verified persisted-review title and description against their C# source observations.");
    return;
}
var inputs = JsonSerializer.Deserialize<JsonElement[]>(File.ReadAllText(args[0]), web)!;
var outputs = new List<object>();
var projectionType = typeof(RealtimeMonitoringService).GetNestedType("EventProjectionAccumulator", BindingFlags.NonPublic | BindingFlags.Public)!;
var projection = Activator.CreateInstance(projectionType, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic, null, ["audit-fengshen"], CultureInfo.InvariantCulture)!;
foreach (var item in inputs)
{
    var row = item.GetProperty("row");
    string S(string key) => row.GetProperty(key).GetString() ?? "";
    double? N(string key) => double.TryParse(S(key), CultureInfo.InvariantCulture, out var n) ? n : null;
    var at = DateTimeOffset.Parse(S("sample_time") + "+08:00", CultureInfo.InvariantCulture);
    var evidence = JsonSerializer.Deserialize<EvidenceAtom[]>(S("supporting_evidence_json"), snake)!;
    var references = JsonSerializer.Deserialize<ReferenceSnapshot[]>(S("reference_snapshots_json"), snake)!;
    var presentation = OperatorEventPresentationBuilder.Build(new OperatorEventPresentationInput(
        int.Parse(S("public_level")), evidence, references, N("standpipe_pressure"), N("casing_pressure"),
        N("total_pool_volume"), N("outlet_flow"), S("outlet_unit"), S("frame_outlet_semantic").StartsWith("True"),
        N("outlet_density"), N("gas"), IncidentState: Enum.TryParse<SafetyIncidentState>(S("candidate_state"), true, out var state) ? state : null,
        ContinuityHold: S("candidate_continuity_hold") == "1", DecisionAt: at,
        CurrentHydraulicPhase: Enum.TryParse<HydraulicPhase>(S("hydraulic_phase"), true, out var phase) ? phase : null));
    var storedPresentation = review.Invoke(null, [Math.Max(int.Parse(S("public_level")), int.Parse(S("candidate_highest_level").TrimStart('L'))), presentation.PrimaryParameter, presentation.AbnormalParameters, presentation.Description, null]);
    object? projectionAfterObservation = null;
    if (item.GetProperty("id").GetString()!.StartsWith("丰深1"))
    {
        projectionType.GetMethod("Add")!.Invoke(projection, [new RealtimeFrameResponse
        {
            SampleTime = S("sample_time"),
            Incident = new SafetyIncidentResponse { IncidentId = long.Parse(S("candidate_id")),
                State = S("candidate_state"), OpenedAt = S("event_start_time"), CurrentLevel = int.Parse(S("public_level")), HighestLevel = int.Parse(S("candidate_highest_level").TrimStart('L')) },
            Warning = new OperatorWarningSnapshotResponse { Level = int.Parse(S("public_level")) }, EventPresentation = presentation,
        }]);
        projectionAfterObservation = projectionType.GetMethod("Build")!.Invoke(projection, null);
    }
    outputs.Add(new { id = item.GetProperty("id").GetString(), source = item.GetProperty("source").GetString(), sampleTime = S("sample_time"),
        publicLevel = S("public_level"), hydraulicPhase = S("hydraulic_phase"), pit = N("total_pool_volume"), pressure = N("standpipe_pressure"), outlet = N("outlet_flow"),
        presentation, persistedReview = storedPresentation, projectionAfterObservation });
}
File.WriteAllText(args[1], JsonSerializer.Serialize(outputs, web));
Console.WriteLine($"Audited {outputs.Count} real replay observations through the current C# presentation and persisted review builders.");
