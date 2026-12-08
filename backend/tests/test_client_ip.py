import ipaddress

from app.auth.client_ip import UNKNOWN_IP, network_of, resolve_client_ip

PROXY = (ipaddress.ip_network("10.0.0.0/8"),)


def test_untrusted_peer_ignores_forwarded_header() -> None:
    assert resolve_client_ip("203.0.113.9", ["1.2.3.4"], PROXY) == "203.0.113.9"
    assert resolve_client_ip("203.0.113.9", ["1.2.3.4"], ()) == "203.0.113.9"


def test_trusted_proxy_gives_rightmost_untrusted_hop() -> None:
    assert resolve_client_ip("10.0.0.1", ["198.51.100.7"], PROXY) == "198.51.100.7"
    assert resolve_client_ip("10.0.0.1", ["6.6.6.6, 198.51.100.7"], PROXY) == "198.51.100.7"
    assert resolve_client_ip("10.0.0.1", ["198.51.100.7, 10.0.0.2"], PROXY) == "198.51.100.7"
    assert resolve_client_ip("10.0.0.1", ["6.6.6.6", "198.51.100.7"], PROXY) == "198.51.100.7"


def test_garbage_and_ports_and_mapped_addresses() -> None:
    assert resolve_client_ip("10.0.0.1", ["not-an-ip"], PROXY) == "10.0.0.1"
    assert resolve_client_ip("10.0.0.1", ["198.51.100.7:4711"], PROXY) == "198.51.100.7"
    assert resolve_client_ip("10.0.0.1", ["[2001:db8::7]:443"], PROXY) == "2001:db8::7"
    assert resolve_client_ip("::ffff:203.0.113.9", [], PROXY) == "203.0.113.9"
    assert resolve_client_ip(None, [], PROXY) == UNKNOWN_IP


def test_network_buckets() -> None:
    assert network_of("203.0.113.77") == "203.0.113.0/24"
    assert network_of("2001:db8:1:2:3:4:5:6") == "2001:db8:1:2::/64"
