"""A small identity provider for the tests: it signs its answers with a key of its own.

allauth and upstream check these answers as they check any other. The tests are in test_sso.py.
"""

import base64
import json
import time
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlencode, urlsplit
from zlib import decompress

import jwt
import requests
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from django.test import Client
from knox.models import AuthToken
from onelogin.saml2.utils import OneLogin_Saml2_Utils

from global_settings.models import GlobalSettings
from guard.tests.test_mfa import SIGN_IN, assert_refused, client_with
from iam.sso.saml.defaults import DEFAULT_SAML_SETTINGS

APP = "https://ciso.example.test"
IDP = "https://idp.example.test"
MFA_CONTEXT = "https://refeds.org/profile/mfa"
PASSWORD_CONTEXT = "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport"
PERSISTENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"
TRANSIENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:transient"
EMAIL_ID = "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def pem(key):
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()


def certificate(key):
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "idp")])
    now = datetime.now(timezone.utc)
    return (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .sign(key, hashes.SHA256())
        .public_bytes(serialization.Encoding.PEM)
        .decode()
    )


CERTIFICATE = certificate(KEY)


def store(provider, more=None, **settings):
    value = {
        "is_enabled": True,
        "provider": provider,
        "provider_id": provider,
        "client_id": "ciso" if provider == "openid_connect" else "0",
        "secret": "the-secret-at-the-provider",
        "settings": {"name": provider, "sp": {"entity_id": "ciso"}, **settings},
        **(more or {}),
    }
    GlobalSettings.objects.update_or_create(name="sso", defaults={"value": value})


class Provider:
    """What both protocols share: a browser that goes to the provider and comes back."""

    def __init__(self):
        self.browser = Client()
        self.more = {}

    def ask(self, page="/risk-assessments?page=2", **fields):
        """The button on the sign-in page."""
        return self.browser.post(
            "/api/iam/sso/redirect/",
            {
                "provider": "ciso",
                "process": "login",
                "callback_url": f"{APP}/sso/authenticate?{urlencode({'next': page})}",
                **fields,
            },
        )

    def go(self, *args, **fields):
        """The question that the provider gets."""
        answer = self.ask(*args, **fields)
        assert answer.status_code == 302, answer.content
        return urlsplit(answer["Location"])

    def sign_in(self, page="/risk-assessments?page=2", **said):
        return Answer(self.come_back(self.go(page), **said))


class Answer:
    """Where the app sends the browser, and what the browser may do there."""

    def __init__(self, response):
        self.response = response
        self.location = response.get("Location", "")
        cookie = response.cookies.get("token")
        self.token = cookie.value if cookie and cookie.value else None
        session = response.cookies.get("allauth_session_token")
        self.session = session.value if session else None

    @property
    def error(self):
        return parse_qs(urlsplit(self.location).query).get("error", [None])[0]

    def ask(self, method, path, data=None):
        return Client().generic(
            method,
            SIGN_IN + path,
            json.dumps(data) if data else "",
            content_type="application/json",
            headers={"X-Session-Token": self.session},
        )

    def nobody_got_in(self):
        assert self.location.startswith(f"{APP}/login?error="), self.location
        assert self.token is None and self.session is None
        assert not AuthToken.objects.exists()
        return self.error

    def waits_for_the_code(self):
        assert self.location.startswith(f"{APP}/sso/code?next="), self.location
        assert self.token is None and not AuthToken.objects.exists()
        flows = self.ask("GET", "auth/session").json()["data"]["flows"]
        waiting = [flow for flow in flows if flow.get("is_pending")]
        assert [flow["id"] for flow in waiting] == ["mfa_authenticate"]
        return waiting[0]["types"]

    def enter(self, code):
        return self.ask("POST", "auth/2fa/authenticate", {"code": code})

    def is_let_in(self, page=f"{APP}/risk-assessments?page=2"):
        assert self.location == page, self.location
        assert client_with(self.token).get("/api/folders/").status_code == 200

    def has_to_set_one_up(self):
        assert self.token and self.location.startswith(APP) and not self.error, (
            self.location
        )
        assert_refused(client_with(self.token).get("/api/folders/"))


