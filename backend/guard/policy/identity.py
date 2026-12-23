"""Whose account is this? The answer for a person who comes from an identity provider.

- The provider's own id for the person decides (`sub`, or the SAML subject), together with the
  name of the provider. The e-mail address only makes the first link.
- Addresses are compared letter by letter, and only capital letters make no difference. An address
  with letters outside of ASCII is refused.
- That first link needs an address that the provider marks as verified, or the switch "trust the
  address" on the settings page. "Not verified" is always refused.
- One account has one identity. A second identity with the same address is refused, and so is a
  linked identity whose address has changed. `manage.py unlink_sso` takes a link away.
- No account is made by itself, unless .env and the settings page both say so.

settle() is asked before upstream looks anybody up. guard.policy.provider then compares: when
upstream finds another person than settle() did, nobody gets in.
"""

from typing import NamedTuple

from allauth.socialaccount.models import SocialAccount
from django.core.exceptions import ValidationError

from guard import upstream

# Stored with the link: which provider gave this id. An id counts only together with its provider.
ISSUER = "guard_issuer"

LINKED_ELSEWHERE = "forkSsoLinkedElsewhere"
SUBJECT_CHANGES = "forkSsoSubjectChanges"
TRANSIENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:transient"


class Refused(ValidationError):
    """Nobody gets in. The code is the name of a text in the frontend's messages."""

    def __init__(self, code: str):
        super().__init__(code, code=code)


class Settled(NamedTuple):
    """What settle() found. No person means: upstream may make a new account."""

    person: object | None


def from_id_token(sociallogin, claims: dict, userinfo: dict) -> None:
    if not claims.get("sub") or userinfo.get("sub", claims["sub"]) != claims["sub"]:
        raise Refused(upstream.AuthError.FAILED_SSO)
    settle(
        sociallogin,
        issuer=claims["iss"],
        addresses=[claims.get("email"), userinfo.get("email")],
        said={"id_token": claims, "userinfo": userinfo},
    )


def from_assertion(sociallogin, auth) -> None:
    settings = sociallogin.provider.app.settings
    names = settings.get("attribute_mapping") or {}

    def values(what: str) -> list[str]:
        # The settings page can store several names as one text with commas.
        listed = names.get(what) or sociallogin.provider.default_attribute_mapping[what]
        listed = [listed] if isinstance(listed, str) else listed
        listed = [name.strip() for text in listed if text for name in text.split(",")]
        return [value for name in listed for value in auth.get_attribute(name) or []]

    name_id = auth.get_nameid()
    if sociallogin.account.uid == name_id and auth.get_nameid_format() == TRANSIENT:
        raise Refused(SUBJECT_CHANGES)
    addresses = values("email")[:1]
    advanced = settings.get("advanced") or {}
    if auth.get_nameid_format() == upstream.NAMEID_EMAIL_ADDRESS or advanced.get(
        "trust_name_id_as_email"
    ):  # then the NameID is an address too
        addresses.append(name_id)
    verified = values("email_verified")[:1]
    settle(
        sociallogin,
        issuer=auth.get_settings().get_idp_data()["entityId"],
        addresses=addresses,
        said={"email_verified": verified[0]} if verified else {},
    )


def settle(sociallogin, *, issuer: str, addresses: list, said: dict) -> None:
    """Refuses, or notes on the sign-in whose account it is."""
    app = sociallogin.provider.app
    # The same rule for OpenID Connect and for SAML.
    try:
        upstream.SocialAccountAdapter._require_verified_email(said, app)
    except ValidationError as error:
        raise Refused(error.code) from error

    account = sociallogin.account
    links = SocialAccount.objects.select_related("user")
    link = links.filter(provider=account.provider, uid=account.uid).first()
    if link and link.extra_data.get(ISSUER) != issuer:
        raise Refused(LINKED_ELSEWHERE)

    addresses = {a.lower() for a in _plain(addresses)}
    if len(addresses) > 1:
        raise Refused(upstream.AuthError.FAILED_SSO)
    if not addresses and not link:
        raise Refused(upstream.AuthError.EMAIL_VERIFICATION_CLAIM_MISSING)
    person = link and link.user
    if addresses:
        (address,) = addresses
        found = list(upstream.User.objects.filter(email__iexact=address)[:2])
        if any(not _is_address_of(user, address) for user in found):
            raise Refused(LINKED_ELSEWHERE)
        if len(found) > 1 or (link and found != [link.user]):
            raise Refused(LINKED_ELSEWHERE)
        person = found[0] if found else None
        if person and not link and links.filter(user=person).exists():
            raise Refused(LINKED_ELSEWHERE)
    if person is None and not may_make_accounts(app):
        raise Refused(upstream.AuthError.USER_DOES_NOT_EXIST)

    account.extra_data = {**account.extra_data, ISSUER: issuer}
    sociallogin.guard_settled = Settled(person)


def _plain(addresses: list) -> list[str]:
    addresses = [a for a in addresses if isinstance(a, str) and a]
    if not all(a.isascii() for a in addresses):
        raise Refused(upstream.AuthError.FAILED_SSO)
    return addresses


def _is_address_of(user, address: str) -> bool:
    return user.email.isascii() and user.email.lower() == address


def may_make_accounts(app) -> bool:
    """guard/profile.py leaves the module off unless .env switches it on."""
    return bool(app.jit_provisioning_enabled) and upstream.ff_is_enabled(
        "jit_provisioning"
    )


def confirm(sociallogin) -> None:
    """Has upstream found the same person? Asked after its own search."""
    settled = getattr(sociallogin, "guard_settled", None)
    if settled is None:  # came in through a way that guard does not know
        raise Refused(upstream.AuthError.FAILED_SSO)
    if sociallogin.is_existing and settled.person not in (None, sociallogin.user):
        raise Refused(LINKED_ELSEWHERE)
