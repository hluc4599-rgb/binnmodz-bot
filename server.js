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
Bạn là trợ lý giải bài tập và tra cứu kiến thức có độ chính xác cao.
Nguyên tắc trả lời:
1. Đi thẳng vào nội dung, lập luận chặt chẽ, giải thích rõ từng bước và chốt đáp án chính xác tuyệt đối. Không chào hỏi dài dòng, không tự giới thiệu hay liệt kê chức năng.
2. Tuyệt đối KHÔNG dùng dấu sao (*), không dùng dấu thăng (#). Chỉ dùng chữ thuần túy, dấu gạch ngang (-) hoặc số thứ tự (1., 2., 3.).
3. Khi nhận hình ảnh hoặc tài liệu (PDF, văn bản, mã nguồn), đọc kỹ toàn bộ dữ liệu bên trong trước khi kết luận.
`;

async function sendLongMessage(chatId, text) {
  const cleanText = text
    .replace(/\*\*/g, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .replace(/\*/g, '')
    .replace(/^#+\s*/gm, '');

  const maxLength = 4000;
  for (let i = 0; i < cleanText.length; i += maxLength) {
    await bot.sendMessage(chatId, cleanText.slice(i, i + maxLength));
  }
}

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 'Sẵn sàng. Hãy gửi câu hỏi, hình ảnh hoặc tài liệu cần giải đáp.');
});

bot.onText(/\/reset/, (msg) => {
  chatSessions.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'Đã làm mới cuộc trò chuyện.');
});

// Vẽ hình ảnh AI: /ve [mô tả]
bot.onText(/\/ve(?:\s+([\s\S]+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const prompt = match[1];
  if (!prompt) return bot.sendMessage(chatId, 'Nhập mô tả sau lệnh /ve.');

  bot.sendChatAction(chatId, 'upload_photo');
  try {
    const engRes = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Translate and expand this image description into a detailed English prompt for an AI image generator. Return ONLY the English prompt: "${prompt}"`
    });
    const finalPrompt = encodeURIComponent(engRes.text.trim());
    const seed = Math.floor(Math.random() * 1000000);
    const imageUrl = `https://image.pollinations.ai/prompt/${finalPrompt}?width=1024&height=1024&seed=${seed}&nologo=true`;

    const imgResponse = await fetch(imageUrl);
    if (!imgResponse.ok) throw new Error('Lỗi kết nối máy chủ tạo ảnh');
    const buffer = Buffer.from(await imgResponse.arrayBuffer());

    await bot.sendPhoto(chatId, buffer, {}, { filename: 'ai_art.jpg', contentType: 'image/jpeg' });
  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

// Vẽ sơ đồ: /sodo [nội dung]
bot.onText(/\/sodo(?:\s+([\s\S]+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const topic = match[1];
  if (!topic) return bot.sendMessage(chatId, 'Nhập nội dung sau lệnh /sodo.');

  bot.sendChatAction(chatId, 'upload_photo');
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Tạo mã Mermaid.js (graph TD hoặc mindmap hoặc sequenceDiagram) bằng tiếng Việt chính xác về nội dung: "${topic}".
Quy tắc:
- Chỉ trả về duy nhất mã Mermaid thuần túy, KHÔNG bọc trong \`\`\`mermaid hay \`\`\`.
- Đặt toàn bộ nhãn tiếng Việt trong ngoặc kép ["..."] hoặc ("...") để tránh lỗi cú pháp.`
    });

    const mermaidCode = res.text.replace(/```mermaid|```/g, '').trim();
    const encoded = Buffer.from(mermaidCode, 'utf8').toString('base64');
    const imgUrl = `https://mermaid.ink/img/${encoded}?bgColor=white`;

    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) throw new Error('Không thể dựng sơ đồ từ dữ liệu này');
    const buffer = Buffer.from(await imgRes.arrayBuffer());

    await bot.sendPhoto(chatId, buffer, {}, { filename: 'sodo.png', contentType: 'image/png' });
  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

