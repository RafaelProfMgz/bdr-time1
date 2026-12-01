from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Configuracao(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PROCESSAMENTO_", extra="ignore")

    # Arquivo de até 10 MB, mais o envelope multipart.
    max_corpo_bytes: int = 11_534_336


@lru_cache
def configuracao() -> Configuracao:
    return Configuracao()
