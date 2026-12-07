# ZAYRA / Romatec - instalador do QGIS MCP no Windows (v3.218.0)
# Liga o Claude Desktop ao QGIS (https://github.com/jjsantos01/qgis_mcp).
#
# Rodar no PowerShell (nao precisa ser administrador):
#   irm https://raw.githubusercontent.com/RomatecCRMWatsApp/RomatecVoiceAgent/main/tools/qgis-mcp/instalar-qgis-mcp.ps1 | iex
# ou, com o arquivo baixado:
#   powershell -ExecutionPolicy Bypass -File .\instalar-qgis-mcp.ps1
#
# O que faz:
#   1. instala o uv (gerenciador de Python) se ainda nao tiver;
#   2. baixa o qgis_mcp para Documentos\qgis_mcp;
#   3. copia o complemento para o perfil "default" do QGIS;
#   4. acrescenta o servidor "qgis" no claude_desktop_config.json (faz copia de seguranca antes);
#   5. prepara o ambiente Python do servidor (uv sync).
# Arquivo so com ASCII de proposito: o PowerShell 5 le .ps1 sem BOM como ANSI.

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Passo($n, $txt) { Write-Host ""; Write-Host "[$n/5] $txt" -ForegroundColor Cyan }
function Ok($txt) { Write-Host "  OK  $txt" -ForegroundColor Green }
function Aviso($txt) { Write-Host "  !!  $txt" -ForegroundColor Yellow }

# ---------------------------------------------------------------- 1. uv
Passo 1 'uv (gerenciador de Python)'
$uv = $null
$cmd = Get-Command uv -ErrorAction SilentlyContinue
if ($cmd) { $uv = $cmd.Source }
if (-not $uv) {
  foreach ($c in @("$env:USERPROFILE\.local\bin\uv.exe", "$env:USERPROFILE\.cargo\bin\uv.exe")) { if (Test-Path $c) { $uv = $c; break } }
}
if (-not $uv) {
  Write-Host '  instalando o uv...'
  Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
  foreach ($c in @("$env:USERPROFILE\.local\bin\uv.exe", "$env:USERPROFILE\.cargo\bin\uv.exe")) { if (Test-Path $c) { $uv = $c; break } }
}
if (-not $uv) { throw 'Nao consegui instalar o uv. Instale manualmente: https://docs.astral.sh/uv/getting-started/installation/' }
Ok "uv em $uv"

