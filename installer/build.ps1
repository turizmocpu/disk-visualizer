$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Path dist,release -Force | Out-Null
node build/build.cjs
if($LASTEXITCODE){throw 'Build failed'}
node build/package.cjs
if($LASTEXITCODE){throw 'Packaging failed'}
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$root=(Resolve-Path 'dist\win-unpacked').Path
$files=Get-ChildItem $root -Recurse -File | Where-Object Name -ne 'Uninstall.exe' | ForEach-Object { $_.FullName.Substring($root.Length+1) }
$files | Set-Content dist\manifest.txt -Encoding UTF8
$common=@('/nologo','/platform:x64','/codepage:65001','/target:winexe','/win32icon:out\icon.ico','/optimize+','/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/resource:dist\manifest.txt,files')
& $compiler @common /define:REMOVE /out:dist\win-unpacked\Uninstall.exe installer\Setup.cs installer\Translations.cs
if($LASTEXITCODE){ throw "Uninstaller build failed" }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=Join-Path $PWD ('dist\payload-'+[guid]::NewGuid().ToString('N')+'.zip')
[IO.Compression.ZipFile]::CreateFromDirectory($root,$archive)
& $compiler @common "/resource:$archive,app" /out:release\Disk-Visualizer-Setup-3.5.0-x64.exe installer\Setup.cs installer\Translations.cs
if($LASTEXITCODE){ throw "Setup build failed" }
Remove-Item -LiteralPath $archive


