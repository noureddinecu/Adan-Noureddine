@echo off
rem «صح أم خطأ» on PC: opens the game in a phone-shaped Chrome/Edge window (or the default browser), ready for OBS.
chcp 65001 >nul
cd /d "%~dp0"
set "PAGE=%~dp0web\tf.html"
set "CH="
for %%P in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe") do (
  if not defined CH if exist %%P set "CH=%%~P"
)
if defined CH (
  start "" "%CH%" --app="file:///%PAGE%" --window-size=608,1080 --user-data-dir="%~dp0browser-profile" --autoplay-policy=no-user-gesture-required
) else (
  start "" "%PAGE%"
)
