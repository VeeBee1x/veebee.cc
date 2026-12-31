@echo off
rem Double-click after changing my outfit. GitHub puts it on veebee.cc; if that can't be reached, it only happens here.
cd /d "%~dp0"
gh workflow run avatar.yml -R VeeBee1x/veebee.cc >nul 2>nul && (
  echo GitHub is getting your new outfit. It is on the site in a few minutes.
) || (
  node --env-file=.env tools/avatar.mjs
)
pause
