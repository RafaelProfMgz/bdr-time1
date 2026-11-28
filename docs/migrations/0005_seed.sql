-- 0005: dados iniciais (planos, grupos de sistema e permissões)
-- Alembic: revision "0006_seed_acesso", down_revision "0005_logs"
-- Usar op.execute() ou op.bulk_insert(). Idempotente: pode rodar de novo sem duplicar.

INSERT INTO plano (codigo, nome, max_usuarios, max_buscas_mes) VALUES
    ('free',       'Free',       3,    100),
    ('pro',        'Pro',        20,   2000),
    ('enterprise', 'Enterprise', NULL, NULL)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO grupo (empresa_id, codigo, nome, descricao) VALUES
    (NULL, 'admin',      'Administrador', 'Gerencia a empresa, os usuários, a base de dados e os logs'),
    (NULL, 'comercial',  'Comercial',     'Busca referências, monta e exporta orçamentos, vê preços'),
    (NULL, 'engenheiro', 'Engenheiro',    'Consulta e importa referências técnicas, sem acesso a preços')
ON CONFLICT (empresa_id, codigo) DO NOTHING;

INSERT INTO permissao (codigo, descricao) VALUES
    ('empresa:editar',     'Editar dados da empresa'),
    ('membro:gerenciar',   'Adicionar, remover e trocar grupo de usuários'),
    ('log:ver',            'Ver logs de acesso e auditoria da empresa'),
    ('projeto:ver',        'Ver projetos e itens de planilha'),
    ('projeto:importar',   'Importar planilhas e documentos'),
    ('projeto:exportar',   'Exportar PDF de projetos'),
    ('orcamento:ver',      'Ver orçamentos da empresa'),
    ('orcamento:criar',    'Criar e editar orçamentos'),
    ('orcamento:exportar', 'Exportar orçamentos'),
    ('preco:ver',          'Ver custos e preços')
ON CONFLICT (codigo) DO NOTHING;

-- Matriz grupo x permissão
INSERT INTO grupo_permissao (grupo_id, permissao_id)
SELECT g.id, pe.id
FROM (VALUES
    ('admin', 'empresa:editar'), ('admin', 'membro:gerenciar'), ('admin', 'log:ver'),
    ('admin', 'projeto:ver'), ('admin', 'projeto:importar'), ('admin', 'projeto:exportar'),
    ('admin', 'orcamento:ver'), ('admin', 'orcamento:criar'), ('admin', 'orcamento:exportar'),
    ('admin', 'preco:ver'),


    ('comercial', 'projeto:ver'), ('comercial', 'projeto:exportar'),
    ('comercial', 'orcamento:ver'), ('comercial', 'orcamento:criar'),
    ('comercial', 'orcamento:exportar'), ('comercial', 'preco:ver'),

    ('engenheiro', 'projeto:ver'), ('engenheiro', 'projeto:importar'),
    ('engenheiro', 'projeto:exportar'), ('engenheiro', 'orcamento:ver')
) AS m (grupo_codigo, permissao_codigo)
JOIN grupo g ON g.codigo = m.grupo_codigo AND g.empresa_id IS NULL
JOIN permissao pe ON pe.codigo = m.permissao_codigo
ON CONFLICT DO NOTHING;
