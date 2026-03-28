// ============================================================
// WINE PRO APP - Backend API (Node.js / Express)
// ============================================================

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');
const pdfParse = require('pdf-parse');
const Anthropic = require('@anthropic-ai/sdk');
const { createWineAgent } = require('./ai-agent');
const webpush = require('web-push');
const cron = require('node-cron');
const nodemailer = require('nodemailer');
const Imap = require('imap');
const { simpleParser } = require('mailparser');
require('dotenv').config();

const app = express();
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',') || '*' }));
app.use(express.json({ limit: '50mb' }));

// ============================================================
// CLIENTS
// ============================================================

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

const wineAgent = createWineAgent(anthropic, supabase);

// Upload multer dédié à l'agent (PDF + fichiers texte, 20 Mo max)
const agentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'text/plain', 'text/csv'];
    cb(null, allowed.includes(file.mimetype));
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

// ============================================================
// MIDDLEWARE AUTH
// ============================================================

async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Token manquant' });

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return res.status(401).json({ error: 'Token invalide' });

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  req.user = { ...user, profile };
  next();
}

async function requireAdmin(req, res, next) {
  await requireAuth(req, res, () => {
    if (req.user.profile?.role !== 'admin') {
      return res.status(403).json({ error: 'Accès administrateur requis' });
    }
    next();
  });
}

// ============================================================
// ROUTES - AUTHENTIFICATION
// ============================================================

// Inscription
app.post('/api/auth/register', async (req, res) => {
  const { email, password, full_name, company_name, phone, siret, address, city, postal_code, latitude, longitude } = req.body;

  const { data, error } = await supabase.auth.admin.createUser({
    email, password,
    email_confirm: true,
    user_metadata: { full_name, company_name }
  });

  if (error) return res.status(400).json({ error: error.message });

  await supabase.from('profiles').upsert({
    id: data.user.id,
    email, full_name, company_name, phone, siret,
    address, city, postal_code, latitude, longitude
  });

  res.json({ message: 'Compte créé avec succès', user_id: data.user.id });
});

// Connexion
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return res.status(401).json({ error: 'Identifiants incorrects' });
  res.json(data);
});

// Profil
app.get('/api/auth/profile', requireAuth, async (req, res) => {
  res.json(req.user.profile);
});

app.put('/api/auth/profile', requireAuth, async (req, res) => {
  const { full_name, phone, company_name, address, city, postal_code, latitude, longitude, push_token, notify_promotions, notify_invoices, notify_events } = req.body;

  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name, phone, company_name, address, city, postal_code, latitude, longitude, push_token, notify_promotions, notify_invoices, notify_events, updated_at: new Date().toISOString() })
    .eq('id', req.user.id)
    .select()
    .single();

  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// ============================================================
// ROUTES - CATALOGUE PRODUITS
// ============================================================

app.get('/api/products', requireAuth, async (req, res) => {
  const { search, region_id, type_id, min_price, max_price, vintage, page = 1, limit = 20, sort = 'name' } = req.query;
  const offset = (page - 1) * limit;

  let query = supabase
    .from('products')
    .select(`
      *,
      region:wine_regions(id, name, country),
      type:wine_types(id, name, color)
    `, { count: 'exact' })
    .eq('is_available', true);

  if (search) {
    query = query.or(`name.ilike.%${search}%,producer.ilike.%${search}%,description.ilike.%${search}%`);
  }
  if (region_id) query = query.eq('region_id', region_id);
  if (type_id) query = query.eq('type_id', type_id);
  if (min_price) query = query.gte('price_ht', min_price);
  if (max_price) query = query.lte('price_ht', max_price);
  if (vintage) query = query.eq('vintage', vintage);

  const sortMap = { name: 'name', price_asc: 'price_ht', price_desc: 'price_ht.desc', newest: 'created_at.desc' };
  query = query.order(sortMap[sort] || 'name');
  query = query.range(offset, offset + parseInt(limit) - 1);

  const { data, error, count } = await query;
  if (error) return res.status(500).json({ error: error.message });

  res.json({
    products: data,
    total: count,
    page: parseInt(page),
    total_pages: Math.ceil(count / limit)
  });
});

