-- ============================================================
-- WINE PRO APP - Schéma Supabase complet
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- Pour la recherche full-text

-- ============================================================
-- UTILISATEURS & AUTHENTIFICATION
-- ============================================================

-- Profils clients (extension de auth.users)
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT NOT NULL,
  full_name TEXT,
  company_name TEXT,
  phone TEXT,
  siret TEXT,
  role TEXT DEFAULT 'client' CHECK (role IN ('client', 'admin')),
  is_active BOOLEAN DEFAULT true,
  avatar_url TEXT,
  -- Géolocalisation
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  zone_radius_km DECIMAL DEFAULT 10,
  address TEXT,
  city TEXT,
  postal_code TEXT,
  -- Tarification
  discount_tier TEXT DEFAULT 'standard' CHECK (discount_tier IN ('standard', 'silver', 'gold', 'platinum')),
  franco_port_threshold DECIMAL DEFAULT 500.00,
  -- Notifications
  push_token TEXT,
  notify_promotions BOOLEAN DEFAULT true,
  notify_invoices BOOLEAN DEFAULT true,
  notify_events BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- CATALOGUE PRODUITS
-- ============================================================

CREATE TABLE public.wine_regions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  country TEXT DEFAULT 'France',
  description TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.wine_types (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE, -- Rouge, Blanc, Rosé, Champagne, Pétillant, Spiritueux...
  color TEXT, -- Code couleur pour l'UI
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.products (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  producer TEXT,
  region_id UUID REFERENCES wine_regions(id),
  type_id UUID REFERENCES wine_types(id),
  vintage INTEGER, -- Millésime
  description TEXT,
  tasting_notes TEXT,
  alcohol_degree DECIMAL(4,2),
  bottle_size TEXT DEFAULT '75cl',
  -- Tarification
  price_ht DECIMAL(10,2) NOT NULL,
  price_ttc DECIMAL(10,2),
  tva_rate DECIMAL(5,2) DEFAULT 20.00,
  -- Tarifs dégressifs (par carton de 6)
  price_6bottles DECIMAL(10,2),
  price_12bottles DECIMAL(10,2),
  price_case DECIMAL(10,2), -- Caisse 24 bouteilles
  -- Stock
  stock_quantity INTEGER DEFAULT 0,
  is_available BOOLEAN DEFAULT true,
  is_featured BOOLEAN DEFAULT false,
  -- Médias
  image_url TEXT,
  image_urls TEXT[], -- Galerie
  -- PDF source
  pdf_source TEXT,
  -- Recherche
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index full-text search
CREATE INDEX products_search_idx ON products USING GIN(search_vector);
CREATE INDEX products_name_trgm_idx ON products USING GIN(name gin_trgm_ops);

-- Trigger pour mettre à jour le vecteur de recherche
CREATE OR REPLACE FUNCTION update_product_search_vector()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector := to_tsvector('french',
    COALESCE(NEW.name, '') || ' ' ||
    COALESCE(NEW.producer, '') || ' ' ||
    COALESCE(NEW.description, '') || ' ' ||
    COALESCE(NEW.tasting_notes, '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER products_search_update
  BEFORE INSERT OR UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_product_search_vector();

-- ============================================================
-- FAVORIS & PERSONNALISATION
-- ============================================================

CREATE TABLE public.favorites (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, product_id)
);

-- Historique de navigation pour suggestions
CREATE TABLE public.product_views (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- COMMANDES
-- ============================================================

CREATE TABLE public.orders (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES profiles(id),
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  -- Totaux
  subtotal_ht DECIMAL(10,2),
  discount_amount DECIMAL(10,2) DEFAULT 0,
  shipping_cost DECIMAL(10,2) DEFAULT 0,
  tva_amount DECIMAL(10,2),
  total_ttc DECIMAL(10,2),
  -- Franco de port
  franco_applied BOOLEAN DEFAULT false,
  -- Géolocalisation au moment de la commande
  delivery_address TEXT,
  delivery_latitude DECIMAL(10,8),
  delivery_longitude DECIMAL(11,8),
  -- Source
  source TEXT DEFAULT 'app' CHECK (source IN ('app', 'pdf_import', 'manual')),
  notes TEXT,
  ordered_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.order_items (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  product_name TEXT NOT NULL, -- Snapshot au moment de la commande
  product_sku TEXT,
  quantity INTEGER NOT NULL,
  unit_price_ht DECIMAL(10,2) NOT NULL,
  unit_price_ttc DECIMAL(10,2),
  discount_percent DECIMAL(5,2) DEFAULT 0,
  line_total_ht DECIMAL(10,2),
  line_total_ttc DECIMAL(10,2)
);

-- ============================================================
-- FACTURES
-- ============================================================

CREATE TABLE public.invoices (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES profiles(id),
  order_id UUID REFERENCES orders(id),
  -- Statut
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'paid', 'overdue', 'cancelled')),
  -- Montants
  amount_ht DECIMAL(10,2),
  amount_ttc DECIMAL(10,2),
  amount_paid DECIMAL(10,2) DEFAULT 0,
  -- Dates
  issued_date DATE NOT NULL,
  due_date DATE,
  paid_date DATE,
  -- PDF
  pdf_url TEXT, -- URL dans Supabase Storage
  pdf_filename TEXT,
  -- Extraction automatique
  auto_extracted BOOLEAN DEFAULT false,
  extraction_confidence DECIMAL(5,2), -- % confiance de l'extraction
  -- Source (facture fournisseur ou client)
  invoice_type TEXT DEFAULT 'client' CHECK (invoice_type IN ('client', 'supplier')),
  supplier_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index pour les requêtes de statut et dates
CREATE INDEX invoices_status_idx ON invoices(status);
CREATE INDEX invoices_due_date_idx ON invoices(due_date);
CREATE INDEX invoices_user_idx ON invoices(user_id);

-- ============================================================
-- MESSAGERIE
-- ============================================================

CREATE TABLE public.conversations (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id),
  subject TEXT,
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'closed', 'archived')),
  last_message_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.messages (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES profiles(id),
  sender_role TEXT CHECK (sender_role IN ('client', 'admin')),
  content TEXT NOT NULL,
  attachment_url TEXT,
  attachment_name TEXT,
  is_read BOOLEAN DEFAULT false,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- NOTIFICATIONS
-- ============================================================

CREATE TABLE public.notifications (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('promotion', 'event', 'invoice_due', 'invoice_overdue', 'invoice_open', 'order_update', 'message', 'system')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB, -- Données supplémentaires (id facture, commande, etc.)
  is_read BOOLEAN DEFAULT false,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- PROMOTIONS & ÉVÉNEMENTS
-- ============================================================

CREATE TABLE public.promotions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  discount_percent DECIMAL(5,2),
  discount_amount DECIMAL(10,2),
  applicable_to TEXT DEFAULT 'all' CHECK (applicable_to IN ('all', 'category', 'product', 'region')),
  target_ids UUID[], -- IDs des produits/régions concernés
  -- Tarification dégressive
  tier_rules JSONB, -- [{"min_qty": 6, "discount": 5}, {"min_qty": 12, "discount": 10}]
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  image_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- GÉOLOCALISATION - Zones exclusives
-- ============================================================

CREATE TABLE public.delivery_zones (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT,
  assigned_to UUID REFERENCES profiles(id),
  center_latitude DECIMAL(10,8),
  center_longitude DECIMAL(11,8),
  radius_km DECIMAL DEFAULT 10,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- IMPORT PDF - Logs
-- ============================================================

CREATE TABLE public.pdf_imports (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  filename TEXT NOT NULL,
  file_url TEXT,
  import_type TEXT CHECK (import_type IN ('catalog', 'invoice', 'supplier_invoice')),
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  result_summary JSONB,
  error_message TEXT,
  processed_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- ============================================================
-- PARAMÈTRES APPLICATION
-- ============================================================

CREATE TABLE public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO app_settings (key, value) VALUES
  ('franco_port_threshold', '500'),
  ('tva_default', '20'),
  ('discount_tiers', '{"silver": {"min_orders": 10, "discount": 5}, "gold": {"min_orders": 25, "discount": 10}, "platinum": {"min_orders": 50, "discount": 15}}');

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Profils : lecture propre uniquement, admins voient tout
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (auth.uid() = id OR EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ));

CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- Produits : lecture pour tous les authentifiés
CREATE POLICY "Authenticated users can view products" ON products
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Admins can manage products" ON products
  FOR ALL USING (EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ));

-- Favoris
CREATE POLICY "Users can manage own favorites" ON favorites
  FOR ALL USING (auth.uid() = user_id);

-- Commandes
CREATE POLICY "Users can view own orders" ON orders
  FOR SELECT USING (auth.uid() = user_id OR EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ));

CREATE POLICY "Users can create orders" ON orders
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Factures
CREATE POLICY "Users can view own invoices" ON invoices
  FOR SELECT USING (auth.uid() = user_id OR EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ));

-- Conversations
CREATE POLICY "Users can view own conversations" ON conversations
  FOR SELECT USING (auth.uid() = user_id OR EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ));

CREATE POLICY "Users can create conversations" ON conversations
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Messages
CREATE POLICY "Users can view messages in their conversations" ON messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_id AND (
        c.user_id = auth.uid() OR
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
      )
    )
  );

