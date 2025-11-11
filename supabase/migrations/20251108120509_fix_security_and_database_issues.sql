/*
  # Correção de Segurança e Problemas de Banco de Dados

  ## Problemas Corrigidos:
  
  1. **Segurança Crítica - chat_history**
     - Removida tabela chat_history não utilizada com políticas RLS inseguras
     - Esta tabela tinha políticas com `USING (true)` permitindo acesso total

  2. **Políticas RLS Otimizadas**
     - Removidas políticas FOR ALL redundantes em tasks e transactions
     - Separadas políticas específicas para INSERT, UPDATE, DELETE
     - Seguindo best practices de segurança do Supabase

  3. **Políticas para Messages**
     - Adicionadas políticas faltantes para UPDATE e DELETE
     - Garantindo controle total sobre mensagens do usuário

  ## Tabelas Afetadas:
  - chat_history (REMOVIDA)
  - messages (políticas UPDATE e DELETE adicionadas)
  - tasks (políticas otimizadas)
  - transactions (políticas otimizadas)

  ## Notas de Segurança:
  - Todas as políticas agora verificam `auth.uid() = user_id`
  - Nenhuma política usa `USING (true)` ou `WITH CHECK (true)`
  - Acesso restrito apenas a dados do próprio usuário
*/

-- Remove a tabela chat_history não utilizada e insegura
DROP TABLE IF EXISTS chat_history CASCADE;

-- Remove políticas antigas redundantes de tasks
DROP POLICY IF EXISTS "Usuários podem criar, atualizar e deletar suas próprias taref" ON tasks;
DROP POLICY IF EXISTS "Usuários podem ver suas próprias tarefas" ON tasks;

-- Cria políticas separadas e seguras para tasks
CREATE POLICY "Usuários podem ver suas próprias tarefas"
  ON tasks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Usuários podem criar suas próprias tarefas"
  ON tasks FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuários podem atualizar suas próprias tarefas"
  ON tasks FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuários podem deletar suas próprias tarefas"
  ON tasks FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Remove políticas antigas redundantes de transactions
DROP POLICY IF EXISTS "Usuários podem criar, atualizar e deletar suas próprias trans" ON transactions;
DROP POLICY IF EXISTS "Usuários podem ver suas próprias transações" ON transactions;

-- Cria políticas separadas e seguras para transactions
CREATE POLICY "Usuários podem ver suas próprias transações"
  ON transactions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Usuários podem criar suas próprias transações"
  ON transactions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuários podem atualizar suas próprias transações"
  ON transactions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuários podem deletar suas próprias transações"
  ON transactions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Adiciona políticas faltantes para messages
CREATE POLICY "Usuários podem atualizar suas próprias mensagens"
  ON messages FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuários podem deletar suas próprias mensagens"
  ON messages FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