app.get('/api/products/:id', requireAuth, async (req, res) => {
  const { data, error } = await supabase
    .from('products')
    .select(`*, region:wine_regions(*), type:wine_types(*)`)
    .eq('id', req.params.id)
    .single();

  if (error) return res.status(404).json({ error: 'Produit introuvable' });

  // Enregistrer la vue pour les suggestions
  await supabase.from('product_views').insert({
    user_id: req.user.id,
    product_id: req.params.id
  });

  res.json(data);
});

// Suggestions personnalisées basées sur l'historique
app.get('/api/products/suggestions/personal', requireAuth, async (req, res) => {
  const { data: views } = await supabase
    .from('product_views')
    .select('product_id, products(region_id, type_id)')
    .eq('user_id', req.user.id)
    .order('viewed_at', { ascending: false })
    .limit(20);

  if (!views || views.length === 0) {
    const { data } = await supabase.from('products').select('*, region:wine_regions(*), type:wine_types(*)').eq('is_featured', true).limit(10);
    return res.json(data);
  }

  const regionIds = [...new Set(views.map(v => v.products?.region_id).filter(Boolean))];
  const typeIds = [...new Set(views.map(v => v.products?.type_id).filter(Boolean))];
  const viewedIds = views.map(v => v.product_id);

  const { data } = await supabase
    .from('products')
    .select('*, region:wine_regions(*), type:wine_types(*)')
    .or(`region_id.in.(${regionIds.join(',')}),type_id.in.(${typeIds.join(',')})`)
    .not('id', 'in', `(${viewedIds.join(',')})`)
    .eq('is_available', true)
    .limit(10);

  res.json(data || []);
});

// Régions et types (pour les filtres)
app.get('/api/filters', requireAuth, async (req, res) => {
  const [regions, types] = await Promise.all([
    supabase.from('wine_regions').select('*').order('name'),
    supabase.from('wine_types').select('*').order('name')
  ]);
  res.json({ regions: regions.data, types: types.data });
});

// ============================================================
// ROUTES - FAVORIS
// ============================================================

app.get('/api/favorites', requireAuth, async (req, res) => {
  const { data, error } = await supabase
    .from('favorites')
    .select('*, product:products(*, region:wine_regions(*), type:wine_types(*))')
    .eq('user_id', req.user.id);
  res.json(data || []);
});

