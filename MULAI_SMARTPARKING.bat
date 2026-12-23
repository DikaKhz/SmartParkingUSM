@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
    echo Perlu Node.js 22.19 atau lebih baru. Unduh dari https://nodejs.org/
    goto gagal
)
node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a === 22 ? Number(b < 19) : Number(a < 22))"
if errorlevel 1 (
    echo Versi Node.js perlu diperbarui ke 22.19 atau lebih baru.
    goto gagal
)
if not exist "node_modules\aedes\package.json" (
    echo Menyiapkan pustaka MQTT. Internet diperlukan untuk pemasangan pertama.
    call npm ci --ignore-scripts --no-fund --no-audit
    if errorlevel 1 goto gagal
)
if not exist ".venv\Scripts\python.exe" (
    echo Menyiapkan Python 3.12.
    py -3.12 -m venv .venv
    if errorlevel 1 (
        echo Instal Python 3.12 64-bit dari https://www.python.org/downloads/windows/ lalu coba lagi.
        goto gagal
    )
)
".venv\Scripts\python.exe" -c "import flask, cv2, ultralytics, onnxruntime, onnx" >nul 2>nul
if errorlevel 1 (
    echo Memasang kebutuhan monitor kamera. Tunggu hingga selesai.
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    if errorlevel 1 goto gagal
)
echo.
echo [1] Demo di laptop saja
echo [2] Demo di laptop dan HP dalam satu Wi-Fi privat
choice /c 12 /n /m "Pilih 1 atau 2: "
if errorlevel 2 (
    node jalankan.mjs ".venv\Scripts\python.exe" lan
) else (
    node jalankan.mjs ".venv\Scripts\python.exe" local
)
if errorlevel 1 goto gagal
exit /b 0
:gagal
echo.
echo Kirim pesan kesalahan di atas jika perlu dibantu.
pause
exit /b 1
