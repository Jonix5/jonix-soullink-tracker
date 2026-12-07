; Zusatz für den NSIS-Installer (electron-builder bindet build/installer.nsh automatisch ein).
;
; Warum: "Mit Windows starten" schreibt über app.setLoginItemSettings einen Eintrag nach
; HKCU\Software\Microsoft\Windows\CurrentVersion\Run (Wertname fest in main.js: LOGIN_ITEM_NAME).
; Ohne diesen Block bliebe nach dem Deinstallieren ein toter Autostart-Eintrag im Task-Manager stehen.
;
; Bei einem Update ruft der neue Installer den alten Deinstaller mit --updated auf – dann den Eintrag
; NICHT löschen (die App setzt ihn beim nächsten Start ohnehin wieder, aber so gibt es keine Lücke).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.jonix.soullinktracker"
    ; Windows merkt sich "im Task-Manager deaktiviert" separat – auch das aufräumen.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.jonix.soullinktracker"
  ${endIf}
!macroend