class Oidc(Provider):
    name = "openid_connect"

    def __init__(self, monkeypatch, **settings):
        super().__init__()
        store(self.name, server_url=IDP, **settings)
        self.down = False
        self.signs_with = KEY
        provider = self

        class Session(requests.Session):
            def request(self, method, url, **kwargs):
                return provider.answer(url, **kwargs)

        monkeypatch.setattr(
            DefaultSocialAccountAdapter, "get_requests_session", lambda self: Session()
        )

    def answer(self, url, data=None, **kwargs):
        if self.down:
            raise requests.ConnectionError("nobody answers")
        if url.endswith("/token"):
            self.exchanged = data
            body = {"access_token": "x", "token_type": "Bearer"}
            if self.id_token:
                body["id_token"] = self.id_token
        elif url.endswith("/keys"):
            numbers = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key()))
            body = {"keys": [{**numbers, "kid": "1", "alg": "RS256"}]}
        elif url.endswith("/userinfo"):
            body = self.userinfo
        else:
            assert url == f"{IDP}/.well-known/openid-configuration"
            body = {
                "issuer": IDP,
                "authorization_endpoint": f"{IDP}/auth",
                "token_endpoint": f"{IDP}/token",
                "userinfo_endpoint": f"{IDP}/userinfo",
                "jwks_uri": f"{IDP}/keys",
                "end_session_endpoint": f"{IDP}/logout",
                "token_endpoint_auth_methods_supported": ["client_secret_post"],
            }
        response = requests.Response()
        response.status_code = 200
        response.headers["content-type"] = "application/json"
        response._content = json.dumps(body).encode()
        return response

    def come_back(self, question, *, no_token=False, wrong_nonce=False, **claims):
        asked = {key: value[0] for key, value in parse_qs(question.query).items()}
        self.asked = asked
        now = int(time.time())
        said = {
            "iss": IDP,
            "aud": "ciso",
            "sub": "person-1",
            "iat": now,
            "exp": now + 300,
            "nonce": "wrong" if wrong_nonce else asked["nonce"],
            "email": "person@tests.local",
            "email_verified": True,
            **claims,
        }
        said = {key: value for key, value in said.items() if value is not None}
        self.userinfo = {
            key: said[key] for key in ("sub", "email", "email_verified") if key in said
        } | self.more
        self.id_token = None
        if not no_token:
            self.id_token = jwt.encode(
                said, self.signs_with, algorithm="RS256", headers={"kid": "1"}
            )
        return self.deliver()

    def deliver(self):
        return self.browser.get(
            urlsplit(self.asked["redirect_uri"]).path,
            {"code": "one-time", "state": self.asked["state"]},
        )


ASSERTION = """<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"
 xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_{response}" Version="2.0"
 IssueInstant="{now}" Destination="{acs}" {to}><saml:Issuer>{idp}</saml:Issuer>
<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/>
</samlp:Status><saml:Assertion xmlns:xs="http://www.w3.org/2001/XMLSchema"
 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ID="_{id}" Version="2.0"
 IssueInstant="{now}"><saml:Issuer>{idp}</saml:Issuer><saml:Subject>
<saml:NameID Format="{format}">{name}</saml:NameID><saml:SubjectConfirmation
 Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData
 NotOnOrAfter="{until}" Recipient="{acs}" {asked}/></saml:SubjectConfirmation></saml:Subject>
<saml:Conditions NotBefore="{since}" NotOnOrAfter="{until}"><saml:AudienceRestriction>
<saml:Audience>ciso</saml:Audience></saml:AudienceRestriction></saml:Conditions>
<saml:AuthnStatement AuthnInstant="{now}" SessionIndex="s1"><saml:AuthnContext>
<saml:AuthnContextClassRef>{context}</saml:AuthnContextClassRef></saml:AuthnContext>
</saml:AuthnStatement><saml:AttributeStatement>{attributes}</saml:AttributeStatement>
</saml:Assertion></samlp:Response>"""

