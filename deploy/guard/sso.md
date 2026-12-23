# Single sign-on

People sign in through the identity provider of the company instead of a password in this app. It
is off by default. Passwords keep working next to it.

## What it does and does not do

- **Everybody still has a second factor.** After single sign-on the app asks for its own second
  factor, and at the first sign-in it shows how to set one up. It is left out only when the provider
  confirms a second factor in a signed answer, with a word that you name in `.env`.
- **An account is found by a verified e-mail address, and only once.** The first sign-in links the
  account to the provider's own id for this person. After that the id decides. A second identity
  with the same address is refused.
- **Nobody gets an account by signing in**, unless `.env` and the settings page both allow it.
- **"Force SSO" cannot be switched on.** It would take the passwords away, and nobody could sign in
  while the provider is down.
- A person who is removed at the provider still has an account here. Deactivate it here as well.

## What was tested

| Provider | OpenID Connect | SAML |
|---|---|---|
| Keycloak 26.4 | tested in a browser | tested in a browser |
| Microsoft Entra ID | not tested, checked against its documentation | the same |
| Google Workspace | not tested, checked against its documentation | the same |
| Okta | not tested, checked against its documentation | the same |

The documentation was read on 22 December 2026. The links are at the end of each part.

Take OpenID Connect if you can choose. It needs fewer settings. With SAML only Entra ID describes a
word for a second factor.

## Before you start

1. **The app needs a public address.** People have to open it at exactly this address. The sign-in
   does not work at `https://localhost:8443` when `APP_URL` is another one.

   With Tailscale, set both lines in `.env`. Tailscale serves the name without a port and passes
   everything to port 8443.

   ```text
   TAILNET_NAME=pc.example.ts.net
   APP_URL=https://pc.example.ts.net
   ```

   The provider never calls the app. Only the browser goes there, so a name inside Tailscale is
   enough when the provider accepts it. The app does call the provider.
2. **The provider needs `https://` and a certificate from a public authority.** An authority of your
   own is not known inside the container.
3. **Set the clock of this PC automatically.** Answers with a wrong time are refused.
4. **Check that one administrator has a password and a second factor.** This is the way in when the
   provider is down.
5. Make a backup with `cold-backup.ps1`.

## Step 1: switch it on in `.env`

```text
GUARD_SSO=on
```

Then start the app again and store the profile:

```powershell
docker compose up -d
docker exec ciso-guard-backend python manage.py apply_profile
```

Run the second command after every change of `GUARD_SSO` or `GUARD_SSO_NEW_ACCOUNTS`.

## Step 2: open the settings page

Sign in as an administrator at the address in `APP_URL`. Open **Settings**, then **SSO**. The box at
the top shows the addresses for the provider, with a button to copy each one.

These are the exact addresses for `APP_URL=https://pc.example.ts.net`. Only this first part differs in
your install. All that follows it is fixed, also `openid_connect` and `0`.

OpenID Connect, redirect address (redirect URI, sign-in redirect URI):

```text
https://pc.example.ts.net/api/accounts/oidc/openid_connect/login/callback/
```

OpenID Connect, sign-out address (post logout redirect URI, sign-out redirect URI), without a slash at
the end:

```text
https://pc.example.ts.net/login
```

SAML, redirect address (ACS, reply URL, single sign-on URL):

```text
https://pc.example.ts.net/api/accounts/saml/0/acs/
```

SAML, sign-out address (single logout service):

```text
https://pc.example.ts.net/api/accounts/saml/0/sls/
```

SAML, metadata of the app. Some providers take it as a file: open it in your browser and save it.

```text
https://pc.example.ts.net/api/accounts/saml/0/metadata/
```

The provider compares letter by letter. A missing or an extra slash at the end makes it refuse the
sign-in. In the parts below `APP_URL` stands for the first part.

Now go to your provider below. Then turn on **Enable SSO**, save, and test with step 3.

## Step 3: test

```powershell
docker exec ciso-guard-backend python manage.py check_sso
```

It must answer `OK The provider answers`. Each `FAIL` line says what is missing.

