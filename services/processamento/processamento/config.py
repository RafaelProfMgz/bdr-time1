from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Configuracao(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PROCESSAMENTO_", extra="ignore")

    # Modelos: tiny, base, small, medium. Os pesos são baixados na primeira transcrição.
    whisper_model: str = "base"
    # Pasta dos pesos; vazio = cache padrão do Hugging Face.
    whisper_dir: str | None = None
    # Arquivo de até 10 MB ou áudio de até 25 MB, mais o envelope multipart.
    max_corpo_bytes: int = 27_262_976
    max_transcricoes: int = 2
    espera_vaga_segundos: float = 2.0


@lru_cache
def configuracao() -> Configuracao:
    return Configuracao()
