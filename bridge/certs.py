"""Generate a CA and server certificate for the OpenGarden bridge."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

MAX_CA_PEM_BYTES = 1316
NOT_VALID_BEFORE = datetime(2015, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
NOT_VALID_AFTER = datetime(2038, 1, 15, 0, 0, 0, tzinfo=timezone.utc)


def ensure_certificates(
    certs_dir: Path, hostname: str
) -> tuple[Path, Path, Path]:
    """Return (ca_cert, server_cert, server_key) paths, generating if absent."""
    certs_dir.mkdir(parents=True, exist_ok=True)

    ca_cert_path = certs_dir / "ca.pem"
    ca_key_path = certs_dir / "ca-key.pem"
    server_cert_path = certs_dir / "server.pem"
    server_key_path = certs_dir / "server-key.pem"

    if (
        ca_cert_path.exists()
        and server_cert_path.exists()
        and server_key_path.exists()
    ):
        return ca_cert_path, server_cert_path, server_key_path

    # --- CA ---
    ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    ca_name = x509.Name([
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "OpenGarden"),
        x509.NameAttribute(NameOID.COMMON_NAME, "OpenGarden Local CA"),
    ])
    ca_cert = (
        x509.CertificateBuilder()
        .subject_name(ca_name)
        .issuer_name(ca_name)
        .public_key(ca_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(NOT_VALID_BEFORE)
        .not_valid_after(NOT_VALID_AFTER)
        .add_extension(
            x509.BasicConstraints(ca=True, path_length=None), critical=True
        )
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_cert_sign=True,
                crl_sign=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(
            x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()),
            critical=False,
        )
        .sign(ca_key, hashes.SHA256())
    )
    ca_pem = (
        ca_cert.public_bytes(serialization.Encoding.PEM)
        .replace(b"\r\n", b"\n")
        .replace(b"\n", b"\r\n")
    )
    if len(ca_pem) > MAX_CA_PEM_BYTES:
        raise ValueError(
            f"Generated CA PEM is {len(ca_pem)} bytes, exceeds {MAX_CA_PEM_BYTES}"
        )

    _write_key(ca_key_path, ca_key)
    ca_cert_path.write_bytes(ca_pem)

    # --- Server cert signed by the CA ---
    server_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    domain = hostname.split(".", 1)[1] if "." in hostname else hostname
    server_cert = (
        x509.CertificateBuilder()
        .subject_name(x509.Name([
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "OpenGarden"),
            x509.NameAttribute(NameOID.COMMON_NAME, hostname),
        ]))
        .issuer_name(ca_name)
        .public_key(server_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(NOT_VALID_BEFORE)
        .not_valid_after(NOT_VALID_AFTER)
        .add_extension(
            x509.SubjectAlternativeName([
                x509.DNSName(hostname),
                x509.DNSName(f"*.{domain}"),
            ]),
            critical=False,
        )
        .add_extension(
            x509.BasicConstraints(ca=False, path_length=None), critical=True
        )
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_encipherment=True,
                content_commitment=False,
                key_cert_sign=False,
                crl_sign=False,
                data_encipherment=False,
                key_agreement=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(
            x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]),
            critical=False,
        )
        .add_extension(
            x509.SubjectKeyIdentifier.from_public_key(server_key.public_key()),
            critical=False,
        )
        .add_extension(
            x509.AuthorityKeyIdentifier.from_issuer_public_key(
                ca_key.public_key()
            ),
            critical=False,
        )
        .sign(ca_key, hashes.SHA256())
    )
    _write_key(server_key_path, server_key)
    server_cert_path.write_bytes(
        server_cert.public_bytes(serialization.Encoding.PEM)
    )

    return ca_cert_path, server_cert_path, server_key_path


def _write_key(path: Path, key: rsa.RSAPrivateKey) -> None:
    path.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.TraditionalOpenSSL,
            serialization.NoEncryption(),
        )
    )
    path.chmod(0o600)
