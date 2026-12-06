"""CA certificate generation and Intretech 32-byte header packaging."""

from __future__ import annotations

import struct
from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

MAX_CA_PEM_BYTES = 1316
NOT_VALID_BEFORE = datetime(2015, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
NOT_VALID_AFTER = datetime(2038, 1, 15, 0, 0, 0, tzinfo=timezone.utc)

# Public DigiCert Global Root G2 PEM served by stock AeroGarden cloud (1316 bytes, CRLF).
# Used only when the user enables "Restore Stock Cloud CA" for clean rollback.
STOCK_DIGICERT_G2_PEM = (
    b"-----BEGIN CERTIFICATE-----\r\n"
    b"MIIDjjCCAnagAwIBAgIQAzrx5qcRqaC7KGSxHQn65TANBgkqhkiG9w0BAQsFADBh\r\n"
    b"MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3\r\n"
    b"d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH\r\n"
    b"MjAeFw0xMzA4MDExMjAwMDBaFw0zODAxMTUxMjAwMDBaMGExCzAJBgNVBAYTAlVT\r\n"
    b"MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j\r\n"
    b"b20xIDAeBgNVBAMTF0RpZ2lDZXJ0IEdsb2JhbCBSb290IEcyMIIBIjANBgkqhkiG\r\n"
    b"9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuzfNNNx7a8myaJCtSnX/RrohCgiN9RlUyfuI\r\n"
    b"2/Ou8jqJkTx65qsGGmvPrC3oXgkkRLpimn7Wo6h+4FR1IAWsULecYxpsMNzaHxmx\r\n"
    b"1x7e/dfgy5SDN67sH0NO3Xss0r0upS/kqbitOtSZpLYl6ZtrAGCSYP9PIUkY92eQ\r\n"
    b"q2EGnI/yuum06ZIya7XzV+hdG82MHauVBJVJ8zUtluNJbd134/tJS7SsVQepj5Wz\r\n"
    b"tCO7TG1F8PapspUwtP1MVYwnSlcUfIKdzXOS0xZKBgyMUNGPHgm+F6HmIcr9g+UQ\r\n"
    b"vIOlCsRnKPZzFBQ9RnbDhxSJITRNrw9FDKZJobq7nMWxM4MphQIDAQABo0IwQDAP\r\n"
    b"BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQUTiJUIBiV\r\n"
    b"5uNu5g/6+rkS7QYXjzkwDQYJKoZIhvcNAQELBQADggEBAGBnKJRvDkhj6zHd6mcY\r\n"
    b"1Yl9PMWLSn/pvtsrF9+wX3N3KjITOYFnQoQj8kVnNeyIv/iPsGEMNKSuIEyExtv4\r\n"
    b"NeF22d+mQrvHRAiGfzZ0JFrabA0UWTW98kndth/Jsw1HKj2ZL7tcu7XUIOGZX1NG\r\n"
    b"Fdtom/DzMNU+MeKNhJ7jitralj41E6Vf8PlwUHBHQRFXGU7Aj64GxJUTFy8bJZ91\r\n"
    b"8rGOmaFvE7FBcf6IKshPECBV1/MUReXgRPTqh5Uykw7+U0b6LJ3/iyK5S9kJRaTe\r\n"
    b"pLiaWN0bfVKfjllDiIGknibVb63dDcY3fe0Dkhvld1927jyNxF1WW6LZZm6zNTfl\r\n"
    b"MrY=\r\n"
    b"-----END CERTIFICATE-----\r\n"
)


def intretech_crc32(data: bytes) -> int:
    """Bit-by-bit LSB-first CRC-32 with init=0, xorout=0, poly=0x04C11DB7."""
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            if crc & 1:
                crc = (crc >> 1) ^ 0x04C11DB7
            else:
                crc >>= 1
    return crc


def wrap_ca_pem(
    pem_bytes: bytes, fw_module: str = "KFW", version_tag: str = "2041"
) -> bytes:
    """Wrap a CA PEM certificate in the 32-byte Intretech binary container header."""
    pem_crlf = pem_bytes.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    hdr = bytearray(32)
    struct.pack_into("<I", hdr, 0, len(pem_crlf))
    struct.pack_into("<I", hdr, 4, intretech_crc32(pem_crlf))
    hdr[8:12] = fw_module.upper().encode("ascii")[:3].ljust(4, b"\x00")
    hdr[12:16] = version_tag.encode("ascii")[:4].ljust(4, b"\x00")
    struct.pack_into("<I", hdr, 16, intretech_crc32(bytes(hdr[0:16])))
    return bytes(hdr) + pem_crlf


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
