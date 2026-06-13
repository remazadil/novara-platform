@echo off
chcp 65001 >nul
title Novara - تشغيل الموقع
cd /d "%~dp0"

echo.
echo  ============================================
echo    Novara - لا تفتح index.html مباشرة!
echo    الموقع يحتاج سيرفر (Node.js)
echo  ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo  [خطأ] Node.js غير مثبت على جهازك.
    echo.
    echo  1. حمّل Node.js LTS من: https://nodejs.org
    echo  2. ثبّته واختر "Add to PATH"
    echo  3. أعد تشغيل الكمبيوتر
    echo  4. شغّل هذا الملف مرة ثانية
    echo.
    pause
    exit /b 1
)

echo  Node: 
node -v
echo.

if not exist "server\index.js" (
    echo  [خطأ] مجلد server غير موجود!
    echo  تأكد انك فك الضغط في المجلد الصحيح
    echo  لازم يكون فيه: index.html + مجلد server
    echo.
    pause
    exit /b 1
)

cd server

echo  تثبيت الحزم (اول مرة قد تاخذ دقيقة)...
call npm install
if errorlevel 1 (
    echo.
    echo  [خطأ] فشل npm install
    echo  تأكد من اتصال الانترنت وجرب مرة ثانية
    echo.
    pause
    exit /b 1
)

echo.
echo  تشغيل السيرفر على http://localhost:3000
echo  لا تسكر هذه النافذة طالما تبي تستخدم الموقع!
echo.

start "" "http://localhost:3000/index.html"

node index.js
if errorlevel 1 (
    echo.
    echo  [خطأ] السيرفر توقف — ربما المنفذ 3000 مستخدم
    echo  جرب اغلاق البرامج الثانية او اعد تشغيل الجهاز
    echo.
)

pause