app.post('/api/favorites/:productId', requireAuth, async (req, res) => {
  const { data, error } = await supabase
    .from('favorites')
    .insert({ user_id: req.user.id, product_id: req.params.productId })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

app.delete('/api/favorites/:productId', requireAuth, async (req, res) => {
  await supabase.from('favorites').delete()
    .eq('user_id', req.user.id)
    .eq('product_id', req.params.productId);
  res.json({ success: true });
});

// ============================================================
// ROUTES - COMMANDES
// ============================================================

app.get('/api/orders', requireAuth, async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let query = supabase
    .from('orders')
    .select('*, items:order_items(*, product:products(name, image_url))', { count: 'exact' });

  if (req.user.profile.role !== 'admin') {
    query = query.eq('user_id', req.user.id);
  }

  const { data, error, count } = await query
    .order('ordered_at', { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  res.json({ orders: data, total: count });
});

app.post('/api/orders', requireAuth, async (req, res) => {
  const { items, delivery_address, delivery_latitude, delivery_longitude, notes } = req.body;

  // Vérifier les doublons par zone géographique
  if (delivery_latitude && delivery_longitude) {
    const { data: isDuplicate } = await supabase.rpc('check_zone_duplicate', {
      p_user_id: req.user.id,
      p_latitude: delivery_latitude,
      p_longitude: delivery_longitude,
      p_radius_km: 5
    });

    if (isDuplicate) {
      return res.status(409).json({
        error: 'Une commande récente existe déjà dans cette zone géographique',
        code: 'ZONE_DUPLICATE'
      });
    }
  }

  // Calculer les totaux avec tarifs dégressifs
  let subtotal_ht = 0;
  const processedItems = [];

  for (const item of items) {
    const { data: product } = await supabase.from('products').select('*').eq('id', item.product_id).single();
    if (!product) continue;

    let unit_price = product.price_ht;
    let discount_percent = 0;

    // Tarifs dégressifs
    if (item.quantity >= 24 && product.price_case) { unit_price = product.price_case; discount_percent = ((product.price_ht - product.price_case) / product.price_ht) * 100; }
    else if (item.quantity >= 12 && product.price_12bottles) { unit_price = product.price_12bottles; discount_percent = ((product.price_ht - product.price_12bottles) / product.price_ht) * 100; }
    else if (item.quantity >= 6 && product.price_6bottles) { unit_price = product.price_6bottles; discount_percent = ((product.price_ht - product.price_6bottles) / product.price_ht) * 100; }

    const line_total_ht = unit_price * item.quantity;
    subtotal_ht += line_total_ht;

    processedItems.push({
      product_id: item.product_id,
      product_name: product.name,
      product_sku: product.sku,
      quantity: item.quantity,
      unit_price_ht: unit_price,
      discount_percent,
      line_total_ht
    });
  }

  // Franco de port
  const francoThreshold = parseFloat(req.user.profile.franco_port_threshold || 500);
  const shipping_cost = subtotal_ht >= francoThreshold ? 0 : 25;
  const franco_applied = shipping_cost === 0;

  // TVA
  const tva_amount = subtotal_ht * 0.20;
  const total_ttc = subtotal_ht + tva_amount + shipping_cost;

  const order_number = await supabase.rpc('generate_order_number').then(r => r.data);

  const { data: order, error } = await supabase.from('orders').insert({
    order_number,
    user_id: req.user.id,
    status: 'pending',
    subtotal_ht,
    shipping_cost,
    franco_applied,
    tva_amount,
    total_ttc,
    delivery_address,
    delivery_latitude,
    delivery_longitude,
    notes
  }).select().single();

  if (error) return res.status(500).json({ error: error.message });

  await supabase.from('order_items').insert(
    processedItems.map(item => ({ ...item, order_id: order.id }))
  );

  res.json({ ...order, items: processedItems });
});

// ============================================================
// ROUTES - FACTURES
// ============================================================

app.get('/api/invoices', requireAuth, async (req, res) => {
  const { status, type = 'client', page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let query = supabase.from('invoices').select('*', { count: 'exact' }).eq('invoice_type', type);

  if (req.user.profile.role !== 'admin') {
    query = query.eq('user_id', req.user.id);
  }
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query
    .order('issued_date', { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  res.json({ invoices: data, total: count });
});

// ============================================================
// ROUTES - MESSAGERIE
// ============================================================

app.get('/api/conversations', requireAuth, async (req, res) => {
  let query = supabase.from('conversations')
    .select('*, messages(content, sent_at, is_read, sender_role)');

  if (req.user.profile.role !== 'admin') query = query.eq('user_id', req.user.id);

  const { data } = await query.order('last_message_at', { ascending: false });
  res.json(data || []);
});

app.post('/api/conversations', requireAuth, async (req, res) => {
  const { subject, first_message } = req.body;

  const { data: conv } = await supabase.from('conversations')
    .insert({ user_id: req.user.id, subject })
    .select().single();

  if (first_message) {
    await supabase.from('messages').insert({
      conversation_id: conv.id,
      sender_id: req.user.id,
      sender_role: 'client',
      content: first_message
    });
  }

  res.json(conv);
});

app.get('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  const { data } = await supabase.from('messages')
    .select('*, sender:profiles(full_name, avatar_url)')
    .eq('conversation_id', req.params.id)
    .order('sent_at');

  // Marquer comme lus
  await supabase.from('messages').update({ is_read: true })
    .eq('conversation_id', req.params.id)
    .neq('sender_id', req.user.id);

  res.json(data || []);
});

app.post('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  const { content, attachment_url, attachment_name } = req.body;

  const { data: message } = await supabase.from('messages').insert({
    conversation_id: req.params.id,
    sender_id: req.user.id,
    sender_role: req.user.profile.role,
    content, attachment_url, attachment_name
  }).select().single();

  await supabase.from('conversations').update({ last_message_at: new Date().toISOString() })
    .eq('id', req.params.id);

  res.json(message);
});

// ============================================================
// ROUTES - NOTIFICATIONS
// ============================================================

app.get('/api/notifications', requireAuth, async (req, res) => {
  const { data } = await supabase.from('notifications')
    .select('*')
    .eq('user_id', req.user.id)
    .order('sent_at', { ascending: false })
    .limit(50);
  res.json(data || []);
});

app.put('/api/notifications/:id/read', requireAuth, async (req, res) => {
  await supabase.from('notifications').update({ is_read: true })
    .eq('id', req.params.id).eq('user_id', req.user.id);
  res.json({ success: true });
});

// ============================================================
// ROUTES - IMPORT PDF (CATALOGUE)
// ============================================================

app.post('/api/admin/import/catalog', requireAdmin, upload.single('pdf'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Fichier PDF requis' });

  const { data: pdfImport } = await supabase.from('pdf_imports').insert({
    filename: req.file.originalname,
    import_type: 'catalog',
    status: 'processing',
    processed_by: req.user.id
  }).select().single();

  // Upload du PDF sur Supabase Storage
  const { data: upload } = await supabase.storage
    .from('pdf-imports')
    .upload(`catalog/${Date.now()}-${req.file.originalname}`, req.file.buffer);

  // Parser le PDF
  const pdfData = await pdfParse(req.file.buffer);

  // Utiliser Claude pour extraire les produits
  const extraction = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 8000,
    messages: [{
      role: 'user',
      content: `Tu es un expert en analyse de catalogues de vins. Extrais TOUS les produits de ce catalogue PDF et retourne un JSON valide avec cette structure exacte:
{
  "products": [
    {
      "sku": "code unique ou généré",
      "name": "nom du vin",
      "producer": "producteur/domaine",
      "region_name": "région viticole",
      "type_name": "Rouge/Blanc/Rosé/Champagne/Pétillant/Spiritueux/Liquoreux",
      "vintage": 2020,
      "description": "description",
      "tasting_notes": "notes de dégustation",
      "alcohol_degree": 13.5,
      "bottle_size": "75cl",
      "price_ht": 15.50,
      "price_6bottles": null,
      "price_12bottles": null,
      "price_case": null
    }
  ]
}

Texte du PDF:
${pdfData.text.substring(0, 15000)}`
    }]
  });

  let products = [];
  try {
    const jsonMatch = extraction.content[0].text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch[0]);
    products = parsed.products || [];
  } catch (e) {
    await supabase.from('pdf_imports').update({ status: 'failed', error_message: 'Extraction JSON échouée' }).eq('id', pdfImport.id);
    return res.status(500).json({ error: 'Impossible de parser les produits du PDF' });
  }

  // Insérer les produits
  let imported = 0, errors = 0;
  for (const product of products) {
    // Trouver ou créer la région
    let region_id = null;
    if (product.region_name) {
      const { data: region } = await supabase.from('wine_regions')
        .select('id').eq('name', product.region_name).single();
      if (region) region_id = region.id;
      else {
        const { data: newRegion } = await supabase.from('wine_regions')
          .insert({ name: product.region_name }).select().single();
        region_id = newRegion?.id;
      }
    }

    // Trouver le type
    let type_id = null;
    if (product.type_name) {
      const { data: type } = await supabase.from('wine_types')
        .select('id').eq('name', product.type_name).single();
      type_id = type?.id;
    }

    const { error } = await supabase.from('products').upsert({
      ...product,
      region_id,
      type_id,
      pdf_source: req.file.originalname,
      region_name: undefined,
      type_name: undefined
    }, { onConflict: 'sku' });

    if (error) errors++;
    else imported++;
  }

  await supabase.from('pdf_imports').update({
    status: 'completed',
    result_summary: { total: products.length, imported, errors },
    completed_at: new Date().toISOString()
  }).eq('id', pdfImport.id);

  res.json({ success: true, imported, errors, total: products.length });
});

// ============================================================
// ROUTES - IMPORT PDF (FACTURES)
// ============================================================

app.post('/api/admin/import/invoice', requireAdmin, upload.single('pdf'), async (req, res) => {
  const { user_id, invoice_type = 'client' } = req.body;
  if (!req.file) return res.status(400).json({ error: 'PDF requis' });

  const pdfData = await pdfParse(req.file.buffer);

  // Upload Storage
  const filePath = `invoices/${invoice_type}/${Date.now()}-${req.file.originalname}`;
  await supabase.storage.from('invoices').upload(filePath, req.file.buffer);
  const { data: { publicUrl } } = supabase.storage.from('invoices').getPublicUrl(filePath);

  // Extraction IA
  const extraction = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 4000,
    messages: [{
      role: 'user',
      content: `Extrais les informations de cette facture et retourne UNIQUEMENT un JSON valide:
{
  "invoice_number": "numéro de facture",
  "issued_date": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD ou null",
  "amount_ht": 1250.00,
  "amount_ttc": 1500.00,
  "supplier_name": "nom fournisseur si applicable",
  "items": [
    {
      "product_name": "nom produit",
      "quantity": 6,
      "unit_price": 15.50,
      "total": 93.00
    }
  ]
}

Texte de la facture:
${pdfData.text.substring(0, 8000)}`
    }]
  });

  let invoiceData = {};
  let items = [];
  try {
    const jsonMatch = extraction.content[0].text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch[0]);
    invoiceData = parsed;
    items = parsed.items || [];
  } catch (e) {
    return res.status(500).json({ error: 'Extraction facture échouée' });
  }

  // Créer la facture
  const { data: invoice } = await supabase.from('invoices').insert({
    invoice_number: invoiceData.invoice_number || `INV-${Date.now()}`,
    user_id: user_id || null,
    amount_ht: invoiceData.amount_ht,
    amount_ttc: invoiceData.amount_ttc,
    issued_date: invoiceData.issued_date,
    due_date: invoiceData.due_date,
    status: 'open',
    pdf_url: publicUrl,
    pdf_filename: req.file.originalname,
    invoice_type,
    supplier_name: invoiceData.supplier_name,
    auto_extracted: true,
    extraction_confidence: 85
  }).select().single();

  // Si facture client, mettre à jour l'historique commandes
  if (user_id && items.length > 0 && invoice_type === 'client') {
    await updateOrderHistoryFromInvoice(user_id, invoice.id, items, invoiceData);
  }

  // Programmer notification si date d'échéance
  if (invoiceData.due_date && user_id) {
    await scheduleInvoiceNotifications(user_id, invoice.id, invoiceData.due_date);
  }

  res.json({ invoice, extracted_items: items.length });
});

