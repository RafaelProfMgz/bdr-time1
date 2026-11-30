import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Body, Controller, Get, HttpCode, Module, Param, Post, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Type } from "class-transformer";
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsPositive,
  IsString, Length, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";
import { EmpresaDto, MembroDto } from "../../modules/empresa/presentation/http/empresa.dto";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "./http";
import { casos } from "./pydantic.casos";
import {
  IsPydanticDecimal, serializavel, lerBooleano, lerDecimal, lerInteiro, lerLista, lerLiteral, lerNumero, lerTexto, parametro, type Resultado,
} from "./pydantic";

enum Papel { admin = "admin", comercial = "comercial" }

class Filho {
  @IsString() @MinLength(2) campo!: string;
}

class Probe {
  @IsString() @Length(2, 10) nome!: string;
  @IsOptional() @IsString() @MaxLength(5) opcional?: string | null;
  @IsInt() @Min(0) @Max(100) quantidade!: number;
  @IsInt() @IsPositive() @Max(9) posicao!: number;
  @IsNumber() preco!: number;
  @IsPydanticDecimal({ ge: 0, maxDigits: 16, decimalPlaces: 4 }) valor!: string;
  @IsBoolean() ativo!: boolean;
  @IsIn(["admin", "comercial"]) grupo!: string;
  @IsEnum(Papel) papel!: Papel;
  @Matches(/^[0-9]{8}$/) codigo!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @ValidateNested({ each: true }) @Type(() => Filho) itens!: Filho[];
  @IsOptional() @ValidateNested() @Type(() => Filho) filho?: Filho | null;
  @IsString() @Length(1, 1) curto = "a";
  @IsNumber() @Min(0) @Max(10) nota = 5;
  @IsIn(["a", "b", "c"]) fase = "a";
  @IsArray() @ArrayMaxSize(1) tags: string[] = [];
}

class Consulta {
  @IsInt() @Min(1) @Max(500) limite = 100;
  @IsInt() obrig!: number;
}

@Controller()
class ProbeController {
  @Post("probe") @HttpCode(200) probe(@Body() input: Probe) {
    return input;
  }

  @Post("membros") @HttpCode(200) membros(@Body() input: MembroDto) {
    return input;
  }

  @Post("empresas") @HttpCode(200) empresas(@Body() input: EmpresaDto) {
    return input;
  }

  @Get("q")
  consulta(
    @Query("obrig", parametro({ tipo: "inteiro" })) obrig: number,
    @Query("limite", parametro({ tipo: "inteiro", ge: 1, le: 500, padrao: 100 })) limite: number,
    @Query("busca", parametro({ tipo: "texto", maxLength: 5, opcional: true })) busca: string | undefined,
    @Query("nota", parametro({ tipo: "numero", padrao: 1 })) nota: number,
    @Query("ativo", parametro({ tipo: "booleano", padrao: false })) ativo: boolean,
    @Query("grupo", parametro({ tipo: "literal", valores: ["a", "b"], padrao: "a" })) grupo: string,
  ) {
    return { obrig, limite, busca, nota, ativo, grupo };
  }

  @Get("qd")
  modelo(@Query() consulta: Consulta) {
    return consulta;
  }

  @Get("p/:obra_id")
  caminho(@Param("obra_id", parametro({ tipo: "inteiro", gt: 0, le: 2147483647 })) id: number) {
    return { id };
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

test("422 sai igual ao FastAPI/Pydantic do legado", async (t) => {
  const app = await NestFactory.create<NestExpressApplication>(ProbeModule, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  });
  t.after(() => app.close());
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  const divergencias: { nome: string; recebido: unknown; esperado: unknown }[] = [];
  for (const caso of casos) {
    const response = await fetch(`${base}${caso.url}`, {
      method: caso.metodo,
      ...(caso.corpo === undefined ? {} : {
        headers: { "Content-Type": "application/json" },
        body: caso.corpo,
      }),
    });
    const recebido = response.status === 422 ? (await response.json() as { detail: unknown }).detail : response.status;
    const esperado = caso.status === 422 ? caso.detail : caso.status;
    try {
      assert.deepEqual(recebido, esperado);
    } catch {
      divergencias.push({ nome: caso.nome, recebido, esperado });
    }
  }
  assert.deepEqual(divergencias, []);
});

test("casos de divergência intencional esperam 422 e citam o motivo", () => {
  const intencionais = casos.filter((caso) => caso.divergencia !== undefined);
  assert.ok(intencionais.length > 0);
  for (const caso of intencionais) {
    assert.equal(caso.status, 422, caso.nome);
    assert.match(caso.corpo ?? "", /NaN|Infinity/, caso.nome);
    assert.match(JSON.stringify(caso.detail), /"(NaN|Infinity|-Infinity)"/, caso.nome);
  }
});

test("os valores aceitos pelo Pydantic são convertidos antes da validação", async (t) => {
  const received: unknown[] = [];

  @Controller()
  class Eco {
    @Post("eco") @HttpCode(200) eco(@Body() input: Probe) {
      received.push(input);
    }
  }

  @Module({ controllers: [Eco] })
  class EcoModule {}

  const app = await NestFactory.create<NestExpressApplication>(EcoModule, { logger: false, abortOnError: false, bodyParser: false });
  t.after(() => app.close());
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const response = await fetch(`${await app.getUrl()}/eco`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nome: "abc", quantidade: "12", posicao: 1, preco: "1.5", valor: 12.5, ativo: "yes", grupo: "admin",
      papel: "admin", codigo: "12345678", itens: [{ campo: "ab" }],
    }),
  });
  assert.equal(response.status, 200);
  const [entity] = received as Probe[];
  assert.equal(entity.quantidade, 12);
  assert.equal(entity.preco, 1.5);
  assert.equal(entity.valor, "12.5");
  assert.equal(entity.ativo, true);
  assert.ok(entity.itens[0] instanceof Filho);
});

