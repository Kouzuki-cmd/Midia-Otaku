# Abre o Midia Perigosa como um aplicativo (janela propria, sem a janela preta do servidor).
# Usado pelo atalho da Area de Trabalho. Liga o servidor escondido se ele ainda nao estiver
# rodando; o servidor desliga sozinho alguns minutos depois que a janela do app for fechada.

$ErrorActionPreference = 'Stop'
$pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
# 127.0.0.1 em vez de "localhost": no Windows, "localhost" tenta antes o IPv6 e demora a responder.
$url = 'http://127.0.0.1:3000'

function Mostrar-Erro($mensagem) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($mensagem, 'Midia Perigosa', 'OK', 'Error') | Out-Null
}

function Servidor-Ligado {
    try {
        Invoke-WebRequest -Uri "$url/api/config" -UseBasicParsing -TimeoutSec 2 | Out-Null
        return $true
    } catch {
        return $false
    }
}

if (-not (Servidor-Ligado)) {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) {
        Mostrar-Erro "O Node.js nao foi encontrado. Instale em https://nodejs.org e tente de novo."
        exit 1
    }
    $env:AUTO_DESLIGAR = '1'
    Start-Process -FilePath $node.Source -ArgumentList 'server.js' -WorkingDirectory $pasta -WindowStyle Hidden

    $ligou = $false
    for ($i = 0; $i -lt 50; $i++) {
        Start-Sleep -Milliseconds 200
        if (Servidor-Ligado) { $ligou = $true; break }
    }
    if (-not $ligou) {
        Mostrar-Erro "Nao foi possivel iniciar o app. Tente abrir pelo arquivo iniciar.bat para ver a mensagem de erro."
        exit 1
    }
}

# Abre em uma janela de aplicativo do Edge (sem barra de endereco e sem abas).
try {
    Start-Process -FilePath 'msedge' -ArgumentList "--app=$url"
} catch {
    Start-Process $url  # se o Edge nao existir, abre no navegador padrao
}
