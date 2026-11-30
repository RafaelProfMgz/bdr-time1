import { ApiProperty } from "@nestjs/swagger";
import { inteiroJson } from "../../../acervo/infra/inteiro-json";
import type { ArquivoCriado as Criado, UrlDeLeitura } from "../../application/arquivos.service";
import type { DocumentoRegistro } from "../../domain/arquivo";

const texto = () => ApiProperty({ type: String, nullable: true });

export class Arquivo {
  @ApiProperty({ type: "integer" }) id!: number;
  @ApiProperty() nome_arquivo!: string;
  @texto() extensao!: string | null;
  @ApiProperty({ type: "integer", nullable: true }) tamanho_bytes!: number | null;
  @texto() disciplina!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, format: "date-time" }) criado_em!: string;
}

export class ArquivoCriado {
  @ApiProperty({ type: () => Arquivo }) arquivo!: Arquivo;
  @texto() upload_url!: string | null;
  @ApiProperty() ja_existia!: boolean;
}

export class UrlArquivo {
  @ApiProperty() url!: string;
  @ApiProperty({ type: "integer" }) expira_em_segundos!: number;
}

export const arquivo = (d: DocumentoRegistro): Arquivo => ({
  id: inteiroJson(d.id),
  nome_arquivo: d.nome_arquivo,
  extensao: d.extensao,
  tamanho_bytes: d.tamanho_bytes === null ? null : inteiroJson(d.tamanho_bytes),
  disciplina: d.disciplina,
  status: d.status,
  criado_em: d.criado_em,
});

export const arquivoCriado = ({ arquivo: documento, upload_url, ja_existia }: Criado): ArquivoCriado => ({
  arquivo: arquivo(documento), upload_url, ja_existia,
});

export const urlArquivo = ({ url, expira_em_segundos }: UrlDeLeitura): UrlArquivo => ({ url, expira_em_segundos });
