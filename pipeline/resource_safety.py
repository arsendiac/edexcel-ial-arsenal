"""Validate resource addresses and probe only public, DNS-pinned destinations."""
import http.client
import ipaddress
import re
import socket
import time
from urllib.parse import quote, urljoin, urlsplit


class UnsafeResourceURL(ValueError):
    pass


def validate_url(url):
    if not isinstance(url, str) or not url or len(url) > 500 or re.search(r"[\s\\\x00-\x1f\x7f-\x9f]", url):
        raise UnsafeResourceURL("Use a full public HTTP(S) resource URL.")
    try:
        u = urlsplit(url)
        host = (u.hostname or "").encode("idna").decode("ascii").lower()
        port = u.port
    except (ValueError, UnicodeError):
        raise UnsafeResourceURL("Invalid resource address.") from None
    if (u.scheme not in ("http", "https") or not u.netloc or u.username is not None
            or u.password is not None or port not in (None, 443 if u.scheme == "https" else 80)):
        raise UnsafeResourceURL("Use HTTP(S) without credentials or a custom port.")
    labels = host.split(".")
    if (len(host) > 253 or len(labels) < 2 or not re.fullmatch(r"[a-z][a-z0-9-]*", labels[-1])
            or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", x) for x in labels)
            or labels[-1] in ("localhost", "local", "internal", "lan", "home", "test", "invalid", "onion")):
        raise UnsafeResourceURL("Use a public domain name for the resource.")
    return u, host, port or (443 if u.scheme == "https" else 80)


def public_addresses(host, port, resolver=None):
    resolve = resolver or socket.getaddrinfo
    addresses = list(dict.fromkeys(row[4][0] for row in resolve(host, port, type=socket.SOCK_STREAM)))
    if not addresses:
        raise UnsafeResourceURL("Resource domain has no addresses.")
    for address in addresses:
        ip = ipaddress.ip_address(address)
        if (not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback
                or ip.is_link_local or ip.is_unspecified
                or (ip.version == 6 and (ip not in ipaddress.ip_network("2000::/3")
                                        or ip.sixtofour or ip.teredo or ip.ipv4_mapped))):
            raise UnsafeResourceURL("Resource domain resolves to a non-public address.")
    return addresses


def _request(u, host, port, addresses, method, headers, timeout):
    # No proxy or automatic redirects. TLS still verifies the original hostname.
    cls = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
    conn = cls(host, port, timeout=timeout)
    conn._create_connection = lambda _address, timeout, source_address: socket.create_connection(
        (addresses[0], port), timeout, source_address)
    target = quote(u.path or "/", safe="/%:@!$&'()*+,;=-._~")
    if u.query:
        target += "?" + quote(u.query, safe="/?%:@!$&'()*+,;=-._~")
    try:
        conn.request(method, target, headers=headers)
        response = conn.getresponse()
        try:
            return response.status, {k.lower(): v for k, v in response.getheaders()}
        finally:
            response.close()
    finally:
        conn.close()


def probe(url, method="HEAD", headers=None, timeout=15, resolver=None, request=None):
    """Read headers only; validate every redirect and pin every connection."""
    if method not in ("HEAD", "GET"):
        raise ValueError("Unsupported probe method.")
    deadline = time.monotonic() + timeout
    send = request or _request
    for hop in range(5):
        u, host, port = validate_url(url)
        addresses = public_addresses(host, port, resolver)
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("Resource check timed out.")
        status, result = send(u, host, port, addresses, method, headers or {}, left)
        if status not in (301, 302, 303, 307, 308) or not result.get("location"):
            return status, result
        if hop == 4:
            raise UnsafeResourceURL("Too many resource redirects.")
        next_url = urljoin(url, result["location"])
        target, _, _ = validate_url(next_url)
        if u.scheme == "https" and target.scheme != "https":
            raise UnsafeResourceURL("Resource redirect would downgrade HTTPS.")
        url = next_url
    raise UnsafeResourceURL("Too many resource redirects.")