// Mise à jour historique commandes depuis facture
async function updateOrderHistoryFromInvoice(user_id, invoice_id, items, invoiceData) {
  const order_number = await supabase.rpc('generate_order_number').then(r => r.data);

  const { data: order } = await supabase.from('orders').insert({
    order_number,
    user_id,
    status: 'delivered',
    subtotal_ht: invoiceData.amount_ht,
    total_ttc: invoiceData.amount_ttc,
    source: 'pdf_import',
    ordered_at: invoiceData.issued_date
  }).select().single();

  for (const item of items) {
    const { data: product } = await supabase.from('products')
      .select('id').ilike('name', `%${item.product_name}%`).single();

    await supabase.from('order_items').insert({
      order_id: order.id,
      product_id: product?.id || null,
      product_name: item.product_name,
      quantity: item.quantity,
      unit_price_ht: item.unit_price,
      line_total_ht: item.total
    });
  }
}

// Programmer les notifications de factures
async function scheduleInvoiceNotifications(user_id, invoice_id, due_date) {
  const dueDate = new Date(due_date);
  const today = new Date();
  const daysUntilDue = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));

  const notifications = [];

  if (daysUntilDue > 0) {
    notifications.push({
      user_id, type: 'invoice_open',
      title: 'Facture ouverte',
      body: `Votre facture est due dans ${daysUntilDue} jour${daysUntilDue > 1 ? 's' : ''}`,
      data: { invoice_id, due_date }
    });
  } else if (daysUntilDue === 0) {
    notifications.push({
      user_id, type: 'invoice_due',
      title: 'Facture échue aujourd\'hui',
      body: 'Votre facture arrive à échéance aujourd\'hui',
      data: { invoice_id }
    });
  } else {
    notifications.push({
      user_id, type: 'invoice_overdue',
      title: 'Facture en retard',
      body: `Votre facture est en retard de ${Math.abs(daysUntilDue)} jour${Math.abs(daysUntilDue) > 1 ? 's' : ''}`,
      data: { invoice_id }
    });
  }

  await supabase.from('notifications').insert(notifications);
}

