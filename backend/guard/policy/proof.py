"""Did the identity provider itself ask this person for a second factor? (AD-4)

Its word counts only when .env names the exact values that stand for a second factor there, and
only from a signed answer: `amr` and `acr` in the ID token, AuthnContext in the SAML assertion.
Everybody else enters guard's own second factor after single sign-on. Nothing is guessed: with no
value in .env no answer counts.
"""

from allauth.account.internal.flows.login import get_authentication_records

from guard import profile

# How the proof is written into the session, next to the other ways to sign in.
BY_PROVIDER = {"method": "mfa", "type": "provider"}


def counts() -> bool:
    """Does the provider's word count at all at the moment?"""
    return profile.SSO_ON and any(profile.SSO_PROOF.values())


def in_id_token(claims: dict) -> bool:
    return _names(claims.get("amr"), "amr") or _names(claims.get("acr"), "acr")


def in_assertion(contexts) -> bool:
    return _names(contexts, "context")


def is_in_session(request, user) -> bool:
    return any(
        BY_PROVIDER.items() <= record.items()
        for record in get_authentication_records(request, user)
    )


def _names(found, kind: str) -> bool:
    found = found if isinstance(found, (list, tuple)) else [found]
    accepted = profile.SSO_PROOF[kind] if profile.SSO_ON else ()
    return any(value in accepted for value in found if isinstance(value, str))
