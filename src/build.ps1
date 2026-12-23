param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
& $Python -m PyInstaller --noconfirm --log-level WARN --onefile --windowed --name '卡记' --icon icon.ico --distpath '../release' --workpath '../build' --specpath . --add-data 'index.html:.' --add-data 'style.css:.' --add-data 'design-tokens.css:.' --add-data 'app.js:.' --add-data 'wallet.webp:.' --add-data 'icon.png:.' app.py
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

