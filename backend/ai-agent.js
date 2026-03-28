// ============================================================
// VINCENT — AGENT SOMMELIER IA (Wine Pro App)
// ============================================================
// Outils disponibles :
//   LECTURE (tous les utilisateurs)
//     - search_wines           : recherche catalogue
//     - get_wine_details       : détails d'un vin
//     - get_user_orders        : historique commandes
//     - get_promotions         : offres en cours
//     - get_wine_regions       : régions viticoles
//     - get_database_stats     : statistiques globales
//     - search_invoices        : recherche factures
//     - list_emails            : liste les emails IMAP (admin)
//     - read_email             : lit un email complet + pièces jointes (admin)
//
//   ÉCRITURE (admin uniquement)
//     - create_or_update_product   : importer / mettre à jour un produit
//     - set_product_availability   : activer / désactiver un produit
//     - create_invoice             : créer une facture
//     - update_invoice_status      : changer le statut d'une facture
//     - update_order_status        : changer le statut d'une commande

const { listEmails, readEmail, isConfigured: emailIsConfigured } = require('./email-reader');

// ============================================================
// DÉFINITIONS DES OUTILS
// ============================================================

const TOOLS_READ = [
  {
    name: 'search_wines',
    description: 'Recherche des vins dans le catalogue. Utilise cet outil pour trouver des vins selon les préférences, l\'occasion, le budget ou les caractéristiques souhaitées.',
    input_schema: {
      type: 'object',
      properties: {
        query:       { type: 'string',  description: 'Terme libre (nom, producteur, description)' },
        type_name:   { type: 'string',  description: 'Type : Rouge, Blanc, Rosé, Champagne, Pétillant, Spiritueux, Liquoreux' },
        region_name: { type: 'string',  description: 'Région viticole (ex: Bordeaux, Bourgogne, Alsace)' },
        min_price:   { type: 'number',  description: 'Prix minimum HT (€)' },
        max_price:   { type: 'number',  description: 'Prix maximum HT (€)' },
        vintage:     { type: 'integer', description: 'Millésime (ex: 2020)' },
        limit:       { type: 'integer', description: 'Nombre de résultats (défaut: 6, max: 20)' }
      }
    }
  },
  {
    name: 'get_wine_details',
    description: 'Obtient tous les détails d\'un vin par son ID : description, notes de dégustation, tarifs dégressifs, degré, taille de bouteille.',
    input_schema: {
      type: 'object',
      properties: {
        product_id: { type: 'string', description: 'ID unique du produit' }
      },
      required: ['product_id']
    }
  },
  {
    name: 'get_user_orders',
    description: 'Récupère l\'historique de commandes du client. Utile pour proposer des réassorts ou comprendre les habitudes d\'achat.',
    input_schema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', description: 'Nombre de commandes récentes (défaut: 5)' }
      }
    }
  },
  {
    name: 'get_promotions',
    description: 'Récupère les promotions et offres spéciales actuellement actives.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_wine_regions',
    description: 'Liste toutes les régions viticoles disponibles dans le catalogue avec leurs pays d\'origine.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_database_stats',
    description: 'Retourne des statistiques globales sur la base de données : nombre de produits, commandes, factures, etc. Utile pour avoir une vue d\'ensemble.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'search_invoices',
    description: 'Recherche des factures selon des critères (statut, type, période). Les administrateurs voient toutes les factures, les clients uniquement les leurs.',
    input_schema: {
      type: 'object',
      properties: {
        status:       { type: 'string',  description: 'Statut : open, paid, overdue, cancelled' },
        invoice_type: { type: 'string',  description: 'Type : client, supplier' },
        limit:        { type: 'integer', description: 'Nombre de résultats (défaut: 10)' }
      }
    }
  },
  {
    name: 'list_emails',
    description: 'Liste les emails de la boîte mail configurée sur le serveur. Réservé aux administrateurs. Permet de consulter les emails entrants (bons de commande, factures fournisseurs, demandes clients).',
    input_schema: {
      type: 'object',
      properties: {
        filter:           { type: 'string',  description: 'Filtre : all (défaut), unread, flagged' },
        sender:           { type: 'string',  description: 'Filtrer par adresse expéditeur (ex: fournisseur@domaine.fr)' },
        subject_contains: { type: 'string',  description: 'Filtrer par mot-clé dans l\'objet' },
        since:            { type: 'string',  description: 'Date minimale : date ISO, "yesterday" ou "last_week"' },
        limit:            { type: 'integer', description: 'Nombre d\'emails à retourner (défaut: 10, max: 50)' }
      }
    }
  },
  {
    name: 'read_email',
    description: 'Lit le contenu complet d\'un email par son UID (obtenu via list_emails). Extrait le texte des pièces jointes PDF et fichiers texte. Réservé aux administrateurs.',
    input_schema: {
      type: 'object',
      properties: {
        uid:          { type: 'integer', description: 'UID de l\'email (obtenu via list_emails)' },
        mark_as_read: { type: 'boolean', description: 'Marquer l\'email comme lu après lecture (défaut: false)' }
      },
      required: ['uid']
    }
  }
];

