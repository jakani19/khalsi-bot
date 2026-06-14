const express = require('express');
const twilio = require('twilio');
const admin = require('firebase-admin');
const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ======= CONFIGURATION =======
const TWILIO_SID   = 'ACa8c928adb31e5981a174e2f18db9bcc5';
const TWILIO_TOKEN = 'a865389079f915f2e8beea71c7f74916';
const TWILIO_WA    = 'whatsapp:+14155238886';
const STORE_NAME   = 'Librairie Khalsi';
const DB_URL       = 'https://khalsi-librairie-default-rtdb.firebaseio.com';

// Firebase Admin
admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  databaseURL: DB_URL
});
const db = admin.database();
const client = twilio(TWILIO_SID, TWILIO_TOKEN);

// ======= ENVOYER MESSAGE =======
async function sendWA(to, message) {
  await client.messages.create({
    from: TWILIO_WA,
    to: `whatsapp:${to}`,
    body: message
  });
}

// ======= RECHERCHE DANS FIREBASE =======
async function searchProduct(query) {
  const q = query.toLowerCase().trim();
  const snapshot = await db.ref('khalsi').once('value');
  const data = snapshot.val();
  if (!data) return null;

  const books = data.books || [];
  const papeterie = data.papeterie || [];
  const all = [...books, ...papeterie];

  return all.find(item =>
    (item.title  || '').toLowerCase().includes(q) ||
    (item.isbn   || '').toLowerCase().includes(q) ||
    (item.author || '').toLowerCase().includes(q)
  );
}

// ======= WEBHOOK - رسائل واردة من الزبائن =======
app.post('/webhook', async (req, res) => {
  const msg  = (req.body.Body || '').trim();
  const twiml = new twilio.twiml.MessagingResponse();

  if (!msg) {
    twiml.message(`مرحباً بك في ${STORE_NAME}! 📚\nأرسل اسم الكتاب أو ISBN للبحث عنه.`);
    return res.type('text/xml').send(twiml.toString());
  }

  try {
    const product = await searchProduct(msg);
    if (product) {
      const stock = product.stock || 0;
      const stockText = stock > 0
        ? `✅ متوفر — ${stock} نسخة`
        : '❌ غير متوفر حالياً';
      const reply =
        `📚 *${STORE_NAME}*\n\n` +
        `*${product.title}*\n` +
        (product.author ? `✍️ ${product.author}\n` : '') +
        (product.isbn   ? `🔢 ISBN: ${product.isbn}\n` : '') +
        `💰 السعر: ${product.price} MAD\n` +
        `📦 المخزون: ${stockText}`;
      twiml.message(reply);
    } else {
      twiml.message(
        `🔍 لم نجد "${msg}" في مخزوننا.\n\n` +
        `تأكد من الاسم أو ISBN وأعد المحاولة.\n` +
        `📞 للمزيد تواصل مع ${STORE_NAME}`
      );
    }
  } catch(e) {
    twiml.message('حدث خطأ، حاول مجدداً.');
  }

  res.type('text/xml').send(twiml.toString());
});

// ======= إرسال إشعار من التطبيق =======
app.post('/notify', async (req, res) => {
  const { to, title, price, stock } = req.body;
  if (!to || !title) return res.status(400).json({ error: 'missing params' });

  const msg =
    `📚 *${STORE_NAME}*\n\n` +
    `✅ البشرى! الكتاب الذي طلبته وصل:\n\n` +
    `*${title}*\n` +
    `💰 السعر: ${price} MAD\n` +
    `📦 المخزون: ${stock} نسخة\n\n` +
    `تفضل بزيارتنا قريباً! 🎉`;

  try {
    await sendWA(to, msg);
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/', (req, res) => res.send('Khalsi Bot ✅ Running'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bot running on port ${PORT}`));