test("float aceita NaN, Infinity e -Infinity como o decoder Python", async (t) => {
  const received: Probe[] = [];

  @Controller()
  class Eco {
    @Post("eco") @HttpCode(200) eco(@Body() input: Probe) {
      received.push(input);
    }
  }

  @Module({ controllers: [Eco] })
  class EcoModule {}

  const app = await NestFactory.create<NestExpressApplication>(EcoModule, { logger: false, abortOnError: false, bodyParser: false });
  t.after(() => app.close());
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const url = `${await app.getUrl()}/eco`;
  const corpo = (preco: string, extra = "") => `{"nome": "abc", "quantidade": 1, "posicao": 1, "preco": ${preco}, "valor": "1.5", "ativo": true, "grupo": "admin", "papel": "admin", "codigo": "12345678", "itens": [{"campo": "ab"}]${extra}}`;
  for (const literal of ["NaN", "Infinity", "-Infinity"]) {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo(literal, `, "texto": "${literal}", "extra": ${literal}`) });
    assert.equal(response.status, 200, literal);
  }
  assert.ok(Number.isNaN(received[0].preco));
  assert.equal(received[1].preco, Number.POSITIVE_INFINITY);
  assert.equal(received[2].preco, Number.NEGATIVE_INFINITY);
  assert.equal(received[0].nome, "abc");
});

test("leitores reproduzem as regras de conversão do Pydantic", () => {
  const falha = (result: Resultado<unknown>) => (result.ok ? undefined : result.type);
  assert.deepEqual(lerInteiro("1_000"), { ok: true, value: 1000 });
  assert.deepEqual(lerInteiro(" +7 "), { ok: true, value: 7 });
  assert.deepEqual(lerInteiro(1.0), { ok: true, value: 1 });
  assert.deepEqual(lerInteiro(true), { ok: true, value: 1 });
  for (const text of ["1.50", "1e2", "", "1.", ".5", "0x10", "٣"]) assert.equal(falha(lerInteiro(text)), "int_parsing", text);
  assert.equal(falha(lerInteiro(1.5)), "int_from_float");
  for (const naoFinito of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(falha(lerInteiro(naoFinito)), "finite_number");
    assert.equal(falha(lerDecimal(naoFinito)), "finite_number");
    assert.equal(falha(lerTexto(naoFinito)), "string_type");
  }
  assert.deepEqual(serializavel({ a: [Number.NaN, 1], b: { c: -Infinity }, d: Infinity }), { a: ["NaN", 1], b: { c: "-Infinity" }, d: "Infinity" });
  const limpo = { a: [1, "x"] };
  assert.equal(serializavel(limpo), limpo);
  assert.equal(falha(lerInteiro(null)), "int_type");
  assert.deepEqual(lerNumero("1e3"), { ok: true, value: 1000 });
  assert.deepEqual(lerNumero(".5"), { ok: true, value: 0.5 });
  assert.equal(falha(lerNumero("")), "float_parsing");
  assert.equal(falha(lerNumero(null)), "float_type");
  assert.deepEqual(lerBooleano("TRUE"), { ok: true, value: true });
  assert.deepEqual(lerBooleano(0), { ok: true, value: false });
  assert.equal(falha(lerBooleano(" true ")), "bool_parsing");
  assert.equal(falha(lerBooleano(2)), "bool_parsing");
  assert.equal(falha(lerBooleano(1.5)), "bool_type");
  assert.deepEqual(lerDecimal("1e3", { maxDigits: 4 }), { ok: true, value: "1e3" });
  assert.equal(falha(lerDecimal("1e20", { maxDigits: 16 })), "decimal_max_digits");
  assert.equal(falha(lerDecimal("0.05", { maxDigits: 2, decimalPlaces: 2 })), undefined);
  assert.equal(falha(lerDecimal("nan")), "finite_number");
  assert.equal(falha(lerDecimal("1,5")), "decimal_parsing");
  assert.equal(falha(lerDecimal(true)), "decimal_type");
  assert.equal(falha(lerTexto("", { minLength: 1 })), "string_too_short");
  assert.equal(falha(lerLiteral("x", ["a"])), "literal_error");
  assert.equal(falha(lerLista([1, 2], { maxLength: 1 })), "too_long");
});

test("parâmetro opcional ausente passa sem valor e o padrão é aplicado", () => {
  const meta = { type: "query", data: "limite" } as const;
  assert.equal(parametro({ tipo: "inteiro", padrao: 100 }).transform(undefined, meta), 100);
  assert.equal(parametro({ tipo: "texto", opcional: true }).transform(undefined, meta), undefined);
  assert.equal(parametro({ tipo: "inteiro" }).transform(["1", "2"], meta), 2);
});
