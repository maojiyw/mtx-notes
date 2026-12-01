<#
  產生分享縮圖（og:image，LINE、Messenger、Teams 貼連結時的預覽圖）
  用無頭 Edge（沒有就用 Chrome）打開 scripts/og.html 截圖：
    assets/og/site.jpg、chips.jpg、signals.jpg、topics.jpg   各頁 1200×630
    assets/og/<復盤 id>.jpg                                  每篇復盤 1200×630（讀 assets/data.js）
    assets/apple-touch-icon.png                              180×180（手機加到主畫面的圖示）
  分享縮圖存成 JPEG（品質 90，約 80～90 KB；PNG 要 250 KB 左右，看起來沒有差別）。

  用法（在 repo 根目錄）：
    .\scripts\make-og.ps1                 只產生還沒有的圖（新增復盤後跑這個就好）
    .\scripts\make-og.ps1 -Id 20261204    重新產生指定復盤的圖（可給多個，用逗號分開）
    .\scripts\make-og.ps1 -All            全部重新產生（改了 og.html 的設計之後）

  字型從 Google Fonts／Fontshare 下載，執行時需要網路。
#>
param([string[]]$Id, [switch]$All)
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$browser = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw '找不到 Edge 或 Chrome。' }

$ogDir = Join-Path $root 'assets\og'
New-Item -ItemType Directory -Force $ogDir | Out-Null
$tpl = 'file:///' + ((Join-Path $root 'scripts\og.html') -replace '\\', '/')
$profileDir = Join-Path $env:TEMP 'mtx-og-browser'   # 獨立的設定檔，不影響平常開著的瀏覽器
$tmpPng = Join-Path $env:TEMP 'mtx-og-shot.png'

$jobs = @()
if ($Id) {
  foreach ($i in $Id) {
    if (-not (Test-Path (Join-Path $root "reviews\$i.html"))) { Write-Warning "沒有 reviews\$i.html，略過"; continue }
    $jobs += @{ q = "r=$i"; out = Join-Path $ogDir "$i.jpg"; w = 1200; h = 630 }
  }
} else {
  foreach ($p in 'site', 'chips', 'signals', 'topics') { $jobs += @{ q = "p=$p"; out = Join-Path $ogDir "$p.jpg"; w = 1200; h = 630 } }
  Get-ChildItem (Join-Path $root 'reviews') -Filter '*.html' | ForEach-Object {
    $jobs += @{ q = "r=$($_.BaseName)"; out = Join-Path $ogDir "$($_.BaseName).jpg"; w = 1200; h = 630 }
  }
  $jobs += @{ q = 'p=icon'; out = Join-Path $root 'assets\apple-touch-icon.png'; w = 180; h = 180 }
}

Add-Type -AssemblyName System.Drawing
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$quality = New-Object System.Drawing.Imaging.EncoderParameters 1
$quality.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]90)

$made = 0
foreach ($j in $jobs) {
  if (-not $All -and -not $Id -and (Test-Path $j.out)) { continue }
  if (Test-Path $tmpPng) { Remove-Item $tmpPng }
  $argLine = @(
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--force-device-scale-factor=1', "--window-size=$($j.w),$($j.h)", '--virtual-time-budget=15000',
    "--user-data-dir=`"$profileDir`"", "--screenshot=`"$tmpPng`"", "`"$tpl`?$($j.q)`""
  ) -join ' '
  Start-Process -FilePath $browser -ArgumentList $argLine -Wait -WindowStyle Hidden
  if (-not (Test-Path $tmpPng)) { Write-Warning "產生失敗：$($j.q)"; continue }
  $img = [System.Drawing.Image]::FromFile($tmpPng)
  $size = "$($img.Width)x$($img.Height)"
  if ($j.out.EndsWith('.jpg')) { $img.Save($j.out, $jpeg, $quality) } else { $img.Save($j.out, [System.Drawing.Imaging.ImageFormat]::Png) }
  $img.Dispose(); Remove-Item $tmpPng
  $kb = [math]::Round((Get-Item $j.out).Length / 1KB)
  Write-Host ("{0,-14} {1,-9} {2,4} KB  {3}" -f $j.q, $size, $kb, (Resolve-Path $j.out -Relative))
  $made++
}
if ($made -eq 0) { Write-Host '沒有需要產生的圖（全部重新產生請加 -All）。' }