Then open a private window and sign in with single sign-on as a person who has an account here. Keep
your own window open until this works.

## Microsoft Entra ID

Not tested.

**OpenID Connect**

1. In the Entra admin center open **App registrations** and add one. Choose accounts **in this
   organizational directory only**. Under **Redirect URI** choose **Web** and enter
   `APP_URL/api/accounts/oidc/openid_connect/login/callback/`.
2. Under **Authentication** add `APP_URL/login` as one more redirect URI. Entra sends people back
   after a sign-out only to a registered address.
3. Under **Certificates & secrets** make a client secret. Copy its value, not its id. Note the day
   when it ends. Nobody can use single sign-on after that day.
4. Under **Token configuration** choose **Add optional claim**, then **ID**, then `email`. Entra
   does not send the address of your own people otherwise.
5. In the app fill in **Client ID**, **Secret** and **Server URL**:
   `https://login.microsoftonline.com/<tenant id>/v2.0/.well-known/openid-configuration`.
   Always enter the tenant id, and never `common` or `organizations`. Then only accounts of your
   directory can sign in.
6. Entra does not say whether an address is verified. There are two ways:
   - Under **Manifest** add the optional claim `xms_edov` to `idToken`. This is the better way.
   - Or turn on **This identity provider does not report whether email addresses are verified** in the
     app. Then the app trusts every address in your directory. Do this only when nobody but your
     administrators can change addresses there, and check the addresses of guests first.
7. In **Enterprise applications** open this app and set **Assignment required** to yes. Then assign
   the people.

*Second factor at Entra:* add the optional claim `amr` to `idToken` under **Manifest**. Entra sends
`mfa` only when a person has completed one. Require it with a Conditional Access policy for this app.
Then set `GUARD_SSO_PROOF_AMR=mfa` in `.env`.

**SAML**

1. Under **Enterprise applications** choose **Create your own application**, not in the gallery. Open
   **Single sign-on**, then **SAML**.
2. **Identifier (Entity ID)**: the same text as **SP Entity ID** in the app. **Reply URL**:
   `APP_URL/api/accounts/saml/0/acs/`. **Logout Url**: `APP_URL/api/accounts/saml/0/sls/`.
3. In the app enter the **App Federation Metadata Url** as **Metadata URL** and the **Microsoft Entra
   Identifier** as **IdP Entity ID**.
4. Turn on the switch about verified addresses, with the same care as above.

*Second factor at Entra:* it writes the method into the assertion. These words need two factors or a
key with a PIN. Name only those that your people use, with a comma between them:

```text
GUARD_SSO_PROOF_CONTEXT=urn:oasis:names:tc:SAML:2.0:ac:classes:MobileTwoFactorContract,urn:oasis:names:tc:SAML:2.0:ac:classes:SmartcardPKI
```

A code from an authenticator app comes as `TimeSyncToken`. Its description does not say that a
password was asked too, so do not name it.