ATTRIBUTE = (
    '<saml:Attribute Name="{}"><saml:AttributeValue xsi:type="xs:string">{}'
    "</saml:AttributeValue></saml:Attribute>"
)


class Saml(Provider):
    name = "saml"

    def __init__(self, monkeypatch, **settings):
        super().__init__()
        advanced = settings.pop("advanced", {})
        store(
            self.name,
            attribute_mapping={
                "uid": [],
                "email": ["mail"],
                "email_verified": ["email_verified"],
            },
            idp={
                "entity_id": IDP,
                "sso_url": f"{IDP}/saml",
                "slo_url": f"{IDP}/slo",
                "x509cert": CERTIFICATE,
            },
            advanced={**DEFAULT_SAML_SETTINGS["advanced"], **advanced},
            **settings,
        )
        self.signs_with = KEY
        self.format = PERSISTENT

    def come_back(
        self,
        question,
        *,
        sub="person-1",
        email="person@tests.local",
        email_verified=True,
        context=PASSWORD_CONTEXT,
        unsigned=False,
        unasked=False,
        names_no_question=False,
        only_assertion_signed=False,
        iss=IDP,
    ):
        """With `names_no_question` the assertion names no question. The app has to refuse it."""
        request_id = self.read(question)
        if isinstance(email_verified, bool):
            email_verified = str(email_verified).lower()
        said = {"mail": email, "email_verified": email_verified}
        now, moment = datetime.now(timezone.utc), "%Y-%m-%dT%H:%M:%SZ"
        xml = ASSERTION.format(
            response=uuid.uuid4(),
            id=uuid.uuid4(),
            now=now.strftime(moment),
            since=(now - timedelta(minutes=1)).strftime(moment),
            until=(now + timedelta(minutes=5)).strftime(moment),
            acs=self.acs,
            to="" if unasked else f'InResponseTo="{request_id}"',
            asked=""
            if unasked or names_no_question
            else f'InResponseTo="{request_id}"',
            idp=iss,
            format=self.format,
            name=sub,
            context=context,
            attributes="".join(
                ATTRIBUTE.format(*item) for item in said.items() if item[1] is not None
            ),
        )
        if only_assertion_signed:
            start, end = xml.index("<saml:Assertion"), xml.index("</samlp:Response>")
            space = 'xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"'
            assertion = xml[start:end].replace(
                "<saml:Assertion", f"<saml:Assertion {space}", 1
            )
            xml = xml[:start] + self.sign(assertion) + xml[end:]
        elif not unsigned:
            xml = self.sign(xml)
        self.xml, self.request_id = xml, request_id
        return self.deliver()

    def read(self, question):
        """The id of the question, and where the answer has to go."""
        asked = parse_qs(question.query)["SAMLRequest"][0]
        asked = decompress(base64.b64decode(asked), -15).decode()
        self.acs = asked.partition('AssertionConsumerServiceURL="')[2].partition('"')[0]
        return asked.partition('ID="')[2].partition('"')[0]

    def sign(self, xml):
        xml = OneLogin_Saml2_Utils.add_sign(
            xml, pem(self.signs_with), certificate(self.signs_with)
        )
        return xml.decode() if isinstance(xml, bytes) else xml

    def same_assertion_for(self, question):
        """A second answer with the same assertion. The app has to refuse it."""
        request_id = self.read(question)
        self.xml = self.xml.replace(self.request_id, request_id, 1)
        self.request_id = request_id
        return self.deliver()

    def deliver(self):
        message = base64.b64encode(self.xml.encode()).decode()
        answer = self.browser.post(
            urlsplit(self.acs).path, {"SAMLResponse": message, "RelayState": "/"}
        )
        assert answer.status_code == 302 and answer["Location"].endswith("/acs/finish/")
        return self.browser.get(urlsplit(answer["Location"]).path)
