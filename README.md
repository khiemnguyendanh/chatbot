# Messenger + ChatGPT (Vercel)
Triển khai chatbot Facebook Messenger dùng OpenAI trên Vercel.

## Env vars
- OPENAI_API_KEY
- PAGE_ACCESS_TOKEN
- VERIFY_TOKEN
- SHEET_WEBAPP_URL (optional — Google Apps Script Web App)

## Deploy
1) Tạo project mới trên Vercel và import repo này.
2) Thêm env vars ở Project Settings.
3) Deploy → nhận URL: https://<project>.vercel.app
4) Meta for Developers → App → Messenger → Webhook:
   - Callback URL: https://<project>.vercel.app/api/webhook
   - Verify Token: (trùng VERIFY_TOKEN)
   - Subscribe: messages, messaging_postbacks
5) Tạo Page Access Token cho fanpage → dán vào Vercel.
6) Subscribe app vào page.
