"""Only trusted server code can bind operations. A model can never grant a permission."""

from dataclasses import dataclass
from types import MappingProxyType


@dataclass(frozen=True)
class Policy:
    private: bool = False
    persistent: bool = False
    enabled: bool = True


REGISTRY = MappingProxyType(
    {
        "calculator": Policy(),
        "search": Policy(),
        "files": Policy(private=True, persistent=True),
        "research": Policy(private=True),
        # Requires a future server-side, single-use confirmation flow.
        "actions": Policy(private=True, persistent=True, enabled=False),
    }
)


@dataclass(frozen=True)
class Access:
    user_id: int | None
    grants: frozenset[str]
    temporary: bool = False

    def invoke(self, name, handler, *args, **kwargs):
        policy = REGISTRY.get(name)
        if (
            not policy
            or not policy.enabled
            or name not in self.grants
            or (policy.private and not self.user_id)
            or (policy.persistent and self.temporary)
        ):
            raise PermissionError("Tool access denied.")
        return handler(*args, **kwargs)
