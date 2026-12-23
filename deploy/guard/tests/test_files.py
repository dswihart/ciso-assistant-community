"""The compose and proxy files, checked without starting anything.

    python -m unittest discover -s deploy/guard/tests

Needs docker compose. COMPOSE names another program, for example COMPOSE=/opt/docker-compose.
"""

import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
COMPOSE = os.environ.get("COMPOSE", "docker compose").split()
OURS = ("DATA_DIR", "GUARD_DIR", "PORT", "GUNICORN_WORKERS", "GUARD_MFA_MODE", "BACKEND_IMAGE", "FRONTEND_IMAGE",
        "APP_URL", "GUARD_SSO", "GUARD_SSO_NEW_ACCOUNTS", "GUARD_SSO_PROOF_AMR", "GUARD_SSO_PROOF_ACR", "GUARD_SSO_PROOF_CONTEXT")


PAGES = "sha256:" + "0" * 64


def compose(**settings):
    """What docker compose makes of the file with these settings, or its complaint."""
    settings = {"FRONTEND_IMAGE": PAGES, **settings}
    env = {k: v for k, v in os.environ.items() if k not in OURS}
    done = subprocess.run(
        [*COMPOSE, "-f", HERE / "docker-compose.guard.yml", "--env-file", os.devnull, "config", "--format", "json"],
        env={**env, **settings}, capture_output=True, text=True,
    )
    return json.loads(done.stdout) if done.returncode == 0 else done.stderr


class ComposeFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = tempfile.gettempdir()
        cls.file = compose(DATA_DIR=cls.data)
        if isinstance(cls.file, str):
            raise AssertionError(cls.file)
        cls.services = cls.file["services"]

    def test_only_what_is_needed_runs(self):
        self.assertEqual(set(self.services), {"backend", "worker", "frontend", "cache", "proxy"})

    def test_a_new_version_never_comes_in_by_itself(self):
        for name, service in self.services.items():
            self.assertRegex(service["image"], r"^sha256:[0-9a-f]{64}$|:[^:@]+@sha256:[0-9a-f]{64}$", name)
            self.assertNotIn("pull_policy", service, name)

    def test_only_the_proxy_can_be_reached_and_only_from_this_pc(self):
        open_ports = {name: s["ports"] for name, s in self.services.items() if s.get("ports")}
        self.assertEqual(list(open_ports), ["proxy"])
        self.assertEqual([(p["host_ip"], p["published"], p["target"]) for p in open_ports["proxy"]], [("127.0.0.1", "8443", 8443)])

    def test_the_proxy_has_no_way_to_the_backend(self):
        self.assertFalse(set(self.services["proxy"]["networks"]) & set(self.services["backend"]["networks"]))
        self.assertEqual(re.findall(r"^\s*reverse_proxy (.*)$", (HERE / "Caddyfile").read_text(), re.M), ["frontend:3000"])

    def test_single_sign_on_is_off_until_env_says_on(self):
        names = [name for name in OURS if name.startswith("GUARD_SSO")]
        for name in names:
            self.assertEqual(self.services["backend"]["environment"][name], "", name)
        words = {name: f"word-{i}" for i, name in enumerate(names)}
        services = compose(DATA_DIR=self.data, **words)["services"]
        for name, word in words.items():
            self.assertEqual(services["backend"]["environment"][name], word)
            self.assertEqual(services["worker"]["environment"][name], word)

    def test_only_the_answer_of_a_saml_provider_may_come_from_another_site(self):
        text = (HERE / "Caddyfile").read_text()
        self.assertEqual(re.findall(r"^\s*request_header (.*)$", text, re.M), ["@saml_answer Origin https://{http.request.hostport}"])
        (pattern,) = re.findall(r"@saml_answer \{\s*method POST\s*path_regexp (\S+)\s*\}", text)
        self.assertTrue(re.search(pattern, "/api/accounts/saml/0/acs/"))
        for address in "/login", "/api/iam/sso/redirect/", "/api/accounts/saml/0/acs/finish/", "/x/api/accounts/saml/0/acs/":
            self.assertIsNone(re.search(pattern, address), address)

    def test_the_guide_names_each_address_for_the_provider(self):
        """The same words as in backend/guard/tests/test_sso.py, which asks the app for them."""
        text = (HERE / "sso.md").read_text(encoding="utf-8")
        for address in ("/api/accounts/oidc/openid_connect/login/callback/", "/login", "/api/accounts/saml/0/acs/",
                        "/api/accounts/saml/0/sls/", "/api/accounts/saml/0/metadata/"):
            self.assertIn(f"\nhttps://pc.example.ts.net{address}\n", text)
        for vague in "the redirect URI.", "the ACS address", "sign-out address as":
            self.assertNotIn(vague, text)

    def test_web_and_worker_are_the_same_app(self):
        web, worker = self.services["backend"], self.services["worker"]
        for part in "image", "entrypoint", "environment", "volumes", "user", "networks":
            self.assertEqual(web[part], worker[part], part)
        self.assertEqual(web["entrypoint"], ["/bin/bash", "/code/guard/start.sh"])
        self.assertEqual((web["command"], worker["command"]), (["web"], ["worker"]))

    def test_the_settings_of_the_plan(self):
        wanted = {
            "DJANGO_SETTINGS_MODULE": "guard.settings",
            "DJANGO_DEBUG": "False",
            "ENABLE_MEMCACHED": "True",
            "AUDITLOG_RETENTION_DAYS": "400",
            "AUDITLOG_MAX_RECORDS": "1000000",
            "WORKFLOWS_INBOUND_HOOKS": "false",
            "GUNICORN_WORKERS": "3",
            "GUNICORN_TIMEOUT": "300",
            "AUTH_TOKEN_TTL": "7200",
        }
        found = self.services["backend"]["environment"]
        self.assertEqual({k: found.get(k) for k in wanted}, wanted)

    def test_no_secret_stands_in_a_setting(self):
        for name, service in self.services.items():
            self.assertEqual([k for k in service.get("environment", {}) if re.search("SECRET|PASSWORD|TOKEN$|_KEY$", k)], [], name)

    def test_the_key_for_second_factors_is_in_the_folder_that_the_backup_copies(self):
        found = self.services["backend"]["environment"]
        self.assertEqual(found["GUARD_MFA_KEY_FILE"], "/code/db/guard_mfa_key")

    def test_everybody_needs_a_second_factor_unless_the_env_file_says_report(self):
        self.assertEqual(self.services["backend"]["environment"]["GUARD_MFA_MODE"], "")
        other = compose(DATA_DIR=self.data, GUARD_MFA_MODE="report")["services"]
        self.assertEqual(other["worker"]["environment"]["GUARD_MFA_MODE"], "report")

    def test_every_container_is_limited(self):
        for name, service in self.services.items():
            self.assertGreater(int(service["mem_limit"]), 0, name)
            self.assertEqual(service["cap_drop"], ["ALL"], name)
            self.assertTrue(service["read_only"], name)
            self.assertIn("no-new-privileges:true", service["security_opt"], name)
            self.assertEqual(service["restart"], "unless-stopped", name)

    def test_a_wrong_folder_stops_instead_of_starting_empty(self):
        self.assertIn("DATA_DIR", compose())
        folders = [v for s in self.services.values() for v in s.get("volumes", []) if v["type"] == "bind"]
        self.assertGreaterEqual(len(folders), 4)
        for folder in folders:
            # Older versions of docker compose leave the word out when it is false.
            self.assertFalse(folder.get("bind", {}).get("create_host_path"), folder["source"])
        text = (HERE / "docker-compose.guard.yml").read_text(encoding="utf-8")
        self.assertEqual(text.count("type: bind"), text.count("create_host_path: false"))

    def test_the_pages_of_upstream_never_start_by_mistake(self):
        self.assertIn("FRONTEND_IMAGE", compose(DATA_DIR=self.data, FRONTEND_IMAGE=""))
        self.assertEqual(self.services["frontend"]["image"], PAGES)

    def test_the_guide_packs_every_source_file_of_the_pages(self):
        """A source folder is called build as well, so only the one at the top may be left out."""
        guide = (HERE / "switch-over.md").read_text(encoding="utf-8")
        left_out = re.findall(r"--exclude=(\S+)", guide)
        self.assertEqual(left_out, ["node_modules", "frontend/.svelte-kit", "frontend/build"])
        self.assertTrue((HERE.parents[1] / "frontend/src/routes/fe-api/build/+server.ts").is_file())

    def test_the_frontend_stays_healthy_while_the_backend_starts_again(self):
        """Its check asks for a file of its own. Every page asks the backend."""
        file = re.search(r"127\.0\.0\.1:3000/([\w.-]+)", " ".join(self.services["frontend"]["healthcheck"]["test"]))[1]
        self.assertTrue((HERE.parents[1] / "frontend" / "static" / file).is_file(), file)

    def test_guard_cannot_be_changed_by_the_app(self):
        guard = [v for v in self.services["backend"]["volumes"] if v["target"] == "/code/guard"]
        self.assertEqual([v["read_only"] for v in guard], [True])

    def test_the_port_can_be_changed_in_one_place(self):
        other = compose(DATA_DIR=self.data, PORT="9443")["services"]
        self.assertEqual([(p["published"], p["target"]) for p in other["proxy"]["ports"]], [("9443", 9443)])
        self.assertEqual(other["backend"]["environment"]["CISO_ASSISTANT_URL"], "https://localhost:9443")


