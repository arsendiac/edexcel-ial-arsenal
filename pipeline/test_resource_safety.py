"""Offline-only security tests. No real DNS or HTTP calls."""
import unittest
import socket
from unittest.mock import patch, MagicMock
import check_links
import contribute
import resource_safety
from resource_safety import UnsafeResourceURL, validate_url, public_addresses, probe
from contribute import Invalid, parse, validated_author, credit_of


def records(*ips):
    return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443)) for ip in ips]


class SecurityTests(unittest.TestCase):
    def test_public_urls(self):
        for url in ("https://example.org/notes.pdf", "http://www.example.org/a", "https://example.org:443/a"):
            validate_url(url)

    def test_reject_urls(self):
        for url in ("javascript:alert(1)", "data:text/html,x", "https://localhost/a", "http://127.0.0.1/a",
                    "http://[::1]/a", "http://2130706433/a", "http://0x7f000001/a",
                    "https://user@example.org/a", "https://example.org:8080/a", "https://example.org\\a",
                    "https://service.internal/a", "https://example.org/a\nb"):
            with self.subTest(url=url), self.assertRaises(UnsafeResourceURL):
                validate_url(url)

    def test_dns_all_answers_must_be_public(self):
        for ip in ("127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.0.1", "::1", "fc00::1",
                   "::ffff:127.0.0.1", "64:ff9b::7f00:1", "224.0.0.1", "2002:7f00:1::"):
            with self.subTest(ip=ip), self.assertRaises(UnsafeResourceURL):
                public_addresses("example.org", 443, lambda *a, **k: records("93.184.216.34", ip))

    def test_public_redirect_and_pinning(self):
        calls = []
        def send(u, host, port, addresses, method, headers, timeout):
            calls.append((host, addresses))
            return (302, {"location": "https://other.example.org/file.pdf"}) if len(calls) == 1 else (200, {"content-type": "application/pdf"})
        self.assertEqual(probe("https://example.org/a", resolver=lambda *a, **k: records("93.184.216.34"), request=send)[0], 200)
        self.assertEqual(calls, [("example.org", ["93.184.216.34"]), ("other.example.org", ["93.184.216.34"])])

    def test_redirect_to_private_dns_never_contacted(self):
        calls = []
        def resolve(host, *a, **k):
            return records("93.184.216.34" if host == "example.org" else "10.0.0.1")
        def send(u, host, *a):
            calls.append(host)
            return 302, {"location": "https://other.example.org/file.pdf"}
        with self.assertRaises(UnsafeResourceURL):
            probe("https://example.org/a", resolver=resolve, request=send)
        self.assertEqual(calls, ["example.org"])

    def test_redirect_restrictions(self):
        for target in ("http://example.org/a", "https://127.0.0.1/a", "https://example.org/a"):
            with self.subTest(target=target), self.assertRaises(UnsafeResourceURL):
                probe("https://example.org/a", resolver=lambda *a, **k: records("93.184.216.34"),
                      request=lambda *a: (302, {"location": target}))

    def test_socket_is_pinned_and_tls_host_preserved(self):
        u, host, port = validate_url("https://example.org/notes.pdf")
        conn = MagicMock()
        response = conn.getresponse.return_value
        response.status = 200
        response.getheaders.return_value = [("Content-Type", "application/pdf")]
        with patch.object(resource_safety.http.client, "HTTPSConnection", return_value=conn) as tls, \
                patch.object(resource_safety.socket, "create_connection") as dial:
            status, headers = resource_safety._request(u, host, port, ["93.184.216.34"], "HEAD", {}, 5)
            tls.assert_called_once_with("example.org", 443, timeout=5)
            conn._create_connection(("example.org", 443), 5, None)
            dial.assert_called_once_with(("93.184.216.34", 443), 5, None)
            conn.request.assert_called_once_with("HEAD", "/notes.pdf", headers={})
            response.close.assert_called_once()
            conn.close.assert_called_once()
        self.assertEqual((status, headers), (200, {"content-type": "application/pdf"}))

    def test_pdf_framing_is_not_malware_validation(self):
        url = "https://example.org/notes.pdf"
        for extra, expected in (({}, True), ({"x-frame-options": "DENY"}, False),
                                ({"content-disposition": "attachment"}, False),
                                ({"content-security-policy": "frame-ancestors 'none'"}, False)):
            with self.subTest(extra=extra), patch.object(contribute, "probe", return_value=(
                    200, {"content-type": "application/pdf", **extra})):
                self.assertEqual(contribute.pdf_preview(url), expected)
        with patch.object(contribute, "probe", side_effect=UnsafeResourceURL("unsafe redirect")):
            with self.assertRaises(Invalid):
                contribute.pdf_preview(url)

    def test_link_checker_rejects_unsafe_address_and_redirect(self):
        with patch.object(check_links, "probe") as send:
            self.assertIn("unsafe resource", check_links.check("https://localhost/a"))
            send.assert_not_called()
        with patch.object(check_links, "probe", side_effect=UnsafeResourceURL("unsafe redirect")):
            self.assertIn("unsafe address", check_links.check("https://example.org/a"))
        with patch.object(check_links, "probe", return_value=(404, {})):
            self.assertEqual(check_links.check("https://example.org/a"), "HTTP 404")
        with patch.object(check_links, "probe", return_value=(200, {})):
            self.assertIsNone(check_links.check("https://example.org/a"))

    def test_duplicate_fields(self):
        with self.assertRaises(Invalid):
            parse("### Paper\n\nWPH11_2020_01\n\n### Paper\n\nWPH11_2021_01")
        self.assertEqual(parse("### Paper\n\nWPH11_2020_01")["paper"], "WPH11_2020_01")

    def test_bot_identity(self):
        self.assertEqual(validated_author("student", "User", ""), "student")
        self.assertEqual(validated_author("example-app[bot]", "Bot", "example-app[bot]"), "")
        self.assertIsNone(credit_of({"credit": "My GitHub username"}, ""))
        self.assertEqual(credit_of({"credit": "The name below", "name": "Student"}, ""), {"name": "Student"})
        for name, kind, configured in (("example-app[bot]", "Bot", ""), ("other[bot]", "Bot", "example-app[bot]"),
                                       ("example-app[bot]", "User", "example-app[bot]")):
            with self.assertRaises(Invalid):
                validated_author(name, kind, configured)


if __name__ == "__main__":
    unittest.main()
