$ErrorActionPreference = 'Stop'
$taskName = 'ForestlyGames Discord Archive Worker'
$repoPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$npmPath = (Get-Command npm.cmd -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute $npmPath -Argument 'run discord:worker' -WorkingDirectory $repoPath
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 3650)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description 'Keeps the ForestlyGames Discord archive worker connected and resumable.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Output "Installed and started scheduled task: $taskName"