class OtherFiles(unittest.TestCase):
    def test_the_check_knows_the_pages_of_this_fork_by_a_text_of_their_own(self):
        text = re.search(r'^PAGE_TEXT = "(.*)"$', (HERE / "check_stack.py").read_text(encoding="utf-8"), re.M)[1]
        messages = json.loads((HERE.parents[1] / "frontend/messages/en.json").read_text(encoding="utf-8"))
        self.assertIn(text, messages["forkMfaIntro"])

    def test_the_example_settings_work_as_they_are(self):
        lines = [line for line in (HERE / ".env.example").read_text().splitlines() if line and line[0] != "#"]
        settings = dict(line.split("=", 1) for line in lines)
        self.assertEqual(settings.pop("COMPOSE_FILE"), "docker-compose.guard.yml")
        self.assertLessEqual(set(settings), set(OURS))
        self.assertIsInstance(compose(**settings), dict)

    def test_files_for_linux_have_linux_line_endings(self):
        for name in "docker-compose.guard.yml", "Caddyfile", ".env.example":
            self.assertNotIn(b"\r", (HERE / name).read_bytes(), name)

    def test_no_path_of_this_pc_is_in_the_public_fork(self):
        mine = re.compile(r"users[\\/]+" + re.escape(Path.home().name), re.I)
        for file in HERE.rglob("*"):
            if file.is_file() and file.suffix != ".pyc" and file.name != ".env":
                self.assertIsNone(mine.search(file.read_text(encoding="utf-8")), file.name)


if __name__ == "__main__":
    unittest.main()