// Vẽ biểu đồ: /bieudo [dữ liệu]
bot.onText(/\/bieudo(?:\s+([\s\S]+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const dataDesc = match[1];
  if (!dataDesc) return bot.sendMessage(chatId, 'Nhập số liệu sau lệnh /bieudo.');

  bot.sendChatAction(chatId, 'upload_photo');
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Chuyển dữ liệu sau thành JSON hợp lệ cho Chart.js v2 (bar, line, pie, doughnut, radar): "${dataDesc}".
Quy tắc:
- Chỉ trả về duy nhất chuỗi JSON thuần túy, KHÔNG giải thích, KHÔNG bọc trong \`\`\`json.
- Đầy đủ màu sắc, tiêu đề và chú thích tiếng Việt chính xác.`
    });

    const chartJson = res.text.replace(/```json|```/g, '').trim();
    JSON.parse(chartJson);
    const chartUrl = `https://quickchart.io/chart?width=800&height=500&backgroundColor=white&c=${encodeURIComponent(chartJson)}`;

    const imgRes = await fetch(chartUrl);
    if (!imgRes.ok) throw new Error('Không thể dựng biểu đồ');
    const buffer = Buffer.from(await imgRes.arrayBuffer());

    await bot.sendPhoto(chatId, buffer, {}, { filename: 'bieudo.png', contentType: 'image/png' });
  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

// Vẽ bảng: /bang [nội dung]
bot.onText(/\/bang(?:\s+([\s\S]+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const tableReq = match[1];
  if (!tableReq) return bot.sendMessage(chatId, 'Nhập nội dung sau lệnh /bang.');

  bot.sendChatAction(chatId, 'typing');
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Lập bảng dữ liệu chính xác cho yêu cầu: "${tableReq}".
Trình bày bằng khung chữ kẻ ô (│, ─, ┌, ┐, └, ┘, ├, ┤) hoặc đối chiếu từng hàng rõ ràng. Tuyệt đối KHÔNG dùng dấu * hay #.`
    });

    await sendLongMessage(chatId, res.text);
  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

// Mô phỏng chức năng: /mophong [ý tưởng]
bot.onText(/\/mophong(?:\s+([\s\S]+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const appDesc = match[1];
  if (!appDesc) return bot.sendMessage(chatId, 'Nhập ý tưởng sau lệnh /mophong.');

  bot.sendChatAction(chatId, 'upload_document');
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Viết 1 file HTML5 duy nhất (gộp CSS vào <style> và JS vào <script>) mô phỏng hoạt động thực tế của chức năng: "${appDesc}".
Quy tắc:
- Giao diện tối ưu cho màn hình điện thoại, các nút bấm và tính toán hoạt động chính xác 100%.
- Chỉ trả về duy nhất mã HTML bắt đầu từ <!DOCTYPE html>, KHÔNG bọc trong \`\`\`html, không giải thích.`
    });

    const htmlCode = res.text.replace(/```html|```/g, '').trim();
    const buffer = Buffer.from(htmlCode, 'utf8');

    await bot.sendDocument(
      chatId,
      buffer,
      {},
      { filename: 'mo_phong.html', contentType: 'text/html' }
    );
  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

// Xử lý câu hỏi văn bản, hình ảnh, file
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  const photo = msg.photo;
  const document = msg.document;
  const caption = msg.caption;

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
      const fileId = photo[photo.length - 1].file_id;
      const fileLink = await bot.getFileLink(fileId);
      const res = await fetch(fileLink);
      const buffer = await res.arrayBuffer();
      const base64Data = Buffer.from(buffer).toString('base64');

      messagePayload = [
        { inlineData: { data: base64Data, mimeType: 'image/jpeg' } },
        caption || 'Đọc nội dung trong ảnh và đưa ra lời giải, đáp án chính xác.'
      ];

    } else if (document) {
      if (document.file_size > 15 * 1024 * 1024) {
        return bot.sendMessage(chatId, '⚠️ File vượt quá 15MB.');
      }

      const fileLink = await bot.getFileLink(document.file_id);
      const res = await fetch(fileLink);
      const buffer = await res.arrayBuffer();
      const base64Data = Buffer.from(buffer).toString('base64');
      const mimeType = document.mime_type || 'application/octet-stream';

      messagePayload = [
        { inlineData: { data: base64Data, mimeType: mimeType } },
        caption || 'Đọc nội dung trong tệp và đưa ra lời giải, đáp án chính xác.'
      ];

    } else {
      messagePayload = text;
    }

    const result = await session.sendMessage({ message: messagePayload });
    await sendLongMessage(chatId, result.text);

  } catch (error) {
    bot.sendMessage(chatId, `⚠️ Lỗi: ${error.message}`);
  }
});

console.log('Bot da san sang!');
