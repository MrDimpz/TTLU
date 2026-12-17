@echo off
setlocal enabledelayedexpansion
title TikTok Live Team Level-Up Discord Bot

echo ================================================================
echo   TikTok Live Team Level-Up - Discord Bot Launcher
echo ================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in your system PATH.
    echo Please install Node.js v18+ (v20+ recommended) from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Found Node.js %NODE_VER%

if not exist "node_modules" (
    echo.
    echo [INFO] node_modules folder not found. Installing dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo.
        echo [ERROR] npm install failed. Check your internet connection and try again.
        pause
        exit /b 1
    )
    echo [OK] Dependencies installed successfully.
)

if not exist ".env" (
    echo.
    echo [WARN] .env file not found!
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [INFO] Created .env from .env.example.
        echo Please open .env in Notepad, add your TIKTOK_USERNAMES, DISCORD_BOT_TOKEN,
        echo and DISCORD_CHANNEL_ID, then re-run start.bat.
    ) else (
        echo [ERROR] .env.example is missing. Please create a .env file before launching.
    )
    echo.
    pause
    exit /b 1
)

echo.
echo [INFO] Starting TikTok Live Team Level-Up Bot...
echo        (Press Ctrl+C to stop the bot cleanly)
echo.
node index.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] The bot exited with error code %errorlevel%.
    echo Check the message above and verify your .env configuration.
    pause
)

endlocal