Sources: [ID token](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference),
[optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference),
[OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc),
[SAML](https://learn.microsoft.com/en-us/entra/identity-platform/single-sign-on-saml-protocol),
[SAML sign-out](https://learn.microsoft.com/en-us/entra/identity-platform/single-sign-out-saml-protocol).

## Google Workspace

Not tested. Google accepts only `https://` addresses with a public name, not `localhost`.

**OpenID Connect**

1. In the Google Cloud console, in a project of your organization, set the audience of the consent
   screen to **Internal**. Then only accounts of your organization can sign in.
2. Make an **OAuth client ID** of the type **Web application**. Enter
   `APP_URL/api/accounts/oidc/openid_connect/login/callback/` under **Authorized redirect
   URIs**.
3. In the app fill in **Client ID**, **Secret** and **Server URL**:
   `https://accounts.google.com/.well-known/openid-configuration`.
4. Leave the switch about verified addresses off. Google says whether an address is verified.

Google has no address for a sign-out. After "Sign out" the person is still signed in at Google. The
app asks for the second factor again in any case.

*Second factor at Google:* it cannot be used here. Google sends `amr` only when an app asks for it in
a special way and an extra setting is on. This app does not ask. Everybody enters the app's own
second factor.

**SAML**

1. In the Admin console open **Apps**, **Web and mobile apps**, **Add app**, **Add custom SAML app**.
2. Copy the **SSO URL**, the **Entity ID** and the **certificate** into the app as **SSO URL**, **IdP
   Entity ID** and **x509 certificate**. Leave **Metadata URL** empty.
3. **ACS URL**: `APP_URL/api/accounts/saml/0/acs/`. **Entity ID**: the same text as **SP Entity ID** in the app.
4. **Name ID** is the primary e-mail address. Add a mapping of **Primary email** to
   `http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress`.
5. Turn on **User access** for the people who may sign in.
6. In the app turn on the switch about verified addresses.

When an address changes at Google, the person is a new one for the app. Change the address of the
account here and run `unlink_sso` with it, see below.

Sources: [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect),
[SAML app](https://knowledge.workspace.google.com/admin/apps/set-up-your-own-custom-saml-app).

## Okta

Not tested.

**OpenID Connect**

1. In the Okta admin console open **Applications**, **Create App Integration**, **OIDC**, **Web
   Application**.
2. **Sign-in redirect URIs**: `APP_URL/api/accounts/oidc/openid_connect/login/callback/`.
   **Sign-out redirect URIs**: `APP_URL/login`. Do not allow wildcards.
3. Under **Assignments** choose the people or groups.
4. In the app fill in **Client ID**, **Secret** and **Server URL**:
   `https://<your domain>.okta.com/.well-known/openid-configuration`.
5. Leave the switch about verified addresses off. Okta says whether an address is verified.

*Second factor at Okta:* set `GUARD_SSO_PROOF_ACR=urn:okta:loa:2fa:any`. The app then asks Okta for two
factors, and the signed answer names the level. Never use a level with `1fa` or `ifpossible`. The app
does not start with them.

**SAML**

1. **Create App Integration**, **SAML 2.0**. **Single sign-on URL**:
   `APP_URL/api/accounts/saml/0/acs/`. **Audience URI**: the same text as **SP Entity ID** in the app.
2. **Name ID format**: Persistent. The assertion has to be signed. This is the default.
3. Add an attribute statement `http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress` with
   the value `user.email`.
4. In the app enter the **Metadata URL**, and the **Issuer** as **IdP Entity ID**.
5. In the app turn on the switch about verified addresses.

*Second factor at Okta:* with SAML, Okta writes the fixed word that you choose under **Authentication
context class**. It says nothing about the person. Leave `GUARD_SSO_PROOF_CONTEXT` empty.

Sources: [ID token](https://developer.okta.com/docs/api/openapi/okta-oauth/guides/overview),
[levels](https://developer.okta.com/docs/guides/step-up-authentication/main/),
[SAML fields](https://help.okta.com/oie/en-us/content/topics/apps/aiw-saml-reference.htm).

## Keycloak

Tested with version 26.4.

**OpenID Connect**

1. **Clients**, **Create client**, type **OpenID Connect**. Turn on **Client authentication** and leave
   only **Standard flow** on.
2. **Valid redirect URIs**: `APP_URL/api/accounts/oidc/openid_connect/login/callback/`.
   **Valid post logout redirect URIs**: `APP_URL/login`. Use no `*`.
3. Copy the **Client secret** under **Credentials**.
4. In the app fill in **Client ID**, **Secret** and **Server URL**:
   `https://<keycloak>/realms/<realm>/.well-known/openid-configuration`.
5. Leave the switch about verified addresses off. Keycloak sends **Email verified** from the person's
   page. People there need this switch on.

*Second factor at Keycloak:* in the sign-in flow of the realm open the settings of the step for the
code and enter `otp` as **Authenticator Reference**. Add the mapper **Authentication Method Reference
(AMR)** to the client and let it write into the ID token. Then set `GUARD_SSO_PROOF_AMR=otp`. Give a
reference only to steps that are a second factor, never to the password.

**SAML**

1. **Create client**, type **SAML**. **Client ID**: the same text as **SP Entity ID** in the app.
2. **Valid redirect URIs**: `APP_URL/*`.
3. **Name ID format**: `persistent`. Turn on **Force name ID format** and **Sign assertions**.
4. Under **Keys** turn off **Client signature required**.
5. Under **Client scopes**, in the dedicated scope, add two mappers of the type **User Property**:
   `email` with the attribute name `mail`, and `emailVerified` with the attribute name
   `email_verified`.
6. Under **Advanced** enter `APP_URL/api/accounts/saml/0/acs/` as **Assertion Consumer Service POST
   Binding URL**, and `APP_URL/api/accounts/saml/0/sls/` as **Logout Service Redirect Binding URL**.
7. In the app, under **Advanced settings**, enter `mail` as **Email attribute mapping** and
   `email_verified` as **Email verified attribute mapping**. Leave the switch about verified addresses
   off.
8. In the app enter **Metadata URL**: `https://<keycloak>/realms/<realm>/protocol/saml/descriptor`, and
   **IdP Entity ID**: `https://<keycloak>/realms/<realm>`.

*Second factor at Keycloak:* leave `GUARD_SSO_PROOF_CONTEXT` empty. Version 26.4 always writes the same
word into the assertion.

Source: [server administration guide](https://www.keycloak.org/docs/latest/server_admin/index.html).

## Leaving out the second factor of the app

Do this only when the provider asks everybody for one. Name the exact word, with a comma between
several:

| Line in `.env` | For | Read from |
|---|---|---|
| `GUARD_SSO_PROOF_AMR` | OpenID Connect | `amr` in the signed ID token |
| `GUARD_SSO_PROOF_ACR` | OpenID Connect | `acr` in the signed ID token. The app also asks for this level |
| `GUARD_SSO_PROOF_CONTEXT` | SAML | `AuthnContextClassRef` in the signed assertion |

Then run `docker compose up -d`. A sign-in without the word still goes to the app's own second factor.
A word for a password alone is refused when the app starts.

When you take the last word out again, everybody who came in with it signs in again or sets up a second
factor here. When you only change the words, open sessions go on until they end.

## New accounts by themselves

Set `GUARD_SSO_NEW_ACCOUNTS=on` in `.env`, start the app again and run `apply_profile`. Then turn on
**Enable auto-provisioning** on the settings page and choose **Default user groups**. Choose the group
with the fewest rights. Every person that the provider lets through gets an account.

## When something does not work

**The provider is down.** Sign in at `APP_URL/login` with e-mail address, password and second factor.
This always works for people who have a password here. An administrator
can set a password for a person without one.

**"This identity does not fit the account with your e-mail address."** The account is linked to another
identity, or its address has changed at the provider. Find out why first. If it is the right person, take
the link away. The next sign-in makes a new one.

```powershell
docker exec ciso-guard-backend python manage.py unlink_sso name@example.org
```

**You move to another provider.** Ids of the old one do not count at the new one. Use `--all` in place of
the address.

**"Your identity provider did not confirm your email address."** The address is not marked as verified
there, or the provider says nothing about it. See the part about your provider.

**"Your identity provider sends a different name for you each time."** Set the NameID to persistent there.

**The address has letters like ü or ı.** Such an address is refused. Single sign-on takes addresses with
plain letters only (ASCII). These people sign in with password and second factor.

**The provider says that the redirect address is wrong.** Compare it with the settings page, letter by
letter. If the page shows `localhost`, `APP_URL` is missing in `.env`.

**The sign-in starts at the provider's own list of apps and fails.** This is refused on purpose. Start at
the sign-in page of the app.

**Switch it off again.** Turn off **Enable SSO** on the settings page. From that moment nobody gets in
through the provider, also nobody who is just entering the code. Sessions that are open stay open. Remove `GUARD_SSO=on` as well and run
`docker compose up -d` and `apply_profile`, and all its addresses are shut.
