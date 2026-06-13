@echo off
chcp 65001 >nul
title Novara - إعداد Supabase
cd /d "%~dp0server"

echo.
echo  ============================================
echo    إعداد Supabase لـ Novara
echo  ============================================
echo.

if not exist ".env" (
    copy .env.example .env >nul
    echo  تم إنشاء ملف .env
    echo.
    echo  افتح Supabase: Project Settings ^> API
    echo  انسخ Project URL و service_role key
    echo.
    notepad .env
    echo.
    echo  بعد ما تحفظ .env اضغط Enter...
    pause >nul
)

echo  تثبيت الحزم...
call npm install
if errorlevel 1 (
    echo  فشل npm install
    pause
    exit /b 1
)

echo.
echo  اختبار الاتصال وإضافة البيانات التجريبية...
node seed-supabase.js
if errorlevel 1 (
    echo.
    echo  [خطأ] تأكد من SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في .env
    pause
    exit /b 1
)

echo.
echo  ============================================
echo    تم! شغّل START-NOVARA.bat الآن
echo    السيرفر سيستخدم Supabase تلقائياً
echo  ============================================
echo.
pause
