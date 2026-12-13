Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define APP "StarkOS"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\br.com.starkos"

Name "${APP}"
OutFile "..\dist\StarkOS-Instalador-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\StarkOS"
RequestExecutionLevel user
ShowInstDetails nevershow
BrandingText "StarkOS ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "StarkOS"
VIAddVersionKey "FileDescription" "Instalador do StarkOS"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "João"
VIAddVersionKey "LegalCopyright" "João"

!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "StarkOS instalado!"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section "StarkOS"
  nsExec::Exec 'taskkill /IM StarkOS.exe'
  Sleep 1500
  nsExec::Exec 'taskkill /F /IM StarkOS.exe'
  Sleep 500
  System::Call 'user32::FindWindow(t "Shell_TrayWnd", p 0) p.r0'
  System::Call 'user32::ShowWindow(p r0, i 5)'
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  File "..\build\icon.ico"
  WriteUninstaller "$INSTDIR\Desinstalar StarkOS.exe"
  CreateShortCut "$DESKTOP\StarkOS.lnk" "$INSTDIR\StarkOS.exe" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\StarkOS.lnk" "$INSTDIR\StarkOS.exe" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "StarkOS"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "João"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Desinstalar StarkOS.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Desinstalar StarkOS.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" "$0"
SectionEnd

Function .onInstSuccess
  Exec '"$INSTDIR\StarkOS.exe"'
  IfSilent +2
  Quit
FunctionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM StarkOS.exe'
  Sleep 1500
  nsExec::Exec 'taskkill /F /IM StarkOS.exe'
  Sleep 500
  System::Call 'user32::FindWindow(t "Shell_TrayWnd", p 0) p.r0'
  System::Call 'user32::ShowWindow(p r0, i 5)'
  Delete "$DESKTOP\StarkOS.lnk"
  Delete "$SMPROGRAMS\StarkOS.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.StarkOS"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "StarkOS"
  DeleteRegKey HKCU "${UNKEY}"
  RMDir /r "$INSTDIR"
SectionEnd
