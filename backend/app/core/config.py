from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    """Configuração lida apenas de variáveis de ambiente (ou de um .env local)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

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

    aws_region: str = "us-east-1"
    s3_bucket: str = "traco-documentos"
    s3_endpoint_url: str | None = None  # MinIO no ambiente local; vazio na AWS
    sqs_queue_url: str = ""
    sqs_endpoint_url: str | None = None  # ElasticMQ no ambiente local; vazio na AWS

    jwt_secret: str = Field(default="", repr=False)

    # Firebase Auth (M1 do MoSCoW). Validar tokens exige só o project id. check_revoked e
    # adicionar membros exigem a conta de serviço via GOOGLE_APPLICATION_CREDENTIALS
    # (fora do repositório).
    firebase_project_id: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def database_url(self) -> URL:
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
