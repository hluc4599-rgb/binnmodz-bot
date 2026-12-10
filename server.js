const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

const express = require('express');
const TelegramBot = require('node-telegram-bot-api');
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.get('/', (req, res) => res.send('Binmodz Bot dang hoat dong!'));
app.listen(process.env.PORT || 3000);

const teleToken = process.env.TELEGRAM_BOT_TOKEN;
const geminiApiKey = process.env.GEMINI_API_KEY;

const bot = new TelegramBot(teleToken, {
  polling: {
    params: { timeout: 10 }
  }
});

const ai = new GoogleGenAI({ apiKey: geminiApiKey });
const chatSessions = new Map();

const SYSTEM_INSTRUCTION = `
Bạn là trợ lý ảo giải bài tập và trả lời mọi câu hỏi vạn năng.
Luôn giải thích rõ ràng, chi tiết từng bước, làm nổi bật đáp án cuối cùng.
Nếu người dùng gửi hình ảnh hoặc tài liệu (PDF, văn bản, mã nguồn...), hãy đọc kỹ toàn bộ nội dung bên trong và giải chi tiết hoặc trả lời theo yêu cầu.
`;

// Hàm hỗ trợ chia nhỏ tin nhắn nếu câu trả lời quá dài (> 4000 ký tự) để tránh lỗi Telegram
async function sendLongMessage(chatId, text) {
  const maxLength = 4000;
  for (let i = 0; i < text.length; i += maxLength) {
    await bot.sendMessage(chatId, text.slice(i, i + maxLength));
  }
}

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    'Chào bạn! Bạn có thể gửi:\n• Câu hỏi hoặc đề bài bằng chữ\n• Ảnh chụp đề bài tập\n• File tài liệu (PDF, TXT, CSV, code...)\n\nTôi sẽ đọc và giải đáp chi tiết ngay!'
  );
});

bot.onText(/\/reset/, (msg) => {
  chatSessions.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'Đã xóa trí nhớ cũ. Mời bạn gửi câu hỏi hoặc tài liệu mới!');
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  const photo = msg.photo;
  const document = msg.document;
  const caption = msg.caption;

  // Bỏ qua lệnh hệ thống hoặc tin nhắn không có chữ, ảnh hay file
  if ((text && text.startsWith('/')) || (!text && !photo && !document)) return;

  bot.sendChatAction(chatId, 'typing');

  try {
    if (!chatSessions.has(chatId)) {
      const session = ai.chats.create({
        model: 'gemini-3.5-flash-lite',
        config: { systemInstruction: SYSTEM_INSTRUCTION }
      });
      chatSessions.set(chatId, session);
    }

    const session = chatSessions.get(chatId);
    let messagePayload;

    if (photo && photo.length > 0) {
      // 1. Xử lý khi gửi hình ảnh
      const fileId = photo[photo.length - 1].file_id;
      const fileLink = await bot.getFileLink(fileId);
      const res = await fetch(fileLink);
      const buffer = await res.arrayBuffer();
      const base64Data = Buffer.from(buffer).toString('base64');

      messagePayload = [
        { inlineData: { data: base64Data, mimeType: 'image/jpeg' } },
        caption || 'Hãy đọc kỹ nội dung trong hình ảnh này và giải chi tiết hoặc trả lời đầy đủ giúp tôi.'
      ];

    } else if (document) {
      // 2. Xử lý khi gửi file (PDF, ảnh gửi dạng file gốc, TXT, code...)
      if (document.file_size > 15 * 1024 * 1024) {
        return bot.sendMessage(chatId, '⚠️ File quá lớn (tối đa 15MB). Bạn hãy nén nhỏ hoặc tách bớt trang rồi gửi lại nhé!');
      }

      const fileLink = await bot.getFileLink(document.file_id);
      const res = await fetch(fileLink);
      const buffer = await res.arrayBuffer();
      const base64Data = Buffer.from(buffer).toString('base64');
      const mimeType = document.mime_type || 'application/octet-stream';

      messagePayload = [
        { inlineData: { data: base64Data, mimeType: mimeType } },
        caption || 'Hãy đọc kỹ nội dung trong tệp đính kèm này và giải chi tiết hoặc trả lời đầy đủ giúp tôi.'
      ];

    } else {
      // 3. Xử lý tin nhắn văn bản thông thường
      messagePayload = text;
    }

    const result = await session.sendMessage({ message: messagePayload });
    await sendLongMessage(chatId, result.text);

  } catch (error) {
    console.error('Loi AI:', error);
    bot.sendMessage(chatId, `⚠️ Lỗi xử lý: ${error.message || 'Không đọc được định dạng file này'}`);
  }
});

console.log('Bot da san sang!');