const TOOLS_WRITE = [
  {
    name: 'create_or_update_product',
    description: 'Crée ou met à jour un produit dans le catalogue (basé sur le SKU). Utilisé principalement pour importer des produits depuis un PDF de catalogue.',
    input_schema: {
      type: 'object',
      properties: {
        sku:             { type: 'string',  description: 'Code produit unique (obligatoire pour l\'upsert)' },
        name:            { type: 'string',  description: 'Nom du vin' },
        producer:        { type: 'string',  description: 'Producteur / Domaine' },
        region_name:     { type: 'string',  description: 'Nom de la région viticole' },
        type_name:       { type: 'string',  description: 'Type : Rouge, Blanc, Rosé, Champagne, Pétillant, Spiritueux, Liquoreux' },
        vintage:         { type: 'integer', description: 'Millésime' },
        description:     { type: 'string',  description: 'Description du vin' },
        tasting_notes:   { type: 'string',  description: 'Notes de dégustation' },
        alcohol_degree:  { type: 'number',  description: 'Degré d\'alcool (ex: 13.5)' },
        bottle_size:     { type: 'string',  description: 'Contenance (ex: 75cl, 150cl)' },
        price_ht:        { type: 'number',  description: 'Prix unitaire HT (€)' },
        price_6bottles:  { type: 'number',  description: 'Prix HT par bouteille à partir de 6 (€)' },
        price_12bottles: { type: 'number',  description: 'Prix HT par bouteille à partir de 12 (€)' },
        price_case:      { type: 'number',  description: 'Prix HT par bouteille pour un carton (€)' },
        is_available:    { type: 'boolean', description: 'Disponibilité (défaut: true)' }
      },
      required: ['sku', 'name', 'price_ht']
    }
  },
  {
    name: 'set_product_availability',
    description: 'Active ou désactive la disponibilité d\'un produit dans le catalogue.',
    input_schema: {
      type: 'object',
      properties: {
        product_id:   { type: 'string',  description: 'ID du produit' },
        is_available: { type: 'boolean', description: 'true = disponible, false = masqué du catalogue' }
      },
      required: ['product_id', 'is_available']
    }
  },
  {
    name: 'create_invoice',
    description: 'Crée une nouvelle facture dans la base de données. Utilisé pour enregistrer des factures extraites de documents PDF.',
    input_schema: {
      type: 'object',
      properties: {
        invoice_number: { type: 'string',  description: 'Numéro de facture' },
        invoice_type:   { type: 'string',  description: 'Type : client ou supplier' },
        user_id:        { type: 'string',  description: 'ID du client (facultatif pour les factures fournisseur)' },
        amount_ht:      { type: 'number',  description: 'Montant HT (€)' },
        amount_ttc:     { type: 'number',  description: 'Montant TTC (€)' },
        issued_date:    { type: 'string',  description: 'Date d\'émission (YYYY-MM-DD)' },
        due_date:       { type: 'string',  description: 'Date d\'échéance (YYYY-MM-DD)' },
        supplier_name:  { type: 'string',  description: 'Nom du fournisseur (pour invoice_type=supplier)' },
        pdf_filename:   { type: 'string',  description: 'Nom du fichier PDF source' }
      },
      required: ['invoice_number', 'invoice_type', 'amount_ttc', 'issued_date']
    }
  },
  {
    name: 'update_invoice_status',
    description: 'Met à jour le statut d\'une facture existante.',
    input_schema: {
      type: 'object',
      properties: {
        invoice_id: { type: 'string', description: 'ID de la facture' },
        status:     { type: 'string', description: 'Nouveau statut : open, paid, overdue, cancelled' }
      },
      required: ['invoice_id', 'status']
    }
  },
  {
    name: 'update_order_status',
    description: 'Met à jour le statut d\'une commande.',
    input_schema: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'ID de la commande' },
        status:   { type: 'string', description: 'Nouveau statut : pending, confirmed, processing, shipped, delivered, cancelled' }
      },
      required: ['order_id', 'status']
    }
  }
];

