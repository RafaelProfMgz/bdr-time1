from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Configuracao(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SIMILARIDADE_", extra="ignore")

    max_candidatos: int = 1000
    max_corpo_bytes: int = 1_048_576
    max_concorrencia: int = 4
    espera_vaga_segundos: float = 2.0


@lru_cache
def configuracao() -> Configuracao:
    return Configuracao()
