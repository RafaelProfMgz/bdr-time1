from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    """Configuração lida apenas de variáveis de ambiente (ou de um .env local)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_name: str = "traco-api"
    app_env: str = "local"
    log_level: str = "INFO"

    # Lista separada por vírgula, ex.: "https://traco.vercel.app,http://localhost:3000"
    cors_origins: str = "http://localhost:3000"

    # Banco: na AWS a senha vem do Secrets Manager gerenciado pelo RDS.
    db_host: str = "localhost"
    db_port: int = 5432
    db_name: str = "traco"
    db_user: str = "traco"
    db_password: str = Field(default="", repr=False)
    # Usuário do app em runtime: sem superuser, sem dono das tabelas, sujeito ao RLS.
    # As migrações usam db_user (dono). Sem db_app_user, o runtime usa db_user e o RLS não vale.
    db_app_user: str = ""
    db_app_password: str = Field(default="", repr=False)

    aws_region: str = "us-east-1"
    s3_bucket: str = "traco-documentos"
    s3_endpoint_url: str | None = None  # MinIO no ambiente local; vazio na AWS
    # Endpoint usado nas URLs assinadas que o navegador abre. Local: a API fala com
    # http://minio:9000 (rede do Docker), mas o navegador só alcança http://localhost:9000.
    s3_endpoint_publico: str | None = None
    sqs_queue_url: str = ""
    sqs_endpoint_url: str | None = None  # ElasticMQ no ambiente local; vazio na AWS

    jwt_secret: str = Field(default="", repr=False)

    meili_url: str = ""
    meili_search_key: str = Field(default="", repr=False)
    meili_index_key: str = Field(default="", repr=False)
    meili_index: str = Field(default="traco_itens", pattern=r"^[A-Za-z0-9_-]+$")

    # Firebase Authentication: o backend só valida o ID token. Login, senha e sessão ficam lá.
    firebase_project_id: str = ""
    firebase_auth_emulator_host: str = ""
    # JSON da service account (conteúdo, não caminho). Na AWS vem do Secrets Manager.
    # Sem ela o token é validado pela assinatura, mas não dá para checar revogação.
    firebase_credentials_json: str = Field(default="", repr=False)
    # Recusa token revogado ou de conta desativada (faz 1 chamada ao Firebase por requisição).
    firebase_check_revoked: bool = True

    # Transcrição do áudio do pedido com faster-whisper no próprio backend (o áudio não sai daqui).
    # Modelos: tiny, base, small, medium. Os pesos são baixados na primeira transcrição.
    whisper_model: str = "base"
    whisper_dir: str | None = None  # pasta dos pesos; vazio = cache padrão do Hugging Face

    # Assistente do Planejar (Amazon Bedrock). Credencial IAM própria (separada das chaves do
    # S3/MinIO, que não expira) ou, na falta dela, uma Bedrock API key (bearer token, até 12 h).
    # Nenhuma das duas = assistente desligado (a rota responde 503).
    bedrock_aws_access_key_id: str = Field(default="", repr=False)
    bedrock_aws_secret_access_key: str = Field(default="", repr=False)
    aws_bedrock_key: str = Field(default="", repr=False)
    bedrock_region: str = "us-east-1"
    bedrock_modelo: str = "us.amazon.nova-2-lite-v1:0"

    @model_validator(mode="after")
    def validar_ambiente_do_firebase(self) -> "Settings":
        if self.firebase_auth_emulator_host and self.app_env != "local":
            raise ValueError("FIREBASE_AUTH_EMULATOR_HOST exige APP_ENV=local")
        return self

    @property
    def meili_index_textos(self) -> str:
        """Índice do texto dos documentos, ao lado do de itens (as chaves cobrem os dois)."""
        return f"{self.meili_index}_textos"

    @property
    def meili_index_obras(self) -> str:
        return f"{self.meili_index}_obras"

    @property
    def meili_index_orcamentos(self) -> str:
        return f"{self.meili_index}_orcamentos"

    @property
    def meili_index_historico(self) -> str:
        """Histórico das planilhas de gestão (ver `app/indexar_historico.py`)."""
        return f"{self.meili_index}_historico"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def database_url(self) -> URL:
        """Conexão do app em runtime (usuário sujeito ao RLS quando configurado)."""
        if self.db_app_user:
            return self._url(self.db_app_user, self.db_app_password)
        return self.migration_url

    @property
    def migration_url(self) -> URL:
        """Conexão do dono do banco: só para migrações e administração."""
        return self._url(self.db_user, self.db_password)

    def _url(self, usuario: str, senha: str) -> URL:
        return URL.create(
            drivername="postgresql+psycopg",
            username=usuario,
            password=senha,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )


@lru_cache
def get_settings() -> Settings:
    diretorio_chaves = Path("/run/traco-meili")
    return Settings(_secrets_dir=diretorio_chaves if diretorio_chaves.is_dir() else None)
