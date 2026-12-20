# Windows PowerShell 5.1, Windows desktop Excel and Power BI Desktop.
# Only bind to the process launched with this exact local project path.
param([switch]$AttachOnly)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$pbip=(Resolve-Path -LiteralPath "$root\PowerBI\Finance.pbip").Path
$book=(Resolve-Path -LiteralPath "$root\VietNova.xlsx").Path
$log="$root\VietNova-sync.log"
$map=Import-Csv -LiteralPath "$root\bi-engine\measure-map.csv" -Encoding UTF8
$plan=@($map | Where-Object Table -eq 'Plan' | Where-Object Rule -ne 'context')
$weekly=@($map | Where-Object Table -eq 'Weekly')
$cases=@('BASE','UPSIDE','DOWNSIDE','CUSTOM')
$inv=[Globalization.CultureInfo]::InvariantCulture
if($plan.Count -ne 126 -or $weekly.Count -ne 14){throw 'VietNova column map mismatch.'}
function Write-Status([string]$message) {
 $line=(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')+'  '+$message
 Write-Host $line
 Add-Content -LiteralPath $log -Value $line -Encoding UTF8
}
function Find-Report {
 $matchesFound=@(Get-CimInstance Win32_Process -Filter "Name='PBIDesktop.exe'" | Where-Object {
   $_.CommandLine -match ('(?i)(?:^|\s)"?'+[regex]::Escape($pbip)+'"?(?:\s|$)')
 })
 if($matchesFound.Count -gt 1){throw 'Multiple instances of this report. Close duplicates.'}
 if($matchesFound.Count){return $matchesFound[0]}
}
function Convert-Row([object[]]$fields){
 $cells=foreach($v in $fields){
  if($v -is [string]) {
   if($v -match '[\r\n]' -or $v.Contains('#(') -or $v.StartsWith('#')){throw 'Invalid label in Excel.'}
   '"'+$v.Replace('"','""')+'"'
  } elseif($v -is [double] -or $v -is [int]){
   if([double]$v -lt -2000000000){throw 'Excel error value. Check formulas.'}
   ([double]$v).ToString('0.#################',$inv)
  } else {throw "Unexpected or blank Excel value in $case."}
 }
 return '{'+($cells -join ', ')+'}'
}
function Read-SavedPlan([string]$file){
 $app=$null;$wb=$null
 try {
  $app=New-Object -ComObject Excel.Application
  $app.Visible=$false;$app.DisplayAlerts=$false;$app.EnableEvents=$false
  $app.AutomationSecurity=3;$app.AskToUpdateLinks=$false
  $wb=$app.Workbooks.Open($file,0,$true)
  $app.Calculation=-4135
  $driver=$wb.Worksheets.Item('Drivers').Range('B4')
  $saved=[string]$driver.Value2
  if($cases -cnotcontains $saved){throw 'Invalid Drivers B4 scenario.'}
  $rows=@{}
  foreach($t in 'Plan','Weekly','Inputs','Outlook','Stress'){$rows[$t]=[Collections.Generic.List[string]]::new()}
  foreach($case in $cases){
   $driver.Value2=$case
   $app.CalculateFullRebuild()
   $d=@{}
   foreach($sheet in $wb.Worksheets){
    if($sheet.Name -notin @('Board','Basis','Events')){
     $d[$sheet.Name]=$sheet.Range('A1:AF37').Value2
    }
   }
   if($d['Checks'][25,4] -ne 'PASS' -or $d['Drivers'][35,2] -ne 'PASS'){throw "Excel controls failed for $case"}
   foreach($i in 0..23){
    $yr=if($i -lt 12){'2026'}else{'2027'}
    $stage=if($i -lt 6){'Actual'}else{'Forecast'}
    $period=$yr+'-'+(1+$i%12).ToString('00')
    $values=foreach($k in $plan){
     $col=if($k.'Excel sheet' -eq 'Drivers'){if($i -lt 6){7}else{6}}else{9+$i}
     $d[$k.'Excel sheet'][[int]$k.'Excel row',$col]
    }
    if($values.Count -ne 126){throw 'Missing monthly values.'}
    $rows.Plan.Add((Convert-Row (@($case,$period,$yr,$stage)+$values)))
   }
   foreach($i in 1..14){
    $label=if($i -lt 14){'W'+$i.ToString('00')}else{'X30 Sep'}
    $v=foreach($k in $weekly){$d['Treasury'][[int]$k.'Excel row',($i+1)]}
    if($v.Count -ne 14){throw 'Missing weekly values.'}
    $rows.Weekly.Add((Convert-Row (@($case,$label)+$v)))
   }
   foreach($i in 7..33){
    $label=($i-6).ToString('00')+'  '+$d['Drivers'][$i,1]
    $rows.Inputs.Add((Convert-Row @($case,$label,$d['Drivers'][$i,7],$d['Drivers'][$i,6])))
   }
   $v=foreach($i in 2..8){$d['Risk'][8,$i]}
   if($v.Count -ne 7){throw 'Missing scenario values.'}
   $rows.Outlook.Add((Convert-Row (@($case)+$v)))
   foreach($i in 1..7){
    $label="$i   "+(($i-4)*2).ToString('+0;-0;+0',$inv)+'%'
    $v=foreach($j in 12..18){$d['Risk'][$j,($i+1)]}
    if($v.Count -ne 7){throw 'Missing stress grid.'}
    $rows.Stress.Add((Convert-Row (@($case,$label)+$v)))
   }
  }
  return @{Rows=$rows;Saved=$saved}
 } finally {
  if($wb){$wb.Close($false)}
  if($app){$app.Quit()}
 }
}
function Update-Report($snapshot){
 $svc=Get-CimInstance Win32_Process -Filter "Name='msmdsrv.exe' AND ParentProcessId=$reportId"
 if(!$svc -or $svc.ProcessId -ne $engineId){throw 'Power BI engine changed. Reopen through Start-VietNova.'}
 $server=New-Object Microsoft.AnalysisServices.Tabular.Server
 try{
  $server.Connect("Data Source=localhost:$port")
  if($server.Databases.Count -ne 1){throw 'Waiting for the model to load.'}
  $model=$server.Databases[0].Model
  if($model.Tables.Count -ne 6 -or !$model.Tables['Plan'].Measures['Peak gap'] -or !$model.Tables['Selection'].Measures['Active case']){throw 'Not the expected VietNova model.'}
  foreach($name in $snapshot.Rows.Keys){
   $table=$model.Tables[$name]
   $part=$table.Partitions[0]
   $m=$part.Source.Expression
   $pos=$m.IndexOf('], {')
   if(!$m.TrimStart().StartsWith('#table(type table [') -or $pos -lt 0 -or $table.Partitions.Count -ne 1){throw "Unexpected partition in $name"}
   $part.Source.Expression=$m.Substring(0,$pos+4)+[Environment]::NewLine+($snapshot.Rows[$name] -join (','+[Environment]::NewLine))+[Environment]::NewLine+'})'
  }
  $model.Tables['Selection'].Measures['Active case'].Expression="SELECTEDVALUE('Selection'[Scenario], ""$($snapshot.Saved)"")"
  $model.RequestRefresh([Microsoft.AnalysisServices.Tabular.RefreshType]::Full)
  [void]$model.SaveChanges()
 } finally {if($server.Connected){$server.Disconnect()};$server.Dispose()}
}
function Get-SavedBytes {
 $stream=[IO.File]::Open($book,[IO.FileMode]::Open,[IO.FileAccess]::Read,([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
 try {
  $buf=[IO.MemoryStream]::new()
  $stream.CopyTo($buf)
  return ,$buf.ToArray()
 }finally{$stream.Dispose();if($buf){$buf.Dispose()}}
}
function Get-Digest([byte[]]$bytes){
 $algo=[Security.Cryptography.SHA256]::Create()
 try{return [BitConverter]::ToString($algo.ComputeHash($bytes)).Replace('-','')}finally{$algo.Dispose()}
}
$key=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($pbip.ToUpperInvariant())))).Replace('-','')
$guard=[Threading.Mutex]::new($false,'Local\VietNovaSync'+$key)
try{$owned=$guard.WaitOne(0)}catch [Threading.AbandonedMutexException]{$owned=$true}
if(!$owned){Write-Host 'VietNova sync is already running.';exit 0}
try{
 Write-Status 'Starting VietNova. Waiting for this project in Power BI Desktop.'
 $report=Find-Report
 if(!$report -and !$AttachOnly){
  $exe=(Get-Command PBIDesktopStore.exe -ErrorAction SilentlyContinue).Source
  if(!$exe){$exe="$env:ProgramFiles\Microsoft Power BI Desktop\bin\PBIDesktop.exe"}
  if(!(Test-Path -LiteralPath $exe)){throw 'Power BI Desktop not found.'}
  Start-Process -FilePath $exe -ArgumentList ('"'+$pbip+'"')
 }
 for($i=0;$i -lt 90 -and !$report;$i++){Start-Sleep 2;$report=Find-Report}
 if(!$report){throw 'Open the extracted report using Start-VietNova.'}
 $reportId=$report.ProcessId
 $proc=Get-Process -Id $reportId
 $dir=Split-Path $report.ExecutablePath
 if(!($dir.StartsWith("$env:ProgramFiles\",[StringComparison]::OrdinalIgnoreCase))){throw 'Power BI must be installed in Program Files.'}
 foreach($name in 'Microsoft.PowerBI.Amo.Core','Microsoft.PowerBI.Tabular'){
  [void][reflection.assembly]::LoadFrom("$dir\$name.dll")
 }
 for($i=0;$i -lt 120 -and !$proc.HasExited;$i++){
  $svc=Get-CimInstance Win32_Process -Filter "Name='msmdsrv.exe' AND ParentProcessId=$reportId"
  if($svc){
   $engineId=$svc.ProcessId
   $port=(Get-NetTCPConnection -OwningProcess $engineId -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort
   if($port){break}
  }
  Start-Sleep 2
 }
 if(!$port){throw 'No Power BI engine found.'}
 Write-Status "Attached to VietNova process $reportId. Watching saved workbook."
 $last='';$failures=0;$lastBad=''
 while(!$proc.HasExited){
  $sha=''
  try{
   $sha=Get-Digest (Get-SavedBytes)
   if($last -ne $sha -and ($lastBad -ne $sha -or $failures -lt 4)){
    if($lastBad -ne $sha){$failures=0}
    Start-Sleep -Milliseconds 900
    $copy=Join-Path $root ('.vn-'+[guid]::NewGuid().ToString('N')+'.xlsx')
    try{
     [IO.File]::WriteAllBytes($copy,(Get-SavedBytes))
     if((Get-Digest ([IO.File]::ReadAllBytes($copy))) -ne $sha){continue}
     Write-Status "Reading Excel $($sha.Substring(0,12))"
     $snapshot=Read-SavedPlan $copy
    }finally{
     [GC]::Collect();[GC]::WaitForPendingFinalizers()
     if(Test-Path -LiteralPath $copy){Remove-Item -LiteralPath $copy -Force}
    }
    if($proc.HasExited){break}
    if((Get-Digest (Get-SavedBytes)) -ne $sha){continue}
    Update-Report $snapshot
    $last=$sha;$failures=0;$lastBad=''
    Write-Status "SYNC OK | $($snapshot.Saved) | $($sha.Substring(0,12)) | 4 scenarios"
   }
  }catch{
   if($_.Exception.Message -notlike 'Waiting for the model*'){$failures++};$lastBad=$sha
   Write-Status ("No update | "+$_.Exception.Message+" | line "+$_.InvocationInfo.ScriptLineNumber)
   if($failures -eq 4){Write-Status 'Check the workbook, then save again or restart the launcher.'}
   Start-Sleep 5
  }
  Start-Sleep 2
 }
 Write-Status 'Power BI closed. Watcher stopped.'
}catch{Write-Status ("STOP | "+$_.Exception.Message);throw}
finally{$guard.ReleaseMutex();$guard.Dispose()}

