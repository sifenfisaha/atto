#!/usr/bin/env python3
"""Gives the mail server the TLS certificate that Caddy keeps renewed.

Caddy already runs ACME on this host and owns ports 80 and 443, so it issues
the certificate for the mail hostname. This script copies it to where Stalwart
reads it and tells Stalwart to reload. It changes nothing when the certificate
has not changed, so it is safe to run often (a systemd timer does).
"""
import base64
import glob
import json
import os
import shutil
import sys
import urllib.request

HOSTNAME = os.environ.get("MAIL_HOSTNAME", "mx.seefun.dev")
ROOT = "/opt/seefun-mail-server"
TLS_DIR = f"{ROOT}/etc/tls"
CADDY_CERTS = "/var/lib/caddy/.local/share/caddy/certificates"
API = "http://127.0.0.1:8580"
STALWART_UID = 2000  # the "stalwart" user inside the container
# Paths as the container sees them.
CERT_IN_CONTAINER = "/etc/stalwart/tls/fullchain.pem"
KEY_IN_CONTAINER = "/etc/stalwart/tls/privkey.pem"


def read(path):
    try:
        with open(path, "rb") as handle:
            return handle.read()
    except FileNotFoundError:
        return None


def admin_credentials():
    values = {}
    with open(f"{ROOT}/admin.env") as handle:
        for line in handle:
            key, _, value = line.strip().partition("=")
            values[key] = value
    return values["STALWART_ADMIN_USER"], values["STALWART_ADMIN_PASSWORD"]


def jmap(calls):
    user, password = admin_credentials()
    token = base64.b64encode(f"{user}:{password}".encode()).decode()
    headers = {"authorization": f"Basic {token}", "content-type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(f"{API}/jmap/session", headers=headers)) as response:
        account = json.load(response)["primaryAccounts"]["urn:stalwart:jmap"]
    body = {
        "using": ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
        "methodCalls": [[name, {"accountId": account, **args}, str(i)] for i, (name, args) in enumerate(calls)],
    }
    request = urllib.request.Request(f"{API}/jmap/", data=json.dumps(body).encode(), headers=headers)
    with urllib.request.urlopen(request) as response:
        results = json.load(response)["methodResponses"]
    for name, args, _ in results:
        if name == "error" or args.get("notCreated") or args.get("notUpdated"):
            raise SystemExit(f"mail server rejected {name}: {json.dumps(args)[:400]}")
    return [args for _, args, _ in results]


def main():
    matches = glob.glob(f"{CADDY_CERTS}/*/{HOSTNAME}/{HOSTNAME}.crt")
    if not matches:
        print(f"Caddy has no certificate for {HOSTNAME} yet (DNS must point here first).")
        return
    source_cert = matches[0]
    source_key = source_cert[: -len(".crt")] + ".key"
    cert, key = read(source_cert), read(source_key)
    if not cert or not key:
        raise SystemExit(f"certificate or key for {HOSTNAME} is unreadable")

    changed = cert != read(f"{TLS_DIR}/fullchain.pem") or key != read(f"{TLS_DIR}/privkey.pem")
    if changed:
        os.makedirs(TLS_DIR, mode=0o750, exist_ok=True)
        for name, data in (("fullchain.pem", cert), ("privkey.pem", key)):
            temporary = f"{TLS_DIR}/.{name}.new"
            with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as handle:
                handle.write(data)
            shutil.chown(temporary, STALWART_UID, STALWART_UID)
            os.replace(temporary, f"{TLS_DIR}/{name}")
        shutil.chown(TLS_DIR, STALWART_UID, STALWART_UID)

    (existing,) = jmap([("x:Certificate/get", {"ids": None, "properties": ["certificate", "subjectAlternativeNames"]})])
    registered = [
        c for c in existing["list"] if (c.get("certificate") or {}).get("filePath") == CERT_IN_CONTAINER
    ]
    if not registered:
        jmap([
            (
                "x:Certificate/set",
                {
                    "create": {
                        "cert": {
                            "certificate": {"@type": "File", "filePath": CERT_IN_CONTAINER},
                            "privateKey": {"@type": "File", "filePath": KEY_IN_CONTAINER},
                        }
                    }
                },
            )
        ])
        changed = True

    if changed:
        jmap([("x:Action/set", {"create": {"reload": {"@type": "ReloadTlsCertificates"}}})])
        print(f"Installed the current certificate for {HOSTNAME} and reloaded the mail server.")
    else:
        print(f"Certificate for {HOSTNAME} is up to date.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # the timer logs this; nothing is left half-written
        print(f"cert sync failed: {error}", file=sys.stderr)
        sys.exit(1)
