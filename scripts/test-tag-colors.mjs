import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('\n❌ Ошибка: Не найден GEMINI_API_KEY в файле .env');
  console.error('Пожалуйста, добавьте строку: GEMINI_API_KEY=ваш_ключ в файл .env\n');
  process.exit(1);
}

const COLOR_PALETTE = [
  'черный',
  'белый',
  'красный',
  'синий',
  'зеленый',
  'золотой',
  'розовый',
  'фиолетовый',
  'бежевый',
  'серый'
];

async function imageToBase64(url) {
  const thumbUrl = url.includes('/upload/') 
    ? url.replace('/upload/', '/upload/f_jpg,w_400,q_75/') 
    : url;
  
  console.log(`   [DEBUG] Загрузка картинки: ${thumbUrl}`);
  const res = await fetch(thumbUrl);
  if (!res.ok) throw new Error(`HTTP error ${res.status} при загрузке ${thumbUrl}`);
  const buffer = await res.arrayBuffer();
  console.log(`   [DEBUG] Картинка загружена, размер: ${buffer.byteLength} байт`);
  return Buffer.from(buffer).toString('base64');
}

async function detectProductColors(product) {
  const imageUrl = product.images?.[0] || product.image;
  if (!imageUrl) return [];

  const base64Data = await imageToBase64(imageUrl);

  const prompt = `Ты — эксперт по костюмам и одежде.
Товар: "${product.title}" (категория: ${product.category}).
Определи 1 или 2 доминирующих цвета ИМЕННО ЭТОГО ИЗДЕЛИЯ на фото:
1. Если товар — аксессуар, накидка, мех или обувь, определи цвет самого аксессуара, а не платья/одежды модели под ним.
2. ИГНОРИРУЙ фон студии, стены, пол, кожу и волосы модели.
3. Выбирай цвета ТОЛЬКО из этого фиксированного списка: ${COLOR_PALETTE.join(', ')}.
4. Если наряд двухцветный (например, синий с золотом или черно-красный), укажи оба цвета.
5. Ответ верни строго в виде JSON-массива строк, например: ["синий", "золотой"]. Без лишних слов и markdown.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;

  console.log(`   [DEBUG] Запрос к Gemini 3.8 Flash...`);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Data
            }
          }
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1
      }
    })
  });
  console.log(`   [DEBUG] Gemini ответил с кодом: ${response.status}`);

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '[]';
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

async function runTest() {
  const products = JSON.parse(fs.readFileSync('public/data/products.json', 'utf-8'));
  
  // Возьмем 5 разноплановых товаров из разных категорий
  const sampleIds = [124, 319, 406, 417, 1001];
  const testProducts = products.filter(p => sampleIds.includes(p.id)).slice(0, 5);

  console.log(`\n🚀 Запуск теста на ${testProducts.length} товарах...\n`);

  for (const product of testProducts) {
    const start = Date.now();
    try {
      const colors = await detectProductColors(product);
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`👗 [ID ${product.id}] ${product.title}`);
      console.log(`   Категория: ${product.category}`);
      console.log(`   Определённые цвета: ${JSON.stringify(colors)} (${elapsed}s)`);
      console.log(`   Фото: ${product.images?.[0]}\n`);
    } catch (err) {
      console.error(`❌ Ошибка на товаре ID ${product.id}:`, err.message);
    }
  }

  console.log('✅ Тест завершён.');
}

runTest();
