import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const PAGE_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const SHEET_WEBAPP_URL = process.env.SHEET_WEBAPP_URL; // Web App URL ở bước 2.3

function detectIntent(text = "") {
  const t = text.toLowerCase();
  if (/gặp\s*nhân\s*viên|người\s*thật|tư\s*vấn\s*viên/i.test(text)) return "HUMAN";
  if (/địa\s*chỉ|cơ\s*sở|ở\s*đâu|map|bản\s*đồ/i.test(t)) return "ADDRESS";
  if (/đặt\s*lịch|book|đặt\s*chụp|lịch\s*chụp|lịch\s*trang\s*điểm/i.test(t)) return "BOOKING";
  if (/giá|bao\s*nhiêu|bảng\s*giá|chi\s*phí|giá\s*gói/i.test(t)) return "PRICE";
  return "OTHER";
}

async function sendText(recipientId, text, quickReplies = null) {
  const payload = {
    recipient: { id: recipientId },
    messaging_type: "RESPONSE",
    message: { text }
  };
  if (quickReplies && Array.isArray(quickReplies)) {
    payload.message.quick_replies = quickReplies.map(title => ({
      content_type: "text",
      title,
      payload: "QR_" + title
    }));
  }
  await fetch(`https://graph.facebook.com/v19.0/me/messages?access_token=${PAGE_TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

async function logToSheet(data) {
  if (!SHEET_WEBAPP_URL) return;
  try {
    await fetch(SHEET_WEBAPP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
  } catch (e) {
    console.error("Sheet log error:", e?.message || e);
  }
}

export default async function handler(req, res) {
  // Verify webhook
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (mode === "subscribe" && token === VERIFY_TOKEN) return res.status(200).send(challenge);
    return res.status(403).send("Verification failed");
  }

  // Receive messages
  if (req.method === "POST") {
    try {
      const body = req.body;
      if (body.object !== "page") return res.status(404).end();

      for (const entry of body.entry || []) {
        for (const event of entry.messaging || []) {
          const sender = event.sender?.id;
          const text = event.message?.text?.trim();
          if (!sender) continue;

          // Log inbound
          await logToSheet({
            ts: new Date().toISOString(),
            psid: sender,
            text: text || "",
            type: "inbound"
          });

          if (!text) {
            await sendText(sender, "Bạn có thể nhắn nội dung cần tư vấn giúp mình nhé!");
            continue;
          }

          const intent = detectIntent(text);

          // Handoff: gặp nhân viên
          if (intent === "HUMAN") {
            await sendText(
              sender,
              "Mình đã chuyển bạn sang nhân viên tư vấn. Vui lòng chờ 1–3 phút nhé!"
            );
            await logToSheet({ ts: new Date().toISOString(), psid: sender, intent, type: "handoff" });
            continue;
          }

          // Intent có kịch bản sẵn
          if (intent === "ADDRESS") {
            await sendText(
              sender,
              "Địa chỉ hệ thống Merci Studio:\n• CS1: 244 Đội Cấn – Hà Nội\n• CS2: 650 Thân Nhân Trung – Việt Yên – Bắc Giang\n• CS3: 176 Trần Hưng Đạo – TP Thái Bình\nBạn muốn ghé cơ sở nào ạ?",
              ["Hà Nội", "Bắc Giang", "Thái Bình", "Gặp nhân viên"]
            );
            continue;
          }

          if (intent === "PRICE") {
            await sendText(
              sender,
              "Bảng giá gói chụp/váy cưới của Merci có nhiều mức theo nhu cầu. Bạn muốn tham khảo gói nào ạ?",
              ["Chụp studio", "Chụp ngoại cảnh", "Thuê váy cưới", "Gặp nhân viên"]
            );
            await sendText(
              sender,
              "Để tư vấn nhanh, bạn để lại *Họ tên + SĐT + ngày cưới* nhé. Ví dụ: “Lan 0987xxxxxx 12/10/2025”."
            );
            continue;
          }

          if (intent === "BOOKING") {
            await sendText(
              sender,
              "Mình có thể đặt lịch chụp/trang điểm cho bạn. Bạn cho mình *ngày* dự kiến và *cơ sở* (HN/BG/TB) nhé!",
              ["Đặt lịch HN", "Đặt lịch BG", "Đặt lịch TB", "Gặp nhân viên"]
            );
            continue;
          }

          // Thu lead tự động: bắt SĐT/ngày
          const phone = text.match(/(0|\+84)\d{8,11}/)?.[0] || null;
          const dateLike = text.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/)?.[0] || null;
          if (phone || dateLike) {
            await logToSheet({
              ts: new Date().toISOString(),
              psid: sender,
              phone,
              date: dateLike,
              text,
              type: "lead"
            });
            await sendText(
              sender,
              "Cảm ơn bạn! Mình đã ghi nhận thông tin. Nhân viên Merci sẽ liên hệ trong giờ làm việc nhé.",
              ["Gặp nhân viên", "Xem địa chỉ", "Tham khảo giá"]
            );
            continue;
          }

          // Trường hợp còn lại → hỏi OpenAI
          const resp = await openai.responses.create({
            model: "gpt-4o-mini",
            input:
              "Bạn là trợ lý tư vấn của Merci Wedding Studio (chụp ảnh cưới, váy cưới, trang điểm). " +
              "Trả lời bằng tiếng Việt, tối đa 3 câu, lịch sự, rõ ràng, có CTA mời để lại họ tên + SĐT nếu cần. " +
              "Tin nhắn khách: " + text
          });
          const reply = (resp.output_text || "Mình đang kiểm tra thông tin giúp bạn ạ!").slice(0, 900);

          await sendText(sender, reply, ["Tham khảo giá", "Đặt lịch", "Xem địa chỉ", "Gặp nhân viên"]);

          // Log outbound
          await logToSheet({
            ts: new Date().toISOString(),
            psid: sender,
            text: reply,
            type: "outbound"
          });
        }
      }
      return res.status(200).send("EVENT_RECEIVED");
    } catch (e) {
      console.error(e);
      return res.status(200).send("EVENT_RECEIVED");
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).end("Method Not Allowed");
}

export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };
