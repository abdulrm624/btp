# Run from PowerShell on Windows. Generates only the bundled narration assets.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$audio=Join-Path $PSScriptRoot '..\assets\audio'
$text=Get-Content -Raw -LiteralPath (Join-Path $audio 'speech-text.json') | ConvertFrom-Json
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
 $voice.SelectVoice('Microsoft Zira Desktop')
 $voice.Rate=-1
 $voice.Volume=85
 foreach($entry in $text.PSObject.Properties){
  $voice.SetOutputToWaveFile((Join-Path $audio ($entry.Name+'.wav')))
  $voice.Speak([string]$entry.Value)
  $voice.SetOutputToNull()
 }
} finally { $voice.Dispose() }
