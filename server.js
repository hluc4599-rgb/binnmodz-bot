const dns = require('dns');
dns.setDefaultResultOrder('ipv4first'); // Ép dùng IPv4 để sửa lỗi AggregateError trên Render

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
`;

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 'Chào bạn! Gửi đề bài tập hoặc bất kỳ câu hỏi nào vào đây để tôi giải đáp ngay nhé.');
});

bot.onText(/\/reset/, (msg) => {
  chatSessions.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'Đã xóa trí nhớ cũ. Mời bạn hỏi câu mới!');
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text || text.startsWith('/')) return;

  bot.sendChatAction(chatId, 'typing');

  try {
    if (!chatSessions.has(chatId)) {
      const session = ai.chats.create({
        model: 'gemini-2.5-flash',
        config: { systemInstruction: SYSTEM_INSTRUCTION }
      });
      chatSessions.set(chatId, session);
    }

    const result = await chatSessions.get(chatId).sendMessage({ message: text });
    bot.sendMessage(chatId, result.text);
  } catch (error) {
    console.error('Loi AI:', error);
    bot.sendMessage(chatId, `⚠️ Lỗi AI: ${error.message || 'Không kết nối được Gemini'}`);
  }
});

console.log('Bot da san sang!');
