-- ============================================================
-- Migration : table agent_sessions (mémoire persistante de Vincent)
-- À exécuter dans l'éditeur SQL Supabase
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_sessions (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  -- Messages complets au format Anthropic API (pour le contexte de Claude)
  messages      JSONB       NOT NULL DEFAULT '[]'::jsonb,
  -- Historique simplifié pour l'affichage dans l'app mobile
  chat_history  JSONB       NOT NULL DEFAULT '[]'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index sur user_id (déjà unique, mais utile pour les requêtes)
CREATE INDEX IF NOT EXISTS idx_agent_sessions_user_id ON agent_sessions(user_id);

-- RLS : chaque utilisateur ne voit que sa propre session
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "agent_sessions_own" ON agent_sessions
  FOR ALL USING (auth.uid() = user_id);

-- Mise à jour automatique de updated_at
CREATE OR REPLACE FUNCTION update_agent_sessions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_agent_sessions_updated_at ON agent_sessions;
CREATE TRIGGER trg_agent_sessions_updated_at
  BEFORE UPDATE ON agent_sessions
  FOR EACH ROW EXECUTE FUNCTION update_agent_sessions_updated_at();
