import { ApiProperty } from "@nestjs/swagger";

export class TextoDoPedido {
  @ApiProperty({ title: "Texto", example: "Armazém graneleiro de 4.800 m²" }) texto!: string;
}

export class Erro {
  @ApiProperty({ example: "exige a permissão orcamento:criar" }) detail!: string;
}
