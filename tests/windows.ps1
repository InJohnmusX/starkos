# Testa no Windows de verdade: todos os scripts do StarkOS têm que estar sem erro e o C# tem que compilar
$fail = 0
foreach ($f in Get-ChildItem (Join-Path $PSScriptRoot 'tmp') -Filter *.ps1) {
  $e = $null; $t = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$t, [ref]$e)
  if ($e -and $e.Count) { Write-Host "ERRO no script $($f.Name): $($e[0].Message) (linha $($e[0].Extent.StartLineNumber))"; $fail++ } else { Write-Host "ok: $($f.Name)" }
}
foreach ($f in Get-ChildItem (Join-Path $PSScriptRoot 'tmp') -Filter *.cs) {
  try { Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition (Get-Content $f.FullName -Raw) -ErrorAction Stop; Write-Host "ok: $($f.Name) compilou" }
  catch { Write-Host "ERRO compilando $($f.Name): $($_.Exception.Message)"; $fail++ }
}
if ($fail -gt 0) { Write-Host "$fail problema(s)"; exit 1 }
Write-Host 'Scripts do Windows: tudo certo'