-- Notifications
CREATE POLICY "Users can view own notifications" ON notifications
  FOR SELECT USING (auth.uid() = user_id);

-- ============================================================
-- FONCTIONS UTILITAIRES
-- ============================================================

-- Générer un numéro de commande unique
CREATE OR REPLACE FUNCTION generate_order_number()
RETURNS TEXT AS $$
DECLARE
  new_number TEXT;
  exists_count INTEGER;
BEGIN
  LOOP
    new_number := 'CMD-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(FLOOR(RANDOM() * 99999)::TEXT, 5, '0');
    SELECT COUNT(*) INTO exists_count FROM orders WHERE order_number = new_number;
    EXIT WHEN exists_count = 0;
  END LOOP;
  RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Vérifier les doublons de commande par zone géographique
CREATE OR REPLACE FUNCTION check_zone_duplicate(
  p_user_id UUID,
  p_latitude DECIMAL,
  p_longitude DECIMAL,
  p_radius_km DECIMAL DEFAULT 5
)
RETURNS BOOLEAN AS $$
DECLARE
  duplicate_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO duplicate_count
  FROM orders o
  JOIN profiles p ON o.user_id = p.id
  WHERE o.user_id != p_user_id
    AND o.status IN ('pending', 'confirmed', 'processing')
    AND o.ordered_at > NOW() - INTERVAL '7 days'
    AND (
      6371 * acos(
        cos(radians(p_latitude)) * cos(radians(o.delivery_latitude)) *
        cos(radians(o.delivery_longitude) - radians(p_longitude)) +
        sin(radians(p_latitude)) * sin(radians(o.delivery_latitude))
      )
    ) < p_radius_km;
  
  RETURN duplicate_count > 0;