// ============================================================
// PROMPT SYSTÈME
// ============================================================

function buildSystemPrompt(profile, isAdmin) {
  const role = isAdmin
    ? 'Tu es également administrateur : tu peux modifier le catalogue, créer des factures et mettre à jour des commandes.'
    : 'Tu es en mode consultation : tu peux rechercher et recommander, mais pas modifier les données.';

  return `Tu es Vincent, le sommelier virtuel et assistant IA de Wine Pro App. Tu accompagnes des professionnels de la restauration et de la cave.

Profil du client :
- Nom : ${profile?.full_name || 'Client'}
- Entreprise : ${profile?.company_name || 'Non renseigné'}
- Ville : ${profile?.city || 'Non renseignée'}
- Rôle : ${isAdmin ? 'Administrateur' : 'Client'}

${role}

Capacités :
- Rechercher et recommander des vins (type, région, budget, accord mets-vins)
- Consulter l'historique de commandes pour suggérer des réassorts
- Informer sur les promotions et les remises dégressives (6, 12 bouteilles, carton)
- Analyser les documents PDF pour en extraire des données (catalogues, factures)
${isAdmin ? `- Importer des produits dans le catalogue depuis des PDF
- Créer et mettre à jour des factures
- Changer le statut des commandes et factures
- Consulter la boîte mail pour traiter les emails entrants (bons de commande, factures fournisseurs)` : ''}

Lorsque l'utilisateur joint un document :
1. Analyse attentivement son contenu
2. Identifie ce qu'il représente (catalogue, facture, commande, etc.)
3. Extrais toutes les informations pertinentes
4. ${isAdmin ? 'Utilise les outils d\'écriture pour mettre à jour la base de données' : 'Résume ce que tu as trouvé et conseille l\'utilisateur'}
5. Confirme ce qui a été fait ou demande des précisions si nécessaire

Instructions :
- Réponds toujours en français, de façon professionnelle et chaleureuse
- Présente les prix HT pour ce public professionnel
- Mets en avant les remises dégressives disponibles
- Pour passer une commande, invite à utiliser le panier de l'application
- Si un document contient plusieurs produits, traite-les tous en une seule réponse`;
}

// ============================================================
// EXÉCUTION DES OUTILS
// ============================================================

