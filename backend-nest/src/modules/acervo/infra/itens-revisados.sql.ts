export const documentosRevisados = `
  FROM item_planilha i
  JOIN documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
`;
export const itensRevisados = "i.status IN ('aprovado', 'corrigido') AND d.status <> 'superado'";
