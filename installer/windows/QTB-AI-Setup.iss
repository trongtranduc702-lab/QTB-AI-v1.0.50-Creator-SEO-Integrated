#ifndef MyAppVersion
#define MyAppVersion "8.00.0"
#endif
#ifndef SourceRoot
#define SourceRoot "."
#endif
#ifndef OutputDir
#define OutputDir "."
#endif
[Setup]
AppId={{514E72C6-4FC7-4F77-8C4F-515442414920}
AppName=QTB.AI
AppVersion={#MyAppVersion}
AppPublisher=QTB.AI
DefaultDirName={localappdata}\Programs\QTB.AI
DefaultGroupName=QTB.AI
OutputDir={#OutputDir}
OutputBaseFilename=QTB.AI-Setup-{#MyAppVersion}
Compression=lzma2/ultra64
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
WizardStyle=modern
UninstallDisplayIcon={app}\QTB.AI.exe
ChangesAssociations=no
[Files]
Source: "{#SourceRoot}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{autodesktop}\QTB.AI"; Filename: "{app}\QTB.AI.exe"; WorkingDir: "{app}"; Check: FileExists(ExpandConstant('{app}\QTB.AI.exe'))
Name: "{group}\QTB.AI"; Filename: "{app}\QTB.AI.exe"; WorkingDir: "{app}"; Check: FileExists(ExpandConstant('{app}\QTB.AI.exe'))
Name: "{group}\QTB.AI Web"; Filename: "{app}\CHAY_WEB.bat"; WorkingDir: "{app}"
[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\desktop\windows\FIRST-RUN-INSTALL-WINDOWS.ps1"" -Root ""{app}"""; Description: "Cài dependencies và kiểm tra QTB.AI"; Flags: postinstall waituntilterminated skipifsilent
Filename: "{app}\QTB.AI.exe"; Description: "Mở QTB.AI"; Flags: postinstall nowait skipifsilent unchecked; Check: FileExists(ExpandConstant('{app}\QTB.AI.exe'))
[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\desktop\windows\UNINSTALL-QTB-AI-WINDOWS.ps1"" -Root ""{app}"""; Flags: runhidden; RunOnceId: "QTB-Cleanup"