// ============================================================
// TÂCHES PLANIFIÉES (CRON)
// ============================================================

// Vérification des factures échues - tous les jours à 8h
cron.schedule('0 8 * * *', async () => {
  console.log('Vérification des factures échues...');
  await supabase.rpc('update_overdue_invoices');

  // Notifications pour factures échues
  const { data: overdueInvoices } = await supabase
    .from('invoices')
    .select('*, profile:profiles(push_token, notify_invoices)')
    .eq('status', 'overdue')
    .not('user_id', 'is', null);

  for (const invoice of overdueInvoices || []) {
    if (invoice.profile?.notify_invoices) {
      await supabase.from('notifications').insert({
        user_id: invoice.user_id,
        type: 'invoice_overdue',
        title: '⚠️ Facture en retard',
        body: `La facture ${invoice.invoice_number} est en retard de paiement`,
        data: { invoice_id: invoice.id }
      });
    }
  }

  // Rappel J-3 avant échéance
  const threeDaysFromNow = new Date();
  threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);
  const dateStr = threeDaysFromNow.toISOString().split('T')[0];

  const { data: upcomingInvoices } = await supabase
    .from('invoices')
    .select('*, profile:profiles(notify_invoices)')
    .eq('status', 'open')
    .eq('due_date', dateStr);

  for (const invoice of upcomingInvoices || []) {
    if (invoice.profile?.notify_invoices) {
      await supabase.from('notifications').insert({
        user_id: invoice.user_id,
        type: 'invoice_due',
        title: '📅 Facture bientôt due',
        body: `La facture ${invoice.invoice_number} arrive à échéance dans 3 jours`,
        data: { invoice_id: invoice.id }
      });
    }
  }
});

