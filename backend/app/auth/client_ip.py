import ipaddress

from fastapi import Request

from app.config import IpNetwork

IpAddress = ipaddress.IPv4Address | ipaddress.IPv6Address
UNKNOWN_IP = "0.0.0.0"  # noqa: S104


def _parse(value: str | None) -> IpAddress | None:
    if not value:
        return None
    candidate = value.strip()
    if candidate.startswith("[") and "]" in candidate:
        candidate = candidate[1 : candidate.index("]")]
    elif candidate.count(":") == 1:
        candidate = candidate.split(":", 1)[0]
    try:
        address = ipaddress.ip_address(candidate)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        return address.ipv4_mapped
    return address


def _trusted(address: IpAddress, trusted: tuple[IpNetwork, ...]) -> bool:
    return any(address in network for network in trusted)


def resolve_client_ip(
    peer: str | None, forwarded_for: list[str], trusted: tuple[IpNetwork, ...]
) -> str:
    """Walks X-Forwarded-For from the right, but only while each hop is a trusted proxy.

    Anything a client writes into the header itself sits to the left of what the proxies
    append, so it is never reached unless every proxy in between is trusted.
    """
    peer_ip = _parse(peer)
    if peer_ip is None:
        return UNKNOWN_IP
    if not forwarded_for or not _trusted(peer_ip, trusted):
        return str(peer_ip)
    hops = [hop for header in forwarded_for for hop in header.split(",")]
    for hop in reversed(hops):
        hop_ip = _parse(hop)
        if hop_ip is None:
            return str(peer_ip)
        if not _trusted(hop_ip, trusted):
            return str(hop_ip)
    return str(peer_ip)


def client_ip(request: Request) -> str:
    cached = getattr(request.state, "client_ip", None)
    if cached:
        return cached
    resolved = resolve_client_ip(
        request.client.host if request.client else None,
        request.headers.getlist("x-forwarded-for"),
        request.app.state.settings.trusted_proxy_ips,
    )
    request.state.client_ip = resolved
    return resolved


def network_of(ip: str) -> str:
    address = ipaddress.ip_address(ip)
    prefix = 24 if address.version == 4 else 64
    return str(ipaddress.ip_network(f"{address}/{prefix}", strict=False))
