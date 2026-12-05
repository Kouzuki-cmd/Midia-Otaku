# Cria o atalho "Midia Perigosa" na Area de Trabalho e no Menu Iniciar.
# Uso: clique com o botao direito neste arquivo -> "Executar com o PowerShell".

$pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
$shell = New-Object -ComObject WScript.Shell
$destinos = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)

foreach ($destino in $destinos) {
    $atalho = $shell.CreateShortcut((Join-Path $destino 'Midia Perigosa.lnk'))
    $atalho.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $atalho.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $pasta 'abrir-app.ps1') + '"'
    $atalho.WorkingDirectory = $pasta
    $atalho.IconLocation = (Join-Path $pasta 'public\icone.ico') + ',0'
    $atalho.WindowStyle = 7  # minimizado: evita piscar uma janela
    $atalho.Description = 'Abrir o Midia Perigosa'
    $atalho.Save()
    Write-Host "Atalho criado em: $destino"
}
