# Nyxelle AI AI (Gemini)

Streaming chat, auto long-term memory, tasks/notes, Bangla voice, APK build.

## Termux
```
pkg install nodejs -y
cp .env.example .env && nano .env   # GEMINI_API_KEY boshao
npm start
```
Chrome: http://127.0.0.1:3000

## APK (GitHub Actions)
Repo te push koro, Actions tab > Build APK > artifact `nyxelle-ai-apk` download.
APK er Settings > Server URL e backend address dao (Termux: http://127.0.0.1:3000, hosted: https://...).
Hosted korle `.env` e APP_TOKEN set koro, app Settings e same token dao.
Note: Android WebView te SpeechRecognition nai, APK te mic auto hide hoy.
