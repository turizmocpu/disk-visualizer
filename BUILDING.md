# Building Disk Visualizer on Windows

Use a Windows x64 development machine with Node.js 24, npm, Rust for Windows x64 with a compatible linker and the .NET Framework 4.8 C# compiler. The build uses Electron 33.4.11 and resedit for the Windows executable resources.

## Local development

Open PowerShell in the folder containing package.json. Install dependencies, check the TypeScript sources and compile the application.

```powershell
npm ci
npm run typecheck
npm run build
npm test
npm start
```

Close the development window before packaging. The build generates the native scanner, volume reader, SQLite helper and Electron bundles under `out`.

## Interface tests

Run the following commands separately from the project root after building. Each test uses a temporary application profile and creates disposable fixtures under `.work`. The tests cover the map, settings, language selection, game library, duplicates, history and deletion of test files.

```powershell
.\node_modules\electron\dist\electron.exe tests\ui.cjs
.\node_modules\electron\dist\electron.exe tests\ui35.cjs
```

Check `.work/ui.log` and `.work/ui35.log` for the final PASS lines.

## Create an installer

```powershell
npm run dist
```

The unpacked build is in `dist/win-unpacked`. The installer is written to `release/Disk-Visualizer-Setup-3.5.0-x64.exe`. Run the following command to calculate the checksum for your own build.

```powershell
Get-FileHash .\release\Disk-Visualizer-Setup-3.5.0-x64.exe -Algorithm SHA256
```

Builds can differ at the byte level. Always publish the checksum of the exact executable you distribute.

## Optional toolchain paths

The default configuration uses the Rust compiler on PATH and Electron from npm. Set `DV_ELECTRON` to an alternate Electron distribution directory if necessary. `DV_RUST_HOME` selects a self-contained Rust GNU toolchain with rust-lld for x86_64-pc-windows-gnu.

## Repository layout

| Directory | Contents |
| --- | --- |
| src/main | Windows actions, validation, game discovery and duplicate search |
| src/renderer | React interface, charts and styles |
| src/shared | Tree representation, formatting and translations |
| src/scanner | Scan orchestration, snapshot storage and comparisons |
| src/preload | Interface between the renderer and Electron |
| native | Rust directory scanner and Windows file operations |
| helper | SQLite storage, registry access and NTFS helpers |
| installer | Installer, uninstaller and translated strings |
| build | Bundling, icons and package assembly |
| bench | Performance test utilities |
| tests | Scanner and interface tests |
