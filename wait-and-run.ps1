$base = 'http://127.0.0.1:7788'
$started = $false
for ($i = 1; $i -le 120; $i++) {
  Start-Sleep -Seconds 5
  try {
    $s = (Invoke-WebRequest "$base/api/state" -UseBasicParsing -TimeoutSec 10 -Proxy $null).Content | ConvertFrom-Json
  } catch { continue }

  if ($s.profile.ok -and -not $s.running) {
    $body = '{"courses":["309"],"gap":12000}'
    try {
      $r = (Invoke-WebRequest "$base/api/run" -Method POST -UseBasicParsing -TimeoutSec 20 -Proxy $null -Body $body -ContentType 'application/json').Content | ConvertFrom-Json
      "[$(Get-Date -Format HH:mm:ss)] 登录已就绪($($s.profile.name))，启动 309 gap=$($r.gap) ok=$($r.ok) err=$($r.error)"
      $started = $true
      break
    } catch {
      "[$(Get-Date -Format HH:mm:ss)] 启动失败: $($_.Exception.Message)"
    }
  }
  if ($s.running) { "[$(Get-Date -Format HH:mm:ss)] 已在运行中，不再启动"; $started = $true; break }
}
if (-not $started) { "[$(Get-Date -Format HH:mm:ss)] 10 分钟内没等到登录" }