import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('\n❌ Ошибка: Не найден GEMINI_API_KEY в файле .env');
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

const PUBLIC_JSON = path.resolve('public/data/products.json');
const SRC_JSON = path.resolve('src/data/products.json');

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function imageToBase64(url) {
  const thumbUrl = url.includes('/upload/') 
    ? url.replace('/upload/', '/upload/f_jpg,w_400,q_75/') 
    : url;
  
  const res = await fetch(thumbUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = await res.arrayBuffer();
  return Buffer.from(buffer).toString('base64');
}

async function tagBatchWithRetry(items, maxRetries = 3) {
  // Параллельно скачиваем все картинки пачки
  const imagesData = await Promise.all(
    items.map(async (p) => {
      const img = p.images?.[0] || p.image;
      if (!img) return null;
      try {
        const b64 = await imageToBase64(img);
        return { id: p.id, title: p.title, category: p.category, b64 };
      } catch (e) {
        console.warn(`   ⚠️ Не удалось загрузить фото для ID ${p.id}: ${e.message}`);
        return null;
      }
    })
  );

  const parts = [];

  parts.push({
    text: `Ты — эксперт по историческим костюмам и одежде.
Для каждого товара определи 1 или 2 доминирующих цвета САМОГО ИЗДЕЛИЯ строго из списка: ${COLOR_PALETTE.join(', ')}.
Правила:
1. ИГНОРИРУЙ фон студии, пол, стены, лицо и тело модели.
2. Если товар — аксессуар, накидка, обувь или головной убор, определи цвет именно аксессуара, а не платья/одежды модели под ним.
3. Верни строго валидный JSON-объект, где ключи — это строковые ID товаров, а значения — массив из 1-2 цветов.
Пример:
{"101": ["синий", "золотой"], "102": ["черный"]}`
  });

  for (const item of imagesData) {
    if (!item) continue;
    parts.push({
      text: `Товар ID: "${item.id}", Название: "${item.title}", Категория: "${item.category}"`
    });
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: item.b64
      }
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1
          }
        })
      });

      if (response.status === 429 || response.status === 503) {
        console.warn(`   ⏳ Rate limit / busy (${response.status}), пауза 12 сек...`);
        await sleep(12000);
        continue;
      }

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini API ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '{}';
      return JSON.parse(text);
    } catch (err) {
      if (attempt === maxRetries) throw err;
      console.warn(`   ⚠️ Ошибка попытки ${attempt}: ${err.message}. Повтор...`);
      await sleep(3000);
    }
  }
  return {};
}

function saveDatabase(products) {
  const jsonStr = JSON.stringify(products, null, 4);
  fs.writeFileSync(PUBLIC_JSON, jsonStr, 'utf-8');
  fs.writeFileSync(SRC_JSON, jsonStr, 'utf-8');
}

async function main() {
  const products = JSON.parse(fs.readFileSync(PUBLIC_JSON, 'utf-8'));
  const total = products.length;

  const pending = products.filter(p => !p.colors || !Array.isArray(p.colors) || p.colors.length === 0);
  let processedCount = total - pending.length;

  console.log(`\n🚀 Ускоренная авто-разметка цветов (batch: 8, parallel download)`);
  console.log(`📦 Всего товаров: ${total}`);
  console.log(`✅ Уже размечено: ${processedCount}`);
  console.log(`⏳ Осталось: ${pending.length}\n`);

  if (pending.length === 0) {
    console.log('🎉 Все товары уже имеют разметку цветов!');
    return;
  }

  const BATCH_SIZE = 8;
  const startTime = Date.now();

  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const batch = pending.slice(i, i + BATCH_SIZE);
    const t0 = Date.now();

    try {
      const results = await tagBatchWithRetry(batch);

      for (const item of batch) {
        const detected = results[String(item.id)] || results[item.id] || [];
        const validColors = detected.filter(c => COLOR_PALETTE.includes(c.toLowerCase()));
        item.colors = validColors.length > 0 ? validColors : ['бежевый'];
        processedCount++;
      }

      saveDatabase(products);

      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      const percent = Math.round((processedCount / total) * 100);
      console.log(`[${processedCount}/${total}] (${percent}%) Обработана пачка из ${batch.length} шт. за ${elapsed}s`);

      // Небольшая пауза для удержания лимита
      await sleep(1500);
    } catch (err) {
      console.error(`\n❌ Критическая ошибка: ${err.message}`);
      console.log('💾 Промежуточный прогресс сохранён.');
      break;
    }
  }

  const totalTime = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log(`\n✨ Завершено! Размечено: ${processedCount}/${total} за ${totalTime} мин.`);
}

main();
