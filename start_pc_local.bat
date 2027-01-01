@echo off
chcp 65001 >nul
echo ======================================================
echo   小满生活 - 电脑本地版服务启动器 (SQLite 私有库)
echo ======================================================
echo.
echo [1] 正在启动本地服务：http://127.0.0.1:8000
echo [2] 手机通过 USB 同步可执行：adb reverse tcp:8000 tcp:8000
echo     然后在手机 App「设置 - 电脑本地版」填 http://127.0.0.1:8000
echo.
start "" "http://127.0.0.1:8000"
cd /d "%~dp0server"
python -m uvicorn main:app --host 0.0.0.0 --port 8000
pause