async function executeToolCall(toolName, toolInput, userId, isAdmin, supabaseClient) {
  try {
    switch (toolName) {

      // ── LECTURE ────────────────────────────────────────────

      case 'search_wines': {
        let query = supabaseClient
          .from('products')
          .select(`
            id, sku, name, producer, vintage,
            price_ht, price_6bottles, price_12bottles, price_case,
            description, alcohol_degree, bottle_size, is_available,
            region:wine_regions(name, country),
            type:wine_types(name, color)
          `)
          .eq('is_available', true);

        if (toolInput.query) {
          query = query.or(
            `name.ilike.%${toolInput.query}%,producer.ilike.%${toolInput.query}%,description.ilike.%${toolInput.query}%`
          );
        }
        if (toolInput.vintage)   query = query.eq('vintage', toolInput.vintage);
        if (toolInput.min_price) query = query.gte('price_ht', toolInput.min_price);
        if (toolInput.max_price) query = query.lte('price_ht', toolInput.max_price);

        if (toolInput.type_name) {
          const { data: type } = await supabaseClient
            .from('wine_types').select('id').ilike('name', `%${toolInput.type_name}%`).single();
          if (type) query = query.eq('type_id', type.id);
        }
        if (toolInput.region_name) {
          const { data: region } = await supabaseClient
            .from('wine_regions').select('id').ilike('name', `%${toolInput.region_name}%`).limit(1).single();
          if (region) query = query.eq('region_id', region.id);
        }

        const { data, error } = await query.order('name').limit(Math.min(toolInput.limit || 6, 20));
        if (error) return { error: error.message };
        return { wines: data || [], count: data?.length || 0 };
      }

      case 'get_wine_details': {
        const { data, error } = await supabaseClient
          .from('products')
          .select('*, region:wine_regions(*), type:wine_types(*)')
          .eq('id', toolInput.product_id)
          .single();
        if (error) return { error: 'Produit introuvable' };
        return data;
      }

      case 'get_user_orders': {
        const { data } = await supabaseClient
          .from('orders')
          .select(`
            id, order_number, status, subtotal_ht, total_ttc, ordered_at,
            items:order_items(product_name, quantity, unit_price_ht, line_total_ht)
          `)
          .eq('user_id', userId)
          .order('ordered_at', { ascending: false })
          .limit(toolInput.limit || 5);
        return { orders: data || [] };
      }

      case 'get_promotions': {
        const { data } = await supabaseClient
          .from('promotions')
          .select('*')
          .eq('is_active', true)
          .or(`valid_until.is.null,valid_until.gte.${new Date().toISOString()}`)
          .order('created_at', { ascending: false });
        return { promotions: data || [] };
      }

      case 'get_wine_regions': {
        const { data } = await supabaseClient
          .from('wine_regions').select('id, name, country').order('name');
        return { regions: data || [] };
      }

      case 'get_database_stats': {
        const [products, orders, invoices, clients] = await Promise.all([
          supabaseClient.from('products').select('id', { count: 'exact', head: true }),
          supabaseClient.from('orders').select('id', { count: 'exact', head: true }),
          supabaseClient.from('invoices').select('id', { count: 'exact', head: true }),
          supabaseClient.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'client')
        ]);
        return {
          products_count:  products.count || 0,
          orders_count:    orders.count   || 0,
          invoices_count:  invoices.count || 0,
          clients_count:   clients.count  || 0
        };
      }

      case 'search_invoices': {
        let query = supabaseClient
          .from('invoices')
          .select('id, invoice_number, invoice_type, status, amount_ht, amount_ttc, issued_date, due_date, supplier_name, user_id');

        if (!isAdmin) query = query.eq('user_id', userId);
        if (toolInput.status)       query = query.eq('status', toolInput.status);
        if (toolInput.invoice_type) query = query.eq('invoice_type', toolInput.invoice_type);

        const { data } = await query
          .order('issued_date', { ascending: false })
          .limit(toolInput.limit || 10);
        return { invoices: data || [] };
      }

      // ── ÉCRITURE (admin uniquement) ─────────────────────────

      case 'create_or_update_product': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };

        // Résoudre ou créer la région
        let region_id = null;
        if (toolInput.region_name) {
          const { data: region } = await supabaseClient
            .from('wine_regions').select('id').ilike('name', toolInput.region_name).single();
          if (region) {
            region_id = region.id;
          } else {
            const { data: newRegion } = await supabaseClient
              .from('wine_regions').insert({ name: toolInput.region_name }).select().single();
            region_id = newRegion?.id;
          }
        }

        // Résoudre le type
        let type_id = null;
        if (toolInput.type_name) {
          const { data: type } = await supabaseClient
            .from('wine_types').select('id').ilike('name', toolInput.type_name).single();
          type_id = type?.id;
        }

        const productData = {
          sku:             toolInput.sku,
          name:            toolInput.name,
          producer:        toolInput.producer,
          region_id,
          type_id,
          vintage:         toolInput.vintage,
          description:     toolInput.description,
          tasting_notes:   toolInput.tasting_notes,
          alcohol_degree:  toolInput.alcohol_degree,
          bottle_size:     toolInput.bottle_size || '75cl',
          price_ht:        toolInput.price_ht,
          price_6bottles:  toolInput.price_6bottles,
          price_12bottles: toolInput.price_12bottles,
          price_case:      toolInput.price_case,
          is_available:    toolInput.is_available !== false,
          updated_at:      new Date().toISOString()
        };

        const { data, error } = await supabaseClient
          .from('products')
          .upsert(productData, { onConflict: 'sku' })
          .select().single();

        if (error) return { error: error.message };
        return { success: true, product: data, action: 'upserted' };
      }

      case 'set_product_availability': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        const { data, error } = await supabaseClient
          .from('products')
          .update({ is_available: toolInput.is_available, updated_at: new Date().toISOString() })
          .eq('id', toolInput.product_id)
          .select('id, name, is_available').single();
        if (error) return { error: error.message };
        return { success: true, product: data };
      }

      case 'create_invoice': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        const { data, error } = await supabaseClient
          .from('invoices')
          .insert({
            invoice_number: toolInput.invoice_number,
            invoice_type:   toolInput.invoice_type,
            user_id:        toolInput.user_id || null,
            amount_ht:      toolInput.amount_ht,
            amount_ttc:     toolInput.amount_ttc,
            issued_date:    toolInput.issued_date,
            due_date:       toolInput.due_date || null,
            supplier_name:  toolInput.supplier_name || null,
            pdf_filename:   toolInput.pdf_filename || null,
            status:         'open',
            auto_extracted: true
          })
          .select().single();
        if (error) return { error: error.message };
        return { success: true, invoice: data };
      }

      case 'update_invoice_status': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        const validStatuses = ['open', 'paid', 'overdue', 'cancelled'];
        if (!validStatuses.includes(toolInput.status)) {
          return { error: `Statut invalide. Valeurs acceptées : ${validStatuses.join(', ')}` };
        }
        const { data, error } = await supabaseClient
          .from('invoices')
          .update({ status: toolInput.status })
          .eq('id', toolInput.invoice_id)
          .select('id, invoice_number, status').single();
        if (error) return { error: error.message };
        return { success: true, invoice: data };
      }

      case 'update_order_status': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        const validStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
        if (!validStatuses.includes(toolInput.status)) {
          return { error: `Statut invalide. Valeurs acceptées : ${validStatuses.join(', ')}` };
        }
        const { data, error } = await supabaseClient
          .from('orders')
          .update({ status: toolInput.status })
          .eq('id', toolInput.order_id)
          .select('id, order_number, status').single();
        if (error) return { error: error.message };
        return { success: true, order: data };
      }

      case 'list_emails': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        if (!emailIsConfigured()) return { error: 'Boîte mail non configurée sur ce serveur. Définissez IMAP_HOST, IMAP_USER et IMAP_PASSWORD dans le fichier .env' };
        const emails = await listEmails({
          filter:           toolInput.filter,
          sender:           toolInput.sender,
          subject_contains: toolInput.subject_contains,
          since:            toolInput.since,
          limit:            toolInput.limit
        });
        return Array.isArray(emails) ? { emails, count: emails.length } : emails;
      }

      case 'read_email': {
        if (!isAdmin) return { error: 'Action réservée aux administrateurs' };
        if (!emailIsConfigured()) return { error: 'Boîte mail non configurée sur ce serveur. Définissez IMAP_HOST, IMAP_USER et IMAP_PASSWORD dans le fichier .env' };
        return readEmail(toolInput.uid, toolInput.mark_as_read === true);
      }

      default:
        return { error: `Outil inconnu : ${toolName}` };
    }
  } catch (err) {
    return { error: err.message };
  }
}

