# Lists Claude Code sessions with activity in a period. Reads local files only.
# Fallback for list-sessions.js: keep the behaviour and output of both the same.
# Usage: list-sessions.ps1 -Since YYYY-MM-DD [-Until YYYY-MM-DD] [-Out file.json]
# Works in Windows PowerShell 5.1 and later. Keep this file ASCII-only (5.1 misreads UTF-8 without a BOM).
param(
  [Parameter(Mandatory = $true)][string]$Since,
  [string]$Until,
  [string]$Out
)
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
$utf8 = New-Object Text.UTF8Encoding($false)

function Stop-WithError([string]$Message) {
  [Console]::Error.WriteLine($Message)
  exit 1
}

function ConvertTo-Day([string]$Value) {
  $d = [datetime]::MinValue
  if (-not [datetime]::TryParseExact($Value, 'yyyy-MM-dd', $inv, 'None', [ref]$d)) {
    Stop-WithError "Not a valid YYYY-MM-DD date: $Value"
  }
  [datetime]::SpecifyKind($d, 'Local')
}

function Hide-Secret([string]$Text) {
  $Text = $Text -creplace '-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|\z)', '[REDACTED]'
  $Text = $Text -creplace '\b(sk-|gh[pousr]_|github_pat_|glpat-|xox[a-z]-|AKIA|AIza)[A-Za-z0-9_-]{10,}', '[REDACTED]'
  $Text = $Text -creplace '\beyJ[\w-]{10,}\.[\w-]+(\.[\w-]*)?', '[REDACTED]'
  $Text = $Text -creplace '(://[^\s:@/]+:)[^\s@/]+@', '$1[REDACTED]@'
  $Text = $Text -replace '\b(Bearer\s+)[\w.~+/=-]{12,}', '$1[REDACTED]'
  # The \u05xx sequences are the two Hebrew spellings of "password".
  $Text -replace '((?:password|passwd|pwd|secret|token|api[_-]?key|account[_-]?key|\u05e1\u05d9\u05e1\u05de\u05d4|\u05e1\u05d9\u05e1\u05de\u05d0)["'']?\s*[:=]\s*)("[^"]*"|''[^'']*''|[^\s,;]+)', '$1[REDACTED]'
}

# The user's own words, without context blocks added by the tool.
function Get-PromptText($Rec) {
  if ($Rec.type -ne 'user' -or $Rec.isMeta -or $Rec.isSidechain -or $Rec.isCompactSummary) { return '' }
  $content = $Rec.message.content
  $parts = if ($content -is [string]) { @($content) } else { @($content | Where-Object { $_.type -eq 'text' } | ForEach-Object { [string]$_.text }) }
  $kept = foreach ($p in $parts) {
    $t = ($p -creplace '<([a-z][\w-]*)(?:\s[^>]*)?>[\s\S]*?</\1>', ' ').Trim()
    if ($t -and -not $t.StartsWith('<') -and -not $t.StartsWith('[Request interrupted')) { $t }
  }
  (@($kept) -join ' ') -replace '\s+', ' '
}

function Read-Session([string]$File) {
  $titles = @{}
  $branches = New-Object Collections.Generic.List[string]
  $firstPrompt = ''; $cwd = ''; $start = $null; $end = $null; $prompts = 0
  # Share the file for writing, because an open session is still being written.
  $stream = New-Object IO.FileStream($File, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  $reader = New-Object IO.StreamReader($stream, $utf8)
  try {
    while ($null -ne ($line = $reader.ReadLine())) {
      # Skip records that can't matter before the slow JSON parsing.
      if ($line -cnotmatch '"type"\s*:\s*"(user|assistant|custom-title|ai-title|summary)"') { continue }
      try { $rec = ConvertFrom-Json -InputObject $line } catch { continue }
      switch -CaseSensitive ($rec.type) {
        'custom-title' { $titles.custom = $rec.customTitle }
        'ai-title' { $titles.ai = $rec.aiTitle }
        'summary' { $titles.summary = $rec.summary }
      }
      $text = Get-PromptText $rec
      if ($text -and -not $firstPrompt) { $firstPrompt = $text }

      if ($rec.type -cnotin 'user', 'assistant' -or -not $rec.timestamp) { continue }
      # PowerShell 7 parses timestamps by itself; 5.1 leaves them as strings.
      try {
        $at = if ($rec.timestamp -is [datetime]) { $rec.timestamp.ToUniversalTime() } else { [DateTimeOffset]::Parse($rec.timestamp, $inv).UtcDateTime }
      } catch { continue }
      if ($at -lt $script:from -or $at -ge $script:to) { continue }
      if ($null -eq $start -or $at -lt $start) { $start = $at }
      if ($null -eq $end -or $at -gt $end) { $end = $at }
      if ($rec.cwd -and -not $cwd) { $cwd = [string]$rec.cwd }
      if ($rec.gitBranch -and -not $branches.Contains($rec.gitBranch)) { $branches.Add($rec.gitBranch) }
      if ($text) { $prompts++ }
    }
  } finally { $reader.Dispose() }
  if (-not $prompts) { return }

  $title = @($titles.custom, $titles.ai, $titles.summary, '') | Where-Object { $_ } | Select-Object -First 1
  # Cut at 300 characters without splitting an emoji.
  $prompt = [regex]::Match((Hide-Secret $firstPrompt), '\A(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]){0,300}').Value
  [pscustomobject][ordered]@{
    id          = [IO.Path]::GetFileNameWithoutExtension($File)
    title       = Hide-Secret "$title"
    firstPrompt = $prompt
    cwd         = $cwd
    branches    = @($branches.ToArray())
    start       = $start.ToString('yyyy-MM-ddTHH:mm:ss.fffZ', $inv)
    end         = $end.ToString('yyyy-MM-ddTHH:mm:ss.fffZ', $inv)
    prompts     = $prompts
  }
}

$from = (ConvertTo-Day $Since).ToUniversalTime()
$to = if ($Until) { (ConvertTo-Day $Until).AddDays(1).ToUniversalTime() } else { [datetime]::MaxValue }
$base = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
$root = Join-Path $base 'projects'
if (-not (Test-Path -LiteralPath $root)) { Stop-WithError "No Claude Code sessions folder at $root" }
$root = (Resolve-Path -LiteralPath $root).ProviderPath
# This prefix lets Windows open paths longer than 260 characters.
if ($root -match '^[A-Za-z]:\\') { $root = '\\?\' + $root }

$unreadable = 0
$sessions = New-Object Collections.Generic.List[object]
foreach ($dir in [IO.Directory]::GetDirectories($root)) {
  try { $files = [IO.Directory]::GetFiles($dir, '*.jsonl') } catch { $unreadable++; continue }
  foreach ($file in $files) {
    if ([IO.Path]::GetFileName($file).StartsWith('agent-')) { continue }
    try {
      if ([IO.File]::GetLastWriteTimeUtc($file) -lt $from) { continue }
      $session = Read-Session $file
      if ($session) { $sessions.Add($session) }
    } catch { $unreadable++ }
  }
}

$result = [ordered]@{
  since      = $Since
  until      = $(if ($Until) { $Until } else { $null })
  unreadable = $unreadable
  sessions   = @($sessions | Sort-Object start)
}
$json = ConvertTo-Json -InputObject $result -Depth 5
if ($Out) {
  $target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
  [IO.File]::WriteAllText($target, $json, $utf8)
  "sessions: $($sessions.Count), unreadable: $unreadable"
} else {
  $json
}
