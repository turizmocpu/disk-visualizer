# Disk Visualizer 3.5.0 testing notes

## Benchmark

The original 3.5.0 build and version 2.0.0 each ran three times against the same directory. It contained 120,000 one-byte files across 120 subdirectories. The Windows file cache was warm. The table shows the median for each metric.

| Measurement | 2.0.0 | 3.5.0 |
| --- | ---: | ---: |
| Memory before the scan | 312.7 MiB | 318.8 MiB |
| Peak memory | 553.1 MiB | 508.2 MiB |
| Memory after the scan | 421.2 MiB | 389.3 MiB |
| CPU time during the test | 2.29 s | 1.68 s |
| Time to first results | 409 ms | 322 ms |

The test sampled Electron process working sets every 40 ms. Shared memory may appear more than once. CPU time used the most recent process readings through 2.6 seconds after results appeared. Idle memory before scanning increased by about 6 MiB. Performance varies with hardware, directory layout and cache state. The benchmark predates the English source migration.

## Test coverage

- Windows x64 compilation and TypeScript checks.
- All 367 translation entries, language fallback, live switching and saved preferences.
- Steam libraries on multiple paths, Epic manifests, malformed JSON, launcher cache accounting, registry samples, Unity and Unreal Engine fixtures.
- Renamed duplicates, different file contents with identical head and tail samples, overlapping directories, folder comparisons and cancellation.
- Two consecutive file deletions during a single scan session. A separate scan verified the updated totals. Tests used a simulated Recycle Bin operation and permanent deletion of disposable files.
- SQLite snapshots, ZIP previews, Unicode names, long paths, alternate data streams, filters and files modified after scanning.

## Environment and outstanding checks

The test environment used an isolated profile and software rendering. Both an unmodified Electron 33.4.11 runtime and the packaged application exited with code 0x80000003 when the Chromium sandbox was active in that environment. Interface tests ran in a separate test configuration with the sandbox disabled. The distributed app keeps the sandbox enabled.

Before marking the release stable, verify the following on a clean Windows system.

- Install the unsigned package, check the Start menu shortcut, launch the application normally and uninstall it through Windows Settings.
- Move a disposable file to the Recycle Bin. Test hard links and junctions with full file system permissions. Some of these operations required test doubles in the isolated environment.
- Check all supported launchers, removable drives and different manifest versions.
- Exercise MFT and USN reads with a real UAC approval prompt.
