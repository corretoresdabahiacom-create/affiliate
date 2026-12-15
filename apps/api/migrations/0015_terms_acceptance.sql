-- Aceite dos Termos de Uso e da Política de Privacidade (checkbox obrigatório no login).
-- O pedido de link guarda a versão aceita; ao validar o link, ela vai para o usuário com a data.
ALTER TABLE login_tokens ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER;
