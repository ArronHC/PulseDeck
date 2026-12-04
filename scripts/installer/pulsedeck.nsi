; PulseDeck Windows Setup Installer (NSIS 3.x / MUI2 / Unicode)
; Builds a lightweight, self-contained Windows Setup EXE containing
; PulseDeck.exe, optional bin\mihomo.exe, licenses, desktop/Start Menu
; shortcuts, autostart option, and clean uninstaller.

Unicode true
ManifestDPIAware true

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

; ---- Build-time parameters (override via -DNAME=VALUE) ----
!ifndef APP_VERSION
  !define APP_VERSION "0.2.0"
!endif
!ifndef APP_ARCH
  !define APP_ARCH "amd64"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "stage"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "PulseDeck-Setup.exe"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\..\web-ui\public\favicon.ico"
!endif

!define APP_NAME "PulseDeck"
!define APP_PUBLISHER "ArronHC"
!define APP_URL "https://github.com/ArronHC/PulseDeck"
!define APP_EXE "PulseDeck.exe"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}"
!define RUN_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_FILE}"
; Install into per-user LocalAppData by default so no UAC elevation is needed
; and ./data + ./cache next to PulseDeck.exe are always writable.
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "${UNINSTALL_REG_KEY}" "InstallLocation"
RequestExecutionLevel user
ShowInstDetails show
ShowUninstDetails show
SetCompressor /SOLID lzma
SetCompressorDictSize 32

; ---- MUI2 Appearance ----
!define MUI_ABORTWARNING
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "$(STR_RUN_AFTER_INSTALL)"

; ---- Installer Pages ----
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; ---- Uninstaller Pages ----
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; ---- Languages (Simplified Chinese + English) ----
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

; ---- Localized Strings ----
LangString STR_SEC_CORE ${LANG_SIMPCHINESE} "PulseDeck 主程序（含内置 mihomo.exe 代理核心）"
LangString STR_SEC_CORE ${LANG_ENGLISH} "PulseDeck Core (with bundled mihomo.exe proxy core)"

LangString STR_SEC_DESKTOP ${LANG_SIMPCHINESE} "创建桌面快捷方式"
LangString STR_SEC_DESKTOP ${LANG_ENGLISH} "Create Desktop Shortcut"

LangString STR_SEC_STARTMENU ${LANG_SIMPCHINESE} "创建开始菜单快捷方式"
LangString STR_SEC_STARTMENU ${LANG_ENGLISH} "Create Start Menu Shortcut"

LangString STR_SEC_AUTOSTART ${LANG_SIMPCHINESE} "开机自动启动"
LangString STR_SEC_AUTOSTART ${LANG_ENGLISH} "Launch PulseDeck at Windows Startup"

LangString STR_DESC_CORE ${LANG_SIMPCHINESE} "安装 PulseDeck 独立桌面端、内置 mihomo.exe 代理测速核心及开源协议文件（必选）。"
LangString STR_DESC_CORE ${LANG_ENGLISH} "Install PulseDeck desktop app, bundled mihomo.exe proxy core, and license notices (required)."

LangString STR_DESC_DESKTOP ${LANG_SIMPCHINESE} "在桌面创建 PulseDeck 快捷方式。"
LangString STR_DESC_DESKTOP ${LANG_ENGLISH} "Add a PulseDeck shortcut on your Desktop."

LangString STR_DESC_STARTMENU ${LANG_SIMPCHINESE} "在开始菜单创建 PulseDeck 及卸载快捷方式。"
LangString STR_DESC_STARTMENU ${LANG_ENGLISH} "Add PulseDeck and Uninstall shortcuts to the Start Menu."

LangString STR_DESC_AUTOSTART ${LANG_SIMPCHINESE} "登录后自动在后台启动 PulseDeck。"
LangString STR_DESC_AUTOSTART ${LANG_ENGLISH} "Automatically start PulseDeck when you sign in to Windows."

LangString STR_RUN_AFTER_INSTALL ${LANG_SIMPCHINESE} "立即启动 PulseDeck"
LangString STR_RUN_AFTER_INSTALL ${LANG_ENGLISH} "Launch PulseDeck now"

LangString STR_UNINSTALL_NAME ${LANG_SIMPCHINESE} "卸载 PulseDeck"
LangString STR_UNINSTALL_NAME ${LANG_ENGLISH} "Uninstall PulseDeck"

LangString STR_CONFIRM_DELETE_DATA ${LANG_SIMPCHINESE} "是否同时删除本地数据目录（./data，包含数据库、订阅和监控历史）？$\r$\n点击“否”可保留您的数据以便日后重装恢复。"
LangString STR_CONFIRM_DELETE_DATA ${LANG_ENGLISH} "Also delete local user data folder (./data, including database, subscriptions, and history)?$\r$\nChoose No to preserve your data for future re-installation."

; ---- Helper: Gracefully stop running PulseDeck before overwriting ----
Function .onInit
  ; Auto-select Chinese UI on Simplified Chinese Windows, otherwise English
  ${If} $LANGUAGE != ${LANG_SIMPCHINESE}
    ; NSIS automatically chooses the closest OS UI language from our language list.
  ${EndIf}
FunctionEnd

Section "$(STR_SEC_CORE)" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"

  ; Stop any running instance (including child processes) silently before replacing binaries
  nsExec::ExecToLog 'taskkill /IM "${APP_EXE}" /F /T'
  Sleep 800

  ; Copy staged application files (PulseDeck.exe, bin\mihomo.exe, licenses, README)
  File /r "${STAGE_DIR}\*.*"

  ; Write uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Estimate installed size for Windows Apps & Features
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0

  ; Register in HKCU Uninstall (no admin needed)
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE},0"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "EstimatedSize" $0
SectionEnd

Section "$(STR_SEC_DESKTOP)" SecDesktop
  SetOutPath "$INSTDIR"
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
SectionEnd

Section "$(STR_SEC_STARTMENU)" SecStartMenu
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\$(STR_UNINSTALL_NAME).lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0
SectionEnd

Section /o "$(STR_SEC_AUTOSTART)" SecAutostart
  WriteRegStr HKCU "${RUN_REG_KEY}" "${APP_NAME}" '"$INSTDIR\${APP_EXE}"'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "$(STR_DESC_CORE)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "$(STR_DESC_DESKTOP)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} "$(STR_DESC_STARTMENU)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutostart} "$(STR_DESC_AUTOSTART)"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ---- Uninstaller ----
Section "Uninstall"
  nsExec::ExecToLog 'taskkill /IM "${APP_EXE}" /F /T'
  Sleep 800

  ; Remove startup entry & shortcuts
  DeleteRegValue HKCU "${RUN_REG_KEY}" "${APP_NAME}"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\$(STR_UNINSTALL_NAME).lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"

  ; Remove installed binaries, cache, and licenses
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\NOTICE"
  Delete "$INSTDIR\README-Windows.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\licenses"
  RMDir /r "$INSTDIR\cache"

  ; Ask user before removing ./data (only if interactive & data folder exists)
  IfFileExists "$INSTDIR\data\*.*" 0 done_data
    IfSilent done_data
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(STR_CONFIRM_DELETE_DATA)" IDYES delete_data IDNO done_data
    delete_data:
      RMDir /r "$INSTDIR\data"
  done_data:

  ; Remove install directory if empty
  RMDir "$INSTDIR"

  ; Remove uninstall registry key
  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"
SectionEnd
