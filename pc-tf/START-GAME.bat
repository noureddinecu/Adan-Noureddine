@echo off
rem Sahkhata (True/False) on PC: opens the game in a phone-shaped Chrome/Edge window, ready for OBS.
cd /d "%~dp0"
if not exist "%~dp0web\tf.html" (
  echo.
  echo  The game files are missing here.
  echo  Right-click Sahkhata-PC.zip, choose "Extract All" ^(Extraire tout^),
  echo  then open the extracted folder and run START-GAME.bat from there.
  echo.
  pause
  exit /b
)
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
