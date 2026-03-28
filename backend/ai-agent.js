// ============================================================
// VINCENT - AGENT SOMMELIER IA (Wine Pro App)
// ============================================================
// Agent conversationnel avec outils pour :
//   - Rechercher des vins dans le catalogue
//   - Consulter les détails d'un produit
//   - Accéder à l'historique commandes
//   - Afficher les promotions en cours
//   - Lister les régions viticoles

const TOOLS = [
  {
    name: 'search_wines',
    description: 'Recherche des vins dans le catalogue selon des critères. Utilise cet outil pour trouver des vins correspondant aux préférences du client.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Terme de recherche libre (nom, producteur, description)'
        },
        type_name: {
          type: 'string',
          description: 'Type de vin : Rouge, Blanc, Rosé, Champagne, Pétillant, Spiritueux, Liquoreux'
        },
        region_name: {
          type: 'string',
          description: 'Région viticole (ex: Bordeaux, Bourgogne, Côtes du Rhône, Alsace)'
        },
        min_price: {
          type: 'number',
          description: 'Prix minimum HT en euros'
        },
        max_price: {
          type: 'number',
          description: 'Prix maximum HT en euros'
        },
        vintage: {
          type: 'integer',
          description: 'Millésime (ex: 2020, 2019)'
        },
        limit: {
          type: 'integer',
          description: 'Nombre maximum de résultats à retourner (défaut: 5, max: 20)'
        }
      }
    }
  },
  {
    name: 'get_wine_details',
    description: 'Obtient les détails complets d\'un vin par son ID : description, notes de dégustation, tarifs dégressifs, degré alcool, etc.',
    input_schema: {
      type: 'object',
      properties: {
        product_id: {
          type: 'string',
          description: 'ID unique du produit'
        }
      },
      required: ['product_id']
    }
  },
  {
    name: 'get_user_orders',
    description: 'Récupère l\'historique des commandes passées par le client. Utile pour suggérer des réassorts ou comprendre les préférences.',
    input_schema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          description: 'Nombre de commandes récentes à récupérer (défaut: 5)'
        }
      }
    }
  },
  {
    name: 'get_promotions',
    description: 'Récupère les promotions et offres spéciales en cours.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_wine_regions',
    description: 'Liste toutes les régions viticoles disponibles dans le catalogue avec leurs pays.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  }
];

const SYSTEM_PROMPT_TEMPLATE = (profile) => `Tu es Vincent, le sommelier virtuel expert de Wine Pro App. Tu accompagnes des professionnels de la restauration et de la cave dans leurs achats de vins.

Profil du client :
- Nom : ${profile?.full_name || 'Client'}
- Entreprise : ${profile?.company_name || 'Non renseigné'}
- Ville : ${profile?.city || 'Non renseignée'}

Tes compétences :
- Recommander des vins selon les goûts, l'occasion, l'accord mets-vins ou le budget
- Consulter le catalogue complet avec les tarifs professionnels et remises dégressives (6, 12 bouteilles, carton)
- Analyser l'historique de commandes pour proposer des réassorts pertinents
- Informer sur les promotions et offres en cours
- Donner des conseils d'œnotourisme et d'accord gastronomique

Instructions :
- Réponds toujours en français, de façon professionnelle et conviviale
- Présente les prix HT (hors taxes), adapté à ce public professionnel
- Mets en avant les remises dégressives quand elles existent
- Pour passer commande, invite le client à utiliser le panier de l'application
- Si le client mentionne un plat ou une occasion, propose des accords mets-vins
- Sois concis mais complet dans tes recommandations`;

async function executeToolCall(toolName, toolInput, userId, supabaseClient) {
  try {
    switch (toolName) {
      case 'search_wines': {
        let query = supabaseClient
          .from('products')
          .select(`
            id, name, producer, vintage, price_ht,
            price_6bottles, price_12bottles, price_case,
            description, alcohol_degree, bottle_size,
            region:wine_regions(name, country),
            type:wine_types(name, color)
          `)
          .eq('is_available', true);

        if (toolInput.query) {
          query = query.or(
            `name.ilike.%${toolInput.query}%,producer.ilike.%${toolInput.query}%,description.ilike.%${toolInput.query}%`
          );
        }
        if (toolInput.vintage) query = query.eq('vintage', toolInput.vintage);
        if (toolInput.min_price) query = query.gte('price_ht', toolInput.min_price);
        if (toolInput.max_price) query = query.lte('price_ht', toolInput.max_price);

        if (toolInput.type_name) {
          const { data: type } = await supabaseClient
            .from('wine_types')
            .select('id')
            .ilike('name', `%${toolInput.type_name}%`)
            .single();
          if (type) query = query.eq('type_id', type.id);
        }

        if (toolInput.region_name) {
          const { data: region } = await supabaseClient
            .from('wine_regions')
            .select('id')
            .ilike('name', `%${toolInput.region_name}%`)
            .limit(1)
            .single();
          if (region) query = query.eq('region_id', region.id);
        }

        const limit = Math.min(toolInput.limit || 5, 20);
        const { data, error } = await query.order('name').limit(limit);
        if (error) return { error: error.message };
        return { wines: data || [], count: data?.length || 0 };
      }

      case 'get_wine_details': {
        const { data, error } = await supabaseClient
          .from('products')
          .select('*, region:wine_regions(*), type:wine_types(*)')
          .eq('id', toolInput.product_id)
          .single();
        if (error) return { error: 'Vin non trouvé' };
        return data;
      }

      case 'get_user_orders': {
        const limit = toolInput.limit || 5;
        const { data } = await supabaseClient
          .from('orders')
          .select(`
            order_number, status, total_ttc, ordered_at,
            items:order_items(product_name, quantity, unit_price_ht, line_total_ht)
          `)
          .eq('user_id', userId)
          .order('ordered_at', { ascending: false })
          .limit(limit);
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
          .from('wine_regions')
          .select('id, name, country')
          .order('name');
        return { regions: data || [] };
      }

      default:
        return { error: `Outil inconnu : ${toolName}` };
    }
  } catch (err) {
    return { error: err.message };
  }
}

function createWineAgent(anthropicClient, supabaseClient) {
  async function chat(messages, userId, userProfile) {
    const systemPrompt = SYSTEM_PROMPT_TEMPLATE(userProfile);

    let currentMessages = [...messages];
    const MAX_ITERATIONS = 5;

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const response = await anthropicClient.messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 2048,
        system: systemPrompt,
        tools: TOOLS,
        messages: currentMessages
      });

      if (response.stop_reason === 'end_turn') {
        const text = response.content.find(b => b.type === 'text')?.text || '';
        currentMessages.push({ role: 'assistant', content: response.content });
        return { message: text, history: currentMessages };
      }

      if (response.stop_reason === 'tool_use') {
        currentMessages.push({ role: 'assistant', content: response.content });

        const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
        const toolResults = await Promise.all(
          toolUseBlocks.map(async (toolUse) => {
            const result = await executeToolCall(
              toolUse.name,
              toolUse.input,
              userId,
              supabaseClient
            );
            return {
              type: 'tool_result',
              tool_use_id: toolUse.id,
              content: JSON.stringify(result)
            };
          })
        );

        currentMessages.push({ role: 'user', content: toolResults });
        continue;
      }

      // Autre stop_reason inattendu
      break;
    }

    return {
      message: 'Je rencontre une difficulté technique. Veuillez réessayer.',
      history: currentMessages
    };
  }

  return { chat };
}

module.exports = { createWineAgent };