// ============================================================
// BOÎTE MAIL FOURNISSEURS - Surveillance IMAP
// ============================================================

async function watchSupplierMailbox() {
  if (!process.env.IMAP_HOST) {
    console.log('Configuration IMAP manquante, surveillance désactivée');
    return;
  }

const imap = new Imap({
  user: process.env.IMAP_USER,
  password: process.env.IMAP_PASSWORD,
  host: process.env.IMAP_HOST,
  port: 993,
  tls: true,
  tlsOptions: { rejectUnauthorized: false }
});

  imap.once('ready', () => {
    imap.openBox('INBOX', false, (err, box) => {
      if (err) return;

      imap.on('mail', async (numNewMsgs) => {
        console.log(`${numNewMsgs} nouveau(x) mail(s) fournisseur`);

        imap.search(['UNSEEN'], async (err, results) => {
          if (!results || !results.length) return;

          const fetch = imap.fetch(results, { bodies: '' });

          fetch.on('message', (msg) => {
            msg.on('body', async (stream) => {
              const parsed = await simpleParser(stream);
              const attachments = parsed.attachments?.filter(a => a.contentType === 'application/pdf') || [];

              for (const attachment of attachments) {
                await processSupplierInvoicePDF(attachment.content, attachment.filename, parsed.from?.text);
              }
            });
          });
        });
      });

      imap.idle();
    });
  });

  imap.connect();
}

async function processSupplierInvoicePDF(buffer, filename, from) {
  const pdfData = await pdfParse(buffer);
  const filePath = `invoices/supplier/${Date.now()}-${filename}`;
  await supabase.storage.from('invoices').upload(filePath, buffer);

  // Extraction IA
  const extraction = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 2000,
    messages: [{
      role: 'user',
      content: `Extrais les informations de cette facture fournisseur: {"invoice_number":"...","issued_date":"YYYY-MM-DD","due_date":"YYYY-MM-DD","amount_ht":0,"amount_ttc":0,"supplier_name":"..."}
      
Texte: ${pdfData.text.substring(0, 5000)}`
    }]
  });

  try {
    const jsonMatch = extraction.content[0].text.match(/\{[\s\S]*\}/);
    const data = JSON.parse(jsonMatch[0]);

    await supabase.from('invoices').insert({
      ...data,
      invoice_type: 'supplier',
      status: 'open',
      pdf_filename: filename,
      auto_extracted: true
    });

    // Notifier l'admin
    const { data: admins } = await supabase.from('profiles').select('id').eq('role', 'admin');
    for (const admin of admins || []) {
      await supabase.from('notifications').insert({
        user_id: admin.id,
        type: 'system',
        title: '📬 Nouvelle facture fournisseur',
        body: `Facture de ${data.supplier_name || from} reçue - Échéance: ${data.due_date || 'Non précisée'}`,
        data: { supplier_name: data.supplier_name, due_date: data.due_date }
      });
    }
  } catch (e) {
    console.error('Erreur extraction facture fournisseur:', e);
  }
}

