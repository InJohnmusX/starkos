; Fecha o StarkOS antes de instalar e garante que a barra do Windows volte
!macro customInit
  nsExec::Exec 'taskkill /IM StarkOS.exe'
  Sleep 1500
  nsExec::Exec 'taskkill /F /IM StarkOS.exe'
  ; atualizacao estilo console: a tela de cobertura do StarkOS cobre tudo;
  ; nunca mostrar barra/area de trabalho no caminho normal da atualizacao
  ${ifNot} ${isUpdated}
  ReadRegStr $1 HKCU "Software\Microsoft\Windows NT\CurrentVersion\Winlogon" "Shell"
  ${If} $1 == ""
  ${OrIf} $1 == "explorer.exe"
    System::Call 'user32::FindWindow(t "Shell_TrayWnd", p 0) p.r0'
    System::Call 'user32::ShowWindow(p r0, i 5)'
    System::Call 'user32::SystemParametersInfo(i 0x57, i 0, p 0, i 0)'
  ${EndIf}
  ${endIf}
!macroend
!macro customInstall
  ; tira o desinstalador antigo (das versões 1.0 a 1.4)
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\br.com.starkos"
  Delete "$INSTDIR\Desinstalar StarkOS.exe"
!macroend
!macro customUnInstall
  nsExec::Exec 'taskkill /F /IM StarkOS.exe'
  System::Call 'user32::FindWindow(t "Shell_TrayWnd", p 0) p.r0'
  System::Call 'user32::ShowWindow(p r0, i 5)'
  System::Call 'user32::SystemParametersInfo(i 0x57, i 0, p 0, i 0)'
  ; só tira o "abrir ao ligar o PC" quando desinstala de verdade (não na atualização)
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.StarkOS"
    ; devolve a área de trabalho normal do Windows
    DeleteRegValue HKCU "Software\Microsoft\Windows NT\CurrentVersion\Winlogon" "Shell"
    nsExec::Exec 'schtasks /delete /tn StarkOS-Admin /f'
    Exec '"$WINDIR\explorer.exe"'
  ${endIf}
!macroend