# ---------------------------------------------------------------- 2. qgis_mcp
Passo 2 'baixando o qgis_mcp'
$docs = [Environment]::GetFolderPath('MyDocuments')
$destino = Join-Path $docs 'qgis_mcp'
$tmp = Join-Path $env:TEMP ("qgis_mcp_" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
$zip = Join-Path $tmp 'qgis_mcp.zip'
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/jjsantos01/qgis_mcp/archive/refs/heads/main.zip' -OutFile $zip
Expand-Archive -Path $zip -DestinationPath $tmp -Force
$extraido = Get-ChildItem -Path $tmp -Directory | Where-Object { $_.Name -like 'qgis_mcp-*' } | Select-Object -First 1
if (-not $extraido) { throw 'ZIP do qgis_mcp veio sem a pasta esperada.' }
if (Test-Path $destino) { Remove-Item -Recurse -Force $destino }
Move-Item -Path $extraido.FullName -Destination $destino
Remove-Item -Recurse -Force $tmp
$servidor = Join-Path $destino 'src\qgis_mcp'
if (-not (Test-Path (Join-Path $servidor 'qgis_mcp_server.py'))) { throw "Nao achei qgis_mcp_server.py em $servidor" }
Ok "qgis_mcp em $destino"

# ---------------------------------------------------------------- 3. complemento do QGIS
Passo 3 'complemento do QGIS'
$perfis = Join-Path $env:APPDATA 'QGIS\QGIS3\profiles'
if (-not (Test-Path $perfis)) {
  Aviso 'Nao achei o QGIS deste usuario (abra o QGIS uma vez e rode este script de novo). Criando o perfil "default".'
}
$listaPerfis = @()
if (Test-Path $perfis) { $listaPerfis = Get-ChildItem -Path $perfis -Directory | Select-Object -ExpandProperty Name }
if ($listaPerfis.Count -eq 0) { $listaPerfis = @('default') }
foreach ($p in $listaPerfis) {
  $plugins = Join-Path $perfis "$p\python\plugins"
  New-Item -ItemType Directory -Path $plugins -Force | Out-Null
  $alvo = Join-Path $plugins 'qgis_mcp_plugin'
  if (Test-Path $alvo) { Remove-Item -Recurse -Force $alvo }
  Copy-Item -Recurse -Path (Join-Path $destino 'qgis_mcp_plugin') -Destination $alvo
  Ok "complemento copiado no perfil '$p'"
}

# ---------------------------------------------------------------- 4. Claude Desktop
Passo 4 'configuracao do Claude Desktop'
$configs = @(Join-Path $env:APPDATA 'Claude\claude_desktop_config.json')
# versao da Microsoft Store guarda a configuracao dentro do pacote
$pkgs = Join-Path $env:LOCALAPPDATA 'Packages'
if (Test-Path $pkgs) {
  Get-ChildItem -Path $pkgs -Directory -Filter 'Claude_*' -ErrorAction SilentlyContinue | ForEach-Object {
    $c = Join-Path $_.FullName 'LocalCache\Roaming\Claude\claude_desktop_config.json'
    if (Test-Path (Split-Path $c)) { $configs += $c }
  }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
foreach ($arq in $configs) {
  $pasta = Split-Path $arq
  New-Item -ItemType Directory -Path $pasta -Force | Out-Null
  $cfg = $null
  if (Test-Path $arq) {
    Copy-Item $arq ($arq + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $txt = [IO.File]::ReadAllText($arq)
    if ($txt.Trim()) { $cfg = $txt | ConvertFrom-Json }
  }
  if (-not $cfg) { $cfg = New-Object PSObject }
  if (-not ($cfg.PSObject.Properties.Name -contains 'mcpServers')) { $cfg | Add-Member -NotePropertyName 'mcpServers' -NotePropertyValue (New-Object PSObject) }
  $srv = [ordered]@{ command = $uv; args = @('--directory', $servidor, 'run', 'qgis_mcp_server.py') }
  if ($cfg.mcpServers.PSObject.Properties.Name -contains 'qgis') { $cfg.mcpServers.qgis = $srv }
  else { $cfg.mcpServers | Add-Member -NotePropertyName 'qgis' -NotePropertyValue $srv }
  [IO.File]::WriteAllText($arq, ($cfg | ConvertTo-Json -Depth 20), $utf8)
  Ok "servidor 'qgis' gravado em $arq"
}

# ---------------------------------------------------------------- 5. ambiente Python
Passo 5 'preparando o ambiente Python do servidor (primeira vez demora um pouco)'
try {
  & $uv --directory $destino sync 2>&1 | Out-Host
  Ok 'ambiente pronto'
} catch {
  Aviso "uv sync falhou ($($_.Exception.Message)). O Claude Desktop tenta de novo sozinho na primeira vez."
}

Write-Host ''
Write-Host 'PRONTO. Agora:' -ForegroundColor Green
Write-Host '  1. Feche e abra o QGIS > Complementos > Gerenciar e instalar > Todos > busque "QGIS MCP" > marque a caixinha.'
Write-Host '  2. Complementos > QGIS MCP > QGIS MCP > Start Server.'
Write-Host '  3. Feche o Claude Desktop pela bandeja (Sair) e abra de novo. Deve aparecer o martelo com as ferramentas do QGIS.'
Write-Host '  4. No ZAYRA > PA > Mapa (ou Dossies) > "Pacote QGIS": descompacte e peca ao Claude:'
Write-Host '     "Define PASTA = r''C:\caminho\da\pasta'' e roda o script montar_projeto.py dessa pasta no QGIS"'