END;
$$ LANGUAGE plpgsql;

-- Mettre à jour le statut des factures échues (à appeler via cron)
CREATE OR REPLACE FUNCTION update_overdue_invoices()
RETURNS void AS $$
BEGIN
  UPDATE invoices
  SET status = 'overdue', updated_at = NOW()
  WHERE status = 'open'
    AND due_date < CURRENT_DATE;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- DONNÉES DE TEST
-- ============================================================

INSERT INTO wine_regions (name, country, description) VALUES
  ('Bordeaux', 'France', 'La plus grande région viticole de France'),
  ('Bourgogne', 'France', 'Terroir d''exception, pinot noir et chardonnay'),
  ('Champagne', 'France', 'La région des vins pétillants de prestige'),
  ('Vallée du Rhône', 'France', 'Syrah, grenache et viognier'),
  ('Alsace', 'France', 'Riesling et gewurztraminer d''exception'),
  ('Provence', 'France', 'Rosés élégants et ensoleillés'),
  ('Loire', 'France', 'Muscadet, sancerre et vouvray'),
  ('Languedoc-Roussillon', 'France', 'Vins du soleil méditerranéen'),
  ('Italie', 'Italie', 'Barolo, Brunello et Amarone'),
  ('Espagne', 'Espagne', 'Rioja, Ribera del Duero et Priorat');

INSERT INTO wine_types (name, color) VALUES
  ('Rouge', '#722F37'),
  ('Blanc', '#F5E6C8'),
  ('Rosé', '#FFB7C5'),
  ('Champagne', '#F7E7CE'),
  ('Pétillant', '#C8E6C9'),
  ('Spiritueux', '#8B4513'),
  ('Liquoreux', '#DAA520');
