"""Configuration, read from the environment.

Replaces the hand-parsed `config/LLM_Config.txt` singleton: that file carried an
absolute path from one developer's machine into the repository, and could not be
supplied by CI or a container. See docs/adr/0007.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from codeexpert.errors import ConfigurationError

# Where Compose mounts `secrets`. A file named after the variable, lower case
# (`codeexpert_llm_api_key`), supplies that setting when neither the environment
# nor `.env` does — so on the VPS the key never enters the container's
# environment, where `docker inspect` would show it. See docs/adr/0011.
SECRETS_DIR = Path("/run/secrets")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CODEEXPERT_",
        env_file=".env",
        env_file_encoding="utf-8",
        # pydantic-settings warns on every instantiation when the directory is
        # missing, which it is on every laptop and in CI.
        secrets_dir=SECRETS_DIR if SECRETS_DIR.is_dir() else None,
        extra="ignore",
    )

    # ── LLM provider ──────────────────────────────────────────────────────────
    # Optional so the server starts without a key: `GET /health` and the docs
    # still work, and `GET /config` reports precisely what is missing.
    llm_api_key: SecretStr | None = None
    llm_model: str = "gpt-4o-mini"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_timeout_seconds: float = Field(default=60.0, gt=0)
    llm_max_retries: int = Field(default=3, ge=1, le=10)

    # ── Deployment ────────────────────────────────────────────────────────────
    # Set by the deploy workflow to the commit it shipped. The package version
    # only moves on a release, so it cannot tell two deploys of main apart.
    commit_sha: str | None = None
    # The built SPA (`frontend/dist`). The image sets it; unset, `/` redirects to
    # the API docs as it always did, so `make run` needs no front-end build.
    frontend_dir: Path | None = None

    # ── Where a run's artefacts live ──────────────────────────────────────────
    # `local` keeps one directory per run under `workspace_root`; `postgres` keeps
    # them in the database. See docs/adr/0012.
    store_backend: Literal["local", "postgres"] = "local"
    # Carries the password, so it is a secret like the API key: it can arrive as
    # `/run/secrets/codeexpert_database_url` and never needs to be in the environment.
    database_url: SecretStr | None = None

    # ── Teachers and sessions ─────────────────────────────────────────────────
    # Off only for plain-http development on a host browsers do not treat as
    # secure. localhost and 127.0.0.1 are secure contexts, so `make run` keeps it.
    session_cookie_secure: bool = True
    session_ttl_hours: int = Field(default=7 * 24, gt=0)
    # Generations one teacher may start in any 24 hours. Each one is paid to the
    # model provider, so the limit is the bill's ceiling, not a courtesy.
    # 0 turns it off, and is the default for now (#88): the team asked for no
    # quota while the batch is being tried out. Set it again to bring it back.
    daily_generation_limit: int = Field(default=0, ge=0)
    # Requests that compile and run a question's code (re-run, add or edit a
    # case, edit the solution, remove a case) one teacher may make in any hour.
    # Protects the machine that runs the code. See docs/adr/0030.
    test_run_hourly_limit: int = Field(default=30, ge=1)

    # ── Scope verification ────────────────────────────────────────────────────
    # How many times a solution that breaks the constraints is generated again
    # before the question fails. 0 turns regeneration off. See docs/adr/0023.
    scope_max_regenerations: int = Field(default=2, ge=0, le=5)

    # ── Filesystem ────────────────────────────────────────────────────────────
    workspace_root: Path = Path("var/runs")

    # ── Local execution limits ────────────────────────────────────────────────
    # Resource limits, not isolation. See docs/adr/0004.
    compile_timeout_seconds: float = Field(default=20.0, gt=0)
    run_timeout_seconds: float = Field(default=5.0, gt=0)
    run_max_output_bytes: int = Field(default=64 * 1024, gt=0)

    # ── Where code runs ───────────────────────────────────────────────────────
    # `local` compiles with the gcc in this container; `judge0` sends the code to
    # a Judge0 instance on another machine, the sandbox. See docs/adr/0027.
    execution_backend: Literal["local", "judge0"] = "local"
    judge0_url: str | None = None
    # Judge0's AUTHN_TOKEN, sent as X-Auth-Token. A secret like the API key.
    judge0_auth_token: SecretStr | None = None
    # 50 is "C (GCC 9.2.0)" in Judge0 CE 1.13.
    judge0_language_id: int = Field(default=50, ge=1)
    judge0_memory_limit_kb: int = Field(default=128_000, ge=2048)
    judge0_timeout_seconds: float = Field(default=30.0, gt=0)
    # Student code is untrusted. With `local` it would run in the API's own
    # container, so submissions are refused unless this says the risk is taken
    # knowingly — on a laptop, never with real students. See docs/adr/0027.
    allow_unsandboxed_student_code: bool = False

    # ── Submissions ───────────────────────────────────────────────────────────
    submission_max_bytes: int = Field(default=64 * 1024, gt=0)
    # Per student and activity, in any hour. Protects the sandbox, not the grade.
    submission_hourly_limit: int = Field(default=30, ge=1)
    # A student's code is personal data (LGPD). Deleted after this many days by
    # the sweep that runs at startup.
    submission_retention_days: int = Field(default=365, ge=1)

    # ── Materials ─────────────────────────────────────────────────────────────
    # Largest file a teacher may upload to a list: slides, a PDF. Kept in the
    # database in production, so it is capped (docs/adr/0028).
    material_max_bytes: int = Field(default=20 * 1024 * 1024, gt=0)

    @field_validator("commit_sha")
    @classmethod
    def _blank_commit_is_unset(cls, value: str | None) -> str | None:
        # `CODEEXPERT_COMMIT_SHA=` (an empty line copied from .env.example) must
        # read as "not deployed", not as a commit named "".
        return (value or "").strip() or None

    def require_api_key(self) -> str:
        """Return the API key, or explain how to set it."""
        if self.llm_api_key is None or not self.llm_api_key.get_secret_value().strip():
            raise ConfigurationError(
                "CODEEXPERT_LLM_API_KEY is not set. Copy .env.example to .env and "
                "fill it in, export the variable in your shell, or mount it as "
                f"{SECRETS_DIR}/codeexpert_llm_api_key."
            )
        return self.llm_api_key.get_secret_value()


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Process-wide settings. Cached so the .env file is read once."""
    return Settings()


def reset_settings_cache() -> None:
    """Drop the cache so the next call re-reads the environment.

    Used by `GET /config` and by tests that patch environment variables.
    """
    get_settings.cache_clear()
