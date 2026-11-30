import { Catch, Injectable, UnprocessableEntityException, createParamDecorator, type ArgumentsHost, type CanActivate, type ExceptionFilter, type ExecutionContext } from "@nestjs/common";
import { ApiHeader } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { EmpresaService, type Ator } from "../../application/empresa.service";
import { ErroAcesso } from "../../domain/acesso";

type RequestComAtor = Request & { ator: Ator };

@Injectable()
export class FirebaseGuard implements CanActivate {
  constructor(private readonly empresas: EmpresaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<RequestComAtor>();
    request.ator = await this.empresas.autenticar(request.get("Authorization"), {
      ip: request.ip, userAgent: request.get("User-Agent"),
    });
    return true;
  }
}

export const AtorAtual = createParamDecorator((_: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<RequestComAtor>().ator);

export const EmpresaAtiva = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const empresa = context.switchToHttp().getRequest<Request>().get("X-Empresa-Id");
  if (empresa === undefined) return undefined;
  const uuid = /^(?:urn:uuid:)?\{?([a-f0-9]{8})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{12})\}?$/i.exec(empresa);
  if (!uuid) {
    throw new UnprocessableEntityException({
      detail: [{ type: "uuid_parsing", loc: ["header", "x-empresa-id"], msg: "Input should be a valid UUID", input: empresa }],
    });
  }
  return uuid.slice(1).join("-").toLowerCase();
});

export const ApiEmpresaAtiva = () => ApiHeader({
  name: "x-empresa-id", required: false, schema: { type: "string", format: "uuid" },
});

@Catch(ErroAcesso)
export class ErroAcessoFilter implements ExceptionFilter<ErroAcesso> {
  catch(error: ErroAcesso, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error.status === 401) response.setHeader("WWW-Authenticate", "Bearer");
    response.status(error.status).json({ detail: error.message });
  }
}