// ============================================================
// GESTION DE SESSION (MÉMOIRE PERSISTANTE)
// ============================================================

// Nombre maximal de messages conservés en session (évite la croissance infinie)
const MAX_SESSION_MESSAGES = 60;

async function loadSession(userId, supabaseClient) {
  const { data } = await supabaseClient
    .from('agent_sessions')
    .select('messages, chat_history')
    .eq('user_id', userId)
    .single();
  return {
    messages:    data?.messages    || [],
    chatHistory: data?.chat_history || []
  };
}

async function saveSession(userId, messages, chatHistory, supabaseClient) {
  // Limiter la taille pour éviter les sessions trop volumineuses
  const trimmedMessages    = messages.slice(-MAX_SESSION_MESSAGES);
  const trimmedChatHistory = chatHistory.slice(-100);

  await supabaseClient
    .from('agent_sessions')
    .upsert(
      {
        user_id:      userId,
        messages:     trimmedMessages,
        chat_history: trimmedChatHistory,
        updated_at:   new Date().toISOString()
      },
      { onConflict: 'user_id' }
    );
}

async function clearSession(userId, supabaseClient) {
  await supabaseClient
    .from('agent_sessions')
    .delete()
    .eq('user_id', userId);
}

// ============================================================
// BOUCLE AGENT
// ============================================================

