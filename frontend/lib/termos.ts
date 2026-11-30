/** Versão vigente dos termos. Deve ser igual a TERMOS_VERSAO em backend/src/modules/empresa/domain/acesso.ts. */
export const TERMOS_VERSAO = "2026-11-28";
export const TERMOS_DATA = "28 de novembro de 2026";

export type SecaoTermos = { titulo: string; paragrafos: string[] };

// Modelo genérico. Antes de uso comercial, revisar com o jurídico da empresa.
export const SECOES_TERMOS: SecaoTermos[] = [
  {
    titulo: "1. Aceite",
    paragrafos: [
      "Estes Termos de Uso regulam o acesso e o uso do TRAÇO, plataforma de consulta a referências técnicas de obras anteriores para apoiar a elaboração de orçamentos.",
      "Ao criar uma conta, a pessoa que cadastra a empresa declara que tem poderes para representá-la e que leu e concorda com estes termos, em nome próprio e da empresa.",
    ],
  },
  {
    titulo: "2. O que o TRAÇO faz e o que não faz",
    paragrafos: [
      "O TRAÇO organiza o acervo de obras da empresa e apresenta referências históricas: obras semelhantes, quantitativos, taxas e a origem de cada valor.",
      "O TRAÇO não dimensiona estruturas, não recomenda soluções de engenharia e não substitui a análise de profissionais habilitados. Toda decisão técnica e comercial é de responsabilidade da empresa usuária e de seus profissionais.",
      "Referências históricas não garantem aplicabilidade a uma obra nova. Valores ausentes nos documentos aparecem como “não identificado” e não são estimados pela plataforma.",
    ],
  },
  {
    titulo: "3. Conta e acesso",
    paragrafos: [
      "Cada usuário deve manter suas credenciais em sigilo e é responsável pelas ações realizadas com elas. O administrador da empresa define quem tem acesso e com quais permissões.",
      "A empresa deve manter os dados cadastrais corretos e avisar de imediato qualquer uso não autorizado da conta.",
    ],
  },
  {
    titulo: "4. Dados e documentos da empresa",
    paragrafos: [
      "Os documentos, planilhas e informações enviados pertencem à empresa usuária. O TRAÇO os usa apenas para prestar o serviço contratado: extrair, organizar, revisar e consultar referências.",
      "Os dados de cada empresa ficam isolados dos dados de outras empresas. Arquivos e áudios enviados para leitura do pedido são processados no próprio servidor da plataforma e não são compartilhados com serviços externos não aprovados.",
      "A empresa declara que tem o direito de enviar os documentos e dados que carregar na plataforma.",
    ],
  },
  {
    titulo: "5. Revisão humana",
    paragrafos: [
      "Valores extraídos automaticamente de documentos só passam a fazer parte da base consultável depois de revisados e aprovados por uma pessoa da empresa. A responsabilidade pela revisão é da empresa usuária.",
    ],
  },
  {
    titulo: "6. Privacidade e LGPD",
    paragrafos: [
      "Dados pessoais de usuários (nome, e-mail e registros de acesso) são tratados para autenticação, segurança e auditoria, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).",
      "O titular pode solicitar acesso, correção ou exclusão dos seus dados pessoais pelo canal de contato informado pela empresa responsável pela plataforma.",
    ],
  },
  {
    titulo: "7. Uso adequado",
    paragrafos: [
      "É proibido usar a plataforma para fins ilícitos, tentar acessar dados de outras empresas, contornar mecanismos de segurança ou sobrecarregar o serviço de forma intencional.",
      "O descumprimento destes termos pode levar à suspensão ou ao cancelamento do acesso.",
    ],
  },
  {
    titulo: "8. Disponibilidade e limitação de responsabilidade",
    paragrafos: [
      "A plataforma é oferecida com esforço razoável de disponibilidade e segurança, sem garantia de funcionamento ininterrupto.",
      "Na extensão permitida pela lei, a plataforma não responde por decisões técnicas, comerciais ou financeiras tomadas com base nas referências apresentadas.",
    ],
  },
  {
    titulo: "9. Alterações e encerramento",
    paragrafos: [
      "Estes termos podem ser atualizados. Quando houver mudança relevante, a nova versão será apresentada e poderá exigir novo aceite.",
      "A empresa pode encerrar a conta a qualquer momento. Após o encerramento, os dados serão excluídos ou devolvidos conforme combinado e a legislação aplicável.",
    ],
  },
  {
    titulo: "10. Foro",
    paragrafos: [
      "Estes termos seguem a legislação brasileira. Fica eleito o foro da comarca da sede da empresa responsável pela plataforma para resolver eventuais conflitos.",
    ],
  },
];