// ============================================================
// ROUTES - GÉOLOCALISATION
// ============================================================

app.post('/api/geo/check-zone', requireAuth, async (req, res) => {
  const { latitude, longitude } = req.body;

  const { data: isDuplicate } = await supabase.rpc('check_zone_duplicate', {
    p_user_id: req.user.id,
    p_latitude: latitude,
    p_longitude: longitude,
    p_radius_km: 5
  });

  res.json({ has_duplicate: isDuplicate });
});

// ============================================================
// ROUTES - AGENT IA (VINCENT - SOMMELIER VIRTUEL)
// ============================================================

// POST /api/agent/chat
// Multipart: champ 'file' (PDF/TXT, optionnel) + champ 'message' (texte)
// Retourne : { response, timestamp }
app.post('/api/agent/chat', requireAuth, agentUpload.single('file'), async (req, res) => {
  const message = req.body.message?.trim();
  if (!message) return res.status(400).json({ error: 'Le champ "message" est requis' });

  const isAdmin = req.user.profile?.role === 'admin';
  let fullMessage  = message;   // Texte complet envoyé à Claude (peut inclure le contenu du doc)
  let displayText  = message;   // Texte court affiché dans le chat mobile
  let fileName     = null;

  // ── Traitement du document joint ────────────────────────
  if (req.file) {
    fileName = req.file.originalname;
    let docText = '';

    try {
      if (req.file.mimetype === 'application/pdf') {
        const pdfParse = require('pdf-parse');
        const pdfData  = await pdfParse(req.file.buffer);
        docText = pdfData.text;
      } else {
        // Fichier texte/CSV
        docText = req.file.buffer.toString('utf-8');
      }
    } catch (err) {
      console.error('Erreur extraction document:', err);
      return res.status(422).json({ error: 'Impossible de lire ce fichier. Seuls les PDF et fichiers texte sont acceptés.' });
    }

    const truncated = docText.length > 20000 ? docText.substring(0, 20000) + '\n\n[... document tronqué ...]' : docText;
    fullMessage = `${message}\n\n[Document joint : ${fileName}]\n\n${truncated}`;
    displayText = `${message} 📎 ${fileName}`;
  }

  try {
    const result = await wineAgent.chat(
      fullMessage,
      req.user.id,
      req.user.profile,
      isAdmin,
      displayText
    );
    res.json({ response: result.message, timestamp: result.timestamp, fileName });
  } catch (err) {
    console.error('Erreur agent IA:', err);
    res.status(500).json({ error: 'Erreur lors de la communication avec l\'agent IA' });
  }
});

// GET /api/agent/session
// Retourne l'historique de chat affichable (chat_history)
app.get('/api/agent/session', requireAuth, async (req, res) => {
  try {
    const { chatHistory } = await wineAgent.getSession(req.user.id);
    res.json({ chat_history: chatHistory });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/agent/session
// Efface la session (repart de zéro)
app.delete('/api/agent/session', requireAuth, async (req, res) => {
  try {
    await wineAgent.resetSession(req.user.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// ROUTES - PROMOTIONS
// ============================================================

app.get('/api/promotions', requireAuth, async (req, res) => {
  const { data } = await supabase
    .from('promotions')
    .select('*')
    .eq('is_active', true)
    .or(`valid_until.is.null,valid_until.gte.${new Date().toISOString()}`)
    .order('created_at', { ascending: false });
  res.json(data || []);
});

// Envoyer une notification promotionnelle (admin)
app.post('/api/admin/notifications/broadcast', requireAdmin, async (req, res) => {
  const { title, body, type = 'promotion', user_ids, data: notifData } = req.body;

  let targetUsers = user_ids;
  if (!targetUsers) {
    const { data: profiles } = await supabase.from('profiles')
      .select('id').eq('notify_promotions', true).eq('is_active', true);
    targetUsers = profiles.map(p => p.id);
  }

  const notifications = targetUsers.map(user_id => ({
    user_id, type, title, body, data: notifData
  }));

  await supabase.from('notifications').insert(notifications);
  res.json({ sent: notifications.length });
});

// ============================================================
// DÉMARRAGE
// ============================================================

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🍷 Wine Pro API démarrée sur le port ${PORT}`);
  watchSupplierMailbox();
});

module.exports = app;
