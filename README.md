<p align="center"><img src="icon.png" alt="Disk Visualizer" width="92"></p>

# Disk Visualizer

**Windows 10 and 11 · x64 · Version 3.5.0 · MIT**
[download for Windows x64](https://github.com/USERNAME/disk-visualizer/releases/download/v3.5.0/Disk-Visualizer-Setup-3.5.0-x64.exe) · [All Files and SHA-256](https://github.com/USERNAME/disk-visualizer/releases/tag/v3.5.0)

Find out where your disk space went. Disk Visualizer shows files and folders on an interactive map, identifies installed games and compares disk usage over time.

![Games and launchers in Disk Visualizer](docs/games.png)

*The screenshot uses a sample library with test files. The sizes are illustrative.*

## Install

1. Open **Releases** on the project page and select **v3.5.0**.
2. Under **Assets**, download **Disk-Visualizer-Setup-3.5.0-x64.exe** and **SHA256SUMS.txt**.
3. In PowerShell, open the download folder and run the command below. Check that the result matches the entry for the installer in SHA256SUMS.txt.
4. Run the installer and open Disk Visualizer from the Start menu.

```powershell
Get-FileHash .\Disk-Visualizer-Setup-3.5.0-x64.exe -Algorithm SHA256
```

This is an unsigned preview build. Installation is per user and works offline. Close earlier releases before opening this version. Versions 2.0 and 3.5 share the local profile.

## First launch

The [language picker](docs/language.png) selects the first preferred Windows language when supported and falls back to English. Choose English, Russian, Spanish or Simplified Chinese. You can switch languages later in **Settings → Language**.

Choose a drive or folder. Each rectangle on the disk map represents an item. Larger rectangles occupy more disk space. Click a folder to explore it or right-click an item to see available actions.

## Features

| Task | Where to start |
| --- | --- |
| Find large files | Open **Large files** or press **Ctrl+F** to search by name or path. |
| Explore game libraries | Open **Games & launchers**, then group the chart by game, launcher or drive. Use the context menu to copy a path or show it in File Explorer. |
| Check for duplicates | Select **Large files → Duplicates** to search all loaded scans. Right-click a single file or folder to compare just that item. |
| Review changes | Save two scans of the same location and open **Statistics**. The app keeps up to five snapshots per volume. |
| Refresh the view | Press **F5**. After deletion the map and parent folder totals update automatically. Moving an item to the Recycle Bin keeps its space occupied until the bin is emptied. |

## How game detection works

Disk Visualizer reads Steam library folders and app manifests, Epic Games installation manifests and Windows registry entries. It also checks for launcher and game files associated with Battle.net, Riot, Ubisoft Connect, EA App and GOG.

Steam games are measured separately from client files, downloads and shader caches. For Epic Games, the client installation and local cache appear as separate locations. Group by launcher to see totals across locations.

Scan a drive or a folder to find standalone games. A **Possible game** label means that the directory contains recognizable engine files. This method can miss games or identify unrelated software. An approximate total may indicate that some folders were inaccessible or are still being measured.

## Limits

- Duplicate search compares the main data stream with SHA-256. The global search skips empty files and displays up to 1,000 results. Hard links with the same file ID on one volume count as one file. Cloud placeholders and links are skipped.
- Saved snapshots describe the file system at scan time. Run a fresh scan before deleting anything. Permanent deletion bypasses the Recycle Bin.
- MFT and USN support is experimental. Archive previews use the system tar tool or 7-Zip. Automatic updates are not configured.

## Build and test

See [BUILDING.md](BUILDING.md) for the Windows toolchain and build commands. [Test results](docs/TESTS.md) cover performance measurements, verification and outstanding checks.

## Report a problem

Open an issue with your Windows version, drive type, scan mode and steps to reproduce the problem. Remove private names and file paths from screenshots and reports before posting.

## License

[MIT](LICENSE) © 2026 Disk Visualizer Contributors.
