export const FUSO_CIVIL = "UTC";

export const dataCivil = (coluna: string) => `(${coluna} AT TIME ZONE '${FUSO_CIVIL}')::date::text`;

export const anoCivil = (coluna: string) => `extract(year FROM ${coluna} AT TIME ZONE '${FUSO_CIVIL}')::int`;