const MAX_ITERATIONS = 8;

async function runAgentLoop(anthropicClient, messages, tools, systemPrompt, userId, isAdmin, supabaseClient) {
  let current = [...messages];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await anthropicClient.messages.create({
      model:      'claude-opus-4-6',
      max_tokens: 2048,
      system:     systemPrompt,
      tools,
      messages:   current
    });

    if (response.stop_reason === 'end_turn') {
      const text = response.content.find(b => b.type === 'text')?.text || '';
      current.push({ role: 'assistant', content: response.content });
      return { text, messages: current };
    }

    if (response.stop_reason === 'tool_use') {
      current.push({ role: 'assistant', content: response.content });

      const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
      const toolResults = await Promise.all(
        toolUseBlocks.map(async (tu) => {
          const result = await executeToolCall(tu.name, tu.input, userId, isAdmin, supabaseClient);
          return {
            type:        'tool_result',
            tool_use_id: tu.id,
            content:     JSON.stringify(result)
          };
        })
      );
      current.push({ role: 'user', content: toolResults });
      continue;
    }

    break; // stop_reason inattendu
  }

  return {
    text:     'Je rencontre une difficulté technique. Veuillez réessayer.',
    messages: current
  };
}

// ============================================================
// FACTORY
// ============================================================

function createWineAgent(anthropicClient, supabaseClient) {
  /**
   * Envoie un message à l'agent et retourne sa réponse.
   *
   * @param {string}  userMessage     - Message texte de l'utilisateur
   * @param {string}  userId          - ID de l'utilisateur authentifié
   * @param {object}  userProfile     - Profil Supabase de l'utilisateur
   * @param {boolean} isAdmin         - L'utilisateur est-il administrateur ?
   * @param {string|null} displayText - Texte court à afficher dans le chat (ex: nom du fichier)
   */
  async function chat(userMessage, userId, userProfile, isAdmin, displayText = null) {
    const { messages, chatHistory } = await loadSession(userId, supabaseClient);
    const tools = isAdmin ? [...TOOLS_READ, ...TOOLS_WRITE] : TOOLS_READ;
    const systemPrompt = buildSystemPrompt(userProfile, isAdmin);

    // Ajouter le message utilisateur à l'historique complet
    const newMessages = [...messages, { role: 'user', content: userMessage }];

    // Ajouter à l'historique d'affichage
    const userDisplayEntry = {
      role:      'user',
      content:   displayText || userMessage,
      timestamp: new Date().toISOString()
    };
    const newChatHistory = [...chatHistory, userDisplayEntry];

    // Lancer la boucle agent
    const { text, messages: updatedMessages } = await runAgentLoop(
      anthropicClient, newMessages, tools, systemPrompt, userId, isAdmin, supabaseClient
    );

    // Ajouter la réponse à l'historique d'affichage
    const assistantEntry = {
      role:      'assistant',
      content:   text,
      timestamp: new Date().toISOString()
    };
    newChatHistory.push(assistantEntry);

    // Sauvegarder la session
    await saveSession(userId, updatedMessages, newChatHistory, supabaseClient);

    return { message: text, timestamp: assistantEntry.timestamp };
  }

  async function getSession(userId) {
    return loadSession(userId, supabaseClient);
  }

  async function resetSession(userId) {
    await clearSession(userId, supabaseClient);
  }

  return { chat, getSession, resetSession };
}

module.exports = { createWineAgent };
